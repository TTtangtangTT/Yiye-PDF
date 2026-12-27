// Synthetic documents and a memory-only host. Use the application's actual
// confirmation dialog, translation queue, recovery, layout and SVG writer.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setTimeout as tick} from 'node:timers/promises';
import * as terms from '../../ui/terms.js';
import * as paper from '../../ui/paper.js';
import * as typeset from '../../ui/typeset.js';
import {recoverRuns} from '../../ui/recoverRuns.js';

// Each opened instance gets fresh module state, including its own request
// queue. No browser, native bridge, user profile or PDF ever gets opened.
function load(file,env){
 const names=[];
 const src=readFileSync(new URL('../../ui/'+file+'.js',import.meta.url),'utf8')
  .replace(/^import .*$/gm,'')
  .replace(/^export ((?:async )?(?:function|class|const|let|var) ([\w$]+))/gm,(_,s,name)=>{
   names.push(name);return s;
  });
 return Function(...Object.keys(env),'"use strict";\n'+src+'\nreturn {'+names+'};\n//# sourceURL=synthetic/'+file+'.js')(...Object.values(env));
}
const {textOf,slotKey}=load('pageLayout',paper);
const key=id=>'translation-v1:'+id;
const pair={source:'en',target:'zh'};
const engine={mode:'api',model:'synthetic-model',revision:17,api:{endpoint:'https://test.invalid/v1'}};

export const translated=s=>'译项'+s.match(/[A-Z]\d+-\d+/)[0]+'。';
export function documentFixture({name='A',sizes=[2,2,2,20],legacy=false}={}){
 const id='paper-'+name,layouts={},pages={};
 const fields=(n,i)=>'Alpha observation '+name+n+'-'+i+'.';
 const known=n=>'已译'+name+n+'-0。';
 const sources=n=>Array.from({length:sizes[n-1]},(_,i)=>fields(n,i+1));
 const expected=n=>[...(legacy?[known(n)]:[]),...sources(n).map(translated)];
 for(const [idx] of sizes.entries()){
  const n=idx+1,formula='M_'+n+' = 42';
  const prose=(text,i)=>({text,kind:'prose',slots:[{x:28,y:48+i*17,h:10,end:300,ids:[i]}]});
  const blocks=[...(legacy?[prose(fields(n,0),0)]:[]),{keep:true,formula:true,text:formula,kind:'math'},
   ...sources(n).map((s,i)=>prose(s,i+1))];
  layouts[n]={blocks,ink:{},view:{width:612,height:792,convertToPdfPoint:(x,y)=>[x,792-y]}};
  if(legacy)pages[n]={n,text:[fields(n,0),formula,'Old prose.'].join('\n\n'),
   translation:[known(n),formula,'原有笔记。'].join('\n\n'),formulas:1};
 }
 const record=legacy?{pages,from:1,to:sizes.length,pair,engine:engine.model,
  identity:JSON.stringify([engine.mode,engine.api.endpoint,engine.model,pair.source,pair.target])}:undefined;
 return {id,name,layouts,sizes,record,sources,expected,
  pdf:{id,numPages:sizes.length,getMetadata:async()=>({info:{}}),getData:async()=>({id,count:sizes.length})}};
}
export function valid(r){
 return r.batch==='paragraphs'?JSON.stringify(r.items.map(({id,text})=>({id,text:translated(text)})).reverse()):translated(r.text);
}
class Element extends EventTarget{
 constructor(tag){super();this.tag=tag;this.children=[];this.options=[];this.classList={toggle(){}};this.hidden=false}
 querySelector(tag){return this[tag]??=new Element(tag)}
 replaceChildren(...items){this.options=items}
 add(item){this.options.push(item)}
 append(...items){this.children.push(...items)}
 prepend(){}
 after(){}
 focus(){this.focused=true}
 setAttribute(k,v){this[k]=v}
 showModal(){this.open=true}
 close(){if(this.open){this.open=false;queueMicrotask(()=>this.dispatchEvent(new Event('close')))}}
}
function ui(){
 const els=new Map();
 const $=id=>{if(!els.has(id))els.set(id,new Element(id));return els.get(id)};
 const content=$('modalContent'),ids=new Set();
 let html='';
 Object.defineProperty(content,'innerHTML',{
  get:()=>html,set:value=>{
   for(const id of ids)els.delete(id);
   ids.clear();html=value;
   for(const match of value.matchAll(/\bid="([^"]+)"/g))ids.add(match[1]);
  }
 });
 content.replaceChildren=()=>{content.innerHTML=''};
 let root=null;
 const document={
  querySelectorAll:()=>[],addEventListener(){},fonts:{ready:Promise.resolve()},
  createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),
  getElementById:id=>id==='pdfPrint'?root:$(id),
  body:{append(el){root=el;el.remove=()=>{root=null}}}
 };
 const PDFLib={degrees:a=>a,PDFDocument:{load:async data=>{
  if(data.layer)return {getPages:()=>data.layer,getPageCount:()=>data.layer.length};
  const pages=Array.from({length:data.count},()=>({lines:[],drawPage(text){this.lines.push(...text)}}));
  return {getPageCount:()=>pages.length,getPage:i=>pages[i],embedPages:async list=>list,
   addPage(){throw Error('Unexpected appendix')},save:async()=>({id:data.id,pages:pages.map(p=>p.lines)})};
 }}};
 const env={document,window:{PDFLib,addEventListener(){}},Option:Element,
  indexedDB:{open:()=>({})},icons:{},fetch:()=>{throw Error('Network disabled')}};
 return {$,env};
}

