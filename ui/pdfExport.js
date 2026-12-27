import {call,download} from './common.js';
import {pageLayout,textOf,slotKey} from './pageLayout.js';
import {removeTranslatedText} from './pageInk.js';
import {measurer,fitBlock,fitParagraph,companionSheets} from './typeset.js';
import {recoverRuns} from './recoverRuns.js';

export const layoutVersion=2;

let loading;
async function library(){
 if(!window.PDFLib){
  loading??=new Promise((ok,no)=>{
   const script=document.createElement('script');
   script.src='./pdf/pdf-lib.min.js';script.onload=ok;
   script.onerror=()=>{loading=null;no(Error('无法加载 PDF 组件，请检查解压目录。'))};
   document.head.append(script);
  });
  await loading;
 }
 return window.PDFLib;
}

export async function checkExport(pdf){
 const meta=await pdf.getMetadata().catch(()=>null);
 if(meta?.info?.EncryptFilterName)throw Error('这份 PDF 已加密，无法导出译文 PDF。可点击「翻译全文」，完成后导出双语笔记。');
 await library();
}

async function printSheets(sheets,signal,lib){
 signal.throwIfAborted();
 if(document.getElementById('pdfPrint'))throw Error('正在处理上一次导出，请稍后重试。');
 const root=document.createElement('div');root.id='pdfPrint';
 const svg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const sheet of sheets){
  const page=svg('svg');
  page.setAttribute('viewBox','0 0 '+sheet.width+' '+sheet.height);
  page.setAttribute('preserveAspectRatio','none');
  for(const {x,y,w,h} of sheet.masks||[]){
   const rect=svg('rect');
   rect.setAttribute('x',x);rect.setAttribute('y',y);
   rect.setAttribute('width',w);rect.setAttribute('height',h);
   rect.setAttribute('fill','#fff');page.append(rect);
  }
  for(const line of sheet.lines){
   const t=svg('text');
   t.textContent=line.text;
   t.setAttribute('font-family',line.style.font);
   t.setAttribute('font-weight',line.style.bold?'700':'400');
   t.setAttribute('font-size',line.size);
   if(line.tracking)t.setAttribute('letter-spacing',line.tracking);
   t.setAttribute('fill',line.colour);
   t.setAttribute('transform','translate('+line.x+' '+line.y+') scale('+line.ratio+' 1)');
   page.append(t);
  }
  root.append(page);
 }
 document.body.append(root);
 try{
  await document.fonts.ready;
  signal.throwIfAborted();
  const bytes=await call('printLayer');
  signal.throwIfAborted();
  const result=await lib.PDFDocument.load(bytes,{updateMetadata:false});
  if(result.getPageCount()!==sheets.length)throw Error('译文排版页数与原稿不符，已停止导出。请更新 WebView2 后重试。');
  return result;
 }finally{root.remove()}
}
async function addSheets(out,sheets,signal,lib){
 if(!sheets.length)return;
 const layer=await printSheets(sheets,signal,lib);
 const embed=await out.embedPages(layer.getPages());
 for(const [index,sheet] of sheets.entries()){
  const {width,height,view}=sheet;
  if(!view){
   out.addPage([width,height]).drawPage(embed[index],{width,height});
   continue;
  }
  const page=out.getPage(sheet.n-1);
  const [x,y]=view.convertToPdfPoint(0,height);
  const [x1,y1]=view.convertToPdfPoint(width,height);
  const [x2,y2]=view.convertToPdfPoint(0,0);
  const w=Math.hypot(x1-x,y1-y),h=Math.hypot(x2-x,y2-y);
  page.drawPage(embed[index],{x,y,width:w,height:h,rotate:lib.degrees(Math.atan2(y1-y,x1-x)*180/Math.PI)});
 }
 sheets.length=0;
}

