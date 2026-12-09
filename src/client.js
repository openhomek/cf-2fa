import { DAY, enc, unhex, rand, aesKey, seal, open, passwordProof, normalizeEntry, normalizeVault, parseUri, toUri, otpKey, totp } from './core.js';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { icon, setButtonIcon, installPressFeedback, reducedMotion, reveal, forgetReveal, fadeIn, copyIcon, copied, showDialog, closeDialog, installDialogDismiss } from './ui.js';
import { enhanceSelects, syncSelects, closeSelects } from './select.js';
const $=id=>document.getElementById(id);
const OFFLINE=30*DAY;
let entries=[],revision=0,online=false,authorized=false,editing=null,hidden=false,expires=0,sessionId='',generation=0,busy=false,refreshing=false,offlineUntil=0,currentView='loading',manualSync=false;
let dbPromise, timer, messageTarget;
const nodes=new Map(),revealedIds=new Set();
let editingSignature=null;
const inlineError=(id,message='')=>{const node=$(id);node.textContent=message;node.hidden=!message;};
const pending=(button,on)=>{button.setAttribute('aria-busy',String(on));button.disabled=on;};
function notify(s){
 if(messageTarget)messageTarget.textContent='';
 clearTimeout(timer);
 const d=[...document.querySelectorAll('dialog[open]')].reverse().find(x=>!x.classList.contains('is-closing'));
 let target=$('message');
 if(d){target=d.querySelector('.dialog-message');if(!target){target=el('p','','dialog-message');target.setAttribute('role','status');d.append(target);}}
 messageTarget=target;target.textContent=String(s);
 if(!reducedMotion()&&target.animate)target.animate([{opacity:0},{opacity:1}],{duration:150});
 timer=setTimeout(()=>{target.textContent='';},3500);
}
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
function view(name){
 if(currentView===name)return;
 currentView=name;
 for(const x of ['loading','login','vault'])$(x).hidden=x!==name;
 if(name==='login')fadeIn($('login'));
 if(name==='vault')fadeIn($('vault').querySelector('.hero'));
}
function clearCards(){for(const n of nodes.values()){forgetReveal(n.card);n.motion?.cancel();}nodes.clear();revealedIds.clear();$('cards').replaceChildren();}
function lock(broadcast=true){
 generation++;authorized=false;online=false;offlineUntil=0;entries=[];clearCards();
 closeSelects();
 for(const d of document.querySelectorAll('dialog[open]'))closeDialog(d,true);
 $('entryForm').reset();$('uri').value='';$('batch').value='';$('passwordRequest').reset();$('loginForm').reset();$('password').type='password';inlineError('loginError');inlineError('entryError');$('password').removeAttribute('aria-invalid');setButtonIcon($('passwordToggle'),'eye','显示密码');$('qr').width=0;$('qr').height=0;
 $('status').textContent='未登录';$('status').dataset.state='locked';view('login');if(broadcast)channel?.postMessage('logout');
}
function status(){
 if(!authorized)return;
 const state=manualSync?'syncing':online?'online':'offline',label=manualSync?'正在同步':online?'已同步':'离线 · 本地数据';
 if($('status').textContent!==label)$('status').textContent=label;$('status').dataset.state=state;
 $('count').textContent=entries.length+' 个账户';
 $('offlineHint').hidden=online;
 $('sync').setAttribute('aria-busy',String(manualSync));
 for(const id of ['add','emptyAdd','batchAdd','import','export','saveEntry'])$(id).disabled=!online||busy;
 $('sync').disabled=manualSync||busy;
 for(const n of document.querySelectorAll('[data-write]'))n.disabled=!online||busy;
}
async function apply(data,isOnline){
 const needsRender=!authorized||revision!==data.revision||sessionId!==data.sessionId;
 if(needsRender)entries=normalizeVault(data.entries);
 revision=data.revision;expires=data.expires;sessionId=data.sessionId;online=isOnline;authorized=true;
 offlineUntil=isOnline?Math.min(Date.now()+OFFLINE,expires):data.offlineUntil;
 view('vault');if(needsRender)render();else status();
 if(isOnline&&Math.abs(data.serverTime-Date.now())>10000)notify('设备时间可能不准确，请校准系统时间。');
}
async function refresh(feedback=false){
 if(refreshing||busy)return;refreshing=true;manualSync=feedback===true;status();const g=generation;
 try{
  if(await get('logoutPending')){try{await api('logout','POST');}catch(e){if(e.status!==401){lock(false);return;}}await clear();lock(false);return;}
  const data=await api('vault');if(g!==generation||busy)return;await cacheVault(data).catch(()=>notify('无法保存离线缓存'));if(g===generation&&!busy){await apply(data,true);if(manualSync)notify('已同步最新数据');}
 }catch(e){
  if(g!==generation)return;
  if(e.status===401||e.status===403){await clear().catch(()=>{});lock();return;}
  if(e.offline||e.status===503){const local=await localVault().catch(()=>null);if(g!==generation)return;if(local){await apply(local,false);return;}}
  lock(false);notify(e.message);
 }finally{refreshing=false;manualSync=false;status();}
}
async function proof(password){const cfg=await api('auth');return passwordProof(password,cfg.salt);}
$('password').addEventListener('input',()=>{inlineError('loginError');$('password').removeAttribute('aria-invalid');});
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault();const button=$('loginSubmit');if(button.disabled)return;pending(button,true);inlineError('loginError');
 try{const p=$('password').value;$('password').value='';$('password').type='password';setButtonIcon($('passwordToggle'),'eye','显示密码');await api('login','POST',{proof:await proof(p)});await clear();await refresh();}
 catch(err){inlineError('loginError',err.message);$('password').setAttribute('aria-invalid','true');$('password').focus();}
 finally{pending(button,false);}
});
async function write(next){
 if(!online||busy)throw Error('当前无法修改，请先联网同步');
 if(refreshing)throw Error('正在同步，请稍后重试');
 busy=true;status();const g=generation;
 try{const data=await api('vault','PUT',{revision,entries:normalizeVault(next)});if(g!==generation)return;const snapshot={...data,entries:next};await cacheVault(snapshot).catch(()=>notify('离线缓存更新失败'));if(g!==generation)return;await apply(snapshot,true);channel?.postMessage('changed');}
 catch(e){if(e.status===409){notify('其他设备已修改，请重新操作');}throw e;}
 finally{busy=false;status();}
}
async function safeWrite(next,{silent=false}={}){try{await write(next);if(!silent)notify('已保存');}catch(e){if(e.status===409||e.status===401||e.offline)await refresh();throw e;}}
async function copy(text,target){
 if(!authorized||!text)throw Error('验证码正在刷新，请稍后重试');
 await navigator.clipboard.writeText(text);
 if(target)copied(target);else notify('已复制');
}
function actionIcon(name,label,fn){
 const b=btn('',fn);b.className='icon-button quiet';setButtonIcon(b,name,label);return b;
}
function createCard(e){
 const card=el('article','','account'),head=el('div','','cardhead'),service=el('div','','service'),avatar=el('span',(e.issuer||e.account).slice(0,2).toUpperCase(),'avatar'),info=el('div');
 const name=el('strong',e.issuer||e.account),meta=el('small',[e.account,e.group].filter(Boolean).join(' · '));name.title=name.textContent;meta.title=meta.textContent;info.append(name,meta);service.append(avatar,info);head.append(service);card.setAttribute('aria-label','账户：'+(e.issuer||e.account));
 if(e.favorite){const favorite=el('span','','favorite-mark');favorite.title='已收藏';favorite.append(icon('star'));head.append(favorite);}
 const codeRow=el('div','','code-row'),code=el('button','··· ···','otp');
 code.type='button';code.dataset.digits=String(e.digits);code.setAttribute('translate','no');code.setAttribute('aria-label','复制当前验证码');code.title='点击复制验证码';code.dataset.stale='true';
 const time=el('div','','timer'),track=el('div','','timer-track'),progress=el('span','','timer-fill'),remaining=el('small','--s');
 track.setAttribute('aria-hidden','true');track.append(progress);time.append(track,remaining);
 const secretRow=el('div','','secret-row'),secret=el('code',hidden?'••••••••••••••••':e.secret);secret.setAttribute('translate','no');
 const n={e,signature:JSON.stringify(e),card,code,secret,progress,remaining,time,key:null,step:-1,second:-1,current:'',motion:null};
 const value=()=>n.step===Math.floor(Date.now()/1000/e.period)?n.current:'';
 const copyCode=copyIcon('复制当前验证码',()=>copy(value(),copyCode).catch(err=>notify(err.message)));
 code.addEventListener('click',()=>copy(value(),copyCode).catch(err=>notify(err.message)));
 codeRow.append(code,copyCode);
 const copySecret=copyIcon('复制原始密钥',()=>copy(e.secret,copySecret).catch(err=>notify(err.message)));
 secretRow.append(secret,copySecret);
 const actions=el('div','','card-actions'),edit=actionIcon('edit','编辑账户',()=>editEntry(e)),remove=actionIcon('trash','删除账户',async()=>{if(await confirmAction('删除账户','确定删除 '+(e.issuer||e.account)+'？请先确认你仍有该服务的恢复方式。','删除',true))await safeWrite(entries.filter(x=>x.id!==e.id));});
 edit.dataset.write='';remove.dataset.write='';remove.classList.add('danger');
 const uriCopy=copyIcon('复制 otpauth URI',()=>copy(toUri(e),uriCopy).catch(err=>notify(err.message)),'link');
 actions.append(edit,actionIcon('qr','查看迁移二维码',async()=>{const g=generation;await QRCode.toCanvas($('qr'),toUri(e),{width:256,margin:2});if(authorized&&g===generation)showDialog($('qrDialog'));else{$('qr').width=0;$('qr').height=0;}}),uriCopy,remove);
 card.append(head,el('span','当前验证码','field-caption code-label'),codeRow,time,el('span','原始密钥','field-caption'),secretRow,actions);
 return n;
}
let groupSignature='';
function render(){
 if(!authorized)return;
 const group=$('group').value,groups=[...new Set(entries.map(e=>e.group).filter(Boolean))].sort();
 const signature=JSON.stringify(groups);
 if(signature!==groupSignature){$('group').replaceChildren(new Option('全部分组',''),...groups.map(g=>new Option(g,g)));$('group').value=groups.includes(group)?group:'';groupSignature=signature;}
 syncSelects($('vault'));
 const q=$('search').value.trim().toLowerCase(),selected=$('group').value;
 const list=entries.filter(e=>(!selected||e.group===selected)&&[e.issuer,e.account,e.group].join(' ').toLowerCase().includes(q)).sort((a,b)=>Number(b.favorite)-Number(a.favorite)||a.issuer.localeCompare(b.issuer));
 const ids=new Set(list.map(e=>e.id)),container=$('cards');
 for(const [id,n] of nodes)if(!ids.has(id)){forgetReveal(n.card);n.motion?.cancel();n.card.remove();nodes.delete(id);}
 let cursor=container.firstElementChild;
 for(const e of list){
  let n=nodes.get(e.id);
  if(n&&n.signature!==JSON.stringify(e)){if(cursor===n.card)cursor=n.card.nextElementSibling;forgetReveal(n.card);n.motion?.cancel();n.card.remove();nodes.delete(e.id);n=null;}
  const fresh=!n;
  if(fresh){n=createCard(e);nodes.set(e.id,n);}
  const text=hidden?'••••••••••••••••':e.secret;if(n.secret.textContent!==text)n.secret.textContent=text;
  if(n.card!==cursor)container.insertBefore(n.card,cursor);
  cursor=n.card.nextElementSibling;if(fresh&&!revealedIds.has(e.id)){revealedIds.add(e.id);reveal(n.card);}
 }
 const isEmpty=list.length===0,filtered=isEmpty&&entries.length>0;
 $('empty').hidden=!isEmpty;$('emptyTitle').textContent=filtered?'没有匹配的账户':'没有账户';
 $('emptyText').textContent=filtered?'试试其他关键词或清除筛选。':'添加一个 TOTP 密钥，开始使用你的私人验证器。';
 $('emptyAdd').hidden=filtered;$('clearFilters').hidden=!filtered;
 status();tick();
}
let ticking=false;
async function tick(){
 if(ticking||!authorized)return;
 if(Date.now()>=expires||(!online&&Date.now()>=offlineUntil)){await clear().catch(()=>{});lock();return;}
 ticking=true;
 try{
  const now=Date.now(),second=Math.floor(now/1000);
  await Promise.all([...nodes.values()].map(async n=>{
   const step=Math.floor(second/n.e.period),periodMs=n.e.period*1000,msLeft=periodMs-now%periodMs,left=Math.ceil(msLeft/1000);
   if(n.second!==second){n.second=second;n.remaining.textContent=left+'s';n.time.dataset.low=String(left<=5);}
   if(step!==n.step){
    n.step=step;n.current='';n.code.dataset.stale='true';n.motion?.cancel();
    if(!reducedMotion()&&n.progress.animate)n.motion=n.progress.animate([{transform:'scaleX('+msLeft/periodMs+')'},{transform:'scaleX(0)'}],{duration:msLeft,easing:'linear',fill:'forwards'});
    const value=await totp(n.e,now,n.key||(n.key=await otpKey(n.e)));
    if(!authorized||nodes.get(n.e.id)!==n)return;
    n.current=value;n.code.dataset.stale='false';n.code.textContent=value.slice(0,value.length/2)+' '+value.slice(value.length/2);
    if(!reducedMotion()&&n.code.animate)n.code.animate([{opacity:.55},{opacity:1}],{duration:140,easing:'ease-out'});
   }
   if(reducedMotion()||!n.motion)n.progress.style.transform='scaleX('+msLeft/periodMs+')';
  }));
 }catch{notify('验证码计算失败');}finally{ticking=false;}
}
setInterval(tick,250);

