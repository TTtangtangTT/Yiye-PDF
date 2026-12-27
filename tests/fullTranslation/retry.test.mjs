// node --test tests/fullTranslation/retry.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {harness,documentFixture,valid,translated} from './harness.mjs';

// Page 4 consists of two real batches. A conflicting id, an omitted id
// and a blank translation are mixed with valid, out-of-order results.
function mixed(r){
 if(r.page!==4||r.onPage!==2)return valid(r);
 const [one,two,,,five,six]=JSON.parse(valid(r)).reverse();
 return JSON.stringify({translations:[
  six,{id:'5',translation:five.text},two,{id:4,text:'   '},
  {id:'2',text:'冲突译文'},one,{id:70,text:'不存在的编号'}
 ]});
}
const outstanding=(doc,n=4)=>doc.sources(n).slice(15,18);
function checkRetry(info,n,count,budget=count){
 assert.equal(info.title,'第 '+n+' 页有 '+count+' 段待重试');
 assert.equal(info.caption,'分批重试');
 assert.ok(info.body.includes('最多再请求 '+budget+' 次'),info.body);
 assert.match(info.body,/synthetic-model/);
 assert.match(info.body,/额外.*费用/);
}
async function resume(h,n,count,{answer='ok',budget=count,action='translatePdf'}={}){
 const before=h.requests.length;
 h.begin(action);
 const info=await h.dialog();
 assert.equal(info.count,before,'resume must not submit any paid content before approval');
 assert.match(info.body,/分批重试/);
 assert.equal(info.caption,'继续翻译');
 const prompt=info.title+' '+info.body;
 assert.match(prompt,new RegExp('第\\s*'+n+'\\s*页'));
 assert.match(prompt,new RegExp('\\b'+count+'\\s*段'));
 assert.match(prompt,new RegExp('最多[^。\\n]*?\\b'+budget+'\\s*次'));
 assert.match(prompt,/synthetic-model/);assert.match(prompt,/费用|收费/);
 await h.answer(answer);
}
function checkFragments(h,expected,start=0){
 assert.deepEqual(h.requests.slice(start).map(r=>[r.batch,r.text]),expected.map(t=>['fragment',t]));
 for(const r of h.requests.slice(start))assert.match(r.terms,/Alpha = 甲/);
}
function checkPending(h,doc=h.doc,missing=outstanding(doc)){
 const current=h.record(doc);
 assert.deepEqual(Object.keys(current.pages),['1','2','3']);
 for(const n of [1,2,3])assert.deepEqual(current.pages[n].runs.filter(Boolean),doc.expected(n));
 const draft=current.draft;
 assert.equal(draft.n,4);assert.equal(draft.version,h.version);
 assert.deepEqual(draft.runs.filter(Boolean),doc.sources(4).filter(t=>!missing.includes(t)).map(translated));
 assert.deepEqual(draft.retrySlots.map(i=>doc.layouts[4].blocks[i].text),missing);
 assert.ok(!JSON.stringify(current).includes('冲突译文'));
}
async function stagePageFour(){
 const h=await harness();
 h.respond=mixed;h.begin();await h.accept();
 const info=await h.dialog();checkRetry(info,4,3);
 assert.deepEqual(h.requests.map(r=>[r.page,r.texts.length]),[[1,2],[2,2],[3,2],[4,14],[4,6]]);
 checkPending(h);assert.deepEqual(h.pdf(),[]);
 return h;
}

