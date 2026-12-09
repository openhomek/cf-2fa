// Run after npm run build and installing playwright. Uses only synthetic accounts and mocked APIs.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile,mkdir } from 'node:fs/promises';
import { resolve,extname,sep } from 'node:path';
import assert from 'node:assert/strict';

const dist=resolve('dist'),shots=resolve('ui-review');
await mkdir(shots,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const csp="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";
const server=createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=resolve(dist,pathname==='/'?'index.html':'.'+decodeURIComponent(pathname));
  if(!file.startsWith(dist+sep)){res.writeHead(404);res.end();return;}
  const bytes=await readFile(file);
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Content-Security-Policy':csp,'Cache-Control':'no-store'});res.end(bytes);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({viewport:{width:1440,height:960},colorScheme:'light',reducedMotion:'no-preference',serviceWorkers:'block',permissions:['clipboard-read','clipboard-write']});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const seed='JBSWY3DPEHPK3PXP';
 let entries=[
 {id:'git',issuer:'GitHub',account:'dev@example.test',secret:seed,group:'开发',favorite:true},
 {id:'cf',issuer:'Cloudflare',account:'admin@example.test',secret:seed.repeat(4),group:'开发',digits:8},
 {id:'google',issuer:'Google',account:'private@example.test',secret:seed,group:'个人'},
 {id:'long',issuer:'Very long account name for responsive wrapping test '.repeat(3),account:'long-account@example.test',secret:seed.repeat(8),group:'测试'},
 {id:'microsoft',issuer:'Microsoft',account:'user@example.test',secret:seed,group:'个人'},
 {id:'other',issuer:'Example',account:'test@example.test',secret:seed,group:'测试'}
 ];
 let revision=1,authenticated=false,networkDown=false,failLogin=true,saveDelay=0;
 const snapshot=()=>({entries,revision,sessionId:'mock-session',expires:Date.now()+365*86400000,serverTime:Date.now()});
 await page.route('**/api/**',async route=>{
  if(networkDown){await route.abort();return;}
  const req=route.request(),path=new URL(req.url()).pathname;
  const send=(value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  if(path==='/api/auth')return send({salt:'0123456789abcdef0123456789abcdef',iterations:600000});
  if(path==='/api/login'){if(failLogin)return send({error:'密码错误'},401);authenticated=true;return send({ok:true});}
  if(!authenticated)return send({error:'请登录'},401);
  if(path==='/api/vault'&&req.method()==='PUT'){if(saveDelay)await new Promise(r=>setTimeout(r,saveDelay));const body=req.postDataJSON();if(body.revision!==revision)return send({error:'版本冲突'},409);entries=body.entries;revision++;return send(snapshot());}
  if(path==='/api/vault')return send(snapshot());
  if(path==='/api/sessions')return send({current:'mock-session',sessions:[{id:'mock-session',device:'Chromium synthetic session',expires_at:Date.now()+365*86400000}]});
  if(path==='/api/logout'){authenticated=false;return send({ok:true});}
  return send({error:'Not found'},404);
 });
 await page.goto(url);
 await page.locator('#login').waitFor({state:'visible'});
 await page.screenshot({path:resolve(shots,'login.png')});
 await page.locator('#password').fill('synthetic');
 await page.locator('#loginSubmit').click();
 await page.locator('#loginError').waitFor({state:'visible'});
 assert.match(await page.locator('#loginError').textContent(),/密码错误/);
 failLogin=false;await page.locator('#password').fill('synthetic');await page.locator('#loginSubmit').click();
 await page.locator('#vault').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelectorAll('#cards .account').length===6&&document.querySelector('.otp')?.dataset.stale==='false');
 // Rounded group menu and real native selection/form value.
 const group=page.locator('#group-trigger'),groupMenu=page.locator('#group-menu');
 await group.click();await groupMenu.waitFor({state:'visible'});
 assert.ok(await groupMenu.evaluate(n=>parseFloat(getComputedStyle(n).borderTopLeftRadius)>=12));
 assert.ok(await groupMenu.getByRole('option',{name:'全部分组',exact:true}).evaluate(n=>parseFloat(getComputedStyle(n).borderTopLeftRadius)>=6));
 await page.waitForTimeout(180);await page.screenshot({path:resolve(shots,'group-menu.png')});
 await groupMenu.getByRole('option',{name:'开发',exact:true}).click();
 assert.equal(await page.locator('#group').inputValue(),'开发');
 assert.equal(await page.locator('#cards .account').count(),2);
 await group.click();await groupMenu.waitFor({state:'visible'});await groupMenu.getByRole('option',{name:'全部分组',exact:true}).click();
 assert.equal(await page.locator('#cards .account').count(),6);
 await group.click();await page.keyboard.press('Escape');await groupMenu.waitFor({state:'hidden'});
 await group.click();await groupMenu.waitFor({state:'visible'});await page.mouse.click(8,8);await groupMenu.waitFor({state:'hidden'});
 const github=page.locator('#cards .account').filter({has:page.locator('strong',{hasText:'GitHub'})});
 await github.getByRole('button',{name:'复制原始密钥',exact:true}).click();
 const copy=github.getByRole('button',{name:'复制原始密钥',exact:true});
 await page.waitForFunction(()=>document.querySelector('[data-copied=true] .copy-tip')?.textContent==='已复制');
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),seed);
 await page.screenshot({path:resolve(shots,'copy.png')});
 await page.waitForFunction(()=>!document.querySelector('[data-copied=true]'),{},{timeout:3500});
 await page.locator('#hide').click();assert.match(await github.locator('code').textContent(),/^•+$/);
 await page.locator('#hide').click();assert.equal(await github.locator('code').textContent(),seed);
 await page.locator('#search').fill('GitHub');assert.equal(await page.locator('#cards .account').count(),1);
 await page.locator('#search').fill('no result');await page.locator('#empty').waitFor({state:'visible'});
 await page.locator('#clearFilters').click();assert.equal(await page.locator('#cards .account').count(),6);
 await page.evaluate(()=>window.__reviewCard=document.querySelector('#cards .account'));
 await page.locator('#sync').click();
 await page.waitForFunction(()=>document.querySelector('#sync').getAttribute('aria-busy')==='false');
 assert.equal(await page.evaluate(()=>window.__reviewCard===document.querySelector('#cards .account')),true);
 // Screen widths and complete seed rendering.
 for(const [width,height,columns] of [[1440,960,3],[1024,900,2],[768,900,2],[390,844,1],[320,800,1]]){
  await page.setViewportSize({width,height});await page.waitForTimeout(260);
  const layout=await page.evaluate(()=>{
   const cards=[...document.querySelectorAll('#cards .account')],top=cards[0].getBoundingClientRect().top;
   return {overflow:document.documentElement.scrollWidth>window.innerWidth+1,cols:cards.filter(c=>Math.abs(c.getBoundingClientRect().top-top)<3).length,seedOverflow:[...document.querySelectorAll('.secret-row code')].some(c=>c.scrollWidth>c.clientWidth+1),minTargets:[...document.querySelectorAll('.card-actions .icon-button,.secret-row .icon-button')].every(b=>b.offsetWidth>=44&&b.offsetHeight>=44)};
  });
  assert.equal(layout.overflow,false,'page overflow at '+width);
  assert.equal(layout.cols,columns,'grid at '+width);
  assert.equal(layout.seedOverflow,false,'seed overflow at '+width);
  assert.equal(layout.minTargets,true,'touch targets at '+width);
  await page.screenshot({path:resolve(shots,'workspace-'+width+'.png'),fullPage:true});
  console.log('layout '+width+'px: '+JSON.stringify(layout));
 }
 await page.setViewportSize({width:1440,height:960});
 await page.locator('#theme').click();assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 await page.screenshot({path:resolve(shots,'dark.png'),fullPage:true});
 await page.locator('#settings').click();await page.locator('#preferences').waitFor({state:'visible'});
 await page.waitForTimeout(260);await page.screenshot({path:resolve(shots,'settings.png')});
 await page.locator('#preferences h2').click();
 assert.equal(await page.locator('#preferences').isVisible(),true);
 const head=await page.locator('#preferences h2').boundingBox();
 await page.mouse.move(head.x+12,head.y+10);await page.mouse.down();await page.mouse.move(4,4);await page.mouse.up();
 assert.equal(await page.locator('#preferences').isVisible(),true,'drag from inside must not dismiss');
 // Nested password prompt must cancel without closing the underlying settings.
 await page.locator('#export').click();await page.locator('#passwordDialog').waitFor({state:'visible'});
 await page.waitForTimeout(260);await page.mouse.click(4,4);await page.locator('#passwordDialog').waitFor({state:'hidden'});
 assert.equal(await page.locator('#preferences').isVisible(),true);
 await page.mouse.click(4,4);await page.locator('#preferences').waitFor({state:'hidden'});
 // Mobile drawer still leaves a backdrop and four rounded corners.
 await page.setViewportSize({width:390,height:844});await page.locator('#settings').click();await page.locator('#preferences').waitFor({state:'visible'});await page.waitForTimeout(260);
 const drawer=await page.locator('#preferences').evaluate(n=>({x:n.getBoundingClientRect().x,radius:parseFloat(getComputedStyle(n).borderTopRightRadius)}));
 assert.ok(drawer.x>=8&&drawer.radius>=12,'mobile inset rounded drawer');
 await page.screenshot({path:resolve(shots,'settings-mobile.png')});await page.mouse.click(4,4);await page.locator('#preferences').waitFor({state:'hidden'});
 await page.setViewportSize({width:1440,height:960});
 // QR modal also closes by backdrop.
 await github.getByRole('button',{name:'查看迁移二维码',exact:true}).click();await page.locator('#qrDialog').waitFor({state:'visible'});
 await page.waitForTimeout(260);await page.mouse.click(4,4);await page.locator('#qrDialog').waitFor({state:'hidden'});
 // Add/edit dropdowns must work inside native modal and retain real form values.
 await page.locator('#add').click();await page.locator('#editor').waitFor({state:'visible'});
 await page.locator('#editor .advanced summary').click();
 const algorithm=page.locator('#algorithm-trigger'),algorithmMenu=page.locator('#algorithm-menu');
 await algorithm.click();await algorithmMenu.waitFor({state:'visible'});await page.waitForTimeout(180);
 await page.screenshot({path:resolve(shots,'editor-menu.png')});
 await page.keyboard.press('End');await page.keyboard.press('Enter');
 assert.equal(await page.locator('#algorithm').inputValue(),'SHA512');
 await algorithm.click();await algorithmMenu.waitFor({state:'visible'});
 await page.keyboard.press('Escape');await algorithmMenu.waitFor({state:'hidden'});
 assert.equal(await page.locator('#editor').isVisible(),true,'Escape closes the list before the modal');
 await page.locator('#digits-trigger').click();await page.locator('#digits-menu').waitFor({state:'visible'});
 await page.locator('#digits-menu').getByRole('option',{name:'8',exact:true}).click();
 assert.equal(await page.locator('#digits').inputValue(),'8');
 await page.mouse.click(4,4);await page.locator('#editor').waitFor({state:'hidden'});
 await page.locator('#add').click();await page.locator('#editor').waitFor({state:'visible'});
 assert.equal(await page.locator('#algorithm').inputValue(),'SHA1');assert.equal(await page.locator('#digits').inputValue(),'6');
 await page.locator('[name=issuer]').fill('Synthetic added');
 await page.locator('[name=secret]').fill(seed);
 await page.screenshot({path:resolve(shots,'editor.png')});
 saveDelay=1300;await page.locator('#saveEntry').click();
 await page.waitForFunction(()=>document.querySelector('#saveEntry').getAttribute('aria-busy')==='true');
 await page.mouse.click(4,4);assert.equal(await page.locator('#editor').isVisible(),true,'saving cannot be interrupted by backdrop');
 await page.locator('#editor').waitFor({state:'hidden'});saveDelay=0;
 assert.equal(await page.locator('#cards .account').count(),7);
 const added=page.locator('#cards .account').filter({has:page.locator('strong',{hasText:'Synthetic added'})});
 await added.getByRole('button',{name:'删除账户',exact:true}).click();
 await page.locator('#confirmDialog').waitFor({state:'visible'});await page.waitForTimeout(260);await page.mouse.click(4,4);await page.locator('#confirmDialog').waitFor({state:'hidden'});
 assert.equal(await page.locator('#cards .account').count(),7);
 await added.getByRole('button',{name:'删除账户',exact:true}).click();
 await page.locator('#confirmAccept').click();
 await page.waitForFunction(()=>document.querySelectorAll('#cards .account').length===6);
 networkDown=true;await page.locator('#sync').click();await page.locator('#offlineHint').waitFor({state:'visible'});
 assert.equal(await page.locator('#add').isDisabled(),true);
 await github.getByRole('button',{name:'复制原始密钥',exact:true}).click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),seed);
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.screenshot({path:resolve(shots,'offline.png'),fullPage:true});
 assert.deepEqual(errors,[],'browser page errors');
 console.log('Passed: login/error, clipboard & 2s reset, filtering, stable sync, responsive layout, theme, rounded dropdowns, keyboard selection, modal/backdrop dismissal, nested dialogs, save guard, save/delete/cancel, offline fallback.');
 await context.close();
}finally{await browser.close();await new Promise(r=>server.close(r));}
