// Select-only comboboxes; native select remains the form and state source of truth.
// No remote dependencies. Native popover is a top-layer surface, so dialog scrolling cannot clip it.
import {icon,reducedMotion} from './ui.js';
const controls=new WeakMap();
let activeControl=null;
const textNode=(tag,cls,text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
function enhance(select){
 if(controls.has(select)||select.multiple||select.size>1||!select.id)return;
 const root=textNode('div','select-control'),button=textNode('button','select-trigger'),value=textNode('span','select-value'),panel=textNode('div','select-menu');
 const id=select.id,labels=Array.from(select.labels||[]);
 const name=select.getAttribute('aria-label')||labels.map(l=>l.textContent.trim()).join(' ')||id;
 button.id=id+'-trigger';button.type='button';button.setAttribute('role','combobox');button.setAttribute('aria-label',name);button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls',id+'-menu');
 const arrow=icon('chevronDown','select-chevron');
 button.append(value,arrow);panel.id=id+'-menu';panel.setAttribute('role','listbox');panel.setAttribute('aria-label',name);panel.hidden=true;panel.inert=true;
 const topLayer=typeof panel.showPopover==='function'&&typeof panel.hidePopover==='function';
 if(topLayer)panel.setAttribute('popover','manual');else root.classList.add('select-fallback');
 root.append(button,panel);select.after(root);
 // Leave name/value and browser form reset behavior on the original control.
 select.hidden=true;select.tabIndex=-1;
 for(const label of labels)if(label.htmlFor===id)label.htmlFor=button.id;
 let opened=false,active=-1,animation=null,typed='',lastType=0,options=[];
 function available(){return Array.from(select.options).map((o,i)=>({o,i})).filter(({o})=>!o.hidden&&!o.disabled&&!o.closest('optgroup')?.disabled).map(({i})=>i);}
 function sync(){const o=select.selectedOptions[0];value.textContent=o?.label||'请选择';button.disabled=select.disabled;button.setAttribute('aria-required',String(select.required));if(select.disabled&&opened)close(true);else if(opened){build();if(!available().includes(active))setActive(available()[0]??-1);else setActive(active,false);}}
 function build(){
  panel.replaceChildren();options=[];
  Array.from(select.options).forEach((o,i)=>{
   if(o.hidden)return;
   const item=textNode('div','select-option');item.id=id+'-option-'+i;item.setAttribute('role','option');item.setAttribute('aria-selected',String(i===select.selectedIndex));
   const disabled=o.disabled||!!o.closest('optgroup')?.disabled;
   item.setAttribute('aria-disabled',String(disabled));
   item.append(textNode('span','select-option-label',o.label),icon('check','select-check'));
   item.addEventListener('mousedown',e=>e.preventDefault());
   item.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&!disabled)setActive(i,false);});
   item.addEventListener('click',()=>{if(!disabled)choose(i);});
   panel.append(item);options[i]=item;
  });
 }
 function setActive(i,scroll=true){
  active=i;for(const [index,item] of options.entries())if(item)item.dataset.active=String(index===i);
  if(options[i]){button.setAttribute('aria-activedescendant',options[i].id);if(scroll)options[i].scrollIntoView({block:'nearest',inline:'nearest'});}
  else button.removeAttribute('aria-activedescendant');
 }
 function place(){
  if(!topLayer||!opened)return;
  const rect=button.getBoundingClientRect(),vv=window.visualViewport;
  const leftEdge=vv?.offsetLeft||0,topEdge=vv?.offsetTop||0,vw=vv?.width||document.documentElement.clientWidth,vh=vv?.height||window.innerHeight;
  const margin=12,gap=8,width=Math.min(Math.max(button.offsetWidth,160),vw-margin*2);
  const below=topEdge+vh-rect.bottom-margin-gap,above=rect.top-topEdge-margin-gap;
  const flip=below<Math.min(248,panel.scrollHeight)&&above>below;
  const maxHeight=Math.max(44,Math.min(280,flip?above:below));
  const x=Math.max(leftEdge+margin,Math.min(rect.left,leftEdge+vw-width-margin));
  panel.style.width=width+'px';panel.style.maxHeight=maxHeight+'px';panel.style.left=x+'px';
  panel.style.top=(flip?Math.max(topEdge+margin,rect.top-gap-panel.offsetHeight):rect.bottom+gap)+'px';
  panel.dataset.side=flip?'top':'bottom';
 }
 function hideSurface(){
  if(topLayer&&panel.matches(':popover-open'))panel.hidePopover();
  panel.hidden=true;panel.inert=true;panel.classList.remove('is-closing');panel.style.removeProperty('transform');
 }
 function close(immediate=false){
  if(activeControl===control)activeControl=null;
  if(!opened){if(immediate){animation?.cancel();animation=null;hideSurface();}return;}
  opened=false;button.setAttribute('aria-expanded','false');button.removeAttribute('aria-activedescendant');panel.inert=true;panel.classList.add('is-closing');typed='';
  animation?.cancel();animation=null;
  if(immediate||reducedMotion()||!panel.animate){hideSurface();return;}
  const a=panel.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY('+(panel.dataset.side==='top'?4:-4)+'px) scale(.98)'}],{duration:150,easing:'cubic-bezier(.4,0,.6,1)',fill:'forwards'});
  animation=a;a.finished.catch(()=>{}).then(()=>{if(animation===a&&!opened){hideSurface();animation=null;a.cancel();}});
 }
 function open(start=select.selectedIndex){
  if(button.disabled||opened)return;
  activeControl?.close(true);activeControl=control;animation?.cancel();animation=null;
  opened=true;typed='';build();panel.classList.remove('is-closing');panel.hidden=false;panel.inert=false;button.setAttribute('aria-expanded','true');
  if(topLayer&&!panel.matches(':popover-open'))panel.showPopover();
  place();const enabled=available();setActive(enabled.includes(start)?start:enabled[0]??-1);
  if(!reducedMotion()&&panel.animate)animation=panel.animate([{opacity:0,transform:'translateY('+(panel.dataset.side==='top'?4:-4)+'px) scale(.98)'},{opacity:1,transform:'none'}],{duration:160,easing:'cubic-bezier(.2,.75,.25,1)'});
 }
 function choose(i){
  if(!available().includes(i))return;
  const changed=select.selectedIndex!==i;select.selectedIndex=i;close();sync();button.focus({preventScroll:true});
  if(changed){select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));}
 }
 function step(delta){
  const enabled=available();if(!enabled.length)return;
  const pos=enabled.indexOf(active);setActive(enabled[Math.max(0,Math.min(enabled.length-1,pos<0?0:pos+delta))]);
 }
 button.addEventListener('click',()=>opened?close():open());
 button.addEventListener('keydown',e=>{
  if(e.key==='Tab'){close();return;}
  if(e.key==='Escape'&&opened){e.preventDefault();e.stopPropagation();close(true);return;}
  if(['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(e.key)){
   e.preventDefault();
   if(!opened){const enabled=available();open(e.key==='Home'?enabled[0]:e.key==='End'?enabled.at(-1):select.selectedIndex);return;}
   if(e.key==='ArrowDown')step(1);else if(e.key==='ArrowUp')step(-1);
   else if(e.key==='Home')setActive(available()[0]??-1);else if(e.key==='End')setActive(available().at(-1)??-1);
   else if(active>=0)choose(active);
   return;
  }
  if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   e.preventDefault();if(!opened)open();
   const now=Date.now();typed=now-lastType>650?e.key:typed+e.key;lastType=now;
   const match=available().find(i=>select.options[i].label.toLocaleLowerCase().startsWith(typed.toLocaleLowerCase()));
   if(match!==undefined)setActive(match);
  }
 });
 button.addEventListener('blur',()=>queueMicrotask(()=>{if(opened&&!root.contains(document.activeElement))close();}));
 select.addEventListener('change',sync);select.form?.addEventListener('reset',()=>queueMicrotask(sync));
 const control={root,panel,select,sync,close,place};controls.set(select,control);
 new MutationObserver(sync).observe(select,{subtree:true,childList:true,attributes:true,characterData:true});sync();
}
let installed=false;
export function enhanceSelects(root=document){
 for(const s of root.querySelectorAll('select'))enhance(s);
 if(installed)return;installed=true;
 document.addEventListener('pointerdown',e=>{if(activeControl&&!activeControl.root.contains(e.target))activeControl.close(true);},true);
 // Close on layout movement; scrolling within the list remains available.
 window.addEventListener('scroll',e=>{if(activeControl&&(!(e.target instanceof Node)||!activeControl.panel.contains(e.target)))activeControl.close(true);},true);
 window.addEventListener('resize',()=>activeControl?.close(true));
 window.visualViewport?.addEventListener('resize',()=>activeControl?.close(true));
}
export function syncSelects(root=document){for(const s of root.querySelectorAll('select'))controls.get(s)?.sync();}
export function closeSelects(root=document){for(const s of root.querySelectorAll('select'))controls.get(s)?.close(true);}