test('reverse-order replies are positioned by id, including non-printed math slots',async()=>{
 const h=await harness();h.begin('start');await h.accept();await h.finish();
 assert.equal(h.requests.length,5);assert.equal(h.dialogs.length,1);
 assert.deepEqual(h.pdf(),[]);
 for(const n of [1,2,3,4]){
  const page=h.record().pages[n];
  assert.deepEqual(page.runs,[null,...h.doc.expected(n)]);
  assert.ok(page.translation.startsWith('M_'+n+' = 42'));
 }
 const next=await harness(h.doc,h.db);
 next.begin();await next.finish();next.checkPdf();
 assert.deepEqual(next.requests,[]);assert.deepEqual(next.dialogs,[]);
});
for(const how of ['dismiss','close']){
 test('declining the initial fee dialog by '+how+' does not start a model call',async()=>{
  const h=await harness();h.begin();
  await h.answer(how);await h.finish();
  assert.deepEqual(h.requests,[]);assert.deepEqual(h.files,[]);assert.deepEqual(h.writes,[]);
 });
}
test('page 4 retries only conflicting, missing and empty ids; no charge to re-export',async()=>{
 const h=await stagePageFour();
 const before=structuredClone(h.record().pages);
 await h.retry();await h.finish();
 checkFragments(h,outstanding(h.doc),5);h.checkPdf();
 for(const n of [1,2,3])assert.deepEqual(h.record().pages[n],before[n]);
 assert.equal(h.record().draft,undefined);
 const reopened=await harness(h.doc,h.db);reopened.begin('exportSaved');await reopened.finish();
 reopened.checkPdf();assert.deepEqual(reopened.requests,[]);assert.deepEqual(reopened.dialogs,[]);
});
for(const how of ['dismiss','close','pause','model','document']){
 test('page 4 approval interrupted by '+how+'; restart requests one combined confirmation',async()=>{
  const h=await stagePageFour(),doc=h.doc;
  const other=documentFixture({name:'B',sizes:[2]});
  if(how==='pause')h.pause();
  else if(how==='model')h.changeModel();
  else if(how==='document')await h.open(other);
  else await h.retry(how);
  await h.finish();
  assert.equal(h.requests.length,5);assert.deepEqual(h.files,[]);
  assert.equal(h.record(other),undefined);checkPending(h,doc);
  const next=await harness(doc,h.db);await resume(next,4,3);await next.finish();
  assert.equal(next.dialogs.length,1);
  checkFragments(next,outstanding(doc));next.checkPdf();
 });
}
for(const answer of ['dismiss','close'])test('declining the merged prompt via '+answer+' preserves the draft',async()=>{
 const h=await stagePageFour();await h.retry('dismiss');await h.finish();
 const next=await harness(h.doc,h.db);
 await resume(next,4,3,{answer});await next.finish();
 assert.deepEqual(next.requests,[]);assert.deepEqual(next.files,[]);checkPending(next);
});
for(const how of ['pause','model','document']){
 test('a late '+how+' during fragment 2 cannot erase fragment 1 or start fragment 3',async()=>{
  const h=await stagePageFour(),doc=h.doc,gate=Promise.withResolvers();
  const other=documentFixture({name:'B',sizes:[2]});
  h.respond=async r=>{if(r.number===7)await gate.promise;return valid(r)};
  await h.retry();
  await h.wait(()=>h.requests.length===7,'in-flight fragment');
  if(how==='document')await h.open(other);
  else if(how==='model')h.changeModel();
  else h.pause();
  gate.resolve();await h.finish();
  assert.equal(h.cancels,1);assert.equal(h.record(other),undefined);
  assert.deepEqual(h.files,[]);checkFragments(h,outstanding(doc).slice(0,2),5);
  checkPending(h,doc,outstanding(doc).slice(1));
  const next=await harness(doc,h.db);await resume(next,4,2);await next.finish();
  checkFragments(next,outstanding(doc).slice(1));next.checkPdf();
 });
}

