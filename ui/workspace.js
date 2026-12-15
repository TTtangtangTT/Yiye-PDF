import {$,button,node,call,fail} from './common.js';

export function installWorkspace(open,configure){
 const row=$('papers');
 let state=null,last='';
 const command=(type,tabId)=>call(type,{tabId}).catch(fail);
 const activate=id=>command('activateTab',id);
 const close=id=>command('closeTab',id);
 const detach=()=>command('detachTab');
 const separate=()=>open('open',{newWindow:true});
 function render(value){
  if(!value)return;
  state=value;
  const signature=JSON.stringify(value);
  if(signature===last)return;
  last=signature;
  const multiple=value.tabs.length>1;
  $('newWindow').hidden=false;
  row.hidden=$('detach').hidden=!multiple;
  $('file').classList.toggle('compact',multiple);
  $('file').setAttribute('aria-label',multiple?'文献列表与最近打开':'当前文献与最近打开');
  row.replaceChildren();
  if(!multiple)return;
  for(const {id,name,path}of value.tabs){
   const active=id===value.active,item=node('div','paperTab'+(active?' here':''));
   const repeated=path&&value.tabs.some(t=>t.id!==id&&t.name.toLowerCase()===name.toLowerCase());
   const label=name.replace(/\.pdf$/i,'')+(repeated?' · '+path.split(/[\\/]/).at(-2):'');
   const tab=button('file-text',path||name,()=>activate(id),label);
   tab.className='switchPaper';tab.setAttribute('aria-current',String(active));
   const x=button('x','关闭 '+name,()=>close(id));x.className='closePaper';
   item.append(tab,x);
   item.onauxclick=e=>{if(e.button===1){e.preventDefault();close(id)}};
   row.append(item);
  }
  row.querySelector('.here')?.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 // Preserve the native text selection when switching or detaching.
 document.querySelector('header').addEventListener('mousedown',e=>{if(e.button===0)e.preventDefault()});
 row.addEventListener('wheel',e=>{
  if(!e.deltaY||row.scrollWidth<=row.clientWidth)return;
  e.preventDefault();row.scrollLeft+=e.deltaY;
 },{passive:false});
 $('newWindow').onclick=separate;
 $('detach').onclick=detach;
 window.chrome?.webview?.addEventListener('message',e=>{
  if(e.data.workspace)render(e.data.workspace);
  if(e.data.config)configure(e.data.config);
 });
 document.addEventListener('keydown',e=>{
  if(!state||!e.ctrlKey||e.altKey||$('modal').open)return;
  const k=e.key.toLowerCase();
  if(!['n','w','tab'].includes(k))return;
  e.preventDefault();
  if(e.repeat)return;
  const {tabs,active}=state;
  if(k==='n')separate();
  else if(k==='w')close(active);
  else if(tabs.length>1){
   const i=tabs.findIndex(t=>t.id===active);
   activate(tabs[(i+(e.shiftKey?-1:1)+tabs.length)%tabs.length].id);
  }
 });
 return {render,get enabled(){return !!state},
  menu(){
   if(!state)return [];
   const items=[['folder-open','在新窗口打开 PDF…',separate]];
   if(state.tabs.length>1){
    items.push(['panel-right','将当前文献移到独立窗口',detach],null,'已打开的文献');
    for(const {id,name,path} of state.tabs)items.push([id===state.active?'check':'file-text',name,()=>activate(id),path||name]);
   }
   return items;
  }
 };
}
