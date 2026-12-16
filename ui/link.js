import {$,node,button,modal,close} from './common.js';
import {entriesFor} from './lexicon.js';
import {createAlignment} from './align.js';

// PDF text may have ligatures and hyphens at line breaks. Index only the
// selected pages, keeping the original character boundaries for painting.
const flatten=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\u00ad\u2010\u2011-]/g,'');
const indexes=new WeakMap();
function index(layer){
 if(indexes.has(layer))return indexes.get(layer);
 let text='';const chars=[];
 for(const span of layer.querySelectorAll('span')){
  const n=span.firstChild;if(n?.nodeType!==3)continue;
  for(let j=0;j<n.length;j++){
   const part=flatten(n.data[j]);text+=part;
   for(let k=0;k<part.length;k++)chars.push([n,j]);
  }
 }
 const result={text,chars};indexes.set(layer,result);return result;
}
export function linkedRange(pages,original,match){
 const parts=pages.map(p=>index(p.layer)),text=parts.map(p=>p.text).join('');
 const whole=flatten(original.text),first=pages[0],target=original.pieces[0]?.rects?.[0];
 if(!whole||!target)return null;
 const chars=parts.length===1?parts[0].chars:parts.flatMap(p=>p.chars);
 const begin=flatten(original.text.slice(0,match.start)).length;
 const end=flatten(original.text.slice(0,match.end)).length;
 if(begin>=end)return null;
 const base=first.node.getBoundingClientRect();
 const at=(i,j)=>{
  const range=new Range(),[n,k]=chars[j-1];
  range.setStart(...chars[i]);range.setEnd(n,k+1);return range;
 };
 let best=-1,distance=Infinity;
 // A repeated phrase must belong to the original selection, even on pages
 // with two columns. Use its saved first glyph rather than the first hit.
 for(let i=text.indexOf(whole);i>=0&&i<parts[0].chars.length;i=text.indexOf(whole,i+1)){
  const r=at(i,i+1).getBoundingClientRect();
  const dy=(r.top-base.top)/base.height-target[1],dx=(r.left-base.left)/base.width-target[0];
  const d=Math.hypot(dx,dy);
  if(d<distance){best=i;distance=d}
  if(d<.002)break;
 }
 if(best<0||distance>.055||!chars[best+end-1])return null;
 return at(best+begin,best+end);
}

