// First-party UI utilities. SVG paths are static; no innerHTML or external resources.
const paths={
 chevronDown:['m6 9 6 6 6-6'],
 plus:['M12 5v14M5 12h14'],search:['M21 21l-4.3-4.3','M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z'],
 copy:['M8 8h11a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2Z','M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3'],
 check:['m5 12 4 4L19 6'],eye:['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z','M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
 eyeOff:['m3 3 18 18','M10.6 10.6a2 2 0 0 0 2.8 2.8','M9 5.4A11 11 0 0 1 12 5c6.5 0 10 7 10 7a15 15 0 0 1-2.5 3.3','M6.3 6.3C3.5 8.5 2 12 2 12s3.5 7 10 7a11 11 0 0 0 5-1.2'],
 refresh:['M20 7a9 9 0 0 0-15.5 3M20 3v4h-4','M4 17a9 9 0 0 0 15.5-3M4 21v-4h4'],
 settings:['M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z','m9 3-.7 2.4-2 .9-2.3-.8-2 3.5 1.7 1.7v2.6L2 15l2 3.5 2.3-.8 2 .9L9 21h6l.7-2.4 2-.9 2.3.8 2-3.5-1.7-1.7v-2.6L22 9l-2-3.5-2.3.8-2-.9L15 3Z'],
 sun:['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4'],
 moon:['M20.8 14.4A9 9 0 0 1 9.6 3.2 9 9 0 1 0 20.8 14.4Z'],
 edit:['m15 5 4 4M4 20l5-1 11-11-4-4L5 15Z'],
 trash:['M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5'],
 qr:['M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h3v3h-3ZM21 14v3m-7 4h3m4 0v-2'],
 link:['M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2','M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2'],
 close:['m6 6 12 12M6 18 18 6'],
 star:['m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.5l-5.7 3.1 1.1-6.4L2.8 9.7l6.4-.9Z'],
 shield:['m12 3 8 3v6c0 4.4-3.2 7.5-8 9-4.8-1.5-8-4.6-8-9V6Z','m8.5 12 2.5 2.5 4.5-5']
};
export const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export function icon(name,cls=''){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','ui-icon'+(cls?' '+cls:''));svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
 for(const d of paths[name]||[]){const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p);}
 return svg;
}
export function setButtonIcon(button,name,label,showLabel=false){
 button.replaceChildren(icon(name));button.setAttribute('aria-label',label);button.title=label;
 if(showLabel){const span=document.createElement('span');span.className='button-label';span.textContent=label;button.append(span);}
}
const springs=new WeakMap();
function recoil(button){
 if(!button||button.disabled||reducedMotion()||!button.animate)return;
 springs.get(button)?.cancel();
 const a=button.animate([
  {transform:'translateY(1px) scale(.94)',offset:0},
  {transform:'translateY(-1px) scale(1.045)',offset:.48},
  {transform:'translateY(0) scale(.99)',offset:.78},
  {transform:'none',offset:1}
 ],{duration:180,easing:'cubic-bezier(.2,.7,.3,1)'});
 springs.set(button,a);
}
export function installPressFeedback(){
 document.addEventListener('pointerdown',e=>{const b=e.target.closest?.('button');if(b)springs.get(b)?.cancel();},true);
 document.addEventListener('pointerup',e=>{if(e.button===0&&e.isPrimary)recoil(e.target.closest?.('button'));},true);
 document.addEventListener('keyup',e=>{if(e.key==='Enter'||e.key===' ')recoil(e.target.closest?.('button'));},true);
}
// Prepare each node before its first paint, then reveal once on viewport entry.
const seen=new WeakSet();
function revealNow(node){
 if(seen.has(node))return;seen.add(node);node.classList.remove('reveal-pending');
 if(!reducedMotion()&&node.animate)node.animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],{duration:220,easing:'cubic-bezier(.2,.75,.25,1)'});
}
const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(items=>{
 for(const item of items)if(item.isIntersecting){observer.unobserve(item.target);revealNow(item.target);}
},{threshold:.08}):null;
export function reveal(node){
 if(seen.has(node))return;
 if(observer&&!reducedMotion()&&node.animate){
  node.classList.add('reveal-pending');observer.observe(node);
  node.addEventListener('focusin',()=>{observer.unobserve(node);revealNow(node);},{once:true});
 }else{seen.add(node);node.classList.remove('reveal-pending');}
}
export function forgetReveal(node){observer?.unobserve(node);node.classList.remove('reveal-pending');}
export function fadeIn(node){if(!reducedMotion()&&node.animate)node.animate([{opacity:.35,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:200,easing:'cubic-bezier(.2,.75,.25,1)'});}
const copyTimers=new WeakMap();
export function copyIcon(label,onCopy,glyph='copy'){
 const b=document.createElement('button');b.type='button';b.className='icon-button copy-button';b.title=label;b.setAttribute('aria-label',label);
 const stack=document.createElement('span');stack.className='icon-stack';stack.append(icon(glyph,'copy-icon'),icon('check','check-icon'));
 const tip=document.createElement('span');tip.className='copy-tip';tip.setAttribute('role','status');tip.setAttribute('aria-live','polite');
 b.append(stack,tip);b.addEventListener('click',onCopy);return b;
}
export function copied(button){
 if(!button?.isConnected)return;
 clearTimeout(copyTimers.get(button));button.dataset.copied='true';button.querySelector('.copy-tip').textContent='已复制';
 copyTimers.set(button,setTimeout(()=>{delete button.dataset.copied;button.querySelector('.copy-tip').textContent='';copyTimers.delete(button);},2000));
}
const closing=new WeakMap();
export function showDialog(d){
 if(d.open)return;
 closing.get(d)?.animation?.cancel();closing.delete(d);d.classList.remove('is-closing');d.showModal();
}
export function closeDialog(d,immediate=false){
 if(!d.open)return Promise.resolve();
 const existing=closing.get(d);
 if(immediate||reducedMotion()||!d.animate){closing.delete(d);existing?.animation?.cancel();d.classList.remove('is-closing');d.close();return Promise.resolve();}
 if(existing)return existing.promise;
 d.classList.add('is-closing');
 const drawer=d.classList.contains('drawer'),animation=d.animate([{opacity:1,transform:'none'},{opacity:0,transform:drawer?'translateX(28px)':'translateY(12px) scale(.975)'}],{duration:220,easing:'cubic-bezier(.4,0,.6,1)',fill:'forwards'});
 const state={animation,promise:null};closing.set(d,state);
 state.promise=animation.finished.catch(()=>{}).then(()=>{if(closing.get(d)===state){closing.delete(d);if(d.open)d.close();d.classList.remove('is-closing');animation.cancel();}});
 return state.promise;
}

// Native modal backdrop events are retargeted to the dialog itself.
// Both ends of the same primary pointer must be outside; dragging from the form cannot dismiss it.
export function outsideDialog(d,e){
 if(e.target!==d)return false;
 const r=d.getBoundingClientRect();
 return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;
}
export function installDialogDismiss(d,canDismiss=()=>true){
 let pointer=null,armed=false;
 d.addEventListener('pointerdown',e=>{pointer=e.isPrimary&&e.button===0&&outsideDialog(d,e)?e.pointerId:null;armed=false;});
 d.addEventListener('pointerup',e=>{armed=pointer!==null&&e.pointerId===pointer&&outsideDialog(d,e);pointer=null;});
 d.addEventListener('pointercancel',()=>{pointer=null;armed=false;});
 d.addEventListener('click',e=>{
  const dismiss=armed&&outsideDialog(d,e);armed=false;
  if(!dismiss||!d.open||d.classList.contains('is-closing')||!canDismiss())return;
  e.preventDefault();e.stopPropagation();
  // Reuse the modal's Escape/cancel path, including password/confirmation promise cleanup.
  if(d.dispatchEvent(new Event('cancel',{cancelable:true})))closeDialog(d);
 });
 d.addEventListener('close',()=>{pointer=null;armed=false;});
}
