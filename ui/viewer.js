import * as pdfjs from './pdf/pdf.js';
import {TextDrag,inkLines} from './selection.js';
import {linkedRange} from './link.js';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf/worker.js',location.href).href;
const $=s=>document.getElementById(s);
const el=(t,c)=>Object.assign(document.createElement(t),{className:c||''});
const box=$('reader'), pages=$('pages'), thumbs=$('thumbs');
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const compact=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\u00ad]/g,'');
// PDF.js uses requestAnimationFrame while painting, which WebView2 may
// pause in a background tab. Count only time in a visible document.
async function timed(work,ms){
 let timer;
 const timeout=new Promise((_,reject)=>{
  const tick=()=>{
   if(!document.hidden)ms-=1000;
   if(ms<=0)reject(Error('页面处理超时'));
   else timer=setTimeout(tick,1000);
  };
  timer=setTimeout(tick,1000);
 });
 try{return await Promise.race([work,timeout])}finally{clearTimeout(timer)}
}
export function clean(s){
 return s.replace(/[\ufb00-\ufb06]/g,c=>c.normalize('NFKC')).replace(/\u00ad/g,'').replace(/([a-z]{2,})-\s*\n\s*([a-z])/g,'$1$2').replace(/\s+/g,' ').replace(/\s+([,.;:?!%)\]}])/g,'$1').replace(/([(\[{])\s+/g,'$1').trim();
}
export async function readPdf(data,password){
 const task=pdfjs.getDocument({data, cMapUrl:new URL('pdf/cmaps/',location).href,cMapPacked:true,standardFontDataUrl:new URL('pdf/standard_fonts/',location).href,wasmUrl:new URL('pdf/wasm/',location).href,iccUrl:new URL('pdf/iccs/',location).href,isEvalSupported:false});
 task.onPassword=async(update,why)=>{const pw=await password(why===2);if(pw===null)await task.destroy();else update(pw)};
 return task.promise;
}
function locateRange(layer,query,offset=0){
 let str='',map=[];
 for(const span of layer.querySelectorAll('span')){
  const n=span.firstChild;if(!n||n.nodeType!==Node.TEXT_NODE)continue;
  for(let j=0;j<n.length;j++){const normalized=compact(n.data[j]);if(!normalized)continue;
   str+=normalized;for(let k=0;k<normalized.length;k++)map.push([n,j]);}
 }
 const q=compact(query);if(!q)return null;
 let i=-q.length;
 for(let n=0;n<=offset;n++){i=str.indexOf(q,i+q.length);if(i===-1)return null}
 const range=new Range();range.setStart(...map[i]);
 const [last,k]=map[i+q.length-1];range.setEnd(last,k+1);return range;
}
function collect(range){
 const pieces=[],raw=[];let previous,breakAfter=false;
 for(const page of pages.querySelectorAll('.page.rendered')){
  if(!range.intersectsNode(page))continue;
  const base=page.getBoundingClientRect(),rects=[];
  for(const span of page.querySelectorAll('.textLayer span')){
   const n=span.firstChild;if(!n||n.nodeType!==3||!range.intersectsNode(n))continue;
   const r=new Range();
   r.setStart(n,n===range.startContainer?range.startOffset:0);
   r.setEnd(n,n===range.endContainer?range.endOffset:n.length);
   if(r.collapsed)continue;
   const a=r.getBoundingClientRect(),str=r.toString();
   let newLine=false;
   if(previous){
    const shift=Math.abs(previous.bottom-a.bottom);
    const wrapped=a.left<previous.right-Math.min(previous.height,a.height)*.25;
    newLine=shift>a.height*.58||(wrapped||breakAfter)&&shift>Math.min(previous.height,a.height)*.13;
    if(newLine)raw.push('\n');else if(a.left-previous.right>Math.max(1,a.height*.09))raw.push(' ');
   }
   raw.push(str);previous=a;breakAfter=span.nextElementSibling?.tagName==='BR';
   if(!str.trim()||a.width<=0||a.height<=0)continue;
   const x=clamp((a.left-base.left)/base.width,0,1),y=clamp((a.top-base.top)/base.height,0,1);
   const w=Math.min(a.width/base.width,1-x),h=Math.min(a.height/base.height,1-y);
   const last=rects.at(-1);
   if(last&&!newLine&&Math.abs(last[1]-y)<h*.22&&Math.abs(last[3]-h)<h*.28&&x>=last[0]&&x-last[0]-last[2]<h*.7)last[2]=Math.max(last[2],x+w-last[0]);
   else rects.push([x,y,w,h]);
  }
  if(rects.length)pieces.push({page:+page.dataset.page,rects});
 }
 const rawText=raw.join(''),text=clean(rawText);
 if(!text||!pieces.length)return null;
 const insideWord=(n,i)=>n.nodeType===3&&i>0&&i<n.length&&/[A-Za-z]/.test(n.data[i-1])&&/[A-Za-z]/.test(n.data[i]);
 const fragment=insideWord(range.startContainer,range.startOffset)||insideWord(range.endContainer,range.endOffset);
 return {text,rawText,pieces,page:pieces[0].page,fragment};
}
// PDF font boxes include ascent/descent padding and can exceed the baseline
// pitch. Fit each band around its original centre, comparing only runs that
// cover the same horizontal area. Do not shrink the stored text coordinates.
function fitInk(rects,lines=[]){
 const result=new Map();
 const entries=[...new Set(rects)].map(rect=>({rect,band:rect[3]*.82}));
 const runs=entries.concat(lines.map(rect=>({rect})));
 for(const a of runs)a.mid=a.rect[1]+a.rect[3]/2;
 runs.sort((a,b)=>a.mid-b.mid);
 for(let i=0;i<runs.length;i++){
  const a=runs[i],[x,,w,h]=a.rect;
  if(!a.band)continue;
  for(const step of [-1,1]){
   for(let j=i+step;j>=0&&j<runs.length;j+=step){
    const b=runs[j],gap=Math.abs(a.mid-b.mid);
    if(gap*.91>=a.band)break;
    const [left,,width,height]=b.rect;
    if(left>=x+w||left+width<=x)continue;
    // Consecutive runs in the same row and inline scripts are not neighbours.
    const large=Math.max(h,height),small=Math.min(h,height);
    if(gap<large*.15||(small<large*.65&&gap<large*.5))continue;
    a.band=gap*.91;
    break;
   }
  }
  result.set(a.rect,[x,a.mid-a.band/2,w,a.band]);
 }
 return result;
}
function drawRects(target,rects,cls,color,note){
 for(const [x,y,w,h]of rects){
  const node=el('span',cls);
  node.style.cssText='left:'+x*100+'%;top:'+y*100+'%;width:'+w*100+'%;height:'+h*100+'%;--c:'+color;
  target.append(node);
 }
 if(note){
  const pin=el('span','pin');pin.innerHTML='<svg viewBox="0 0 24 24" class="ico"><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10l-6 4V6a2 2 0 0 1 1-2ZM8 9h9M8 13h6"/></svg>';
  pin.style.cssText='right:2.3%;top:'+rects[0][1]*100+'%;--c:'+color;target.append(pin);
 }
}
function ocrLayer(layer,lines,v){
 layer.style.cssText='width:100%;height:100%;transform:none';layer.replaceChildren();
 const ctx=el('canvas').getContext('2d');ctx.font='100px Arial';
 for(const line of lines){
  for(const word of line){
   const node=el('span');node.textContent=word.t;
   const scale=word.w*v.width*100/Math.max(1,ctx.measureText(word.t).width*word.h*v.height);
   node.style.cssText='left:'+word.x*100+'%;top:'+word.y*100+'%;font-family:Arial;font-size:'+word.h*v.height+'px;transform:scaleX('+scale+')';layer.append(node);
   layer.append(document.createTextNode(' '));
  }
  layer.append(el('br'));
 }
}
export class Viewer{
 constructor(hooks){
  Object.assign(this,hooks);
  this.list=[];this.page=1;this.zoom='width';this.scale=1;this.findVersion=0;this.ocrPages=new Map();
  this.thumbWatch=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting)this.thumbnail(this.list[+entry.target.dataset.page-1]);},{root:thumbs,rootMargin:'250px'});
  const relayout=()=>{
   if(this.preview||!this.pdf||!box.clientWidth||!box.clientHeight)return;
   cancelAnimationFrame(this.layoutTick);
   this.layoutTick=requestAnimationFrame(()=>{if(!this.preview)this.layout()});
  };
  new ResizeObserver(relayout).observe(box);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)relayout()});
  window.addEventListener('pageshow',relayout);
  box.addEventListener('scroll',()=>{this.hide();if(!this.frame&&!this.preview)this.frame=requestAnimationFrame(()=>{this.frame=0;if(!this.preview)this.update()})},{passive:true});
  const textDrag=new TextDrag(box,pages);
  document.addEventListener('pointerdown',()=>{this.restoreSelection=null},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')this.restoreSelection=null});
  box.addEventListener('pointerdown',e=>{
   if(e.button!==0)return;
   this.selectionPieces=null;
   pages.classList.remove('pinnedSelection');
   this.drag=true;this.start=[e.x,e.y];
   if(this.focus){this.focus=null;this.paint()}
   this.hide();
  });
  box.addEventListener('contextmenu',e=>{
   const mark=this.hit(e);if(!mark)return;
   e.preventDefault();
   this.editMark(mark,{left:e.x,right:e.x,top:e.y,bottom:e.y});
  });
  window.addEventListener('pointercancel',()=>{this.drag=false});
  window.addEventListener('blur',()=>{this.drag=false});
  window.addEventListener('pointerup',e=>{
   if(!this.drag||e.button!==0)return;
   this.drag=false;
   const start=this.start,moved=textDrag.moved||Math.hypot(e.x-start[0],e.y-start[1])>=3;
   textDrag.finish(e);
   // Existing ink is passive on left clicks, including rapid repeated
   // clicks. A deliberate drag across that ink still selects fresh text.
   if(!moved&&this.hit(e)){getSelection().removeAllRanges();return}
   requestAnimationFrame(()=>{
    if(this.start!==start)return;
    const sel=getSelection();if(!sel.isCollapsed&&sel.rangeCount&&pages.contains(sel.anchorNode)){
     const range=sel.getRangeAt(0);
     const value=collect(range);
     if(value){
      const r=range.getBoundingClientRect();this.selectionPieces=value.pieces;
      this.select(value,r);
      return;
     }
    }
   })
  });
 }
 hit(e){
  const p=e.target.closest('.page');if(!p)return;
  const r=p.getBoundingClientRect(),u=(e.x-r.left)/r.width,v=(e.y-r.top)/r.height;
  // Adjacent highlighted lines can overlap. Prefer the closest centre,
  // keeping the most recent mark when two highlights share a baseline.
  let best=null,distance=Infinity;
  for(const mark of this.data().marks)for(const a of mark.pieces){
   if(a.page!=p.dataset.page)continue;
   for(const rect of a.rects){
    const [x,y,w,h]=this.list[a.page-1]?.inkBounds?.get(rect)||rect;
    if(u<x||u>x+w||v<y||v>y+h)continue;
    const d=Math.abs(v-y-h/2);
    if(d<=distance){distance=d;best=mark}
   }
  }
  return best;
 }
 async open(pdf,progress){
  // The first page may fail independently of the rest of the document.
  // Reserve a provisional page so rendering can recover or offer a retry.
  let dim;
  try{dim=(await timed(pdf.getPage(1),15000)).getViewport({scale:1})}
  catch{dim={width:612,height:792}}
  this.selectionPieces=null;pages.classList.remove('pinnedSelection');
  this.link(null);
  this.clearSearch();this.thumbWatch.disconnect();
  for(const p of this.list)this.free(p);
  if(this.pdf)this.pdf.destroy().catch(()=>{});
  this.pdf=pdf;this.list=[];this.focus=null;this.restoreSelection=null;this.ocrPages.clear();this.zoom=progress?.zoom||'width';
  this.page=clamp(Math.round(Number(progress?.page))||1,1,pdf.numPages);this.base=dim.width;
  this.initial={page:this.page,y:clamp(Number(progress?.y)||0,0,1),zoom:this.zoom};
  const pageNodes=document.createDocumentFragment(),tnodes=document.createDocumentFragment();
  for(let n=1;n<=pdf.numPages;n++){
   const node=el('div','page');node.dataset.page=n;
   const thumb=el('button','thumb');thumb.dataset.page=n;thumb.title='第 '+n+' 页';
   const mini=el('span','mini');mini.style.aspectRatio=dim.width+'/'+dim.height;thumb.append(mini,document.createTextNode(n));
   thumb.onclick=()=>{this.go(n);if(innerWidth<961)$('sidebar').hidden=true};
   pageNodes.append(node);tnodes.append(thumb);
   this.list.push({node,dim,thumb,mini,n,epoch:0});
  }
  pages.replaceChildren(pageNodes);thumbs.replaceChildren(tnodes);
  $('pageTotal').textContent=pdf.numPages;
  for(const p of this.list)this.thumbWatch.observe(p.thumb);
  this.layout(true);
  this.outline(pdf);
  // If layout changed while the first frame was painting, await the new
  // job. A page with a real error has its own retry control.
  while(this.pdf===pdf&&!this.initial){
   const active=this.list[this.page-1];
   if(!active?.rendering)break;
   await active.rendering;
  }
 }
 async measure(pdf){
  for(let i=0;i<this.list.length;i+=12){
   if(pdf!==this.pdf)return;
   const group=this.list.slice(i,i+12);
   const dims=await Promise.all(group.map(p=>pdf.getPage(p.n).then(g=>g.getViewport({scale:1})).catch(()=>null)));
   if(pdf!==this.pdf)return;
   group.forEach((p,j)=>{if(dims[j])this.size(p,dims[j])});
   await new Promise(r=>setTimeout(r,15));
  }
 }
 size(p,dim){
  p.dim=dim;
  p.node.style.width=Math.floor(dim.width*this.scale)+'px';p.node.style.height=Math.floor(dim.height*this.scale)+'px';
  p.node.style.setProperty('--total-scale-factor',this.scale);p.mini.style.aspectRatio=dim.width+'/'+dim.height;
 }
 async outline(pdf){
  const target=$('outline');target.replaceChildren();
  const items=await pdf.getOutline().catch(()=>null);if(pdf!==this.pdf)return;
  const append=(items,level)=>{for(const item of items||[]){
   const b=el('button');b.style.paddingLeft=6+level*10+'px';b.textContent=item.title;
   b.onclick=async()=>{try{let d=typeof item.dest==='string'?await pdf.getDestination(item.dest):item.dest;
    if(d)this.go(1+(typeof d[0]==='number'?d[0]:await pdf.getPageIndex(d[0])));else throw Error();
    if(innerWidth<961)$('sidebar').hidden=true;
   }catch{this.notice('此条目录未关联页码')}};target.append(b);append(item.items,level+1);
  }};append(items,0);
  if(!target.children.length){const p=el('p','hint');p.textContent='这份 PDF 没有内嵌目录。可通过缩略图或全文搜索定位。';target.append(p)}
 }
 async thumbnail(p){
  if(!p||p.thumbDrawn)return;p.thumbDrawn=true;const pdf=this.pdf;
  try{const g=await pdf.getPage(p.n);if(pdf!==this.pdf)return;
   const v=g.getViewport({scale:Math.min(315/p.dim.width,470/p.dim.height)}),c=el('canvas');
   c.width=Math.floor(v.width);c.height=Math.floor(v.height);await g.render({canvas:c,viewport:v}).promise;
   p.mini.prepend(c);this.thumbWatch.unobserve(p.thumb);
  }catch{p.thumbDrawn=false}
 }
 position(){
  if(this.initial)return {...this.initial};
  const p=this.list[this.page-1];return {zoom:this.zoom,page:this.page,y:p?.node.offsetHeight?clamp((box.scrollTop-p.node.offsetTop)/p.node.offsetHeight,0,1):0};
 }
 anchor(){
  const pos=this.position(),p=this.list[pos.page-1];
  // If the dominant page starts partway down the viewport, preserve that
  // distance instead of jumping past the bottom of the preceding page.
  return {...pos,gap:Math.max(0,p.node.offsetTop-box.scrollTop)};
 }
 targetScale(width,height,pad){
  let scale=typeof this.zoom==='number'?this.zoom:Math.min(2.05,(width-2*pad)/this.base);
  if(this.zoom==='page')scale=Math.min(scale,(height-42)/this.list[0].dim.height);
  return Math.max(.05,scale);
 }
 beginResize(){
  if(!this.list.length)return;
  this.hide();cancelAnimationFrame(this.layoutTick);
  const pad=parseFloat(getComputedStyle(pages).paddingLeft);
  const p=this.list[this.page-1];
  this.preview={width:box.clientWidth,height:box.clientHeight,sheet:pages.offsetWidth,pad,
   top:box.scrollTop,anchor:p.node.offsetTop-box.scrollTop,position:this.anchor()};
  pages.style.width=this.preview.sheet+'px';
  pages.style.minWidth='0';
 }
 previewResize(delta){
  const a=this.preview;if(!a||typeof this.zoom==='number')return;
  const w=a.width+delta;
  const scale=this.targetScale(w,a.height,a.pad),ratio=scale/this.scale;
  const x=(w-a.sheet*ratio)*.5;
  const y=(a.top+Math.max(0,a.anchor))*(1-ratio);
  pages.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+ratio+')';
  const percent=Math.round(scale*75)+'%';
  if($('percent').textContent!==percent)$('percent').textContent=percent;
 }
 endResize(){
  const a=this.preview;if(!a)return;
  this.preview=null;
  for(const key of ['width','min-width','transform'])pages.style.removeProperty(key);
  this.layout(false,a.position);
 }
 layout(force=false,anchor=null){
  if(!this.list.length||!box.clientWidth||!box.clientHeight)return;
  const initial=this.initial;
  if(initial)force=true;
  const scale=this.targetScale(box.clientWidth,box.clientHeight,parseFloat(getComputedStyle(pages).paddingLeft));
  if(!force&&Math.abs(scale-this.scale)<.0001){this.update();return}
  const pos=anchor||this.anchor();this.scale=scale;
  const selection=getSelection();
  if(!force&&!selection.isCollapsed&&pages.contains(selection.anchorNode)&&pages.contains(selection.focusNode))
   this.restoreSelection=collect(selection.getRangeAt(0));
  $('percent').textContent=Math.round(scale*75)+'%';
  for(const p of this.list){
   if(p.rendering||p.drawn||p.failed)this.free(p,!force);
   this.size(p,p.dim);
  }
  this.hide();
  if(initial){
   this.initial=null;
   this.go(initial.page,initial.y,true);
   const pdf=this.pdf,active=this.list[this.page-1];
   // Schedule background measurements behind the first visible frame.
   this.render(active).then(()=>{if(this.pdf===pdf)this.measure(pdf)});
   return;
  }
  if(!force){
   const p=this.list[pos.page-1];
   box.scrollTop=p.node.offsetTop+pos.y*p.node.offsetHeight-pos.gap;
   this.update();
   const original=this.restoreSelection;
   if(original){
    const targets=original.pieces.map(part=>this.list[part.page-1]);
    Promise.all(targets.map(page=>this.render(page))).then(()=>{
     if(this.restoreSelection!==original||targets.some(page=>!page.drawn))return;
     this.restoreSelection=null;
     const s=getSelection();
     if(!s.isCollapsed)return;
     const range=linkedRange(targets,original,{start:0,end:original.text.length});
     if(range){s.removeAllRanges();s.addRange(range)}
    });
   }
  }
 }
 free(p,preview=false){
  p.epoch++;p.paintJob?.cancel();p.textJob?.cancel();p.rendering=null;p.drawn=false;
  p.failed=false;p.message?.remove();p.message=null;
  p.node.classList.remove('rendered');
  if(preview&&p.node.querySelector('canvas')){
   p.node.querySelector('.textLayer')?.remove();
   p.node.classList.add('preview');
  }else{p.node.replaceChildren();p.node.classList.remove('preview')}
  p.inkBounds=null;
  p.ink=p.layer=p.paintJob=p.textJob=null;
 }
 setZoom(zoom){this.zoom=zoom;this.layout();this.changed()}
 step(by){this.setZoom(clamp((Math.round(this.scale*75/10)*10+by)/75,.3,5.33))}
 go(num,y=0,force=false){
  if(!this.list.length)return;
  num=clamp(Math.round(+num)||1,1,this.list.length);
  if(this.initial){this.page=this.initial.page=num;this.initial.y=y;return}
  const p=this.list[num-1];box.scrollTop=p.node.offsetTop+(y?y*p.node.offsetHeight:-18);
  this.update(force);this.jumpThumb(num);
 }
 jumpThumb(n){
  const t=this.list[n-1]?.thumb;if(t&&(t.offsetTop<thumbs.scrollTop+40||t.offsetTop+t.offsetHeight>thumbs.scrollTop+thumbs.clientHeight+34))thumbs.scrollTop=t.offsetTop-thumbs.clientHeight/2;
 }
 update(force=false){
  if(!this.list.length||this.initial||!box.clientWidth||!box.clientHeight)return;
  const top=box.scrollTop,H=box.clientHeight;
  const nearby=[];let current=1,max=0;
  for(const p of this.list){
   const y=p.node.offsetTop,b=y+p.node.offsetHeight;
   const visible=Math.min(b,top+H)-Math.max(top,y);
   if(visible>max){current=p.n;max=visible}
   if(visible>-H*.66)nearby.push(p);
   else if((p.drawn||p.rendering||p.node.classList.contains('preview'))&&visible<-2*H&&!this.drag)this.free(p);
  }
  this.render(this.list[current-1]);
  for(const p of nearby){
   if(p.n!==current)this.render(p);
   if(p.message)this.positionMessage(p);
  }
  if(current!==this.page||force){
   this.list[this.page-1]?.thumb.classList.remove('active');this.page=current;
   this.list[current-1].thumb.classList.add('active');this.jumpThumb(current);
  }
  if(document.activeElement!==$('pageNum'))$('pageNum').value=this.page;
  $('previous').disabled=this.page<=1;$('next').disabled=this.page>=this.list.length;
  this.status();this.changed();
 }
 status(){
  const p=this.list[this.page-1];$('scan').hidden=!p?.drawn||!!p.layer.textContent.trim();
  $('bookmark').classList.toggle('on',this.data().bookmarks.includes(this.page));
 }
 positionMessage(p){
  const r=p.node.getBoundingClientRect(),b=box.getBoundingClientRect(),s=p.message.style;
  const x=(Math.max(b.left,r.left)+Math.min(b.right,r.right))/2;
  const y=(Math.max(b.top,r.top)+Math.min(b.bottom,r.bottom))/2;
  s.left=clamp(x-r.left,0,r.width)+'px';s.top=clamp(y-r.top,0,r.height)+'px';
 }
 pageMessage(p,text,retry=false){
  p.message?.remove();
  const msg=p.message=el('div','pageStatus');
  msg.setAttribute('role','status');msg.textContent=text;
  if(retry){
   const button=el('button');button.type='button';button.textContent='重试';
   button.onpointerdown=e=>e.stopPropagation();
   button.onclick=()=>{
    if(this.list[p.n-1]!==p||!p.failed)return;
    this.free(p);this.render(p);
   };
   msg.append(button);
  }
  p.node.append(msg);this.positionMessage(p);
 }
 render(p,low=false){
  if(p.rendering)return p.rendering;
  if(p.drawn||p.failed)return Promise.resolve();
  const ep=++p.epoch;
  const wait=setTimeout(()=>{
   if(ep===p.epoch&&!p.node.querySelector('canvas'))this.pageMessage(p,'正在加载第 '+p.n+' 页…');
  },350);
  p.rendering=this.draw(p,ep,low).catch(err=>{
   if(ep!==p.epoch)return;
   console.error(err);p.failed=true;
   this.pageMessage(p,'第 '+p.n+' 页未能显示',true);
  }).finally(()=>{
   clearTimeout(wait);
   // An older, cancelled job must never clear the replacement job.
   if(ep===p.epoch)p.rendering=p.paintJob=p.textJob=null;
  });
  return p.rendering;
 }
 async draw(p,ep,low){
  let g,v,c;
  // Render into a detached surface. An opaque, uninitialised canvas is
  // black. Keep the existing preview until the replacement is complete.
  for(;;){
   try{
    g=await timed(this.pdf.getPage(p.n),30000);if(ep!==p.epoch)return;
    const dim=g.getViewport({scale:1});
    this.size(p,dim);
    if(p.n===1&&this.base!==dim.width){
     this.base=dim.width;this.layout();
     if(ep!==p.epoch)return;
    }
    v=g.getViewport({scale:this.scale});
    const density=Math.min(low?1:Math.max(1.65,devicePixelRatio),
     Math.sqrt((low?4000000:13500000)/(v.width*v.height)),(low?4096:8000)/Math.max(v.width,v.height));
    c=el('canvas');
    c.width=Math.max(1,Math.floor(v.width*density));c.height=Math.max(1,Math.floor(v.height*density));
    const ctx=c.getContext('2d',{alpha:false,willReadFrequently:true});
    if(!ctx||ctx.isContextLost?.())throw Error('无法创建页面画布');
    p.paintJob=g.render({canvas:c,viewport:v,transform:[density,0,0,density,0,0],background:'#fff'});
    await timed(p.paintJob.promise,45000);
    if(ep!==p.epoch)return;
    if(ctx.isContextLost?.())throw Error('页面画布已失效');
    p.paintJob=null;break;
   }catch(err){
    if(ep!==p.epoch)return;
    p.paintJob?.cancel();p.paintJob=null;
    if(c)c.width=0;
    if(low)throw err;
    low=true;
   }
  }
  const ink=el('div','inkLayer'),layer=el('div','textLayer');
  p.node.replaceChildren(c,ink,layer);p.node.classList.remove('preview');p.message=null;
  c.addEventListener('contextlost',()=>{
   if(ep!==p.epoch)return;
   this.free(p);
   if(!low)this.render(p,true);
   else{p.failed=true;this.pageMessage(p,'第 '+p.n+' 页显示中断',true)}
  },{once:true});
  // A malformed or unusually slow text stream must not discard the PDF
  // image. If extraction fails, leave the normal OCR control available.
  try{
   const lines=this.ocrPages.get(p.n);
   if(lines)ocrLayer(layer,lines,v);
   else{
    p.textJob=new pdfjs.TextLayer({textContentSource:g.streamTextContent(),container:layer,viewport:v});
    await timed(p.textJob.render(),15000);
   }
  }catch(err){
   if(ep!==p.epoch)return;
   console.warn(err);p.textJob?.cancel();layer.replaceChildren();
   if(this.page===p.n)this.notice('第 '+p.n+' 页的文字层未能加载，可使用「识别本页英文」。');
  }
  if(ep!==p.epoch)return;
  p.drawn=true;p.layer=layer;p.ink=ink;p.node.classList.add('rendered');p.textJob=null;
  this.paintPage(p);this.status();
 }
 paintPage(p){
  if(!p.drawn)return;
  const items=[];
  const add=(piece,cls,color,note)=>{
   if(piece?.rects.length)items.push({rects:piece.rects,cls,color,note});
  };
  const active=this.activePin?.();
  for(const pin of this.pins?.()||[]){
   if(pin!==active)add(pin.pieces?.find(a=>a.page===p.n),'readingPin');
  }
  add(active?.pieces?.find(a=>a.page===p.n),'readingPin activePin');
  for(const m of this.data().marks){
   const a=m.pieces.find(a=>a.page===p.n);if(a)add(a,'mark',this.color(m.color),!!m.note);
  }
  add(this.focus?.pieces?.find(a=>a.page===p.n),'focus');
  add(this.linked?.find(a=>a.page===p.n),'linked');
  if(this.hitResult?.n===p.n){
   const r=locateRange(p.layer,this.query,this.hitResult.i);if(r)add(collect(r)?.pieces[0],'match');
  }
  const guides=items.length?inkLines(p.layer,p.node.getBoundingClientRect()):[];
  p.inkBounds=fitInk(items.flatMap(item=>item.rects),guides);
  p.ink.replaceChildren();
  for(const {rects,cls,color,note} of items)
   drawRects(p.ink,rects.map(rect=>p.inkBounds.get(rect)),cls,color,note);
 }
 async link(original,match){
  const token=this.linkToken={};
  this.linked=null;
  for(const rect of pages.querySelectorAll('.inkLayer .linked'))rect.remove();
  if(!original?.pieces?.length)return;
  const selected=original.pieces.map(piece=>this.list[piece.page-1]);
  if(selected.some(p=>!p))return;
  if(selected.some(p=>!p.drawn))await Promise.all(selected.map(p=>this.render(p)));
  if(token!==this.linkToken||selected.some(p=>!p.drawn))return;
  const range=linkedRange(selected,original,match);
  const pieces=range&&collect(range)?.pieces;
  if(!pieces?.length)return;
  this.linked=pieces;
  for(const part of pieces)this.paintPage(this.list[part.page-1]);
  const rect=range.getClientRects()[0],view=box.getBoundingClientRect();
  if(!rect)return;
  const bottom=range.getBoundingClientRect().bottom;
  if(rect.top<view.top+3||rect.bottom>view.bottom-3||
    (bottom>view.bottom&&bottom-rect.top<box.clientHeight*.7)){
   box.scrollTop+=rect.top-view.top-box.clientHeight*.2;
  }
  if(rect.left<view.left||rect.left>view.right-25)box.scrollLeft+=rect.left-view.left-28;
  return {text:original.text.slice(match.start,match.end),page:pieces[0].page,pieces};
 }
 paint(){
  // Keep native selection for copying. Paint the committed range just once,
  // including when continuous mode is turned on just after selecting it.
  pages.classList.toggle('pinnedSelection',!!this.selectionPieces&&this.activePin?.()?.pieces===this.selectionPieces);
  for(const p of this.list){
   this.paintPage(p);
   const active=this.data().bookmarks.includes(p.n),icon=p.mini.querySelector('i');
   if(active&&!icon)p.mini.insertAdjacentHTML('beforeend',$('bookmark').innerHTML);
   if(!active)icon?.remove();
  }
  this.status();
 }
 async locate(value,flash=true){
  if(!value.page)return;
  const r=value.pieces?.[0]?.rects[0],p=this.list[value.page-1];
  if(!p)return;
  if(r&&value===this.activePin?.()){
   // The active pin is already highlighted. Preserve the reader's position
   // when the segment is in view instead of first jumping to the page top.
   if(!p.drawn){
    this.go(value.page,Math.max(0,r[1]-box.clientHeight*.24/p.node.offsetHeight));
    await this.render(p);
    if(this.activePin()!==value||p!==this.list[value.page-1])return;
   }
   const area=box.getBoundingClientRect(),page=p.node.getBoundingClientRect();
   const top=page.top+r[1]*page.height-area.top,left=page.left+r[0]*page.width-area.left;
   const last=value.pieces[0].rects.at(-1),end=page.top+(last[1]+last[3])*page.height-area.top;
   if(top<8||top>box.clientHeight*.7||(end>box.clientHeight-8&&top>box.clientHeight*.24))
    box.scrollTop+=top-box.clientHeight*.24;
   if(left<8||left+r[2]*page.width>box.clientWidth-8)box.scrollLeft+=left-28;
   return;
  }
  this.go(value.page);
  await this.render(p);
  if(r){
   const y=p.node.offsetTop+r[1]*p.node.offsetHeight;
   if(y>box.scrollTop+box.clientHeight*.7)box.scrollTop=y-box.clientHeight*.26;
   if(box.scrollWidth>box.clientWidth)box.scrollLeft=p.node.offsetLeft+r[0]*p.node.offsetWidth-45;
  }
  if(flash){this.focus=value;this.paint();setTimeout(()=>{if(this.focus===value){this.focus=null;this.paint()}},1800)}
 }
 rangeOnPage(n,text){const p=this.list[n-1];if(!p?.drawn)return null;const r=locateRange(p.layer,text);return r&&collect(r)}
 async ocr(run){
  const pdf=this.pdf,p=this.list[this.page-1];if(!p)return;
  const g=await pdf.getPage(p.n);const v=g.getViewport({scale:Math.min(3.5,2700/Math.max(p.dim.width,p.dim.height))});
  const c=el('canvas');c.width=Math.floor(v.width);c.height=Math.floor(v.height);await g.render({canvas:c,viewport:v}).promise;
  const lines=await run(c.toDataURL('image/png').split(',')[1]);
  if(pdf!==this.pdf)return;
  if(!lines.length)throw Error('未检测到英文，请检查扫描清晰度。');
  this.ocrPages.set(p.n,lines);this.free(p);await this.render(p);this.notice('识别完成，现在可以拖选英文了');
 }
 clearSearch(){this.findVersion++;this.hits=[];this.query='';this.hitResult=null;this.cursor=-1;$('results').textContent='';for(const p of this.list)this.paintPage(p)}
 async search(q){
  this.clearSearch();const ver=this.findVersion;this.query=q;
  const key=compact(q);if(!key)return;
  $('results').textContent='查找中';
  for(const p of this.list){
   if(ver!==this.findVersion)return;
   let text;
   const lines=this.ocrPages.get(p.n);
   if(lines)text=lines.flat().map(w=>w.t).join('');
   else{
    if(!p.index){const page=await this.pdf.getPage(p.n);p.index=compact((await page.getTextContent()).items.map(i=>i.str).join(''))}
    text=p.index;
   }
   if(ver!==this.findVersion)return;
   const parts=compact(text).split(key);
   for(let i=0;i<parts.length-1;i++)this.hits.push({n:p.n,i});
   if(this.hits.length&&this.cursor===-1)await this.navigate(1);
   if(ver!==this.findVersion)return;
   $('results').textContent=(this.cursor+1)+' / '+this.hits.length;
  }
 }
 async navigate(delta){
  if(!this.hits.length)return;
  this.cursor=(this.cursor+delta+this.hits.length)%this.hits.length;
  const hit=this.hitResult=this.hits[this.cursor];this.go(hit.n);
  const p=this.list[hit.n-1];await this.render(p);
  if(this.hitResult!==hit||!p.drawn)return;this.paint();
  const marker=p.ink.querySelector('.match');
  if(marker)marker.scrollIntoView({block:'center',inline:'nearest'});
  $('results').textContent=(this.cursor+1)+' / '+this.hits.length;
 }
}
export async function annotated(pdf,marks,color){
 if(!window.PDFLib)await new Promise((ok,no)=>{let script=el('script');script.src='./pdf/pdf-lib.min.js';script.onload=ok;script.onerror=no;document.head.append(script)});
 const {PDFDocument,PDFName,PDFHexString}=window.PDFLib;
 const out=await PDFDocument.load(await pdf.getData(),{updateMetadata:false});
 const byPage=new Map();
 for(const mark of marks)for(const piece of mark.pieces){
  if(!byPage.has(piece.page))byPage.set(piece.page,[]);
  byPage.get(piece.page).push(...piece.rects);
 }
 for(const [page,rects] of byPage)byPage.set(page,fitInk(rects));
 for(const m of marks)for(const piece of m.pieces){
  const i=piece.page-1,page=out.getPage(i),v=(await pdf.getPage(i+1)).getViewport({scale:1});
  const quad=[],xs=[],ys=[];
  for(const rect of piece.rects){
   const [x,y,w,h]=byPage.get(piece.page).get(rect);
   for(const [u,t]of [[x,y],[x+w,y],[x,y+h],[x+w,y+h]]){
    const [a,b]=v.convertToPdfPoint(u*v.width,t*v.height);quad.push(a,b);xs.push(a);ys.push(b);
   }
  }
  const rgb=color(m.color).slice(1).match(/../g).map(s=>parseInt(s,16)/255);
  const obj=out.context.obj({Type:'Annot',Subtype:'Highlight',Rect:[Math.min(...xs)-1,Math.min(...ys)-1,Math.max(...xs)+1,Math.max(...ys)+1],QuadPoints:quad,C:rgb,CA:.64,F:4,Contents:PDFHexString.fromText(m.note||''),T:PDFHexString.fromText('译页')});
  page.node.addAnnot(out.context.register(obj));
 }
 return out.save();
}