for(const n of [2,4,5,6,14]){
 test('invalid JSON at every multi-item step cannot exceed the approved ceiling, n='+n,async()=>{
  const h=await harness(documentFixture({sizes:[n]}));
  h.respond=r=>r.batch==='paragraphs'?'[{"id":1,"text":"broken"':valid(r);
  h.begin();await h.accept();
  const max=n+(n>4?Math.floor(n/4)+(n%4>1?1:0):0);
  checkRetry(await h.dialog(),1,n,max);
  assert.equal(h.requests.length,1);await h.retry();await h.finish();
  const extra=h.requests.slice(1);
  assert.equal(extra.length,max);assert.equal(h.dialogs.length,2);
  assert.ok(extra.every(r=>r.texts.length<=4));
  assert.deepEqual(extra.filter(r=>r.batch==='fragment').map(r=>r.text),h.doc.sources(1));
  h.checkPdf();
 });
}
test('a partially valid small batch is retained and only its rejected slot falls back to plain text',async()=>{
 const h=await harness(documentFixture({sizes:[9]}));
 h.respond=r=>{
  if(r.number===1)return JSON.stringify(r.texts.map(translated)); // No ids, despite the matching count.
  if(r.number===2)return JSON.stringify({items:JSON.parse(valid(r)).filter(i=>i.id!==3)});
  return valid(r);
 };
 h.begin();await h.accept();checkRetry(await h.dialog(),1,9,11);await h.retry();await h.finish();
 const src=h.doc.sources(1);
 assert.deepEqual(h.requests.map(r=>r.texts),[src,src.slice(0,4),[src[2]],src.slice(4,8),[src[8]]]);
 assert.deepEqual(h.requests.map(r=>r.batch),['paragraphs','paragraphs','fragment','paragraphs','fragment']);
 h.checkPdf();
});
test('a truncated batch may split only after confirmation',async()=>{
 const h=await harness(documentFixture({sizes:[3]}));
 h.respond=r=>{if(r.number===1)throw Error('模型输出超出长度限制，请缩短选区重试。');return valid(r)};
 h.begin();await h.accept();
 const info=await h.dialog();checkRetry(info,1,3);
 assert.equal(info.count,1);await h.retry();await h.finish();checkFragments(h,h.doc.sources(1),1);h.checkPdf();
});
test('an invalid single-fragment answer cannot be printed, cached or retried in a loop',async()=>{
 const h=await stagePageFour();
 h.respond=r=>r.number===7?'[{"id":1,"text":"坏译文"},{"id":2,"text":"坏译文"}]':valid(r);
 await h.retry();await h.finish();
 assert.equal(h.requests.length,7);assert.equal(h.files.length,0);
 checkPending(h,h.doc,outstanding(h.doc).slice(1));
 assert.ok(!JSON.stringify(h.record()).includes('坏译文'));
 const next=await harness(h.doc,h.db);
 await resume(next,4,2);await next.finish();
 checkFragments(next,outstanding(h.doc).slice(1));next.checkPdf();
});
for(const message of ['HTTP 429 请求过于频繁，请稍后重试','HTTP 401 API Key 无效或已过期','请求已取消或超时，请重试。','无法连接模型服务']){
 test('service rejection stops immediately without a retry prompt or further calls: '+message,async()=>{
  const h=await harness();
  h.respond=r=>{if(r.number===5)throw Error(message);return valid(r)};
  h.begin();await h.accept();await h.finish();
  assert.equal(h.requests.length,5);assert.equal(h.dialogs.length,1);
  assert.ok(h.status().includes(message),h.status());
  assert.equal(h.files.length,0);
  const next=await harness(h.doc,h.db);next.begin();await next.accept();await next.finish();
  assert.deepEqual(next.requests.map(r=>r.texts),[h.doc.sources(4).slice(14)]);next.checkPdf();
 });
}
test('HTTP 429 in a retry retains prior successful fragments and halts without further requests',async()=>{
 const h=await stagePageFour();
 h.respond=r=>{if(r.number===7)throw Error('HTTP 429 请求过于频繁，请稍后重试');return valid(r)};
 await h.retry();await h.finish();
 assert.equal(h.requests.length,7);assert.equal(h.dialogs.length,2);
 assert.deepEqual(h.pdf(),[]);assert.match(h.status(),/429/);
 checkPending(h,h.doc,outstanding(h.doc).slice(1));
 const next=await harness(h.doc,h.db);
 await resume(next,4,2);await next.finish();
 checkFragments(next,outstanding(h.doc).slice(1));next.checkPdf();
});
test('legacy refill keeps the notes and known slots, resumes by id, and can re-export without fees',async()=>{
 const doc=documentFixture({legacy:true}),h=await harness(doc);
 h.reader.exportNotes();const before=h.files.at(-1).content;
 h.respond=mixed;h.begin('exportSaved');await h.answer('repairFill');
 checkRetry(await h.dialog(),4,3);assert.equal(h.requests.length,5);
 await h.retry('close');await h.finish();h.checkLegacy();
 assert.deepEqual(h.pdf(),[]);
 const map=h.record().pages[4].printMap;
 assert.equal(map.partial,true);
 assert.deepEqual(map.retrySlots.map(i=>doc.layouts[4].blocks[i].text),outstanding(doc));
 const reuse=await harness(doc,h.db);
 reuse.begin('exportSaved');await reuse.answer('repairReuse');await reuse.finish();reuse.checkLegacy();
 assert.deepEqual(reuse.requests,[]);assert.deepEqual(reuse.writes,[]);
 assert.deepEqual(reuse.pdf()[0].content.pages[3],map.runs.filter(Boolean));
 const next=await harness(doc,h.db);
 next.begin('exportSaved');await next.answer('repairFill');
 checkRetry(await next.dialog(),4,3);assert.equal(next.requests.length,0);
 await next.retry();await next.finish();
 checkFragments(next,outstanding(doc));next.checkLegacy();next.checkPdf();
 next.reader.exportNotes();assert.equal(next.files.at(-1).content,before);
 assert.equal(next.record().pages[4].printMap.partial,false);
 const last=await harness(doc,h.db);last.begin();await last.finish();last.checkPdf();
 assert.deepEqual(last.requests,[]);assert.deepEqual(last.dialogs,[]);
});
for(const condition of ['formula boundary','extraction'])test('no silent full-page resubmission after changed '+condition,async()=>{
 const h=await stagePageFour();await h.retry('dismiss');await h.finish();
 const doc=documentFixture();
 if(condition==='formula boundary')doc.layouts[4].blocks[2].inline=true;
 else doc.layouts[4]=null;
 const next=await harness(doc,h.db);await resume(next,4,3);
 if(condition==='formula boundary'){
  const info=await next.dialog();
  assert.equal(info.count,0);
  assert.match(info.title,/第 4 页的分段发生变化/);
  assert.match(info.body,/额外.*费用/);assert.equal(info.caption,'重新翻译本页');
  await next.answer('dismiss');
 }
 await next.finish();
 assert.deepEqual(next.requests,[]);assert.deepEqual(next.files,[]);
 checkPending(next,h.doc);
 if(condition==='extraction')assert.match(next.status(),/原版面/);
});
test('after a layout change only explicit replacement can charge for the whole affected page',async()=>{
 const h=await stagePageFour();await h.retry('close');await h.finish();
 const doc=documentFixture();doc.layouts[4].blocks[2].inline=true;
 const next=await harness(doc,h.db);await resume(next,4,3);
 const info=await next.dialog();assert.equal(info.count,0);assert.equal(info.caption,'重新翻译本页');
 await next.answer();await next.finish();
 assert.deepEqual(next.requests.flatMap(r=>r.texts),doc.sources(4));
 next.checkPdf();
});
test('changing the provider cannot silently reuse or discard paid progress',async()=>{
 const h=await stagePageFour();await h.retry('close');await h.finish();
 const next=await harness(h.doc,h.db);next.changeModel();next.begin();
 const info=await next.dialog();assert.match(info.body,/替换/);assert.match(info.body,/other/);
 await next.answer('dismiss');await next.finish();
 assert.deepEqual(next.requests,[]);checkPending(next);
});
test('an earlier unreadable page cannot displace a later paid checkpoint when it becomes readable',async()=>{
 const doc=documentFixture({sizes:[20,2,2,20]});
 const first=documentFixture({sizes:doc.sizes});
 first.layouts[1]=null;
 const h=await harness(first);
 h.respond=r=>r.page===4&&r.onPage===2?JSON.stringify(JSON.parse(valid(r)).slice(1)):valid(r);
 h.begin();await h.accept();checkRetry(await h.dialog(),4,1);
 await h.retry('dismiss');await h.finish();
 assert.ok(h.record().pages[1].error);assert.equal(h.record().draft.runs.filter(Boolean).length,19);
 const next=await harness(doc,h.db);await resume(next,4,1);await next.finish();
 assert.equal(next.requests[0].page,4);
 assert.deepEqual(next.requests.filter(r=>r.page===1).flatMap(r=>r.texts),doc.sources(1));
 assert.deepEqual(next.requests.filter(r=>r.page!==1).map(r=>[r.batch,r.text]),[['fragment',doc.sources(4).at(-1)]]);
 next.checkPdf();
});
test('one merged approval covers only the saved batch; another page error requires separate consent',async()=>{
 const doc=documentFixture({sizes:[6,3]});
 const h=await harness(doc);
 h.respond=()=>'{broken';
 h.begin();await h.accept();checkRetry(await h.dialog(),1,6,8);await h.retry('close');await h.finish();
 assert.equal(h.requests.length,1);
 const next=await harness(doc,h.db);
 next.respond=r=>r.page===2?'[]':valid(r);
 await resume(next,1,6,{budget:8});
 checkRetry(await next.dialog(),2,3);
 assert.deepEqual(next.requests.map(r=>[r.page,r.texts.length]),[[1,4],[1,2],[2,3]]);
 await next.retry('dismiss');await next.finish();
 assert.equal(next.requests.length,3);
 assert.deepEqual(next.record().pages[1].runs.filter(Boolean),doc.expected(1));
 assert.equal(next.record().draft.n,2);
 const last=await harness(doc,h.db);await resume(last,2,3);await last.finish();
 checkFragments(last,doc.sources(2));last.checkPdf();
});
for(const change of ['model','document']){
 test('approving a stale merged prompt after a '+change+' switch submits nothing',async()=>{
  const h=await stagePageFour();await h.retry('dismiss');await h.finish();
  const next=await harness(h.doc,h.db);
  const other=documentFixture({name:'B',sizes:[2]});
  next.begin();const info=await next.dialog();assert.match(info.body,/分批重试/);
  if(change==='model')next.changeModel();else await next.open(other);
  if(next.$('modal').open)await next.answer();
  await next.finish();
  assert.deepEqual(next.requests,[]);assert.deepEqual(next.files,[]);
  assert.equal(next.record(other),undefined);checkPending(next,h.doc);
 });
}
test('an invalid direct inline fragment waits for restart instead of charging twice in one run',async()=>{
 const doc=documentFixture({sizes:[1]});
 doc.layouts[1].blocks[1].inline=true;
 const h=await harness(doc);
 h.respond=()=>'[{"id":1,"text":"甲"},{"id":2,"text":"乙"}]';
 h.begin('start');await h.accept();await h.finish();
 checkFragments(h,doc.sources(1));
 assert.equal(h.dialogs.length,1);assert.deepEqual(h.pdf(),[]);
 assert.deepEqual(h.record().draft.retrySlots,[1]);
 const next=await harness(doc,h.db);
 await resume(next,1,1,{action:'start'});await next.finish();
 checkFragments(next,doc.sources(1));assert.equal(next.dialogs.length,1);
 assert.deepEqual(next.pdf(),[]);
 next.begin('exportSaved');await next.finish();next.checkPdf();
 assert.equal(next.requests.length,1);
});
for(const legacy of [false,true])for(const sizes of [[20],[2,2,2]]){
 const kind=(legacy?'legacy repair':'new translation')+' between '+(sizes.length>1?'pages':'batches');
 test(kind+': quota failure and a failed save on resume both prevent the next charge',async()=>{
  const doc=documentFixture({legacy,sizes}),h=await harness(doc);
  h.rejectWrite=()=>true;
  async function submit(){
   h.begin(legacy?'exportSaved':'translatePdf');
   if(legacy)await h.answer('repairFill');else await h.accept();
  }
  for(let attempt=1;attempt<=2;attempt++){
   await submit();await h.finish({quota:true});
   assert.equal(h.requests.length,1);assert.equal(h.writes.length,attempt);
   assert.deepEqual(h.pdf(),[]);assert.match(h.status(),/无法保存进度/);
   assert.deepEqual(h.record(),doc.record);
  }
  h.rejectWrite=null;
  let savedBeforeRequest=true;
  h.respond=r=>{
   const first=h.record();
   savedBeforeRequest&&=!!(first?.draft?.runs?.some(Boolean)||
    (legacy?first?.pages[1]?.printMap?.runs?.some(Boolean):first?.pages[1]?.translation));
   return valid(r);
  };
  await submit();await h.finish();
  assert.ok(savedBeforeRequest);h.checkPdf();
  assert.deepEqual(h.requests.flatMap(r=>r.texts),sizes.flatMap((_,i)=>doc.sources(i+1)));
  if(legacy)h.checkLegacy();
 });
}
test('after the final save fails all translated pages remain available to export from memory',async()=>{
 const h=await harness(documentFixture({sizes:[2,2,2,2]}));
 h.rejectWrite=v=>!!v.pages[4]?.translation;
 h.begin();await h.accept();await h.finish({quota:true});
 assert.equal(h.requests.length,4);assert.match(h.status(),/无法保存进度/);
 assert.deepEqual(Object.keys(h.record().pages),['1','2','3']);
 assert.equal(h.reader.hasText(),true);
 h.reader.exportNotes();
 const notes=h.files.at(-1).content;
 assert.match(notes,/已译 4 \/ 4 页/);
 for(const n of [1,2,3,4]){
  assert.ok(notes.includes('## 第 '+n+' 页'));
  for(const t of [...h.doc.sources(n),...h.doc.expected(n)])assert.ok(notes.includes(t),t);
 }
 h.begin('exportSaved');await h.finish({quota:true});h.checkPdf();
 assert.equal(h.requests.length,4);
});
test('a quota error after one retry stops the remaining fragments until that retry is saved',async()=>{
 const h=await stagePageFour();
 h.rejectWrite=()=>true;
 await h.retry();await h.finish({quota:true});assert.match(h.status(),/无法保存进度/);
 checkFragments(h,outstanding(h.doc).slice(0,1),5);
 checkPending(h);
 await resume(h,4,2);await h.finish({quota:true});
 assert.equal(h.requests.length,6);
 h.rejectWrite=null;
 await resume(h,4,2);await h.finish();
 checkFragments(h,outstanding(h.doc),5);h.checkPdf();
});
for(const legacy of [false,true]){
 test((legacy?'legacy':'fresh')+' document switch during storage commit cannot start another batch',async()=>{
  const doc=documentFixture({legacy,sizes:[20]}),other=documentFixture({name:'B',sizes:[2]});
  const h=await harness(doc),gate=Promise.withResolvers();
  let writing=false;
  h.onWrite=()=>{writing=true;return gate.promise};
  h.begin(legacy?'exportSaved':'translatePdf');
  if(legacy)await h.answer('repairFill');else await h.accept();
  await h.wait(()=>writing,'pending storage commit');
  assert.equal(h.requests.length,1);
  await h.open(other);gate.resolve();await h.finish();
  assert.equal(h.requests.length,1);assert.deepEqual(h.pdf(),[]);
  assert.equal(h.record(other),undefined);
  assert.equal(h.reader.hasText(),false);
  const snapshot=h.record(doc);
  const saved=legacy?snapshot.pages[1].printMap:snapshot.draft;
  assert.deepEqual(saved.runs.filter(Boolean).slice(-14),doc.expected(1).slice(legacy?1:0,legacy?15:14));
 });
}
