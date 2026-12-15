import {$,pref,save} from './common.js';

export function installDivider(viewer){
 const handle=$('split'),panel=$('right');
 let gesture=null,frame=0;
 const bounds=()=>[Math.min(296,innerWidth*.39),Math.max(308,innerWidth-468)];
 function setWidth(n,saveNow=false){
  const [min,max]=bounds(),w=Math.min(max,Math.max(min,n));
  panel.style.width=w+'px';
  if(saveNow)save('sideSize',w);
  handle.setAttribute('aria-valuenow',Math.round(w));
  handle.setAttribute('aria-valuetext','译文栏 '+Math.round(w)+' 像素');
  return w;
 }
 function refresh(){
  const [min,max]=bounds();
  handle.setAttribute('aria-valuemin',Math.round(min));
  handle.setAttribute('aria-valuemax',Math.round(max));
  const last=pref('sideSize',null);
  if(innerWidth>790&&Number.isFinite(last))setWidth(last);
  else{panel.style.removeProperty('width');handle.setAttribute('aria-valuenow',Math.round(panel.getBoundingClientRect().width))}
 }
 function paint(){
  frame=0;
  if(!gesture)return;
  const {width,origin,x}=gesture;
  const w=setWidth(width+origin-x);
  viewer.previewResize(width-w);
 }
 function finish(e,keep=true){
  if(!gesture||e?.pointerId!==undefined&&e.pointerId!==gesture.id)return;
  if(frame)cancelAnimationFrame(frame);
  if(e?.type==='pointerup')gesture.x=e.clientX;
  if(!keep)gesture.x=gesture.origin;
  const id=gesture.id;
  paint();gesture=null;
  if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
  document.body.classList.remove('resizing');
  if(keep)save('sideSize',parseFloat(panel.style.width));
  viewer.endResize();
 }
 handle.onpointerdown=e=>{
  if(gesture||e.button!==0)return;
  e.preventDefault();
  gesture={origin:e.clientX,x:e.clientX,width:panel.getBoundingClientRect().width,id:e.pointerId};
  handle.setPointerCapture(e.pointerId);
  viewer.beginResize();
  document.body.classList.add('resizing');
 };
 handle.onpointermove=e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  gesture.x=e.clientX;
  if(!frame)frame=requestAnimationFrame(paint);
 };
 handle.onpointerup=handle.onlostpointercapture=e=>finish(e);
 handle.onpointercancel=e=>finish(e,false);
 window.addEventListener('blur',()=>finish());
 window.addEventListener('resize',()=>{finish();refresh()});
 handle.ondblclick=()=>{save('sideSize',null);refresh()};
 handle.onkeydown=e=>{
  if(e.key==='Enter'||e.key==='Home'){e.preventDefault();handle.ondblclick();return}
  if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
  e.preventDefault();
  const step=e.shiftKey?20:4;
  setWidth(panel.getBoundingClientRect().width+(e.key==='ArrowLeft'?step:-step),true);
 };
 window.addEventListener('keydown',e=>{
  if(gesture&&e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(null,false)}
 },true);
 refresh();
}
