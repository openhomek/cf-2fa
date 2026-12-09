import { DAY, aesKey, unhex, rand, digest, seal, open, normalizeVault } from './core.js';
const YEAR=365*DAY, COOKIE='__Host-cf2fa';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});
const error=(message,status)=>json({error:message},status);
const cookie=(token,age)=>COOKIE+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
function config(env) {
  const cfg=JSON.parse(env.AUTH_CONFIG||'null');
  if(!cfg||!/^[a-f0-9]{32}$/.test(cfg.salt)||!/^[a-f0-9]{64}$/.test(cfg.verifier)||!/^[a-f0-9]{64}$/i.test(env.VAULT_KEY||'')) throw Error('Not configured');
  return cfg;
}
const epoch=cfg=>digest('cf2fa-auth-v1:'+cfg.salt+':'+cfg.verifier);
const readToken=req=>req.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';
async function session(req,env,cfg) {
  const token=readToken(req);
  if(!/^[a-f0-9]{64}$/.test(token)) return null;
  return env.DB.prepare('SELECT id, expires_at FROM sessions WHERE token_hash=? AND auth_epoch=? AND expires_at>?').bind(await digest(token),await epoch(cfg),Date.now()).first();
}
async function body(req) {
  if(!req.headers.get('Content-Type')?.startsWith('application/json')) throw new Response(null,{status:415});
  if(Number(req.headers.get('Content-Length'))>600000) throw new Response(null,{status:413});
  const reader=req.body?.getReader();if(!reader) throw new Response(null,{status:400});
  const chunks=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>600000){await reader.cancel();throw new Response(null,{status:413});}chunks.push(value);}
  const b=new Uint8Array(size);let i=0;for(const c of chunks){b.set(c,i);i+=c.length;}
  try{return JSON.parse(new TextDecoder().decode(b));}catch{throw new Response(null,{status:400});}
}
async function verify(req,env,cfg,proof) {
  const ip=req.headers.get('CF-Connecting-IP')||'unknown';
  if(!(await env.LOGIN_LIMIT.limit({key:ip})).success) return 429;
  // Strict global budget protects a single-user endpoint even across edge locations.
  const bucket=Math.floor(Date.now()/300000);
  const budget=await env.DB.prepare('INSERT INTO login_budget(id,bucket,attempts) VALUES(1,?,1) ON CONFLICT(id) DO UPDATE SET bucket=excluded.bucket, attempts=CASE WHEN login_budget.bucket=excluded.bucket THEN login_budget.attempts+1 ELSE 1 END WHERE login_budget.bucket<>excluded.bucket OR login_budget.attempts<30 RETURNING attempts').bind(bucket).first();
  if(!budget)return 429;
  if(typeof proof!=='string'||!/^[a-f0-9]{64}$/.test(proof))return 401;
  const actual=unhex(await digest(unhex(proof))),expected=unhex(cfg.verifier);
  // Both inputs are fixed-size SHA-256 digests.
  let diff=0;for(let i=0;i<32;i++) diff|=actual[i]^expected[i];
  return diff===0?200:401;
}
async function readVault(env) {
  const row=await env.DB.prepare('SELECT revision,ciphertext FROM vault WHERE id=1').first();
  if(!row)throw Error('Database migration missing');
  return {revision:row.revision,entries:row.ciphertext?normalizeVault(await open(await aesKey(unhex(env.VAULT_KEY)),row.ciphertext,'cf2fa-vault-v1:'+row.revision)):[]};
}
export default {
 async fetch(req,env) {
  const url=new URL(req.url),p=url.pathname,m=req.method;
  if(p!=='/api'&&!p.startsWith('/api/'))return env.ASSETS.fetch(req);
  try {
   if(!['GET','HEAD'].includes(m)&&req.headers.get('Origin')!==url.origin)return error('请求来源无效',403);
   if(req.headers.get('Sec-Fetch-Site')==='cross-site')return error('禁止跨站访问',403);
   const cfg=config(env);
   if(p==='/api/auth'&&m==='GET')return json({salt:cfg.salt,iterations:600000});
   if(p==='/api/login'&&m==='POST'){
    const {proof}=await body(req);
    const status=await verify(req,env,cfg,proof);
    if(status!==200)return error(status===429?'尝试过多，请稍后再试':'密码错误',status);
    const token=rand(32),id=crypto.randomUUID(),now=Date.now(),expires=now+YEAR;
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE expires_at<=? OR auth_epoch<>?').bind(now,await epoch(cfg)),
      env.DB.prepare('INSERT INTO sessions(id,token_hash,auth_epoch,created_at,expires_at,device) VALUES(?,?,?,?,?,?)').bind(id,await digest(token),await epoch(cfg),now,expires,(req.headers.get('User-Agent')||'Unknown').slice(0,250))
    ]);
    return json({ok:true},200,{'Set-Cookie':cookie(token,YEAR/1000)});
   }
   const s=await session(req,env,cfg);
   if(!s)return error('请登录',401);
   if(p==='/api/vault'&&m==='GET')return json({...await readVault(env),expires:s.expires_at,sessionId:s.id,serverTime:Date.now()});
   if(p==='/api/vault'&&m==='PUT'){
    const data=await body(req);
    if(!Number.isSafeInteger(data.revision)||data.revision<0)return error('版本错误',400);
    let entries;try{entries=normalizeVault(data.entries);}catch(e){return error(e.message,400);}
    const next=data.revision+1;
    const ciphertext=await seal(await aesKey(unhex(env.VAULT_KEY)),entries,'cf2fa-vault-v1:'+next);
    // Do not permit a missing/wrong master key to overwrite an existing vault.
    const current=await readVault(env);
    if(current.revision!==data.revision)return error('其他设备已修改，请同步后重试',409);
    const result=await env.DB.prepare('UPDATE vault SET revision=?,ciphertext=?,updated_at=? WHERE id=1 AND revision=?').bind(next,ciphertext,Date.now(),data.revision).run();
    if(result.meta.changes!==1)return error('其他设备已修改，请同步后重试',409);
    return json({revision:next,expires:s.expires_at,sessionId:s.id,serverTime:Date.now()});
   }
   if(p==='/api/export-authorize'&&m==='POST'){
    const {proof}=await body(req),status=await verify(req,env,cfg,proof);
    return status===200?json({ok:true}):error(status===429?'尝试过多，请稍后再试':'密码错误',status);
   }
   if(p==='/api/sessions'&&m==='GET'){
    const rows=await env.DB.prepare('SELECT id,created_at,expires_at,device FROM sessions WHERE auth_epoch=? AND expires_at>? ORDER BY created_at DESC').bind(await epoch(cfg),Date.now()).all();
    return json({current:s.id,sessions:rows.results});
   }
   if(p==='/api/sessions'&&m==='DELETE'){
    const {id}=await body(req);
    if(typeof id!=='string')return error('会话错误',400);
    await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(id).run();
    return json({ok:true},200,id===s.id?{'Set-Cookie':cookie('',0)}:{});
   }
   if(p==='/api/logout'&&m==='POST'){
    await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(s.id).run();
    return json({ok:true},200,{'Set-Cookie':cookie('',0)});
   }
   return error('Not found',404);
  }catch(e){
   if(e instanceof Response)return error('无效请求',e.status);
   // Never log request bodies, proof, secrets or plaintext records.
   return error('服务暂时不可用，请检查部署配置或加密密钥',503);
  }
 }
};
