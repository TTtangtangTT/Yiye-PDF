import {$,call,copy,ask,download,store,notice,fail,button,icon,modal,close} from './common.js';
import {extractPage} from './paper.js';
import {pageLayout,textOf,slotKey} from './pageLayout.js';
import {translatePage} from './pageTranslation.js';
import {exportTranslation,checkExport,planLayout,needsLayout,layoutVersion} from './pdfExport.js';
import {translateBlocks,pairName,localPair,localError} from './translate.js';

async function recognize(pdf,n,signal){
 const p=await pdf.getPage(n),v=p.getViewport({scale:1});
 const view=p.getViewport({scale:Math.min(3,2450/Math.max(v.width,v.height))});
 const c=document.createElement('canvas');
 c.width=Math.ceil(view.width);c.height=Math.ceil(view.height);
 try{
  signal.throwIfAborted();
  const task=p.render({canvas:c,viewport:view,background:'white'});
  const cancel=()=>task.cancel();
  signal.addEventListener('abort',cancel,{once:true});
  try{await task.promise}finally{signal.removeEventListener('abort',cancel)}
  signal.throwIfAborted();
  return await call('ocr',{img:c.toDataURL('image/png').split(',')[1]});
 }finally{c.width=c.height=0}
}
const numberList=s=>(s.match(/\d+(?:\.\d+)?/g)||[]).sort().join('|');
const engineLabel=c=>c.mode==='local'?'本地离线 · OPUS-MT':c.model;
const identity=(c,pair)=>JSON.stringify([c.mode,c.mode==='local'?'offline':c[c.mode]?.endpoint,engineLabel(c),pair.source,pair.target]);

function chooseRecovery(plan,engine,lang,canReuse,signal){
 return new Promise(resolve=>{
  modal('恢复旧译文的排版','<div class="repairInfo"><p id="recoverySummary"></p><p id="recoveryCost"></p></div>'+
   '<div class="actions repairActions"><button id="repairCancel">取消</button><button id="repairReuse" class="lineBtn">仅排入已匹配译文</button>'+
   '<button id="repairFill" class="primary">补译并导出</button></div>');
  const local=engine.mode==='local',fillable=(!local||localPair(lang))&&plan.missing>0;
  $('recoverySummary').textContent='原记录缺少部分版面信息。已匹配 '+plan.matches+' 处正文，另有 '+plan.missing+' 处需要补译。'+
    (canReuse?'只排入已匹配的译文时，其余内容保留原文，不调用模型。':'')+
    (plan.unreadable.length?'有 '+plan.unreadable.length+' 页无法定位，将保留原页。':'');
  $('recoveryCost').textContent=fillable?
   '补译使用'+engineLabel(engine)+'（'+pairName(lang)+'）。'+(local?'在本机完成。':'仅将待补译的正文和匹配术语发给该服务，可能产生 API 费用。')+
   '原来的双语笔记会保留。':plan.missing?'当前离线模型不支持原翻译方向。可切换模型后再补译。':'参考文献、公式和图表保留原样。';
  $('repairReuse').hidden=!canReuse;
  $('repairFill').hidden=!fillable;
  let answer='cancel';
  const cancel=()=>{if($('repairCancel'))close()};
  $('repairCancel').onclick=cancel;
  $('repairReuse').onclick=()=>{answer='reuse';close()};
  $('repairFill').onclick=()=>{answer='fill';close()};
  $('modal').addEventListener('close',()=>{
   signal.removeEventListener('abort',cancel);resolve(answer);
  },{once:true});
  signal.addEventListener('abort',cancel,{once:true});
  $('repairCancel').focus();
 });
}

