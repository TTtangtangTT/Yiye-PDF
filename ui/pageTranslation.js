import {translateBlocks,directionFor,request} from './translate.js';
import {matches} from './terms.js';
import {textOf} from './pageLayout.js';

// Keep structural numbers out of the model. In, for example, "4 Three
// visits" the 4 is a section number and must never become a quantity.
function labelled(block,target){
 const {text,slots}=block;
 const heading=slots?.[0]?.bold&&slots.length<=2;
 const id=text.match(/^\[\d{1,4}\]\s+(?=\S)/)||
  (heading&&text.match(/^(?:\d{1,3}(?:\.\d+)*\.?|[IVX]{1,5}\.|[A-Z]\.)\s+(?=\p{L})/u));
 if(id)return {prefix:id[0],text:text.slice(id[0].length)};
 const label=text.match(/^(fig(?:ure)?\.?|table)\s+(\d+[a-z]?|[IVXLCDM]+)([.:])\s+(?=\S)/i);
 if(label){
  let prefix=/^zh/.test(target)?(/^tab/i.test(label[1])?'表 ':target==='zh'?'图 ':'圖 ')+label[2]+label[3]+' ':label[0];
  let body=text.slice(label[0].length),suffix='';
  // A panel caption can begin with a sensor/model ID and end with
  // another panel's label just before a protected mathematical object.
  const title=body.match(/^([A-Za-z][A-Za-z\d_-]*(?: [A-Za-z][A-Za-z\d_-]*){0,3})\.\s+(?=\([a-z]\d?\)\s)/i);
  if(title&&title[1].split(' ').every(word=>/.[A-Z\d]/.test(word))){
   prefix+=title[0];body=body.slice(title[0].length);
  }
  const next=body.match(/\s+\([a-z]\d?\)$/i);
  if(next&&slots?.at(-1)?.after){suffix=next[0];body=body.slice(0,next.index)}
  return {prefix,text:body,suffix};
 }
 return {prefix:'',text};
}

// A table number on its own is an identifier. Letting a language model
// complete "TABLE IV" can invent a title and overflow the label's slot.
function fixedLabel(text,target){
 if(!/^zh(?:-TW)?$/.test(target))return;
 const m=text.match(/^(table|fig(?:ure)?\.?)\s+(\d+[a-z]?|[IVXLCDM]+)([.:]?)$/i);
 if(m)return (/^tab/i.test(m[1])?'表 ':target==='zh'?'图 ':'圖 ')+m[2]+m[3];
}
const mathLinks={
 'let':'设','and let':'并设','where':'其中','and':'和','or':'或','denote':'表示','denotes':'表示',
 'is':'为','are':'为','in':'在','into':'为','to':'至','by':'由','here':'此处','giving':'得到',
 'yields':'得到','gives':'得到','maps onto':'映至','we have':'有','to obtain':'得到','to form':'构成',
 'to estimate':'估计','norm':'范数','pixel':'像素','pixels':'像素'
};
function localConnector(text,custom){
 const t=text.match(/^([.,]?\s*)([A-Za-z]+(?: [A-Za-z]+)*)(\)?[.,]?)$/);
 const name=text.match(/^(with|for|using) ([A-Za-z][\w-]*[A-Z\d][\w-]*)\.$/);
 const eq=text.match(/^,\s*as (?:used|shown|defined) in (?:Eq\.\s*)?\((\d+[a-z]?)\)\.$/i);
 if(!t&&!name&&!eq)return;
 if(custom&&Object.keys(custom).length&&matches(text,custom).some(item=>item.custom))return;
 if(name)return (name[1]==='for'?'对应':'采用')+name[2]+'。';
 if(eq)return '，见式（'+eq[1]+'）。';
 const key=t[2].toLowerCase();
 if(!Object.hasOwn(mathLinks,key))return;
 const punctuation=s=>s.replace(/\s/g,'').replace('.', '。').replace(',', '，').replace(')', '）');
 return punctuation(t[1])+mathLinks[key]+punctuation(t[3]);
}

