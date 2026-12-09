import { DAY, enc, unhex, rand, aesKey, seal, open, passwordProof, normalizeEntry, normalizeVault, parseUri, toUri, otpKey, totp } from './core.js';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
const $=id=>document.getElementById(id);
const OFFLINE=30*DAY;
let entries=[],revision=0,online=false,authorized=false,editing=null,hidden=false,expires=0,sessionId='',generation=0,busy=false,refreshing=false;
let dbPromise, timer, logoutPending=false;
const nodes=new Map();
function notify(s){$('message').textContent=s;clearTimeout(timer);timer=setTimeout(()=>$('message').textContent='',3500);}
function el(tag,text='',cls=''){const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;}
function btn(text,fn){const n=el('button',text);n.type='button';n.addEventListener('click',()=>Promise.resolve().then(fn).catch(e=>notify(e.message)));return n;}
function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open('cf2fa-private-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('local');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function store(mode,fn){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('local',mode),r=fn(t.objectStore('local'));t.oncomplete=()=>resolve(r?.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
const get=k=>store('readonly',s=>s.get(k));
const put=(k,v)=>store('readwrite',s=>s.put(v,k));
const clear=()=>store('readwrite',s=>s.clear());
async function api(path,method='GET',body){
 let response;try{response=await fetch('/api/'+path,{method,credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});}catch{const e=Error('无法连接云端');e.offline=true;throw e;}
 const data=await response.json().catch(()=>({}));
 if(!response.ok){const e=Error(data.error||'请求失败');e.status=response.status;throw e;}
 return data;
}
async function cacheVault(data){
 let key=await get('key');if(!key){key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await put('key',key);}
 const cached={entries:data.entries,revision:data.revision,expires:data.expires,sessionId:data.sessionId,offlineUntil:Math.min(Date.now()+OFFLINE,data.expires)};
 await put('vault',await seal(key,cached,'cf2fa-local-v1'));
 try{await navigator.storage?.persist?.();}catch{}
}
async function localVault(){const key=await get('key'),blob=await get('vault');if(!key||!blob)return null;const data=await open(key,blob,'cf2fa-local-v1');if(Date.now()>=Math.min(data.expires,data.offlineUntil))return null;return data;}
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('cf2fa'):null;
channel?.addEventListener('message',event=>{if(event.data==='logout')lock(false);else if(event.data==='changed'&&online)refresh();});
function view(name){for(const x of ['loading','login','vault'])$(x).hidden=x!==name;}
function lock(broadcast=true){generation++;authorized=false;online=false;entries=[];nodes.clear();$('cards').replaceChildren();for(const d of document.querySelectorAll('dialog[open]'))d.close();$('entryForm').reset();$('uri').value='';$('batch').value='';$('status').textContent='未登录';view('login');if(broadcast)channel?.postMessage('logout');}
function status(){ $('status').textContent=online?'已连接云端':'离线 · 本地数据';for(const id of ['add','batchAdd','import','export'])$(id).disabled=!online||busy;for(const n of document.querySelectorAll('[data-write]'))n.disabled=!online||busy;}
async function apply(data,isOnline){entries=normalizeVault(data.entries);revision=data.revision;expires=data.expires;sessionId=data.sessionId;online=isOnline;authorized=true;view('vault');render();if(isOnline&&Math.abs(data.serverTime-Date.now())>10000)notify('设备时间可能不准确，请校准系统时间。');}
async function refresh(){
 if(refreshing||busy)return;refreshing=true;const g=generation;
 try{
  if(await get('logoutPending')){try{await api('logout','POST');}catch(e){if(e.status!==401){lock(false);return;}}await clear();lock(false);return;}
  const data=await api('vault');if(g!==generation)return;await cacheVault(data).catch(()=>notify('无法保存离线缓存'));if(g===generation)await apply(data,true);
 }catch(e){
  if(g!==generation)return;
  if(e.status===401||e.status===403){await clear().catch(()=>{});lock();return;}
  if(e.offline||e.status===503){const local=await localVault().catch(()=>null);if(g!==generation)return;if(local){await apply(local,false);return;}}
  lock(false);notify(e.message);
 }finally{refreshing=false;}
}
async function proof(password){const cfg=await api('auth');return passwordProof(password,cfg.salt);}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const p=$('password').value;$('password').value='';await api('login','POST',{proof:await proof(p)});await clear();await refresh();}catch(err){notify(err.message);}finally{button.disabled=false;}});
async function write(next){
 if(!online||busy)throw Error('当前无法修改，请先联网同步');
 busy=true;status();const g=generation;
 try{const data=await api('vault','PUT',{revision,entries:normalizeVault(next)});if(g!==generation)return;const snapshot={...data,entries:next};await cacheVault(snapshot).catch(()=>notify('离线缓存更新失败'));if(g!==generation)return;await apply(snapshot,true);channel?.postMessage('changed');notify('已保存');}
 catch(e){if(e.status===409){notify('其他设备已修改，请重新操作');}throw e;}
 finally{busy=false;status();}
}
async function safeWrite(next){try{await write(next);}catch(e){notify(e.message);if(e.status===409||e.status===401||e.offline)await refresh();throw e;}}
async function copy(text){await navigator.clipboard.writeText(text);notify('已复制');}
function render(){
 const group=$('group').value,groups=[...new Set(entries.map(e=>e.group).filter(Boolean))].sort();
 $('group').replaceChildren(new Option('全部分组',''),...groups.map(g=>new Option(g,g)));$('group').value=groups.includes(group)?group:'';
 const q=$('search').value.toLowerCase();
 const list=entries.filter(e=>(!$('group').value||e.group===$('group').value)&&[e.issuer,e.account,e.group].join(' ').toLowerCase().includes(q)).sort((a,b)=>Number(b.favorite)-Number(a.favorite)||a.issuer.localeCompare(b.issuer));
 $('count').textContent=entries.length+' 个账户 · '+(online?'云端同步':'离线只读');
 $('empty').hidden=list.length>0;$('cards').replaceChildren();nodes.clear();
 for(const e of list){
  const card=el('article','','account'),head=el('div','','cardhead'),service=el('div','','service'),avatar=el('span',(e.issuer||e.account).slice(0,2).toUpperCase(),'avatar'),info=el('div');
  info.append(el('strong',e.issuer||e.account),el('small',e.account+(e.group?' · '+e.group:'')));service.append(avatar,info);head.append(service,el('small',e.favorite?'★':''));
  const codeRow=el('div','','code-row'),code=el('button','··· ···','otp');code.type='button';let current='';code.addEventListener('click',()=>{if(current)copy(current).catch(err=>notify(err.message));});codeRow.append(code,btn('复制',()=>current&&copy(current)));
  const secretRow=el('div','','secret-row'),secret=el('code',hidden?'••••••••••••••••':e.secret);secretRow.append(secret,btn('复制',()=>copy(e.secret)));
  const time=el('div','','timer'),progress=document.createElement('progress'),remaining=el('small');progress.max=e.period;time.append(progress,remaining);
  const actions=el('div','','card-actions'),edit=btn('编辑',()=>editEntry(e)),remove=btn('删除',async()=>{if(confirm('确定删除此账户？'))await safeWrite(entries.filter(x=>x.id!==e.id));});
  edit.dataset.write='';remove.dataset.write='';actions.append(edit,btn('二维码',async()=>{await QRCode.toCanvas($('qr'),toUri(e),{width:256,margin:2});$('qrDialog').showModal();}),btn('复制 URI',()=>copy(toUri(e))),remove);
  card.append(head,codeRow,el('small','原始密钥 / SECRET KEY'),secretRow,time,actions);$('cards').append(card);
  nodes.set(e.id,{e,code,progress,remaining,key:otpKey(e),step:-1,setCurrent:v=>current=v});
 }
 status();tick();
}
let ticking=false;
async function tick(){
 if(ticking||!authorized)return;
 if(Date.now()>=expires){await clear().catch(()=>{});lock();return;}
 ticking=true;
 try{const now=Date.now();await Promise.all([...nodes.values()].map(async n=>{const sec=Math.floor(now/1000),step=Math.floor(sec/n.e.period),left=n.e.period-sec%n.e.period;n.progress.value=left;n.remaining.textContent=left+'s';if(step!==n.step){const value=await totp(n.e,now,await n.key);n.step=step;n.setCurrent(value);n.code.textContent=value.slice(0,value.length/2)+' '+value.slice(value.length/2);}}));}catch{notify('验证码计算失败');}finally{ticking=false;}
}
setInterval(tick,250);
function fill(e){const f=$('entryForm');for(const k of ['issuer','account','secret','group','algorithm','digits','period','notes'])f.elements[k].value=e[k]??'';f.elements.favorite.checked=!!e.favorite;}
function editEntry(e=null){if(!online)return;editing=e?.id||null;$('entryForm').reset();$('uri').value='';$('editorTitle').textContent=e?'编辑账户':'添加账户';if(e)fill(e);$('editor').showModal();}
$('add').onclick=()=>editEntry();
$('entryForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{const data=normalizeEntry({...Object.fromEntries(f),id:editing||undefined,favorite:f.has('favorite')});const next=editing?entries.map(x=>x.id===editing?data:x):[...entries,data];await safeWrite(next);$('editor').close();e.target.reset();$('uri').value='';}catch(err){notify(err.message);}};
$('parse').onclick=()=>{try{fill(parseUri($('uri').value.trim()));}catch(e){notify(e.message);}};
async function scan(file){if(!file||file.size>12e6)throw Error('图片过大或无效');const image=await createImageBitmap(file);try{const ratio=Math.min(1,1600/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,canvas.width,canvas.height);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),result=jsQR(pixels.data,pixels.width,pixels.height);if(!result)throw Error('未识别到二维码');fill(parseUri(result.data));notify('已识别二维码');}finally{image.close();}}
$('image').onchange=()=>scan($('image').files[0]).catch(e=>notify(e.message));
document.addEventListener('paste',e=>{if(!$('editor').open)return;const file=[...e.clipboardData.items].find(i=>i.type.startsWith('image/'))?.getAsFile();if(file){e.preventDefault();scan(file).catch(err=>notify(err.message));}});
$('search').oninput=render;$('group').onchange=render;$('hide').onclick=()=>{hidden=!hidden;$('hide').textContent=hidden?'显示密钥':'隐藏密钥';render();};$('sync').onclick=refresh;
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
function requestPassword(title){return new Promise((resolve,reject)=>{const d=$('passwordDialog'),f=$('passwordRequest');$('requestTitle').textContent=title;$('requestPassword').value='';const cancel=()=>{cleanup();reject(Error('已取消'));};const cleanup=()=>{f.onsubmit=null;d.oncancel=null;d.onclose=null;$('cancelPassword').onclick=null;$('requestPassword').value='';d.close();};f.onsubmit=e=>{e.preventDefault();const v=$('requestPassword').value;cleanup();resolve(v);};d.oncancel=e=>{e.preventDefault();cancel();};d.onclose=cancel;$('cancelPassword').onclick=cancel;d.showModal();});}
async function backupKey(password,salt){return aesKey(unhex(await passwordProof(password,salt)));}
$('export').onclick=async()=>{try{const password=await requestPassword('验证登录密码');await api('export-authorize','POST',{proof:await proof(password)});const pass=await requestPassword('设置独立备份密码（至少16字符）');if(pass.length<16)throw Error('备份密码至少16字符');if(pass!==await requestPassword('再次输入备份密码'))throw Error('两次密码不一致');const salt=rand(16),ciphertext=await seal(await backupKey(pass,salt),entries,'cf2fa-backup-v1');const url=URL.createObjectURL(new Blob([JSON.stringify({format:'cf2fa-backup-v1',salt,ciphertext})],{type:'application/json'}));const a=el('a');a.href=url;a.download='vault-'+new Date().toISOString().slice(0,10)+'.backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){notify(e.message);}};
$('import').onchange=async()=>{try{const file=$('import').files[0];if(!file||file.size>2e6)throw Error('无效备份');const data=JSON.parse(await file.text());if(data.format!=='cf2fa-backup-v1'||!/^[a-f0-9]{32}$/.test(data.salt))throw Error('备份格式错误');const pass=await requestPassword('输入备份密码');const imported=normalizeVault(await open(await backupKey(pass,data.salt),data.ciphertext,'cf2fa-backup-v1'));const merged=new Map(entries.map(e=>[e.id,e]));for(const e of imported)if(!merged.has(e.id))merged.set(e.id,e);if(confirm('合并 '+imported.length+' 个账户？同 ID 的现有账户保持不变。'))await safeWrite([...merged.values()]);}catch(e){notify(e.message);}finally{$('import').value='';}};
$('batchAdd').onclick=async()=>{try{const list=$('batch').value.trim().split(/\r?\n/).filter(Boolean).map(parseUri);if(!list.length)throw Error('没有可导入条目');await safeWrite([...entries,...list]);$('batch').value='';}catch(e){notify(e.message);}};
async function devices(){const n=$('devices');n.replaceChildren();if(!online){n.append(el('p','离线时无法管理设备','muted'));return;}try{const data=await api('sessions');for(const s of data.sessions){const item=el('div','','device');item.append(el('small',s.device),el('p',new Date(s.expires_at).toLocaleDateString()+' 到期'+(s.id===data.current?' · 当前设备':'')));if(s.id!==data.current)item.append(btn('注销设备',async()=>{await api('sessions','DELETE',{id:s.id});await devices();}));n.append(item);}}catch(e){n.append(el('p',e.message));}}
$('settings').onclick=()=>{$('preferences').showModal();devices();};
$('logout').onclick=async()=>{generation++;try{await clear();await put('logoutPending',true);}catch{}lock();try{await api('logout','POST');await clear();}catch(e){if(e.status===401)await clear();else notify('已清除本地数据；联网后将注销服务端会话');}};
let dark=localStorage.getItem('cf2fa-theme')|| (matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
document.documentElement.dataset.theme=dark;$('theme').onclick=()=>{dark=dark==='dark'?'light':'dark';document.documentElement.dataset.theme=dark;localStorage.setItem('cf2fa-theme',dark);};
window.addEventListener('online',refresh);window.addEventListener('offline',refresh);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});setInterval(()=>{if(authorized&&document.visibilityState==='visible')refresh();},60000);
navigator.serviceWorker?.register('/sw.js').catch(()=>notify('离线网页缓存不可用'));
refresh();