export function installWhole({viewer,settings,pair,terms,beforeStart,loading}){
 const pane=$('paperPane');
 pane.innerHTML='<div class="wholePanel">'+
  '<div class="row wholeTop"><h3>全文翻译</h3><span id="wholeTotal"></span><span class="flex"></span><button id="wholeReset" hidden>重新开始</button></div>'+
  '<div id="wholeRange" class="row"><label for="wholeFrom">页码</label><input id="wholeFrom" type="number" min="1" value="1" aria-label="起始页"><span>至</span><input id="wholeTo" type="number" min="1" aria-label="结束页"><button id="allPages">全部</button></div>'+
  '<label class="ocrOption"><input type="checkbox" id="wholeOcr">无文字页尝试本机英文 OCR</label>'+
  '<p id="wholeHint" class="hint"></p><progress id="wholeProgress" value="0" max="1" aria-label="整篇翻译进度"></progress>'+
  '<div id="wholeStatus" role="status"></div><button class="primary" id="wholePdf"><span>翻译并导出 PDF</span></button>'+
  '<button id="reuseLayout" class="lineBtn" hidden>按原版式导出已译页</button>'+
  '<div class="row wholeButtons"><button class="lineBtn" id="wholeStart">翻译全文</button><button id="wholePause" class="lineBtn" hidden>暂停</button><button id="wholeExport" class="lineBtn" disabled>导出双语笔记</button></div>'+
  '<details id="wholePdfInfo"><summary>PDF 如何保留原排版？</summary><p>中文从原段落起点按栏宽换行，行内短公式可随正文整体换行。独立公式、图表和页码留在原处。旧译文缺少位置时，可选择补译或只排入能匹配的部分。无法定位或放不下的文字保留原文，译文可在双语笔记中查看。扫描件的 OCR 译文另附在文末。只翻译部分页时，其他页保持原样。</p></details></div>'+
  '<div id="wholeReview" hidden><div class="row"><button id="wholePrev" aria-label="上一页译文">‹</button><select id="wholeSelect" aria-label="已翻译页面"></select><button id="wholeNext" aria-label="下一页译文">›</button><span class="flex"></span><button id="wholeJump">原页</button><button id="wholeCopy">复制</button></div>'+
  '<div id="wholeBy"></div><details><summary>查看原文</summary><div id="wholeOriginal" dir="auto"></div></details><div id="wholeText" dir="auto"></div></div>';
 let key='',boundPdf=null,set=null,task=null,page=0,total=0,msg='',detail='',follow=true,loaded=false,saving=Promise.resolve();
 const clear=button('trash-2','清除本篇全文翻译',()=>clearTask().catch(fail));
 $('wholePdf').prepend(icon('download'));
 clear.id='wholeClear';clear.hidden=true;
 $('wholeReset').after(clear);
 const available=()=>loaded&&!loading()&&viewer.pdf===boundPdf;
 const range=()=>({from:Number($('wholeFrom').value),to:Number($('wholeTo').value)});
 const size=()=>set?set.to-set.from+1:0;
 const rows=()=>Object.values(set?.pages||{});
 const prior=()=>rows().filter(r=>r.translation).length;
 const matched=()=>set?.identity===identity(settings(),pair());
 const getPage=()=>set?.pages[page];
 const fileKey=()=>'translation-v1:'+key;
 let unsaved=null;
 function write(online){
  if(!key||!set)return;
  const record=set;
  const pending=saving=store(fileKey(),record);
  return pending.then(()=>{
   if(saving===pending)unsaved=null;
  },()=>{
   if(saving===pending)unsaved=record;
   if(online)throw Error('无法保存进度，已停止后续请求。请先导出已译页面，再检查本地存储空间。');
   notice('本地存储不足，请尽快导出已译页面。');
  });
 }
 function dismissStatus(){
  const toast=$('toast');
  if(msg&&toast?.textContent===msg)toast.hidden=true;
 }
 async function askDuringTask(engine,signal,title,description,caption){
  signal.throwIfAborted();
  if($('modal').open||settings().revision!==engine.revision)return false;
  const answer=ask(title,description,caption),content=$('askText');
  const cancel=()=>{if($('askText')===content)close()};
  signal.addEventListener('abort',cancel,{once:true});
  try{
   const accepted=await answer;
   signal.throwIfAborted();
   if(settings().revision!==engine.revision)throw Error('模型已更改，请确认后继续。');
   return !!accepted;
  }finally{signal.removeEventListener('abort',cancel)}
 }
 function retryOptions(n,engine,signal,report,approved){
  return {
   retryProgress:(done,total)=>report('第 '+n+' 页 · 重试未匹配段落 '+(done+1)+' / '+total),
   confirmRetry(reason,count,maxCalls,resuming){
    signal.throwIfAborted();
    // The resume confirmation covers just this saved batch. A later
    // malformed answer always needs its own, newly bounded approval.
    if(resuming&&approved?.n===n&&approved.retrySlots.length===count&&approved.retryCalls===maxCalls){
     approved=null;return true;
    }
    const method=count>4?'先分成小批，仍无法匹配时逐段翻译':'逐段翻译';
    return askDuringTask(engine,signal,'第 '+n+' 页有 '+count+' 段待重试',reason+' 只将这 '+count+' 段和匹配术语交给 '+engine.model+
     '，'+method+'。最多再请求 '+maxCalls+' 次，可能产生额外 API 费用。取消会暂停任务，已匹配的译文会保留。','分批重试');
   }
  };
 }
 function review(newRow){
  const items=rows(),r=getPage();
  $('wholeReview').hidden=!r;
  if(!r){
   $('wholeSelect').replaceChildren();
   $('wholeText').textContent=$('wholeOriginal').textContent=$('wholeBy').textContent='';
   return;
  }
  const select=$('wholeSelect'),option=it=>new Option('第 '+it.n+' 页'+(it.error?' · 未译':''),it.n);
  if(newRow&&newRow.n===items.at(-1).n&&select.options.length===items.length-1)select.add(option(newRow));
  else select.replaceChildren(...items.map(option));
  $('wholeSelect').value=String(page);
  $('wholePrev').disabled=page===items[0].n;$('wholeNext').disabled=page===items.at(-1).n;
  if(newRow&&newRow.n!==page)return;
  $('wholeBy').textContent=pairName(set.pair)+' · '+(set.engine||'已保存译文')+(r.ocr?' · OCR':'')+(r.warn?' · 数字需核对':'')+(r.formulas?' · 公式保留':'')+(r.missed?' · '+r.missed+' 段保留原文':'')+(r.unchanged?' · 本页保留原文':'');
  $('wholeReview').querySelector('details').hidden=!r.text;
  $('wholeOriginal').textContent=r.text||'';
  $('wholeText').textContent=r.error||r.translation;
  $('wholeText').classList.toggle('error',!!r.error);
  $('wholeCopy').disabled=!r.translation;
 }
 function changePage(n){
  if(!set?.pages[n])return;
  follow=false;page=+n;review();
 }
 $('wholeSelect').onchange=()=>changePage($('wholeSelect').value);
 for(const [id,delta] of [['wholePrev',-1],['wholeNext',1]]){
  $(id).onclick=()=>{const nums=rows().map(r=>r.n);changePage(nums[nums.indexOf(page)+delta])};
 }
 $('wholeJump').onclick=()=>viewer.go(page);
 $('wholeCopy').onclick=()=>copy(getPage()?.translation);
 function show(){
  const c=settings(),running=!!task,done=prior(),all=size(),missed=rows().length-done;
  const {from,to}=range(),changed=set&&(!matched()||from!==set.from||to!==set.to);
  const complete=!!all&&done===all;
  $('wholeTotal').textContent=total?'共 '+total+' 页':'';
  const old=rows().some(needsLayout);
  $('wholeHint').textContent=complete&&!changed?(old?'将按原文检查旧译文的栏位和公式。需要补译时会先询问。':'使用已保存的译文导出，不会重新翻译。'):c.mode==='local'?'本机翻译，逐页保存。译文 PDF 保留原页图表和识别出的公式。':'正文将发送给 '+c.model+'，可能产生 API 费用。';
  $('wholeProgress').hidden=!set;
  $('wholeProgress').max=all||1;$('wholeProgress').value=done;
  const status=task?.repairing?'正在补译':task?.exporting?'正在导出':complete?'已完成':running?'正在翻译':all&&rows().length===all?'部分页面未译':set?'已暂停':'';
  const draft=!running&&!changed?set?.draft:null;
  const saved=draft?.runs?.filter(Boolean).length;
  const partial=draft?'第 '+draft.n+' 页'+(saved?'已保存 '+saved+' 段':'')+(draft.retrySlots?.length?'，'+draft.retrySlots.length+' 段待重试':''):'';
  $('wholeStatus').textContent=[status,set?done+' / '+all+' 页':'',missed?missed+' 页未译':'',detail,msg||partial].filter(Boolean).join(' · ');
  $('wholeStart').hidden=running||(complete&&!changed);
  $('wholePause').hidden=!running;
  $('wholePause').textContent=task?.exporting?'取消导出':'暂停';
  $('wholePdf').hidden=running;
  $('wholePdf').disabled=!available()||!total;
  $('reuseLayout').hidden=running||!available()||!old||complete&&!changed;
  $('wholePdf').querySelector('span').textContent=complete&&!changed?(old?'按原版式导出译文 PDF':'导出译文 PDF'):
   set&&!changed&&(prior()||draft)?'继续翻译并导出 PDF':from===1&&to===total?'翻译并导出 PDF':'翻译所选页并导出 PDF';
  $('wholeReset').hidden=running||!set||changed;
  clear.hidden=running||!set||!loaded;
  $('wholeStart').textContent=set&&!changed?(rows().length===all&&missed?'重试未译页':'继续翻译'):(from===1&&to===total?'翻译全文':'翻译所选页');
  $('wholeStart').disabled=!available()||!total;
  $('wholeExport').disabled=!done||!available();
  for(const id of ['wholeFrom','wholeTo','allPages','wholeOcr'])$(id).disabled=running;
 }
 function pause(reason=''){
  if(!task)return;
  task.abort();task=null;detail='';msg=reason;show();
 }
 function pauseTranslation(reason){
  if(!task?.exporting)pause(reason);
 }
 async function clearTask(){
  if(!set||task||!available())return;
  const selected=set,pdf=boundPdf;
  if(!await ask('清除本篇全文翻译','将从本机删除这份文献的全文对照和翻译进度。选段历史、标注、已导出的文件和原 PDF 均会保留。','清除'))return;
  if(selected!==set||task||!available())return;
  loaded=false;show();
  try{
   saving=store(fileKey(),null);
   await saving;
   if(selected!==set)return;
   unsaved=set=null;page=0;follow=true;detail=msg='';review();
   notice('已清除本篇全文翻译。');
  }finally{
   if(boundPdf===pdf){loaded=true;show()}
  }
 }
 async function reset(docKey,pdf){
  pause();key=docKey;boundPdf=pdf;total=pdf.numPages;loaded=false;unsaved=set=null;page=0;follow=true;msg=detail='';
  for(const id of ['wholeFrom','wholeTo'])$(id).max=total;
  $('wholeFrom').value=1;$('wholeTo').value=total;
  $('wholeOcr').checked=false;review();show();
  try{
   const cached=await store(fileKey());
   if(key!==docKey||pdf!==boundPdf)return;
   if(cached?.pages&&cached.to<=total){
    set=cached;$('wholeFrom').value=set.from;$('wholeTo').value=set.to;
    $('wholeOcr').checked=!!set.ocr;page=rows().at(-1)?.n||0;
   }
  }catch{msg='无法读取已保存的进度'}
  if(key===docKey&&pdf===boundPdf){loaded=true;review();show()}
 }
 async function makePdf(control){
  control.signal.throwIfAborted();
  if(task!==control)return;
  const original=set,pdf=boundPdf,signal=control.signal;
  const current={...set,pages:{...set.pages}};
  control.exporting=true;
  detail='准备排版';msg='';show();
  const report=s=>{if(task===control){detail=s;show()}};
  if(rows().some(needsLayout)){
   const plan=await planLayout(pdf,original,signal,report);
   signal.throwIfAborted();
   const engine=settings(),lang=original.pair;
   const partial=plan.matches>0||rows().some(r=>r.translation&&!plan.pages.some(p=>p.n===r.n)&&!plan.unreadable.includes(r.n));
   const choice=plan.missing||plan.unreadable.length?
    await chooseRecovery(plan,engine,lang,partial,signal):'reuse';
   signal.throwIfAborted();
   if(choice==='cancel'){msg='已取消导出';return}
   if(original!==set||pdf!==boundPdf||control!==task)return;
   const refill=choice==='fill';
   if(refill){beforeStart();control.repairing=true;control.exporting=false}
   if(refill&&engine.mode!=='local'&&unsaved===set)await write(true);
   const custom={...terms()};
   for(const {n,blocks,runs,pending} of plan.pages){
    signal.throwIfAborted();
    const source=textOf(blocks);
    const previous=original.pages[n].printMap;
    const sourceKey=slotKey(blocks);
    function record(done,retrySlots=[]){
     signal.throwIfAborted();
     if(control!==task||original!==set||pdf!==boundPdf)return;
     if(done)pending.forEach((k,i)=>{if(done[i])runs[k]=done[i]});
     const printMap={version:layoutVersion,text:source,runs:runs.slice(),partial:pending.some(i=>!runs[i])};
     if(printMap.partial)printMap.sourceKey=sourceKey;
     if(retrySlots.length)printMap.retrySlots=retrySlots.map(i=>pending[i]);
     current.pages[n]={...original.pages[n],printMap};
     if(refill){
      original.pages[n].printMap=printMap;
      return write(engine.mode!=='local');
     }
    }
    if(refill&&pending.length){
     if(settings().revision!==engine.revision)throw Error('模型已更改，请重新确认补译。');
     const progress=(i,total)=>report('第 '+n+' 页 · 第 '+i+' / '+total+' 批');
     const retrySlots=previous?.sourceKey===sourceKey&&previous.version===layoutVersion?
      pending.map((k,i)=>previous.retrySlots?.includes(k)?i:-1).filter(i=>i>=0):[];
     try{
      const result=await translatePage(pending.map(i=>blocks[i]),{engine,pair:lang,custom,signal,progress,
       checkpoint:record,retrySlots,...retryOptions(n,engine,signal,report)});
      signal.throwIfAborted();
      await record(result.runs);
     }catch(e){signal.throwIfAborted();throw Error('第 '+n+' 页补译未完成。'+e.message)}
    }else await record();
   }
   control.repairing=false;control.exporting=true;
  }
  signal.throwIfAborted();
  const done=await exportTranslation(pdf,current,$('filename').textContent,signal,report);
  if(task===control)msg=done;
 }
 async function exportSaved(){
  if(!available()||task||!prior())return;
  dismissStatus();
  const control=task=new AbortController();
  try{await checkExport(boundPdf);await makePdf(control)}
  catch(e){if(!control.signal.aborted){msg=e.message;fail(e)}}
  finally{if(task===control){task=null;detail='';show()}}
 }
 async function start(force=false,withPdf=false){
  if(task||!available()||!total)return;
  dismissStatus();
  const startedKey=key,previous=set;
  const engine=settings(),lang=pair(),pdf=viewer.pdf,{from,to}=range();
  const unchanged=()=>available()&&startedKey===key&&pdf===viewer.pdf&&previous===set&&
   engine.revision===settings().revision&&!task&&range().from===from&&range().to===to&&
   lang.source===pair().source&&lang.target===pair().target;
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||from>to||to>total){
   msg='页码范围应在 1 至 '+total+' 之间';show();return;
  }
  if(engine.mode==='local'&&!localPair(lang)){notice(localError);return}
  if(withPdf){
   try{await checkExport(pdf)}
   catch(e){if(unchanged()){msg=e.message;show();notice(msg,6000)}return}
   if(!unchanged())return;
  }
  const fresh=force||!matched()||set.from!==from||set.to!==to;
  const count=to-from+1-(fresh?0:prior());
  if(withPdf&&!count)return exportSaved();
  const confirm=[];
  const resume=!fresh&&engine.mode!=='local'&&set.draft?.retrySlots?.length&&set.draft.retryCalls?set.draft:null;
  if(fresh&&set&&(prior()||set.draft))confirm.push('本次会替换当前文献的全文翻译记录和未完成的进度。如需保留，请先导出已完成的页面。');
  if(resume)confirm.push('将先分批重试第 '+resume.n+' 页未匹配的 '+resume.retrySlots.length+' 段，这部分最多再请求 '+resume.retryCalls+' 次。已匹配的译文不会重发。');
  if(engine.mode!=='local')confirm.push('将把 '+count+' 页中待译的正文和匹配术语发送至 '+engine.model+'，可能产生 API 费用。请确认可以提交这些内容。');
  if(confirm.length&&!await ask(resume?'确认继续翻译':'确认全文翻译',confirm.join('\n\n'),resume?'继续翻译':'开始翻译'))return;
  if(!unchanged())return;
  if(fresh){
   unsaved=null;
   set={identity:identity(engine,lang),pair:lang,engine:engineLabel(engine),from,to,pages:{}};
   page=0;follow=true;review();
  }
  set.ocr=$('wholeOcr').checked;
  beforeStart();
  const control=task=new AbortController(),signal=control.signal;
  const pending=Array.from({length:to-from+1},(_,i)=>i+from).filter(n=>!set.pages[n]?.translation);
  // Finish the in-progress page before revisiting earlier unreadable pages.
  const current=pending.indexOf(set.draft?.n);
  if(current>0)pending.unshift(...pending.splice(current,1));
  const custom={...terms()};
  msg=detail='';show();
  let active=from;
  try{
   if(engine.mode!=='local'&&unsaved===set)await write(true);
   for(const n of pending){
    active=n;signal.throwIfAborted();
    if(settings().revision!==engine.revision)throw Error('模型已更改，请确认后继续。');
    detail='第 '+n+' 页 · 读取中';show();
    const saved=set.draft?.n===n?set.draft:null;
    let ocr=saved?null:viewer.ocrPages.get(n),blocks=[],problem='',layout=null;
    try{
     if(!ocr?.length)layout=await pageLayout(pdf,n).catch(()=>null);
     blocks=layout?.blocks||await extractPage(pdf,n,ocr);
    }
    catch{problem='无法提取此页文字，已跳过。可尝试英文 OCR 或重新加载文件。'}
    signal.throwIfAborted();
    if(saved&&(!layout||!blocks.length))throw Error('暂时无法读取原版面。已保留进度，请重新打开原 PDF 后继续。');
    if(!blocks.length&&set.ocr&&!ocr){
     try{
      detail='第 '+n+' 页 · 英文识别中';show();
      ocr=await recognize(pdf,n,signal);signal.throwIfAborted();
      if(ocr?.length)blocks=await extractPage(pdf,n,ocr);
     }catch(e){signal.throwIfAborted();problem=e.message}
    }
    signal.throwIfAborted();
    const row={n,text:textOf(blocks),ocr:!!ocr?.length};
    if(!blocks.length)row.error=problem||'未提取到可翻译文字。扫描件可启用本机英文 OCR 后重试。';
    else{
     const progress=(i,total)=>{if(task===control){detail='第 '+n+' 页'+(total>1?' · 第 '+i+' / '+total+' 批':'');show()}};
     try{
      const opts={engine,pair:lang,custom,signal,progress};
      if(layout&&engine.mode!=='local'){
       const sourceKey=slotKey(blocks);
       if(saved&&saved.version===layoutVersion&&saved.sourceKey===sourceKey&&saved.runs?.length===blocks.length){
        opts.savedRuns=saved.runs;opts.retrySlots=saved.retrySlots;
       }else if(saved){
        const replace=await askDuringTask(engine,signal,'第 '+n+' 页的分段发生变化',
         '无法安全定位本页之前的译文。重新翻译会把本页正文和匹配术语再次发送至 '+engine.model+
         '，可能产生额外 API 费用。其他已完成的页面会保留。','重新翻译本页');
        if(!replace)throw Error('已保留原翻译进度。');
       }
       const report=s=>{if(task===control){detail=s;show()}};
       Object.assign(opts,retryOptions(n,engine,signal,report,opts.retrySlots?resume:null));
       opts.checkpoint=(runs,retrySlots=[],retryCalls=0)=>{
        signal.throwIfAborted();
        if(task!==control||pdf!==boundPdf)return;
        set.draft={n,version:layoutVersion,sourceKey,runs:runs.slice(),retrySlots,retryCalls};
        return write(true);
       };
      }
      const res=layout?await translatePage(blocks,opts):await translateBlocks(blocks,opts);
      signal.throwIfAborted();
      row.translation=res.translation;row.formulas=res.formulas;
      if(layout){row.layoutVersion=layoutVersion;row.runs=res.runs;row.missed=res.missed;row.unchanged=res.unchanged}
      row.warn=numberList(row.text)!==numberList(row.translation);
     }catch(e){
      signal.throwIfAborted();
      if(engine.mode!=='local'||!(e.message.includes('无关内容')||e.message===localError||e.message.includes('本段离线翻译失败')))throw e;
      row.error=e.message;
     }
    }
    signal.throwIfAborted();
    if(set.draft?.n===n&&row.translation)delete set.draft;
    set.pages[n]=row;
    if(!page||follow)page=n;
    review(row);
    await write(engine.mode!=='local');
    signal.throwIfAborted();
    show();await new Promise(ok=>setTimeout(ok,0));
   }
   signal.throwIfAborted();
   if(prior()!==size())msg='可查看未译页并重试';
   if(withPdf&&prior())await makePdf(control);
  }catch(e){if(!signal.aborted){msg=(control.exporting?'导出失败。':'第 '+active+' 页未完成。')+e.message;notice(msg,6000)}}
  finally{if(task===control){task=null;detail='';review();show()}}
 }
 function exportNotes(){
  if(!available()||!prior())return;
  const file=$('filename').textContent.replace(/\.pdf$/i,'');
  const md=['# '+file+' · 全文对照','',pairName(set.pair)+' · '+set.engine+' · 已译 '+prior()+' / '+size()+' 页',''];
  for(let i=set.from;i<=set.to;i++){
   const p=set.pages[i];md.push('## 第 '+i+' 页','');
   if(!p?.translation){md.push(p?.error||'尚未翻译','');continue}
   md.push('### 原文','',p.text,'','### 译文','',p.translation,'');
   if(p.warn)md.push('> 译文中的数字可能有出入，请核对原文。','');
  }
  download(file+' - 全文对照.md','\ufeff'+md.join('\r\n'),'text/markdown');
 }
 $('wholeStart').onclick=()=>start().catch(fail);
 $('wholePdf').onclick=()=>start(false,true).catch(fail);
 $('wholePause').onclick=()=>pause();
 $('wholeReset').onclick=()=>start(true).catch(fail);
 $('wholeExport').onclick=exportNotes;
 $('reuseLayout').onclick=exportSaved;
 $('wholeFrom').oninput=$('wholeTo').oninput=()=>{msg='';show()};
 $('allPages').onclick=()=>{$('wholeFrom').value=1;$('wholeTo').value=total;msg='';show()};
 return {show,reset,pause,pauseTranslation,exportNotes,exportSaved,translatePdf:()=>start(false,true),flush:()=>saving,hasText:()=>!!prior(),get running(){return !!task}};
}
