// Shared, dependency-free primitives. No network or storage access.
export const DAY = 86400000;
export const enc = new TextEncoder(), dec = new TextDecoder();
export const hex = b => Array.from(new Uint8Array(b), n=>n.toString(16).padStart(2,'0')).join('');
export function unhex(s) {
  if (typeof s !== 'string' || !/^(?:[0-9a-f]{2})+$/i.test(s)) throw Error('Invalid hex');
  return Uint8Array.from(s.match(/../g), v=>parseInt(v,16));
}
export const rand = n=>hex(crypto.getRandomValues(new Uint8Array(n)));
export const digest = async v=>hex(await crypto.subtle.digest('SHA-256',typeof v==='string'?enc.encode(v):v));
export async function passwordProof(password,salt) {
  const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:unhex(salt),iterations:600000,hash:'SHA-256'},key,256));
}
export async function aesKey(raw) {
  if (raw.byteLength!==32) throw Error('Invalid AES key');
  return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
}
export async function seal(key,data,context) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(context)},key,enc.encode(JSON.stringify(data)));
  return hex(iv)+'.'+hex(cipher);
}
export async function open(key,blob,context) {
  const [iv,body,...rest]=blob.split('.');
  if(rest.length||iv.length!==24) throw Error('Invalid ciphertext');
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(iv),additionalData:enc.encode(context)},key,unhex(body))));
}
export function base32(secret) {
  const text=String(secret).replace(/[\s-]/g,'').replace(/=+$/,'').toUpperCase();
  if(!/^[A-Z2-7]{2,1024}$/.test(text)||[1,3,6].includes(text.length%8)) throw Error('无效的 Base32 密钥');
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let acc=0,bits=0; const out=[];
  for(const c of text){acc=(acc<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((acc>>>bits)&255);acc&=(1<<bits)-1;}}
  if(acc!==0||!out.length) throw Error('无效的 Base32 密钥');
  return Uint8Array.from(out);
}
export function normalizeEntry(e) {
  if(!e||typeof e!=='object') throw Error('账户格式错误');
  const str=(x,n)=>String(x??'').trim().slice(0,n);
  const secret=str(e.secret,1100).replace(/[\s-]/g,'').replace(/=+$/,'');
  base32(secret);
  const issuer=str(e.issuer||e.name,120), account=str(e.account,180);
  if(!issuer&&!account) throw Error('请输入服务名称或账号');
  const algorithm=String(e.algorithm||'SHA1').toUpperCase().replace('-','');
  const digits=Number(e.digits??6),period=Number(e.period??30);
  if(!['SHA1','SHA256','SHA512'].includes(algorithm)||![6,8].includes(digits)||!Number.isInteger(period)||period<5||period>300) throw Error('验证码参数错误');
  const id=e.id||crypto.randomUUID();
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw Error('账户 ID 错误');
  return {id,issuer,account,secret,algorithm,digits,period,group:str(e.group,80),notes:str(e.notes,500),favorite:e.favorite===true};
}
export function normalizeVault(entries) {
  if(!Array.isArray(entries)||entries.length>500) throw Error('最多支持 500 个账户');
  const result=entries.map(normalizeEntry);
  if(new Set(result.map(e=>e.id)).size!==result.length) throw Error('重复账户 ID');
  if(enc.encode(JSON.stringify(result)).length>450000) throw Error('数据超过容量限制');
  return result;
}
export function parseUri(text) {
  const url=new URL(text);
  if(url.protocol!=='otpauth:'||url.hostname!=='totp') throw Error('仅支持标准 TOTP URI');
  const label=decodeURIComponent(url.pathname.slice(1));
  const sep=label.indexOf(':');
  const q=url.searchParams;
  return normalizeEntry({issuer:q.get('issuer')||(sep>=0?label.slice(0,sep):label),account:sep>=0?label.slice(sep+1):q.get('issuer')?label:'',secret:q.get('secret'),algorithm:q.get('algorithm')||'SHA1',digits:q.get('digits')||6,period:q.get('period')||30});
}
export function toUri(e) {
  const label=e.issuer+(e.account?':'+e.account:'');
  const q=new URLSearchParams({secret:e.secret,issuer:e.issuer,algorithm:e.algorithm,digits:String(e.digits),period:String(e.period)});
  return 'otpauth://totp/'+encodeURIComponent(label)+'?'+q;
}
export async function otpKey(e) {
  return crypto.subtle.importKey('raw',base32(e.secret),{name:'HMAC',hash:e.algorithm.replace('SHA','SHA-')},false,['sign']);
}
export async function totp(e,now=Date.now(),key=null) {
  const buffer=new ArrayBuffer(8);
  new DataView(buffer).setBigUint64(0,BigInt(Math.floor(now/1000/e.period)));
  const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key||await otpKey(e),buffer));
  const offset=mac[mac.length-1]&15;
  const binary=new DataView(mac.buffer,mac.byteOffset,mac.byteLength).getUint32(offset)&0x7fffffff;
  return String(binary%10**e.digits).padStart(e.digits,'0');
}