// The model never receives bounding boxes, graphics or identified equations.
// Each translatable run keeps its original page index through every retry.
function batches(blocks,options,runs){
 const groups=[],{engine,pair:lang}=options,local=engine.mode==='local';
 const retrySlots=new Set(options.retrySlots||[]);
 const limit=local?1300:2400;
 for(const [i,b] of blocks.entries()){
  if(b.keep||!b.text||runs[i])continue;
  const {source,target}=directionFor(b.text,lang,engine);
  if(source===target)continue;
  const inline=b.inline||b.slots?.at(-1)?.after;
  const label=fixedLabel(b.text,target)||
   (local&&inline&&source==='en'&&target==='zh'&&localConnector(b.text,options.custom));
  if(label){runs[i]=label;continue}
  const item=labelled(b,target);
  const previous=groups.at(-1),length=JSON.stringify(item.text).length+(local?2:20);
  const retry=!local&&retrySlots.has(i);
  if(!previous||previous.retry!==retry||previous.length+length>limit||previous.source!==source||previous.items.length>=14)
   groups.push({items:[],length:0,source,target,retry});
  const group=groups.at(-1);
  group.length+=length;group.items.push({i,...item,inline});
 }
 return groups;
}
// Identifiers are local to one request. Never use the order of an incomplete
// answer to reconnect a phrase with a formula or a column on the page.
class BatchError extends Error{
 constructor(message,rows=[]){super(message);this.rows=rows}
}
function unfence(raw){
 const text=raw.trim();
 return text.match(/^```(?:json|text)?\s*([\s\S]*?)\s*```$/i)?.[1].trim()??text;
}
export function unpackBatch(raw,count){
 let data;
 try{data=JSON.parse(unfence(raw))}catch{throw new BatchError('模型返回的列表格式不完整。')}
 if(!Array.isArray(data))data=data?.translations??data?.items;
 if(!Array.isArray(data))throw new BatchError('模型没有返回分段列表。');
 const rows=Array(count).fill(null),seen=new Set();
 let duplicate=false;
 for(const item of data){
  const id=item?.id;
  const index=typeof id==='string'&&/^[1-9]\d*$/.test(id)?Number(id):id;
  if(!Number.isInteger(index)||index<1||index>count)continue;
  if(seen.has(index)){duplicate=true;rows[index-1]=null;continue}
  seen.add(index);
  const value=item.text??item.translation;
  if(typeof value==='string'&&value.trim())rows[index-1]=value.trim();
 }
 const valid=rows.filter(Boolean).length;
 if(valid!==count){
  const reason=duplicate?'模型返回了重复编号。':!seen.size&&data.length?'译文缺少有效的段落编号。':
   seen.size===count?'部分译文为空或格式不正确。':'模型没有返回所有段落。';
  throw new BatchError(reason+'本批 '+count+' 段，已匹配 '+valid+' 段。',rows);
 }
 return rows;
}
function fragmentText(raw){
 const text=unfence(raw);
 // A provider may keep using JSON for a single fragment. Accept one string
 // only. Never place a broken list or several answers in a single slot.
 if(text&&!/^(?:[\[{]|\x60{3})/.test(text))return text;
 if(/^\[\d+(?:[,– —-]\d+)*\]\s*\S/.test(text))return text;
 let value;
 try{value=JSON.parse(text)}catch{}
 if(Array.isArray(value)&&value.length===1)value=value[0];
 if(value&&typeof value==='object'&&!Array.isArray(value)&&(value.id==null||String(value.id)==='1'))
  value=value.text??value.translation;
 if(typeof value==='string'&&value.trim())return value.trim();
 throw new BatchError('单段译文仍无法确认，已暂停。本次不会继续请求模型。');
}
async function online(group,options,items){
 const {engine,custom,signal}=options,{source,target}=group;
 const input=items.map(it=>it.text),single=input.length===1;
 const glossary=source==='en'&&target==='zh'?matches(input.join('\n'),custom):[];
 const text=single?input[0]:JSON.stringify(input.map((text,i)=>({id:i+1,text})));
 let answer;
 try{
  answer=await request({text,source,target,revision:engine.revision,batch:single?'fragment':'paragraphs',
   terms:glossary.map(t=>t.en+' = '+t.zh).join('\n')},signal);
 }catch(e){
  signal.throwIfAborted();
  if(!single&&e.message==='模型输出超出长度限制，请缩短选区重试。')throw new BatchError('模型输出达到长度上限。');
  throw e;
 }
 return single?[fragmentText(answer)]:unpackBatch(answer,items.length);
}

function retryPlan(items){
 const step=items.length>4?4:1,parts=[];
 for(let i=0;i<items.length;i+=step)parts.push(items.slice(i,i+step));
 return {parts,maxCalls:items.length+parts.filter(p=>p.length>1).length};
}
// A failed group can be tried once in groups of four, then at most once
// per still-missing fragment. Transport and service failures stop at once.
async function translateOnline(group,options,runs){
 const {items}=group,{signal,checkpoint,confirmRetry}=options;
 const missing=()=>items.filter(it=>!runs[it.i]);
 async function send(part){
  signal.throwIfAborted();
  let values,error;
  try{values=await online(group,options,part)}
  catch(e){
   if(!(e instanceof BatchError))throw e;
   values=e.rows;error=e;
  }
  signal.throwIfAborted();
  part.forEach(({i,prefix,suffix=''},j)=>{if(values[j])runs[i]=prefix+values[j]+suffix});
  return error;
 }
 const save=async()=>{
  signal.throwIfAborted();
  const ids=missing().map(it=>it.i);
  await checkpoint?.(runs,ids,retryPlan(ids).maxCalls);
  signal.throwIfAborted();
 };
 const failure=group.retry?new BatchError('上次有部分译文未能匹配。'):await send(items);
 if(!failure)return;
 if(!group.retry)await save();
 // A single, direct request has already exhausted the fallback.
 if(!confirmRetry||!group.retry&&items.length===1)throw failure;
 const todo=missing(),count=todo.length;
 const {parts,maxCalls}=retryPlan(todo);
 if(!await confirmRetry(failure.message,count,maxCalls,group.retry)){
  signal.throwIfAborted();
  throw Error('还有 '+count+' 段待重试，已保留匹配的译文。');
 }
 signal.throwIfAborted();
 for(const part of parts){
  options.retryProgress?.(count-missing().length,count);
  const error=await send(part);
  await save();
  if(!error)continue;
  if(part.length===1)throw error;
  for(const item of part){
   if(runs[item.i])continue;
   options.retryProgress?.(count-missing().length,count);
   const last=await send([item]);
   if(last)throw last;
   await save();
  }
 }
}
async function offline(group,options){
 const input=group.items.map(it=>({text:it.text,formula:false}));
 const settings={...options,progress:undefined};
 try{
  const result=await translateBlocks(input,settings);
  if(input.length===1)return [result.translation];
  const values=result.translation.split(/\n\s*\n/);
  if(values.length===input.length&&values.every(t=>t.trim()))return values;
 }catch(e){
  options.signal.throwIfAborted();
  if(!/(?:无关内容|本段离线翻译失败)/.test(e.message))throw e;
  if(input.length===1)return [null];
 }
 // A rejected short run must not discard the translations of nearby paragraphs.
 const rows=[];
 for(const item of input){
  try{rows.push((await translateBlocks([item],settings)).translation)}
  catch(e){
   options.signal.throwIfAborted();
   if(!/(?:无关内容|本段离线翻译失败)/.test(e.message))throw e;
   rows.push(null);
  }
 }
 return rows;
}

export async function translatePage(blocks,options){
 const local=options.engine.mode==='local';
 const runs=blocks.map((b,i)=>{
  const saved=options.savedRuns?.[i];
  return !local&&!b.keep&&typeof saved==='string'&&saved.trim()?saved:null;
 });
 const groups=batches(blocks,options,runs);
 const pageText=blocks.map(b=>b.text).join('\n');
 // Narrow contextual corrections for the offline model. Keep institutional
 // names, finance and the user's explicit terminology untouched.
 const preferred=Object.keys(options.custom||{}).join('\n');
 const river=local&&/\b(?:river(?:bank)?s?|floodplains?|shorelines?|waterlines?)\b/i.test(pageText)&&
  /\b(?:water levels?|riverbanks?|erosion|waterlines?|floodplains?)\b/i.test(pageText)&&
  !/\b(?:world bank|bank of|investment|credit|financial|finance|monetary|lending|loans?|capital|banking|data bank|blood bank|gene bank)\b/i.test(pageText)&&
  !/bank/i.test(preferred);
 let missed=0;
 for(const [index,group] of groups.entries()){
  options.signal.throwIfAborted();
  options.progress?.(index+1,groups.length);
  if(!local&&(group.retry||group.items.length>1||group.items[0].inline&&group.length<=2400)){
   await translateOnline(group,options,runs);
   if(index+1<groups.length)await options.checkpoint?.(runs);
   continue;
  }
  const values=local?await offline(group,options):
   [(await translateBlocks(group.items,{...options,progress:undefined})).translation];
  options.signal.throwIfAborted();
  group.items.forEach(({i,text,prefix,suffix=''},j)=>{
   let t=values[j];
   if(local&&group.source==='en'&&group.target==='zh'){
    const key=text.trim().toLowerCase();
    if(t&&river){
     if(/\b(?:river)?banks?\b/i.test(text))t=t.replaceAll('银行','河岸');
     if(/\bprofiles?\b/i.test(text)&&/\b(slope|bank|river|elevation|transect)\b/i.test(text)&&
        !/profile/i.test(preferred))t=t.replaceAll('配置文件','剖面');
     if(/\bstages?\b/i.test(text)&&!/stage/i.test(preferred))t=t.replaceAll('舞台','水位');
     if(/\bdisplacement\b/i.test(text)&&!/displacement/i.test(preferred))t=t.replaceAll('流离失所','位移');
    }
    if(t&&prefix&&key==='interpretation'&&t==='口译'&&!/interpretation/i.test(preferred))t='结果解读';
   }
   if(!t)missed++;
   else runs[i]=prefix+t+suffix;
  });
  if(index+1<groups.length)await options.checkpoint?.(runs);
 }
 if(missed&&!runs.some(Boolean))throw Error('本段离线翻译失败，请重试本页。');
 return {translation:textOf(blocks,runs),formulas:blocks.filter(b=>b.formula).length,
  runs,missed,unchanged:!groups.length&&!runs.some(Boolean)};
}
