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
 const label=text.match(/^(fig(?:ure)?\.?|table)\s+(\d+[a-z]?|[IVX]+)([.:])\s+(?=\S)/i);
 if(label){
  const prefix=/^zh/.test(target)?(/^tab/i.test(label[1])?'表 ':'图 ')+label[2]+label[3]+' ':label[0];
  return {prefix,text:text.slice(label[0].length)};
 }
 return {prefix:'',text};
}

// The model never receives bounding boxes, graphics or identified equations.
// The array index is the link between an editable paragraph and its page slot.
function batches(blocks,options){
 const groups=[],{engine,pair:lang}=options,local=engine.mode==='local';
 const limit=local?1300:2400;
 for(const [i,b] of blocks.entries()){
  if(b.keep||!b.text)continue;
  const {source,target}=directionFor(b.text,lang,engine);
  if(source===target)continue;
  const item=labelled(b,target);
  const previous=groups.at(-1),length=JSON.stringify(item.text).length+2;
  if(!previous||previous.length+length>limit||previous.source!==source||previous.items.length>=14)
   groups.push({items:[],length:0,source,target});
  const group=groups.at(-1);
  group.length+=length;group.items.push({i,...item,inline:b.inline||b.slots?.at(-1)?.after});
 }
 return groups;
}
export function unpackBatch(raw,count){
 const plain=raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();
 let rows;
 try{rows=JSON.parse(plain)}catch{rows=null}
 if(!Array.isArray(rows)||rows.length!==count||rows.some(r=>typeof r!=='string'||!r.trim()))
  throw Error('模型返回的译文段数与原文不一致。已暂停以免排错位置，可重试本页或切换模型。');
 return rows.map(t=>t.trim());
}
async function online(group,options){
 const {engine,custom,signal}=options,{items,source,target}=group;
 const input=items.map(i=>i.text);
 const glossary=source==='en'&&target==='zh'?matches(input.join('\n'),custom):[];
 const result=await request({text:JSON.stringify(input),source,target,revision:engine.revision,batch:'paragraphs',
  terms:glossary.map(t=>t.en+' = '+t.zh).join('\n')},signal);
 return unpackBatch(result,input.length);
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
 const runs=Array(blocks.length).fill(null),groups=batches(blocks,options);
 const local=options.engine.mode==='local';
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
  const values=local?await offline(group,options):group.items.length>1?await online(group,options):
   [(await translateBlocks(group.items,options)).translation];
  options.signal.throwIfAborted();
  group.items.forEach(({i,text,inline,prefix},j)=>{
   let t=values[j];
   if(local&&group.source==='en'&&group.target==='zh'){
    const key=text.trim().toLowerCase();
    if(inline){
     const short={'let':'设','and let':'并设','where':'其中','and':'和','or':'或','denote':'表示'};
     if(Object.hasOwn(short,key))t=short[key];
    }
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
   else runs[i]=prefix+t;
  });
 }
 if(missed&&!runs.some(Boolean))throw Error('本段离线翻译失败，请重试本页。');
 return {translation:textOf(blocks,runs),formulas:blocks.filter(b=>b.formula).length,
  runs,missed,unchanged:!groups.length};
}
