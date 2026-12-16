import {$,node,button,icon,copy,pref,save} from './common.js';
import {lookup,reverseLookup} from './terms.js';
import {entriesFor} from './lexicon.js';

// The 257 offsets give byte ranges of 256 independent gzip dictionaries.
// A page loads this file only after a lookup, and retains few expanded buckets.
let packed;
const buckets=new Map();
async function inflate(id){
 packed??=fetch('dictionary.dat').then(r=>{
  if(!r.ok)throw Error('dictionary.dat');
  return r.arrayBuffer();
 }).catch(e=>{packed=null;throw e});
 const data=await packed,offsets=new DataView(data);
 const start=offsets.getUint32(id*4,true),end=offsets.getUint32((id+1)*4,true);
 if(start<257*4||start>=end||end>data.byteLength)throw Error('dictionary offset');
 const stream=new Blob([new Uint8Array(data,start,end-start)]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Response(stream).json();
}
async function english(term){
 const key=term.toLowerCase().replace(/[‐‑–]/g,'-').replace(/’/g,"'");
 if(!/^[a-z][- a-z.'/]{0,54}$/.test(key))return null;
 let id=0;
 for(const c of key)id=(id*31+c.charCodeAt(0))%256;
 const load=buckets.get(id)||inflate(id);
 buckets.delete(id);buckets.set(id,load);
 if(buckets.size>8)buckets.delete(buckets.keys().next().value);
 try{
  const table=await load;
  return Object.hasOwn(table,key)?table[key]:null;
 }catch(e){if(buckets.get(id)===load)buckets.delete(id);throw e}
}
const formNames={'0':'原形',s:'复数',p:'过去式',d:'过去分词',i:'现在分词','3':'第三人称单数',r:'比较级',t:'最高级'};
const tidy=s=>String(s??'').trim().replace(/\s+/g,' ');
const stripLabel=s=>s.replace(/^(?:(?:[a-z]+\.\s*)|(?:\[[^\]]+\]\s*))+/i,'').trim();
const definition=row=>(row?.[2]||'').replace(/\\r|\r/g,'').trim();
const cleanQuery=s=>tidy(s).replace(/^["'“‘（(\[]+|["'”’）)\],;:!?。！？、，；：]+$/gu,'').trim();

function inflections(raw,base){
 const variants=new Map();
 for(const item of (raw||'').split('/')){
  const [code,word]=item.split(':');
  if(!formNames[code]||!word||word.toLowerCase()===base.toLowerCase())continue;
  if(!variants.has(word))variants.set(word,new Set());
  variants.get(word).add(formNames[code]);
 }
 return variants;
}
async function chinese(term){
 if(!/^[\u3400-\u9fff]{1,12}$/.test(term))return [];
 const options=(await entriesFor(term))[term]?.slice(0,6)||[];
 // Prefer a primary sense over a rare secondary gloss (e.g. 模型 → model).
 const choices=await Promise.all(options.map(async(en,i)=>{
  const row=await english(en).catch(()=>null);
  const senses=definition(row).split(/[,，;；、\n]/).map(stripLabel);
  const index=senses.indexOf(term);
  const score=(index<0?8:index)+i*.38+(row?.[3]?.includes('0:')?1:0);
  return {en,score};
 }));
 return choices.sort((a,b)=>a.score-b.score).map(o=>o.en);
}
const historyKey='dictionaryRecent';
function history(){
 const list=pref(historyKey,[]);
 return Array.isArray(list)?list.filter(t=>typeof t==='string'&&t.length<=120).slice(0,12):[];
}
export function installDictionary({getCustom,saveWord,useText}){
 const pane=$('dictionaryPane');
 const form=node('form','dictForm'),box=node('div','dictField');
 form.setAttribute('role','search');
 const input=node('input'),submit=node('button','primary','查词');
 input.id='dictionaryInput';input.type='text';input.placeholder='输入英文或中文词语';
 input.autocomplete='off';input.maxLength=120;input.spellcheck=false;input.setAttribute('aria-label','输入单词或短语');
 input.setAttribute('enterkeyhint','search');
 submit.id='dictionarySubmit';submit.type='submit';
 const reset=button('x','清除查询',()=>{search('');input.focus()});
 reset.id='dictionaryClear';reset.hidden=true;
 box.append(input,reset);form.append(box,submit);
 const viewport=node('div','dictScroll'),result=node('div'),recent=node('div');
 result.id='dictionaryResults';result.setAttribute('aria-live','polite');recent.id='dictionaryRecent';
 viewport.append(result,recent);pane.replaceChildren(form,viewport);
 let seq=0,typing,record,composing=false;
 function renderRecent(){
  const items=history();
  recent.replaceChildren();recent.hidden=!items.length;
  if(!items.length)return;
  const line=node('div','dictLine'),list=node('div','dictChips');
  const clear=button('','清空最近查词',()=>{clearTimeout(record);save(historyKey,[]);renderRecent()},'清空');
  clear.id='dictionaryClearRecent';
  line.append(icon('history'),node('h3','','最近查词'),node('span','flex'),clear);
  for(const word of items)list.append(button('',word,()=>search(word),word));
  recent.append(line,list);
 }
 function remember(q){
  if(q.length>120)return;
  save(historyKey,[q,...history().filter(word=>word.toLowerCase()!==q.toLowerCase())].slice(0,12));
  renderRecent();
 }
 function intro(){
  const title=node('h3','dictLine');title.append(icon('book-open'),node('span','','离线英汉词典'));
  const examples=node('div','dictChips');
  for(const term of ['algorithm','water level','光谱'])examples.append(button('','查找 '+term,()=>search(term),term));
  result.replaceChildren(title,node('p','dictHint','支持英汉互查、音标和词形。优先显示个人术语，查词不调用在线模型。'),examples);
 }
 function miss(q,unavailable){
  const go=button('languages','转到翻译',()=>useText(q),'转到翻译');
  go.id='dictionaryTranslate';go.className='lineBtn';
  const tip=unavailable?'请检查程序目录中的词库文件是否完整。':'可试试单词原形或更短的词组，也可以转到翻译。';
  result.replaceChildren(node('h3','',unavailable?'离线词库未能加载':'本地词典未收录该词'),node('p','dictHint',tip),go);
 }
 function show(q,zh,term,row,alternatives,unavailable){
  const meanings=definition(row);
  const entry=zh?q:row?.[0]||term?.en||q;
  const en=zh?term?.en||alternatives[0]:term?.en||entry;
  const hint=term?.zh||(zh?q:stripLabel(meanings.split(/[,，;；、\n]/)[0]));
  const source=term?(term.custom?'个人术语':'学术术语'):'';
  const target=zh?en:term?.zh;
  const line=node('div','dictLine dictTitle'),name=node('strong','',entry);
  const copyText=zh?[en,...alternatives.filter(v=>v!==en)].join('、'):[term?.zh,meanings].filter(Boolean).join('\n');
  const favorite=button('star',term?.custom?'编辑个人术语':'收藏到个人术语库',()=>{
   saveWord(en,hint.slice(0,120));
   const modal=$('modal');
   if(modal.open)modal.addEventListener('close',()=>{
    if(input.value===q)run(q,false);
   },{once:true});
  });
  favorite.id='dictionarySave';favorite.className=term?.custom?'saved':'';
  favorite.setAttribute('aria-pressed',String(Boolean(term?.custom)));
  line.append(name,button('copy','复制释义',()=>copy(copyText)),favorite);
  result.replaceChildren(line);
  if(row?.[1])result.append(node('div','dictPhonetic','/'+row[1].replace(/^\/|\/$/g,'')+'/'));
  if(target){
   const lead=node('div','dictLead');
   lead.append(node('span','',source||'英文参考'),node('strong','',target));
   result.append(lead);
  }
  if(zh){
   const more=alternatives.filter(v=>v.toLowerCase()!==en.toLowerCase());
   if(more.length){
    const list=node('div','dictChips');
    for(const v of more)list.append(button('','查询 '+v,()=>search(v),v));
    result.append(node('div','dictSub','其他可能译法'),list);
   }
   const details=button('book-open','查看英文释义',()=>search(en),'查看英文词条');
   details.className='dictDetails';result.append(details);
  }else{
   if(meanings){
    const list=node('div','dictSenses');
    for(const sense of meanings.split(/\n+/)){
     const text=sense.trim();if(!text)continue;
     const item=node('p'),part=text.match(/^(?:[a-z]{1,7}\.|\[[^\]]+\])\s*/i)?.[0]||'';
     if(part)item.append(node('span','',part.trim()));
     item.append(node('span','',text.slice(part.length)));list.append(item);
    }
    result.append(list);
   }
   const forms=inflections(row?.[3],entry);
   if(forms.size){
    const list=node('div','dictChips');
    for(const [w,t]of forms)list.append(button('','查询 '+w,()=>search(w),[...t].join(' / ')+' '+w));
    result.append(node('div','dictSub','词形变化'),list);
   }
  }
  if(unavailable)result.append(node('p','dictHint','部分离线词库暂时不可用。'));
  else if(row||alternatives.length)result.append(node('p','dictCredit','词典数据 · ECDICT'));
 }
 async function run(value,commit){
  const token=++seq;
  clearTimeout(typing);clearTimeout(record);
  const q=tidy(value),key=cleanQuery(q);
  reset.hidden=!input.value;viewport.scrollTop=0;
  result.removeAttribute('aria-busy');
  if(!q){intro();return}
  const custom=getCustom()||{};
  const term=lookup(key,custom)||reverseLookup(key,custom);
  const zh=term?term.zh===key:/[\u3400-\u9fff]/u.test(key);
  result.setAttribute('aria-busy','true');
  result.replaceChildren(node('p','dictHint','正在查词…'));
  let row=null,other=[],unavailable=false;
  try{
   if(zh)other=await chinese(key);
   else{
    row=await english(key);
    if(!row&&key.endsWith('.'))row=await english(key.slice(0,-1));
   }
  }catch{unavailable=true}
  if(token!==seq)return;
  result.removeAttribute('aria-busy');
  if(!term&&!row&&!other.length){miss(q,unavailable);return}
  show(zh?key:q,zh,term,row,other,unavailable);
  if(commit)remember(q);
  else record=setTimeout(()=>{if(token===seq)remember(q)},1300);
 }
 function search(text=input.value){input.value=tidy(text);return run(input.value,true)}
 function onInput(){
  seq++;clearTimeout(typing);clearTimeout(record);
  reset.hidden=!input.value;
  if(!input.value.trim()){run('',false);return}
  if(!composing)typing=setTimeout(()=>run(input.value,false),350);
 }
 input.oninput=onInput;
 input.oncompositionstart=()=>{composing=true;clearTimeout(typing)};
 input.oncompositionend=()=>{composing=false;onInput()};
 input.onkeydown=e=>{
  if(composing||e.isComposing)return;
  if(e.key==='Escape'&&input.value){e.stopPropagation();search('')}
  if(e.key==='Enter'){e.preventDefault();search()}
 };
 form.onsubmit=e=>{e.preventDefault();if(!composing)search()};
 window.addEventListener('storage',e=>{
  if(e.key===historyKey)renderRecent();
  if(e.key==='dict'&&input.value&&!pane.hidden)run(input.value,false);
 });
 intro();renderRecent();
 return {search,focus(){renderRecent();input.focus();input.select()}};
}