export function installLink(viewer,getOriginal,terms,actions){
 const en=$('source'),zh=$('translated'),scroll=$('transScroll');
 const hint=node('div','parallelQuote'),snippet=node('div');hint.hidden=true;
 snippet.dir='auto';hint.append(snippet);
 $('translate').append(hint);
 const choose=button('locate-fixed','未找到可靠的词语对应，可手动指定',manual,'选择对应原文');
 choose.id='chooseLink';choose.hidden=true;$('languages').append(choose);
 choose.onpointerdown=e=>e.preventDefault();
 let owner,alignment,last=null,frame=0,dragging=false;
 const corrected=new WeakMap();
 function clear(){
  if(!last)return;
  last=null;hint.hidden=choose.hidden=true;actions(null);
  CSS.highlights?.delete('linked-source');viewer.link(null);
 }
 function preview(selection){
  const r=last.range.getBoundingClientRect(),view=scroll.getBoundingClientRect();
  if(r.top>=view.top-1&&r.bottom<=view.bottom+1){hint.hidden=true;return}
  const pick=selection.getBoundingClientRect();
  const below=pick.top<view.top+view.height*.35;
  const space=below?view.bottom-pick.bottom:pick.top-view.top;
  const height=parseFloat(getComputedStyle(snippet).lineHeight);
  const lines=Math.min(6,Math.floor((Math.min(space-14,view.height*.36)-20)/height));
  hint.hidden=lines<1;
  if(hint.hidden)return;
  snippet.style.webkitLineClamp=lines;
  hint.classList.toggle('below',below);
  hint.style.setProperty('--edge',(below?$('enginebar'):$('languages')).offsetHeight+8+'px');
 }
 function present(item,match){
  const range=new Range();
  range.setStart(en.firstChild,match.start);range.setEnd(en.firstChild,match.end);
  item.range=range;
  if(CSS.highlights)CSS.highlights.set('linked-source',new Highlight(range));
  snippet.textContent=range.toString();
  viewer.link(item.value,match).then(value=>{
   if(last!==item)return;
   item.paper=value;
   if(value&&!dragging){item.shown=true;actions(value)}
  });
 }
 async function extend(item){
  item.tried=true;
  const text=item.value.translation.slice(item.start,item.end);
  if(text.length<=64&&/[\u3400-\u9fff]/.test(text)){
   try{
    const index=await entriesFor(text);
    if(last!==item)return;
    const {value,start,end}=item;
    const result=createAlignment(value.text,value.translation,terms(value.text),index)(start,end);
    if(result&&result.kind!=='unresolved'){
     present(item,result);schedule();return;
    }
   }catch(e){console.warn('本地词库不可用',e)}
  }
  if(last===item&&!dragging)choose.hidden=false;
 }
 function manual(){
  const item=last;if(!item)return;
  const {value,match,start,end}=item;
  const s=value.text.slice(match.start,match.end);
  modal('选择对应原文','<p id="pairZh"></p><div id="pairEn" dir="auto"></div><div class="actions"><button id="dismiss">取消</button><button id="ok" class="primary" disabled>定位原文</button></div>');
  $('pairZh').textContent='「'+value.translation.slice(start,end)+'」没有明确匹配。请点击或拖选对应的原文。';
  const holder=$('pairEn');let offset=0,chosen;
  // A contiguous CJK sentence is not a single selectable word.
  const words=s.matchAll(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}\p{M}])+(?:[-’\u2010\u2011'.][\p{Script=Latin}\p{N}]+)*/gu);
  for(const word of words){
   const part=node('span','',word[0]);part.dataset.index=word.index;
   holder.append(s.slice(offset,word.index),part);offset=word.index+word[0].length;
  }
  holder.append(s.slice(offset));
  holder.onpointerup=e=>requestAnimationFrame(()=>{
   if(!holder.isConnected)return;
   const sel=getSelection();let first,limit;
   if(!sel.isCollapsed&&holder.contains(sel.anchorNode)&&holder.contains(sel.focusNode)){
    const range=sel.getRangeAt(0),prefix=new Range();prefix.selectNodeContents(holder);
    prefix.setEnd(range.startContainer,range.startOffset);first=prefix.toString().length;limit=first+range.toString().length;
   }else if(e.target.dataset.index!=null){first=+e.target.dataset.index;limit=first+e.target.textContent.length}
   let lo=Infinity,hi=0;
   for(const span of holder.querySelectorAll('span')){
    const a=+span.dataset.index,b=a+span.textContent.length,on=a<limit&&b>first;
    span.classList.toggle('chosen',on);if(on){lo=Math.min(lo,a);hi=Math.max(hi,b)}
   }
   chosen=hi?{start:match.start+lo,end:match.start+hi,kind:'term'}:null;
   $('ok').disabled=!chosen;
  });
  $('dismiss').onclick=close;
  $('ok').onclick=()=>{
   if(!chosen||value!==getOriginal())return close();
   if(!corrected.has(value))corrected.set(value,new Map());
   corrected.get(value).set(start+':'+end,chosen);clear();close();
   requestAnimationFrame(()=>{if(getOriginal()===value)getSelection().setBaseAndExtent(zh.firstChild,start,zh.firstChild,end)});
  };
 }
 function update(){
  frame=0;
  const s=getSelection(),value=getOriginal();
  if(!value?.translation||s.isCollapsed||!s.rangeCount||$('translate').hidden||$('right').hidden||
     !zh.contains(s.anchorNode)||!zh.contains(s.focusNode)||zh.textContent!==value.translation)return clear();
  const selection=s.getRangeAt(0);
  if(owner!==value||!alignment){
   owner=value;alignment=createAlignment(value.text,value.translation,terms(value.text));
  }
  const start=selection.startContainer===zh?0:selection.startOffset;
  const end=selection.endContainer===zh?value.translation.length:selection.endOffset;
  if(last?.value!==value||start!==last.start||end!==last.end){
   clear();
   const match=corrected.get(value)?.get(start+':'+end)||alignment(start,end);
   if(!match||!en.firstChild)return;
   last={value,start,end,match};
   if(match.kind!=='unresolved')present(last,match);
  }
  if(last.range)preview(selection);
  else if(!dragging&&!last.tried)extend(last);
  if(!dragging&&last.paper&&!last.shown){last.shown=true;actions(last.paper)}
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(update)}
 document.addEventListener('selectionchange',schedule);
 document.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  if(zh.contains(e.target)){dragging=true;clear();return}
  if(last&&!e.target.closest('#bubble,#colors,#chooseLink,#split,header')){
   const s=getSelection();if(zh.contains(s.anchorNode))s.removeAllRanges();
   clear();
  }
 },true);
 function finish(){if(dragging){dragging=false;schedule()}}
 window.addEventListener('pointerup',finish);
 window.addEventListener('pointercancel',finish);
 window.addEventListener('blur',finish);
 scroll.addEventListener('scroll',()=>{if(last)schedule()},{passive:true});
 new ResizeObserver(()=>{if(last)schedule()}).observe(scroll);
 return ()=>{if(owner)corrected.delete(owner);owner=null;alignment=null;clear()};
}
