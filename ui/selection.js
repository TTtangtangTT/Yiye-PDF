// PDF.js positions its text runs absolutely. In the blank part of a short
// line Chromium's native selection can jump several paragraphs. Resolve row
// first, then the character within that row, for the whole mouse gesture.
const cache=new WeakMap();
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
// Short lines can end closer to the opposite column than to their own last
// word. Infer a gutter only when it is supported by multiple full body rows.
function columns(rows,width){
 const gaps=[];
 for(const row of rows){
  const parts=row.runs;
  for(let i=1;i<parts.length;i++){
   const a=parts[i-1].right,b=parts[i].left;
   if(a<width*.33||b>width*.67||b-a<row.h*.78||b-a>width*.14)continue;
   if(a-parts[0].left<width*.18||parts.at(-1).right-b<width*.18)continue;
   gaps.push([a,b]);
  }
 }
 if(gaps.length<3)return null;
 const median=vals=>vals.sort((a,b)=>a-b)[vals.length>>1];
 const left=median(gaps.map(g=>g[0])),right=median(gaps.map(g=>g[1]));
 const middle=(left+right)/2;
 if(gaps.filter(([a,b])=>a<middle&&b>middle).length<3)return null;
 const split=side=>rows.map(row=>{
  if(row.runs.some(r=>r.left<middle&&r.right>middle))return row;
  const runs=row.runs.filter(run=>side==='left'?run.right<=middle:run.left>=middle);
  return runs.length?{...row,runs}:null;
 }).filter(Boolean);
 return {left,right,middle,leftRows:split('left'),rightRows:split('right')};
}
function rowsFor(layer,base){
 const cached=cache.get(layer);
 if(cached&&cached.width===base.width&&cached.height===base.height)return cached;
 const runs=[],range=new Range();
 for(const span of layer.querySelectorAll('span')){
  const n=span.firstChild;
  if(n?.nodeType!==Node.TEXT_NODE||!n.data.trim())continue;
  range.selectNodeContents(n);
  const r=range.getBoundingClientRect();
  if(!r.width||!r.height)continue;
  runs.push({n,left:r.left-base.left,right:r.right-base.left,
   top:r.top-base.top,bottom:r.bottom-base.top,mid:(r.top+r.bottom)/2-base.top,h:r.height});
 }
 runs.sort((a,b)=>a.mid-b.mid||a.left-b.left);
 const rows=[];
 for(const run of runs){
  let row=rows.at(-1);
  // Two long spans occupying the same horizontal space cannot be a
  // superscript and its base. PDF font bounds can be several times taller
  // than the actual baseline pitch, especially in dense tables.
  const dy=row?Math.abs(row.mid-run.mid):0;
  const crowded=row&&dy>Math.min(row.h,run.h)*.13&&row.runs.some(r=>{
   const overlap=Math.min(run.right,r.right)-Math.max(run.left,r.left);
   return overlap>Math.min(run.right-run.left,r.right-r.left,run.h)*.32;
  });
  if(!row||crowded||dy>Math.max(row.h,run.h)*.43){
   row={mid:run.mid,h:run.h,top:run.top,bottom:run.bottom,runs:[]};
   rows.push(row);
  }
  row.runs.push(run);
  if(run.h>row.h)Object.assign(row,{h:run.h,mid:run.mid,top:run.top,bottom:run.bottom});
 }
 for(const row of rows)row.runs.sort((a,b)=>a.left-b.left);
 const layout={width:base.width,height:base.height,rows,cols:columns(rows,base.width)};
 if(rows.length)cache.set(layer,layout);
 return layout;
}
// Reuse the drag hit-test measurements. Normalized run positions let saved
// highlights follow local line spacing without changing the saved selection.
export function inkLines(layer,base){
 if(!base.width||!base.height)return [];
 const layout=rowsFor(layer,base);
 return layout.lines??=layout.rows.flatMap(row=>row.runs.map(run=>[
  run.left/base.width,run.top/base.height,(run.right-run.left)/base.width,run.h/base.height
 ]));
}
function caretAt(run,x,base,leading=false){
 const n=run.n;
 if(x<=run.left)return [n,0];
 if(x>=run.right)return [n,n.length];
 // Measure rendered glyphs instead of assuming a constant character width.
 const range=new Range();
 let lo=0,hi=n.length;
 while(lo<hi){
  const i=(lo+hi)>>>1;
  range.setStart(n,i);range.setEnd(n,i+1);
  const r=range.getBoundingClientRect();
  // Keep a narrow initial such as "I" when the press lands on its stem.
  const divider=leading&&i===0?r.left+r.width*.82:(r.left+r.right)*.5;
  if(x+base.left<divider)hi=i;
  else lo=i+1;
 }
 if(lo>0&&lo<n.length&&n.data.charCodeAt(lo)>=0xdc00&&n.data.charCodeAt(lo)<=0xdfff)lo++;
 return [n,lo];
}
function lineStart(row,x){
 // A line may consist of many PDF runs. A word boundary inside the
 // line is not a paragraph indent. A wide gutter starts a new column.
 let first=row.runs[0];
 for(let i=1;i<row.runs.length;i++){
  const next=row.runs[i];
  if(next.left>x+row.h*.5)break;
  if(next.left-row.runs[i-1].right>row.h*.75)first=next;
 }
 return first;
}
function anchorRow(rows,x,y){
 // Opposite columns do not always share baselines. Exclude text far
 // from the press if there is a line under the pointer in this column.
 const nearby=rows.filter(r=>Math.abs(y-r.mid)<=r.h&&
  r.runs.some(a=>x>=a.left-r.h*.5&&x<=a.right+r.h*.5));
 const row=rowAt(nearby.length?nearby:rows,y,0);
 const next=nearby[nearby.indexOf(row)+1];
 if(!next||y<=row.mid)return row;
 const pitch=next.mid-row.mid,h=Math.min(row.h,next.h);
 // At the seam between two tight lines a click just before an indented
 // first character should not include the tail of the preceding line.
 if(pitch>h*1.16||y<next.mid-pitch*.66)return row;
 const first=lineStart(next,x),indent=first.left-lineStart(row,x).left;
 if(indent>=h*.20&&indent<=h*2.5&&x>=first.left-h*.5&&x<=first.left+h*.23)return next;
 return row;
}
function rowAt(rows,y,direction){
 if(!direction){
  return rows.reduce((a,b)=>Math.abs(b.mid-y)<Math.abs(a.mid-y)?b:a);
 }
 // In dense text the top of one glyph box can be ABOVE the centre of
 // the preceding line. Use the centres of both neighbours to constrain
 // where a drag switches rows. Keep the original guard for paragraph gaps.
 if(direction>0){
  for(let i=rows.length-1;i>0;i--){
   const r=rows[i],gap=r.mid-rows[i-1].mid;
   const edge=Math.max(r.top+Math.min(5,r.h*.20),r.mid-gap*.42);
   if(y>=edge)return r;
  }
  return rows[0];
 }
 for(let i=0;i<rows.length-1;i++){
  const r=rows[i],gap=rows[i+1].mid-r.mid;
  const edge=Math.min(r.bottom-Math.min(5,r.h*.20),r.mid+gap*.42);
  if(y<=edge)return r;
 }
 return rows.at(-1);
}
function pointOnPage(page,clientX,clientY,start){
 const layer=page.querySelector('.textLayer');
 if(!layer)return null;
 const base=page.getBoundingClientRect(),layout=rowsFor(layer,base);
 if(!layout.rows.length)return null;
 const x=clientX-base.left,y=clientY-base.top;
 const cols=layout.cols;
 let rows=layout.rows,side=null;
 if(cols){
  const samePage=start?.page===+page.dataset.page;
  side=x<cols.middle?'left':'right';
  if(samePage&&start.side&&x>cols.left&&x<cols.right)side=start.side;
  rows=side==='left'?cols.leftRows:cols.rightRows;
 }
 const direction=!start?0:(+page.dataset.page-start.page||Math.sign(y-start.row.mid));
 let row=start?rowAt(rows,y,direction):anchorRow(rows,x,y);
 // Starting near the edge of an overlapping row should still allow a
 // nearly horizontal drag. Reaching the next centre always crosses over.
 if(start?.page===+page.dataset.page&&start.side===side&&row!==start.row){
  const pitch=Math.abs(row.mid-start.row.mid);
  const drift=Math.min(Math.max(3,pitch*.17),pitch*.4);
  if(pitch<=Math.min(row.h,start.row.h)*1.16&&Math.abs(y-start.y)<drift)row=start.row;
 }
 let run=row.runs[0],distance=Infinity;
 for(const r of row.runs){
  const d=Math.max(r.left-x,0,x-r.right);
  if(d<distance){run=r;distance=d}
 }
 if(!start&&Math.abs(row.mid-y)>row.h*.98)return null;
 let caret;
 if(start&&direction>0&&y>=row.bottom) {
  // In a paragraph gap, finish the current line. Stop at a wide gutter
  // instead of picking up the beginning of another column on the same row.
  let i=row.runs.indexOf(run);
  while(i+1<row.runs.length&&row.runs[i+1].left-row.runs[i].right<row.h*1.45)i++;
  const last=row.runs[i].n;caret=[last,last.length];
 }else if(start&&direction<0&&y<=row.top){
  let i=row.runs.indexOf(run);
  while(i>0&&row.runs[i].left-row.runs[i-1].right<row.h*1.45)i--;
  caret=[row.runs[i].n,0];
 }else caret=caretAt(run,x,base,!start&&run===lineStart(row,x));
 return {page:+page.dataset.page,row,caret,side,y};
}
function targetPage(pages,y,direction){
 const visible=pages.querySelectorAll('.page.rendered');
 let last=null;
 for(const page of visible){
  const r=page.getBoundingClientRect();
  if(y<r.top)return (direction>0&&last)||page;
  if(y<=r.bottom)return page;
  last=page;
 }
 return last;
}
export class TextDrag {
 constructor(box,pages){
  this.box=box;this.pages=pages;
  box.addEventListener('pointerdown',e=>{
   this.cancel();
   this.pointer=e.pointerType==='mouse'&&e.button===0?e.pointerId:null;
  });
  box.addEventListener('mousedown',e=>{
   if(this.pointer===null||e.button!==0||e.detail>1||e.shiftKey)return;
   const page=e.target.closest('.page.rendered');
   if(!page||!e.target.closest('.textLayer'))return;
   const start=pointOnPage(page,e.clientX,e.clientY);
   // In a large empty margin suppress native selection as well.
   e.preventDefault();box.focus({preventScroll:true});getSelection().removeAllRanges();
   if(!start)return;
   this.start=start;this.x0=e.clientX;this.y0=e.clientY;
  });
  window.addEventListener('pointermove',e=>{
   if(!this.start||this.pointer!==e.pointerId||!(e.buttons&1))return;
   if(!this.moved&&Math.hypot(e.clientX-this.x0,e.clientY-this.y0)<3)return;
   if(!this.moved&&box.setPointerCapture)box.setPointerCapture(e.pointerId);
   this.moved=true;this.x=e.clientX;this.y=e.clientY;this.update();
   if(!this.frame)this.frame=requestAnimationFrame(t=>this.scroll(t));
  });
  window.addEventListener('pointercancel',()=>this.cancel());
  window.addEventListener('blur',()=>this.cancel());
 }
 update(){
  const start=this.start;
  if(!start?.caret[0].isConnected)return;
  const page=targetPage(this.pages,this.y,this.y-this.y0);if(!page)return;
  const end=pointOnPage(page,this.x,this.y,start);if(!end)return;
  const sel=getSelection(),[a,b]=start.caret,[c,d]=end.caret;
  if(sel.anchorNode!==a||sel.anchorOffset!==b||sel.focusNode!==c||sel.focusOffset!==d)
   sel.setBaseAndExtent(a,b,c,d);
 }
 scroll(time){
  this.frame=0;
  if(!this.start||!this.moved)return;
  const r=this.box.getBoundingClientRect();
  const edge=this.y>r.bottom-8?this.y-r.bottom+8:this.y<r.top+8?this.y-r.top-8:0;
  if(!edge||this.x<r.left||this.x>r.right){this.since=0;return}
  if(!this.since)this.since=time;
  if(time-this.since>200){
   this.box.scrollTop+=clamp(edge*.45,-12,12);
   this.update();
  }
  this.frame=requestAnimationFrame(t=>this.scroll(t));
 }
 finish(e){
  if(this.moved&&this.pointer===e.pointerId){
   this.x=e.clientX;this.y=e.clientY;this.update();
  }
  this.cancel();
 }
 cancel(){
  if(this.frame)cancelAnimationFrame(this.frame);
  this.frame=this.since=0;this.moved=false;this.start=null;this.pointer=null;
 }
}
