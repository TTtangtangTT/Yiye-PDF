import {call,download} from './common.js';
import {pageLayout,textOf} from './pageLayout.js';
import {removeTranslatedText} from './pageInk.js';
import {measurer,fitBlock,companionSheets} from './typeset.js';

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

// Legacy results have no placement map. Only reuse one-to-one paragraphs.
// If boundaries changed, preserve the original page and include the saved
// translation in a companion sheet without making another API request.
function resolveRuns(row,blocks){
 if(row.runs?.length===blocks.length&&row.text===textOf(blocks))return row.runs;
 const source=row.text.split(/\n\s*\n/),target=row.translation.split(/\n\s*\n/);
 if(source.length!==target.length||blocks.length!==source.length)return null;
 const compact=s=>s.replace(/\s/g,'').normalize('NFKC');
 if(!blocks.every((b,i)=>compact(b.text)===compact(source[i])))return null;
 return target;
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
 if(!layout)return {extra:[row.translation]};
 const {view,blocks,ink}=layout;
 const runs=resolveRuns(row,blocks);
 if(!runs)return {extra:[row.translation]};
 const extra=[],lines=[],slots=[],ids=new Set();
 for(const [i,b] of blocks.entries()){
  if(b.keep||!runs[i]||runs[i].trim()===b.text.trim())continue;
  const fit=fitBlock(b,runs[i],measure);
  if(!fit){extra.push(runs[i]);continue}
  lines.push(...fit);slots.push(...b.slots);
  for(const s of b.slots)for(const id of s.ids)ids.add(id);
 }
 if(!lines.length)return {extra};
 const removed=removeTranslatedText(out,out.getPage(n-1),ink,ids,lib);
 const masks=masksFor(slots,removed);
 return {sheet:{view,n,width:view.width,height:view.height,lines,masks},extra};
}

export async function exportTranslation(pdf,set,file,signal,status){
 const lib=await library();
 let out;
 try{out=await lib.PDFDocument.load(await pdf.getData(),{updateMetadata:false})}
 catch{throw Error('无法写入这份 PDF 的副本。请检查文件是否加密或损坏，仍可导出双语笔记。')}
 const count=out.getPageCount(),measure=measurer();
 const sheets=[],extras=[],missing=[];
 let placed=0,companion=0;
 for(let i=set.from;i<=set.to;i++){
  signal.throwIfAborted();
  const row=set.pages[i];
  if(!row?.translation){missing.push(i);continue}
  status('正在排版第 '+i+' 页');
  const {sheet,extra}=await composePage(pdf,out,row,measure,lib);
  signal.throwIfAborted();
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
 if(!placed&&!companion)throw Error('没有可写入 PDF 的译文。请检查所选语言和页码，扫描件可尝试开启英文 OCR。');
 status('正在合成 PDF');
 await addSheets(out,sheets,signal,lib);
 signal.throwIfAborted();
 if(out.getPageCount()!==count+companion)throw Error('导出页数不符，已保留原 PDF。');
 const data=await out.save({updateFieldAppearances:false,objectsPerTick:60});
 signal.throwIfAborted();
 const pages=set.from===1&&set.to===count?'':'（第 '+set.from+'–'+set.to+' 页）';
 download(file.replace(/\.pdf$/i,'')+' - 译文'+pages+'.pdf',data,'application/pdf');
 return [placed?'已按原版式排入 '+placed+' 页':'',companion?'另有 '+companion+' 页译文附在文末':'',
  missing.length?missing.length+' 页未译，已保留原页':''].filter(Boolean).join('，');
}
