import test from 'node:test';
import assert from 'node:assert/strict';

class FakeNode {
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.isConnected=true;this.textContent='';this.events={};this.classes=new Set();this.classList={add:n=>this.classes.add(n),remove:n=>this.classes.delete(n),contains:n=>this.classes.has(n)};}
 setAttribute(k,v){this.attributes[k]=v;}
 append(...nodes){this.children.push(...nodes);}
 addEventListener(type,fn){this.events[type]=fn;}
 querySelector(selector){return this.children.find(n=>'.'+n.className===selector);}
 animate(frames,options){this.lastAnimation={frames,options};return {cancel(){},finished:Promise.resolve()};}
}
const events={};
globalThis.document={createElement:tag=>new FakeNode(tag),createElementNS:(_,tag)=>new FakeNode(tag),addEventListener:(type,fn)=>events[type]=fn};
globalThis.matchMedia=()=>({matches:false});
const {copyIcon,copied,installPressFeedback,closeDialog,installDialogDismiss,outsideDialog}=await import('../src/ui.js');

test('copy feedback appears for two seconds and resets on repeated success',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let requested=0;
 const button=copyIcon('复制密钥',()=>requested++);
 button.events.click();assert.equal(requested,1);
 assert.equal(button.dataset.copied,undefined);
 copied(button);assert.equal(button.dataset.copied,'true');assert.equal(button.querySelector('.copy-tip').textContent,'已复制');
 t.mock.timers.tick(1500);
 copied(button);
 t.mock.timers.tick(1999);assert.equal(button.dataset.copied,'true');
 t.mock.timers.tick(1);assert.equal(button.dataset.copied,undefined);assert.equal(button.querySelector('.copy-tip').textContent,'');
});
test('release has visible overshoot and settles in 180 ms',()=>{
 const button=new FakeNode('button');button.closest=()=>button;
 installPressFeedback();events.pointerup({button:0,isPrimary:true,target:button});
 assert.equal(button.lastAnimation.options.duration,180);
 assert.ok(button.lastAnimation.frames.some(f=>f.transform.includes('scale(1.045)')));
 assert.equal(button.lastAnimation.frames.at(-1).transform,'none');
});
test('dialog exit lasts 220 ms; immediate close bypasses motion',async()=>{
 const d=new FakeNode('dialog');d.open=true;d.close=()=>{d.open=false;};
 await closeDialog(d);assert.equal(d.lastAnimation.options.duration,220);assert.equal(d.open,false);
 d.open=true;d.lastAnimation=null;await closeDialog(d,true);assert.equal(d.open,false);assert.equal(d.lastAnimation,null);
});

test('backdrop closes only after a complete outside pointer gesture and honors dismissal guard',()=>{
 const d=new FakeNode('dialog');d.open=true;d.getBoundingClientRect=()=>({left:100,right:500,top:100,bottom:500});
 let allowed=true,cancel=0;d.dispatchEvent=e=>{assert.equal(e.type,'cancel');cancel++;return false;};
 installDialogDismiss(d,()=>allowed);
 const event=(x,y,target=d)=>({isPrimary:true,button:0,pointerId:1,target,clientX:x,clientY:y,preventDefault(){},stopPropagation(){}});
 assert.equal(outsideDialog(d,event(50,50)),true);
 assert.equal(outsideDialog(d,event(150,150)),false);
 assert.equal(outsideDialog(d,event(50,50,new FakeNode('input'))),false);
 function gesture(start,end){d.events.pointerdown(start);d.events.pointerup(end);d.events.click(end);}
 gesture(event(150,150),event(50,50));assert.equal(cancel,0);
 gesture(event(50,50),event(150,150));assert.equal(cancel,0);
 allowed=false;gesture(event(50,50),event(50,50));assert.equal(cancel,0);
 allowed=true;gesture(event(50,50),event(50,50));assert.equal(cancel,1);
});
