import {call} from './common.js';
import {matches,lookup,reverseLookup,refine} from './terms.js';
import {splitBlocks} from './paper.js';

export const languages={auto:'自动检测',en:'英语',zh:'简体中文','zh-TW':'繁体中文',ja:'日语',ko:'韩语',fr:'法语',de:'德语',es:'西班牙语',ru:'俄语',it:'意大利语',pt:'葡萄牙语',ar:'阿拉伯语'};
export const pairName=({source,target})=>languages[source]+' → '+languages[target];
export const localPair=({source,target})=>['en','zh'].includes(target)&&['auto','en','zh'].includes(source)&&source!==target;
export const localError='离线支持英语和简体中文互译。请切换语言或在设置中接入在线模型。';
export function blocksOf(text,rawText){
 const blocks=splitBlocks(rawText||text);
 if(blocks.some(b=>b.formula))return blocks;
 return splitBlocks(text);
}
function splitLong(s,limit){
 const out=[];
 while(s.length>limit){
  const part=s.slice(0,limit);
  const matches=[...part.matchAll(/[.!?;。！？；]\s*|\s+/gu)];
  let end=matches.filter(m=>m.index>limit*.45&&!/^\s/.test(m[0])).at(-1)||matches.at(-1);
  let n=end&&end.index>limit*.36?end.index+end[0].length:limit;
  if(/[\ud800-\udbff]/.test(s[n-1]))n--;
  out.push(s.slice(0,n).trim());s=s.slice(n).trim();
 }
 if(s)out.push(s);return out;
}
export function chunks(blocks,limit){
 const out=[];
 for(const block of blocks){
  if(block.formula){out.push(block);continue}
  for(const s of splitLong(block.text.trim(),limit)){
   const last=out.at(-1);
   if(last&&!last.formula&&last.text.length+s.length+2<=limit)last.text+='\n\n'+s;
   else out.push({text:s,formula:false});
  }
 }
 return out;
}
// A tab has one native request slot. Only the owner of an active call may
// cancel it. Requests from consecutive selections wait in reading order.
let tail=Promise.resolve();
export function request(payload,signal){
 const next=tail.then(async()=>{
  signal.throwIfAborted();
  const cancel=()=>call('cancel').catch(()=>{});
  signal.addEventListener('abort',cancel,{once:true});
  try{
   const answer=await call('translate',payload);
   signal.throwIfAborted();
   if(!answer?.trim())throw Error('未收到译文，请重试。');
   return answer.trim();
  }finally{signal.removeEventListener('abort',cancel)}
 });
 tail=next.catch(()=>{});
 return next;
}
export function directionFor(text,pair,engine){
 const {source,target}=pair;
 if(source===target)throw Error('请分别选择原文和译文语言。');
 if(engine.mode!=='local')return pair;
 if(!localPair(pair))throw Error(localError);
 if(source!=='auto')return pair;
 if(/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}]/u.test(text))throw Error(localError);
 const han=(text.match(/\p{Script=Han}/gu)||[]).length,latin=(text.match(/[a-z]/ig)||[]).length;
 const detected=han&&han*5>latin?'zh':'en';
 return {source:detected,target};
}
export async function translateBlocks(blocks,options){
 const {engine,pair,custom,signal,reference,retry,progress}=options;
 const parts=chunks(blocks,engine.mode==='local'?1350:2600);
 const output=[],sources=new Set();
 let formulas=0;
 for(const [i,{text,formula}] of parts.entries()){
  signal.throwIfAborted();
  if(formula){output.push(text);formulas++;continue}
  const {source,target}=directionFor(text,pair,engine);
  if(source===target){sources.add('与目标语言相同，保留原文');output.push(text);continue}
  const forward=source==='en'&&target==='zh',reverse=source==='zh'&&target==='en';
  const word=forward?lookup(text,custom):reverse?reverseLookup(text,custom):null;
  const terms=forward?matches(text,custom):[];
  const preset=forward&&!retry&&engine.mode==='local'&&!terms.some(t=>t.custom)&&reference?.(text);
  if(word&&!retry&&(word.custom||engine.mode==='local')){
   sources.add(word.custom?'个人术语库':'学术术语库');output.push(forward?word.zh:word.en);
  }else if(preset){sources.add('示例参考译文');output.push(preset)}
  else{
   progress?.(i+1,parts.length);
   const raw=await request({text,source,target,revision:engine.revision,terms:terms.map(t=>t.en+' = '+t.zh).join('\n')},signal);
   signal.throwIfAborted();
   let answer=engine.mode==='local'&&forward?refine(text,raw,custom):raw;
   if(reverse&&engine.mode==='local'&&text.includes('深度学习'))answer=answer.replace(/\bin-depth learning\b/ig,'deep learning');
   output.push(answer);sources.add(engine.mode==='local'?'本地离线 · OPUS-MT':engine.model);
  }
 }
 const by=[...sources].join('、')+(formulas?(sources.size?' · ':'')+'独立公式保留原文':'');
 return {translation:output.join('\n\n'),by,formulas};
}