function fill(e){const f=$('entryForm');for(const k of ['issuer','account','secret','group','algorithm','digits','period','notes'])f.elements[k].value=e[k]??'';f.elements.favorite.checked=!!e.favorite;syncSelects($('editor'));}
function editEntry(e=null){if(!online||busy)return;editing=e?.id||null;editingSignature=e?JSON.stringify(e):null;$('entryForm').reset();$('uri').value='';inlineError('entryError');for(const d of $('editor').querySelectorAll('details'))d.open=false;$('editorTitle').textContent=e?'编辑账户':'添加账户';if(e){fill(e);$('editor').querySelector('.advanced').open=e.algorithm!=='SHA1'||e.digits!==6||e.period!==30;}syncSelects($('editor'));showDialog($('editor'));}
$('add').onclick=()=>editEntry();
$('entryForm').addEventListener('input',()=>inlineError('entryError'));
$('entryForm').onsubmit=async e=>{
 e.preventDefault();const button=$('saveEntry');if(button.disabled||busy)return;const f=new FormData(e.target);pending(button,true);inlineError('entryError');
 try{
  if(editing&&JSON.stringify(entries.find(x=>x.id===editing))!==editingSignature)throw Error('此账户已在另一设备修改或删除。请关闭窗口并重新编辑。');
  const data=normalizeEntry({...Object.fromEntries(f),id:editing||undefined,favorite:f.has('favorite')});
  const next=editing?entries.map(x=>x.id===editing?data:x):[...entries,data];await safeWrite(next,{silent:true});
  closeSelects($('editor'));await closeDialog($('editor'));e.target.reset();$('uri').value='';notify('已保存');
 }catch(err){inlineError('entryError',err.message);}finally{pending(button,false);status();}
};
$('parse').onclick=()=>{try{fill(parseUri($('uri').value.trim()));}catch(e){notify(e.message);}};
async function scan(file){if(!file||file.size>12e6)throw Error('图片过大或无效');const image=await createImageBitmap(file);try{const ratio=Math.min(1,1600/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,canvas.width,canvas.height);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),result=jsQR(pixels.data,pixels.width,pixels.height);if(!result)throw Error('未识别到二维码');fill(parseUri(result.data));notify('已识别二维码');}finally{image.close();}}
$('image').onchange=()=>scan($('image').files[0]).catch(e=>notify(e.message));
document.addEventListener('paste',e=>{if(!$('editor').open)return;const file=[...e.clipboardData.items].find(i=>i.type.startsWith('image/'))?.getAsFile();if(file){e.preventDefault();scan(file).catch(err=>notify(err.message));}});
$('search').oninput=render;$('group').onchange=render;
$('hide').onclick=()=>{hidden=!hidden;setButtonIcon($('hide'),hidden?'eye':'eyeOff',hidden?'显示密钥':'隐藏密钥',true);$('hide').setAttribute('aria-pressed',String(hidden));render();};
$('sync').onclick=()=>refresh(true);
$('emptyAdd').onclick=()=>editEntry();$('clearFilters').onclick=()=>{$('search').value='';$('group').value='';render();};
const mayDismiss=d=>d.id!=='editor'||(!busy&&$('saveEntry').getAttribute('aria-busy')!=='true');
function dismissDialog(d){if(mayDismiss(d)){closeSelects(d);return closeDialog(d);}}
for(const b of document.querySelectorAll('[data-close]')){setButtonIcon(b,'close','关闭');b.classList.add('icon-button','quiet');b.onclick=()=>dismissDialog(b.closest('dialog'));}
for(const b of document.querySelectorAll('[data-cancel]'))b.onclick=()=>dismissDialog(b.closest('dialog'));
for(const d of document.querySelectorAll('dialog')){
 installDialogDismiss(d,()=>mayDismiss(d));
 d.addEventListener('close',()=>closeSelects(d));
 if(d.id!=='passwordDialog'&&d.id!=='confirmDialog')d.addEventListener('cancel',e=>{e.preventDefault();dismissDialog(d);});
}
$('editor').addEventListener('close',()=>{$('entryForm').reset();$('uri').value='';inlineError('entryError');});
$('qrDialog').addEventListener('close',()=>{$('qr').width=0;$('qr').height=0;});
function confirmAction(title,message,label='确认',danger=false){
 return new Promise(resolve=>{
  const d=$('confirmDialog'),yes=$('confirmAccept'),no=$('confirmCancel'),g=generation;let done=false;
  $('confirmTitle').textContent=title;$('confirmText').textContent=message;yes.textContent=label;yes.classList.toggle('destructive',danger);
  const clean=()=>{yes.onclick=null;no.onclick=null;d.oncancel=null;d.onclose=null;};
  const finish=async value=>{if(done)return;done=true;clean();await closeDialog(d);resolve(value&&authorized&&g===generation);};
  yes.onclick=()=>finish(true);no.onclick=()=>finish(false);d.oncancel=e=>{e.preventDefault();finish(false);};d.onclose=()=>{if(!done){done=true;clean();resolve(false);}};
  showDialog(d);
 });
}
function requestPassword(title){
 return new Promise((resolve,reject)=>{
  const d=$('passwordDialog'),f=$('passwordRequest');$('requestTitle').textContent=title;$('requestPassword').value='';
  let done=false;
  const cleanup=()=>{f.onsubmit=null;d.oncancel=null;d.onclose=null;$('cancelPassword').onclick=null;$('requestPassword').value='';};
  const finish=async(ok)=>{if(done)return;done=true;const v=$('requestPassword').value;cleanup();await closeDialog(d);if(ok)resolve(v);else reject(Error('已取消'));};
  f.onsubmit=e=>{e.preventDefault();finish(true);};d.oncancel=e=>{e.preventDefault();finish(false);};d.onclose=()=>{if(!done){done=true;cleanup();reject(Error('已取消'));}};
  $('cancelPassword').onclick=()=>finish(false);showDialog(d);
 });
}
async function backupKey(password,salt){return aesKey(unhex(await passwordProof(password,salt)));}
$('export').onclick=async()=>{try{const password=await requestPassword('验证登录密码');await api('export-authorize','POST',{proof:await proof(password)});const pass=await requestPassword('设置独立备份密码（至少16字符）');if(pass.length<16)throw Error('备份密码至少16字符');if(pass!==await requestPassword('再次输入备份密码'))throw Error('两次密码不一致');const salt=rand(16),ciphertext=await seal(await backupKey(pass,salt),entries,'cf2fa-backup-v1');const url=URL.createObjectURL(new Blob([JSON.stringify({format:'cf2fa-backup-v1',salt,ciphertext})],{type:'application/json'}));const a=el('a');a.href=url;a.download='vault-'+new Date().toISOString().slice(0,10)+'.backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){notify(e.message);}};
$('import').onchange=async()=>{try{const file=$('import').files[0];if(!file||file.size>2e6)throw Error('无效备份');const data=JSON.parse(await file.text());if(data.format!=='cf2fa-backup-v1'||!/^[a-f0-9]{32}$/.test(data.salt))throw Error('备份格式错误');const pass=await requestPassword('输入备份密码');const imported=normalizeVault(await open(await backupKey(pass,data.salt),data.ciphertext,'cf2fa-backup-v1'));if(await confirmAction('合并备份','将合并 '+imported.length+' 个账户。同 ID 的现有账户保持不变。','合并')){const latest=new Map(entries.map(e=>[e.id,e]));for(const e of imported)if(!latest.has(e.id))latest.set(e.id,e);await safeWrite([...latest.values()]);}}catch(e){notify(e.message);}finally{$('import').value='';}};
$('batchAdd').onclick=async()=>{try{const list=$('batch').value.trim().split(/\r?\n/).filter(Boolean).map(parseUri);if(!list.length)throw Error('没有可导入条目');await safeWrite([...entries,...list]);$('batch').value='';}catch(e){notify(e.message);}};
async function devices(){const n=$('devices');n.replaceChildren();if(!online){n.append(el('p','离线时无法管理设备','muted'));return;}try{const data=await api('sessions');for(const s of data.sessions){const item=el('div','','device');item.append(el('small',s.device),el('p',new Date(s.expires_at).toLocaleDateString()+' 到期'+(s.id===data.current?' · 当前设备':'')));if(s.id!==data.current)item.append(btn('注销设备',async()=>{await api('sessions','DELETE',{id:s.id});await devices();}));n.append(item);}}catch(e){n.append(el('p',e.message));}}
$('settings').onclick=()=>{showDialog($('preferences'));devices();};
$('logout').onclick=async()=>{generation++;try{await clear();await put('logoutPending',true);}catch{}lock();try{await api('logout','POST');await clear();}catch(e){if(e.status===401)await clear();else notify('已清除本地数据；联网后将注销服务端会话');}};
let dark=document.documentElement.dataset.theme||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
function theme(){document.documentElement.dataset.theme=dark;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark==='dark'?'#101916':'#f5f6f3');setButtonIcon($('theme'),dark==='dark'?'sun':'moon',dark==='dark'?'切换浅色主题':'切换深色主题');}
theme();$('theme').onclick=()=>{dark=dark==='dark'?'light':'dark';theme();try{localStorage.setItem('cf2fa-theme',dark);}catch{}};
setButtonIcon($('add'),'plus','添加账户',true);setButtonIcon($('emptyAdd'),'plus','添加第一个账户',true);
setButtonIcon($('hide'),'eyeOff','隐藏密钥',true);$('hide').setAttribute('aria-pressed','false');
setButtonIcon($('sync'),'refresh','同步数据',true);setButtonIcon($('settings'),'settings','设置',true);
$('searchField').prepend(icon('search'));$('emptyIcon').append(icon('shield'));$('loginSecurity').prepend(icon('shield'));
setButtonIcon($('passwordToggle'),'eye','显示密码');
$('passwordToggle').onclick=()=>{const show=$('password').type==='password';$('password').type=show?'text':'password';setButtonIcon($('passwordToggle'),show?'eyeOff':'eye',show?'隐藏密码':'显示密码');};
enhanceSelects();installPressFeedback();
window.addEventListener('online',refresh);window.addEventListener('offline',refresh);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});setInterval(()=>{if(authorized&&document.visibilityState==='visible')refresh();},60000);
navigator.serviceWorker?.register('/sw.js',{updateViaCache:'none'}).then(r=>r.update().catch(()=>{})).catch(()=>notify('离线网页缓存不可用'));
refresh();