export async function harness(doc=documentFixture(),db=new Map()){
 const {$,env}=ui(),dialog=$('modal');
 const h={$,db,requests:[],dialogs:[],writes:[],files:[],alerts:[],violations:[],cancels:0,
  viewer:{ocrPages:new Map()},engine:structuredClone(engine),respond:valid};
 const pages=new Map();
 const store=async(k,v)=>{
  if(v===undefined)return structuredClone(db.get(k));
  h.writes.push(k);
  const snapshot=structuredClone(v);
  if(h.rejectWrite?.(snapshot))throw Error('synthetic quota exceeded');
  if(h.onWrite)await h.onWrite(snapshot,k);
  if(v===null)db.delete(k);else db.set(k,snapshot);
 };
 const call=async(type,payload)=>{
  if(type==='cancel'){h.cancels++;return}
  if(type==='printLayer'){
   const root=env.document.getElementById('pdfPrint');
   return {layer:root.children.map(svg=>svg.children.filter(el=>el.tag==='text').map(t=>t.textContent))};
  }
  let r;
  try{
   assert.equal(type,'translate');
   assert.equal(!!dialog.open,false,'submitted while approval is pending');
   assert.equal(payload.revision,h.engine.revision);
   assert.equal(payload.source,pair.source);assert.equal(payload.target,pair.target);
   const items=payload.batch==='paragraphs'?JSON.parse(payload.text):[{text:payload.text}];
   assert.ok(Array.isArray(items)&&items.length);
   if(payload.batch==='paragraphs'){
    assert.equal(new Set(items.map(i=>i.id)).size,items.length);
    for(const item of items){
     assert.deepEqual(Object.keys(item).sort(),['id','text']);
     assert.ok(Number.isInteger(item.id)&&item.id>0);
    }
   }else assert.ok(!payload.batch||payload.batch==='fragment');
   const texts=items.map(i=>i.text);
   const page=Number(texts[0].match(/[A-Z](\d+)-/)[1]);
   for(const t of texts)assert.ok(h.doc.sources(page).includes(t),'unexpected formula, already translated field or foreign page');
   r={...payload,page,items,texts,number:h.requests.length+1,onPage:h.requests.filter(x=>x.page===page).length+1};
   h.requests.push(r);
   assert.ok(h.requests.length<55,'unbounded model retries');
  }catch(e){h.violations.push(e.message);throw e}
  return h.respond(r);
 };
 const common={...load('common',env),call,store,notice:m=>h.alerts.push(m),fail:e=>h.alerts.push(e.message),
  download:(name,content,type)=>h.files.push({name,type,content:structuredClone(content)})};
 const pageLayout=async(pdf,n)=>pages.get(pdf.id).layouts[n];
 const context={...env,...common,...paper,...terms,textOf,slotKey,pageLayout};
 const translation=load('translate',context);
 const page=load('pageTranslation',{...context,...translation});
 const writer=load('pdfExport',{...context,...typeset,recoverRuns,measurer:()=>((_,s)=>[...s].length),
  removeTranslatedText:(_out,_p,_ink,ids)=>ids});
 const {installWhole}=load('whole',{...context,...translation,...page,...writer});
 h.version=writer.layoutVersion;
 h.reader=installWhole({viewer:h.viewer,settings:()=>h.engine,pair:()=>pair,terms:()=>({Alpha:'甲'}),
  beforeStart(){},loading:()=>false});
 h.open=async f=>{
  h.doc=f;pages.set(f.id,f);
  if(f.record&&!db.has(key(f.id)))db.set(key(f.id),structuredClone(f.record));
  h.viewer.pdf=f.pdf;$('filename').textContent=f.id+'.pdf';await h.reader.reset(f.id,f.pdf);
 };
 h.changeModel=()=>{
  h.engine={...h.engine,revision:h.engine.revision+1,model:'other'};
  h.reader.pauseTranslation('模型设置已更新。');
 };
 h.pause=()=>$('wholePause').onclick();
 h.record=(f=h.doc)=>db.get(key(f.id));
 h.status=()=>[$('wholeStatus').textContent,...h.alerts,...h.violations].join(' | ');
 h.pdf=()=>h.files.filter(x=>x.type==='application/pdf');
 h.begin=(action='translatePdf')=>{
  h.done=false;h.error=null;
  const work=action==='start'?$('wholeStart').onclick():h.reader[action]();
  h.work=work.then(()=>h.done=true,e=>{h.done=true;h.error=e});
 };
 h.wait=async(predicate,label)=>{
  for(let i=0;i<600;i++){
   if(predicate())return;
   if(h.done)break;
   await tick(2);
  }
  assert.fail('Missing '+label+' | '+h.status()+' | '+(h.error?.stack||''));
 };
 h.dialog=async()=>{
  await h.wait(()=>!!dialog.open,'confirmation');
  return {title:$('modalTitle').textContent,body:$('askText').textContent,caption:$('ok').textContent,html:$('modalContent').innerHTML,
   count:h.requests.length};
 };
 h.answer=async(which='ok')=>{
  const info=await h.dialog();h.dialogs.push(info);
  if(which==='close')dialog.close();
  else {
   assert.ok(info.html.includes('id="'+which+'"'),info.title+' has no '+which);
   assert.equal($(which).hidden,false);
   $(which).onclick();
  }
  await Promise.resolve();
  return info;
 };
 h.accept=async()=>{
  const info=await h.answer();
  assert.match(info.title,/全文/);assert.match(info.body,/费用|收费/);
 };
 h.retry=async(which='ok')=>{
  const info=await h.dialog();
  assert.match(info.title+' '+info.body,/重试|重发|重新|补译|补发|拆分|重译/);
  assert.match(info.body,/费用|收费/);
  return h.answer(which);
 };
 h.finish=async({quota=false}={})=>{
  await h.wait(()=>h.done||dialog.open,'completion');
  assert.equal(!!dialog.open,false,'Unexpected dialog: '+$('modalTitle').textContent+' | '+$('askText').textContent);
  await h.work;if(h.error)throw h.error;
  if(quota)await assert.rejects(h.reader.flush(),/synthetic quota exceeded/);
  else await h.reader.flush();
  assert.deepEqual(h.violations,[]);
  assert.equal(h.reader.running,false);assert.equal(env.document.getElementById('pdfPrint'),null);
 };
 h.checkPdf=()=>{
  assert.ok(h.pdf().length,h.status());
  assert.deepEqual(h.pdf().at(-1).content,{id:h.doc.id,pages:h.doc.sizes.map((_,i)=>h.doc.expected(i+1))});
 };
 h.checkLegacy=()=>{
  const copy=structuredClone(h.record());
  for(const row of Object.values(copy.pages))delete row.printMap;
  assert.deepEqual(copy,h.doc.record);
 };
 await h.open(doc);
 return h;
}
