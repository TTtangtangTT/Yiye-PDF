import icons from './icons.js';
export const $=id=>document.getElementById(id);
export function node(tag,cls,text){
 const n=document.createElement(tag);if(cls)n.className=cls;
 if(text!==undefined)n.textContent=text;return n;
}
export function icon(name){
 const i=node('i');i.innerHTML='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg>';return i;
}
export function button(name,label,fn,txt){
 const b=node('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);
 if(name)b.append(icon(name));if(txt)b.append(node('span','',txt));b.onclick=fn;return b;
}
document.querySelectorAll('i[data-icon]').forEach(i=>i.replaceWith(icon(i.dataset.icon)));
document.querySelectorAll('button[title]').forEach(b=>b.setAttribute('aria-label',b.title));
let toastTimer;
export function notice(text,duration=3050){
 clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;
 toastTimer=setTimeout(()=>$('toast').hidden=true,duration);
}
export const fail=e=>notice(e?.message||String(e),5000);
const callbacks=new Map();
const host=window.chrome?.webview;
host?.addEventListener('message',e=>{
 const {id,result,error,notice:feedback}=e.data;
 if(feedback){notice(feedback);return}
 const callback=callbacks.get(id);if(!callback)return;callbacks.delete(id);
 if(error)callback.reject(new Error(error));else callback.resolve(result);
});
host?.addEventListener('sharedbufferreceived',e=>{
 const {id}=e.additionalData,cb=callbacks.get(id),shared=e.getBuffer();
 callbacks.delete(id);
 try{cb?.resolve(shared.slice(0))}catch(err){cb?.reject(err)}finally{host.releaseBuffer(shared)}
});
export function call(type,data={},file){
 if(!host)return Promise.reject(Error('请双击程序目录下的「译页.exe」启动。'));
 const id=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  callbacks.set(id,{resolve,reject});
  if(file)host.postMessageWithAdditionalObjects({id,type,...data},Array.isArray(file)?file:[file]);
  else host.postMessage({id,type,...data});
 });
}
export async function copy(text){
 if(!text)return;
 try{await call('copy',{text});notice('已复制')}catch{notice('剪贴板忙，请重试')}
}
const db=new Promise((ok,no)=>{
 const req=indexedDB.open('Yiye',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('papers');
 req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);
});
export async function store(key,value){
 const data=await db;
 return new Promise((ok,no)=>{
  const tx=data.transaction('papers',value===undefined?'readonly':'readwrite'),s=tx.objectStore('papers');
  const req=value===undefined?s.get(key):value===null?s.delete(key):s.put(value,key);
  tx.oncomplete=()=>ok(req.result);tx.onabort=()=>no(tx.error);
 });
}
export function pref(key,def){try{return JSON.parse(localStorage.getItem(key))??def}catch{return def}}
export function save(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{notice('本地空间不足，无法保存设置')}}
export function place(popup,rect,align='center'){
 popup.hidden=false;
 let x=align==='center'?(rect.left+rect.right-popup.offsetWidth)/2:align==='right'?rect.right-popup.offsetWidth:rect.left;
 let y=rect.bottom+8;
 if((align==='center'&&rect.top-popup.offsetHeight>70)||y+popup.offsetHeight>innerHeight-10)y=rect.top-popup.offsetHeight-8;
 popup.style.left=Math.max(6,Math.min(innerWidth-popup.offsetWidth-8,x))+'px';
 popup.style.top=Math.max(8,Math.min(innerHeight-popup.offsetHeight-8,y))+'px';
}
export function menu(btn,items,align='left'){
 const m=$('menu');m.replaceChildren();
 for(const item of items){
  if(!item){m.append(node('hr'));continue}
  if(typeof item==='string'){m.append(node('small','',item));continue}
  const [ic,text,fn,title]=item;
  const b=button(ic,title||text,()=>{m.hidden=true;Promise.resolve(fn()).catch(fail)},text);
  if(ic==='check')b.className='on';m.append(b);
 }
 place(m,btn.getBoundingClientRect(),align);
}
export function modal(title,html){
 $('menu').hidden=$('bubble').hidden=true;
 $('modalTitle').textContent=title;$('modalContent').innerHTML=html;
 if(!$('modal').open)$('modal').showModal();
}
export const close=()=>$('modal').close();
$('modal').addEventListener('close',()=>{
 if(!$('modal').open)$('modalContent').replaceChildren();
});
$('modal').addEventListener('click',e=>{if(e.target===$('modal')){
 const r=e.target.getBoundingClientRect();if(e.x<r.left||e.x>r.right||e.y<r.top||e.y>r.bottom)close();
}});
$('closeModal').onclick=close;
export function ask(title,description,caption='确定',password=false){
 return new Promise(ok=>{
  modal(title,'<p id="askText"></p>'+(password?'<input id="password" type="password" aria-label="文档密码">':'')+'<div class="actions"><button id="dismiss">取消</button><button id="ok" class="primary"></button></div>');
  $('askText').textContent=description;$('ok').textContent=caption;let answer=null;
  $('dismiss').onclick=close;$('ok').onclick=()=>{answer=password?$('password').value:true;close()};
  if(password){$('password').focus();$('password').onkeydown=e=>{if(e.key==='Enter')$('ok').click()}}
  $('modal').addEventListener('close',()=>ok(answer),{once:true});
 });
}
export function download(name,contents,type){
 const blob=new Blob([contents],{type});const url=URL.createObjectURL(blob),link=node('a');
 link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),120000);
}
document.addEventListener('pointerdown',e=>{
 if(!e.target.closest('#menu'))$('menu').hidden=true;
 if(!e.target.closest('#bubble, #colors'))$('bubble').hidden=true;
});
window.addEventListener('unhandledrejection',e=>{if(e.reason?.name!=='AbortError')fail(e.reason)});