// One page may have been translated before the writer knew its geometry.
// Store a separate print map so that the original side-by-side notes survive.
export function resolveRuns(row,blocks){
 const source=textOf(blocks);
 for(const saved of [row.printMap,row]){
  if(saved?.sourceKey&&saved.sourceKey!==slotKey(blocks))continue;
  if(saved?.text!==source||!Array.isArray(saved.runs)||saved.runs.length!==blocks.length||
    !saved.runs.every((s,i)=>s==null||typeof s==='string'&&!blocks[i].keep))continue;
  // Old and new runs can join to the same source even when a variable moved
  // from prose into a protected formula. Check the translated boundary too.
  if(saved===row?textOf(blocks,saved.runs)===row.translation:saved.version===layoutVersion)return saved.runs;
 }
 return null;
}
export function needsLayout(row){
 return !!row?.translation&&!row.ocr&&(row.printMap?.version===layoutVersion?
  !!row.printMap.partial:row.layoutVersion!==layoutVersion);
}
export async function planLayout(pdf,set,signal,status){
 const plan={pages:[],matches:0,missing:0,unreadable:[]};
 let measure;
 for(const row of Object.values(set.pages)){
  if(!needsLayout(row))continue;
  const {n}=row;
  signal.throwIfAborted();
  status('正在核对第 '+n+' 页的栏位和公式');
  const layout=await pageLayout(pdf,n).catch(()=>null);
  signal.throwIfAborted();
  if(!layout){plan.unreadable.push(n);continue}
  const {blocks}=layout;
  const direct=resolveRuns(row,blocks);
  if(direct&&!row.printMap?.partial)continue;
  // A legacy translation may have moved a whole clause across a formula.
  // Count it as reusable only if it fits at its actual destination.
  const runs=direct?.slice()||recoverRuns(row,blocks,(b,t)=>!!fitBlock(b,t,measure??=measurer()));
  const pending=[];
  for(const [i,b] of blocks.entries()){
   if(b.keep)continue;
   if(runs[i])plan.matches++;
   else pending.push(i);
  }
  plan.missing+=pending.length;
  plan.pages.push({n,blocks,runs,pending});
  await new Promise(ok=>setTimeout(ok,0));
 }
 return plan;
}
function masksFor(slots,removed){
 const masks=[];
 for(const s of slots){
  if(s.ids.every(id=>removed.has(id)))continue;
  // For combined /Form text or uncommon encodings, only cover the specific
  // prose line. Never erase the entire paragraph's bounding rectangle.
  const gap=Math.min(.45,s.h*.04);
  masks.push({x:s.x-gap,y:s.y-s.h*.815,w:s.end-s.x+2*gap,h:s.h*1.08});
 }
 return masks;
}
async function composePage(pdf,out,row,measure,lib){
 const n=row.n;
 if(row.ocr)return {extra:[row.translation]};
 const layout=await pageLayout(pdf,n).catch(()=>null);
 if(!layout)return {extra:[],unplaced:true};
 const {view,blocks,ink}=layout;
 const runs=resolveRuns(row,blocks);
 if(!runs)return {extra:[],unplaced:true};
 function arrange(flow){
  const lines=[],slots=[],ids=new Set(),moves=new Map();
  let skipped=0;
  function replace(b){
   slots.push(...b.slots);
   for(const s of b.slots)for(const id of s.ids)ids.add(id);
  }
  const fixed=part=>part?.keep&&!part.atom;
  for(let i=0;i<blocks.length;i++){
   const b=blocks[i];
   if(flow&&b.paragraph!=null&&!fixed(b)&&(blocks[i-1]?.paragraph!==b.paragraph||fixed(blocks[i-1]))){
    let end=i+1;
    while(blocks[end]?.paragraph===b.paragraph&&!fixed(blocks[end]))end++;
    // Following text may flow away from an anchored symbol. Text leading
    // into one must still arrive at its original position.
    if(end>i+1&&blocks[end]?.paragraph!==b.paragraph){
     const group=blocks.slice(i,end);
     const fit=fitParagraph(group,runs.slice(i,end),measure,ink);
     if(fit){
      for(const [index,motion] of fit.moves)moves.set(index,motion);
      for(const part of group)if(!part.keep)replace(part);
      lines.push(...fit.lines);i=end-1;continue;
     }
    }
   }
   if(b.keep)continue;
   if(!runs[i]){skipped++;continue}
   if(runs[i].trim()===b.text.trim())continue;
   const fit=fitBlock(b,runs[i],measure,ink);
   if(!fit){skipped++;continue}
   lines.push(...fit);replace(b);
  }
  if(!lines.length)return {extra:[],skipped};
  const removed=removeTranslatedText(out,out.getPage(n-1),ink,ids,lib,moves);
  if(!removed)return null;
  const masks=masksFor(slots,removed);
  return {sheet:{view,n,width:view.width,height:view.height,lines,masks},extra:[],skipped};
 }
 return arrange(true)||arrange(false);
}

export async function exportTranslation(pdf,set,file,signal,status){
 const lib=await library();
 let out;
 try{out=await lib.PDFDocument.load(await pdf.getData(),{updateMetadata:false})}
 catch{throw Error('无法写入这份 PDF 的副本。请检查文件是否加密或损坏，仍可导出双语笔记。')}
 const count=out.getPageCount(),measure=measurer();
 const sheets=[],extras=[],missing=[];
 let placed=0,companion=0,kept=0;
 const affected=[];
 for(let i=set.from;i<=set.to;i++){
  signal.throwIfAborted();
  const row=set.pages[i];
  if(!row?.translation){missing.push(i);continue}
  status('正在排版第 '+i+' 页');
  const {sheet,extra,skipped,unplaced}=await composePage(pdf,out,row,measure,lib);
  signal.throwIfAborted();
  if(unplaced)missing.push(i);
  if(skipped){kept+=skipped;affected.push(i)}
  if(sheet){sheets.push(sheet);placed++}
  if(extra.length)extras.push({n:i,extra});
  if(sheets.length>=16)await addSheets(out,sheets,signal,lib);
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 for(const {n,extra} of extras){
  for(const s of companionSheets(n,extra,measure)){
   signal.throwIfAborted();sheets.push(s);companion++;
   if(sheets.length>=16)await addSheets(out,sheets,signal,lib);
  }
 }
 if(!placed&&!companion)throw Error('没有能排入原版面的译文。请补译、重新翻译或导出双语笔记。扫描件可启用英文 OCR。');
 status('正在合成 PDF');
 await addSheets(out,sheets,signal,lib);
 signal.throwIfAborted();
 if(out.getPageCount()!==count+companion)throw Error('导出页数不符，已保留原 PDF。');
 const data=await out.save({updateFieldAppearances:false,objectsPerTick:60});
 signal.throwIfAborted();
 const pages=set.from===1&&set.to===count?'':'（第 '+set.from+'–'+set.to+' 页）';
 download(file.replace(/\.pdf$/i,'')+' - 译文'+pages+'.pdf',data,'application/pdf');
 const affectedLabel=affected.length>8?affected.slice(0,8).join('、')+' 等页':affected.join('、')+' 页';
 return [placed?'已按原版式排入 '+placed+' 页':'',companion?'另有 '+companion+' 页 OCR 译文附在文末':'',
  kept?'第 '+affectedLabel+'共 '+kept+' 处保留原文，可对照双语笔记':'',
  missing.length?missing.length+' 页未译或无法定位，已保留原页':''].filter(Boolean).join('，');
}
