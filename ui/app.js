import {Viewer,readPdf,clean,annotated} from './viewer.js';
import {installDivider} from './split.js';
import {installLink} from './link.js';
import {installWorkspace} from './workspace.js';
import {matches} from './terms.js';
import {installDictionary} from './dictionary.js';
import {installAppearance} from './appearance.js';
import {installWhole} from './whole.js';
import {languages,blocksOf,translateBlocks,localPair,pairName} from './translate.js';
import {$,node,button,icon,notice,fail,copy,call,menu,modal,close,ask,download,store,pref,save} from './common.js';
const palette=[['麦黄','#ffdc63','#b29430'],['薄荷绿','#7ddfb2','#389d79'],['天蓝','#86c6fa','#4495ce'],['樱粉','#ffa2b3','#da6d84'],['薰衣草紫','#bdabfa','#9381cb']];
const color=i=>palette[i][1];
const sample=await fetch('sample.json').then(r=>r.json());
const sampleText=sample.passages.slice(4,6).map(p=>p.en).join(' ');
let cfg={},docKey,doc,loading=false,current,activeMark,lastRange,busy=false;
let activeColor=pref('color',0),pen=false,filter=-1,custom=pref('dict',{});
const undo=[],redo=[];
let linkedSelection=null,editingMark=null;
const viewer=new Viewer({data:()=>doc,pins:pinValues,activePin:()=>continuous()?current:null,select:onSelect,editMark,hide:()=>{$('bubble').hidden=true;editingMark=null},color,notice,changed:position});
const clearLink=installLink(viewer,()=>current,text=>matches(text,custom),linkedActions);
const workspace=installWorkspace(openFile,config=>{
 if(cfg.revision!==undefined&&cfg.revision!==config.revision){whole.pauseTranslation('模型设置已更新。');cancelAll()}
 cfg=config;engineName();
});
let pendingSave=Promise.resolve();
window.flushPaper=()=>{position();return Promise.all([pendingSave,whole.flush()])};
function persist(){
 if(!docKey||!doc)return;
 pendingSave=store(docKey,doc);
 pendingSave.catch(()=>notice('本地存储失败，请及时导出笔记。'));
}
function position(){
 if(!docKey||!viewer.pdf)return;
 save('pos-'+docKey,viewer.position());
}
function showTab(name){
 if(name!=='translate')clearLink();
 $('right').hidden=$('split').hidden=false;
 for(const b of document.querySelectorAll('[data-tab]')){
  const selected=b.dataset.tab===name;b.classList.toggle('on',selected);$(b.dataset.tab).hidden=!selected;
 }
 if(name==='annotations')renderMarks();if(name==='history')renderHistory();
}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
function paintPalette(target,c,handler){
 target.replaceChildren();
 palette.forEach(([name,value,ring],i)=>{
  const b=button('',name+'高亮',()=>handler(i));b.className='swatch'+(i===c?' active':'');
  b.style.cssText='--c:'+value+';--ring:'+ring;b.setAttribute('aria-pressed',String(i===c));target.append(b);
 });
}
function setColor(i){
 activeColor=i;save('color',i);
 paintPalette($('colors'),i,c=>{
  setColor(c);
  if(linkedSelection||editingMark||lastRange&&current?.pieces?.length)addMark(c);
  else{pen=true;updatePen()}
 });
}
function updatePen(){
 $('pen').classList.toggle('on',pen);$('pen').setAttribute('aria-pressed',String(pen));
 $('pen').title=pen?'退出连续高亮模式  (Esc)':'连续高亮模式，开启后拖选即标注';
 notice(pen?'连续高亮已开启，拖选文字即可标注，按 Esc 退出':'已退出连续高亮',1750);
}
$('pen').onclick=()=>{pen=!pen;updatePen()};
function markState(){return structuredClone({marks:doc.marks,bookmarks:doc.bookmarks})}
function snapshot(){
 undo.push(markState());if(undo.length>35)undo.shift();
 redo.length=0;
}
function editControls(){
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
}
function syncMarks(){
 viewer.paint();persist();renderMarks();editControls();
}
function clearSelection(){
 clearLink();$('bubble').hidden=true;lastRange=false;getSelection().removeAllRanges();activeMark=editingMark=null;
}
function restoreMarks(from,to,message){
 if(!doc||!from.length)return;
 clearSelection();to.push(markState());Object.assign(doc,from.pop());
 syncMarks();notice(message,1300);
}
$('undo').onclick=()=>restoreMarks(undo,redo,'已撤销');
$('redo').onclick=()=>restoreMarks(redo,undo,'已重做');
function existing(value){
 return doc.marks.find(m=>m.id===activeMark&&m.page===value.page)||doc.marks.find(m=>m.text===value.text&&m.page===value.page&&Math.abs(m.pieces[0].rects[0][1]-value.pieces[0].rects[0][1])<.002&&Math.abs(m.pieces[0].rects[0][0]-value.pieces[0].rects[0][0])<.003);
}
function actionTarget(){return linkedSelection||editingMark||current}
function addMark(c,note,value=actionTarget()){
 if(!value?.pieces?.length)return;
 let mark=existing(value);
 if(mark&&mark.color===c&&(note===undefined||note===(mark.note||''))){clearSelection();return mark}
 snapshot();
 if(!mark){
  mark={id:crypto.randomUUID(),text:value.text,page:value.page,pieces:value.pieces};
  // Keep line breaks so translating the saved highlight can still isolate equations.
  if(value.rawText?.includes('\n'))mark.rawText=value.rawText;
  doc.marks.push(mark);
 }
 mark.color=c;if(note!==undefined)mark.note=note;
 clearSelection();syncMarks();return mark;
}
function erase(id){snapshot();doc.marks=doc.marks.filter(m=>m.id!==id);clearSelection();syncMarks()}
function bookmark(n){
 snapshot();if(doc.bookmarks.includes(n)){doc.bookmarks=doc.bookmarks.filter(x=>x!==n);notice('书签已移除')}
 else{doc.bookmarks.push(n);notice('第 '+n+' 页已加入书签')}
 syncMarks();
}
$('bookmark').onclick=()=>{if(doc)bookmark(viewer.page)};
function noteDialog(value){
 if(!value?.pieces?.length)return;
 const m=existing(value);let c=m?.color??activeColor;
 modal('标注笔记','<div id="quote" class="quote"></div><div class="palette" id="noteColors"></div><label for="note">笔记</label><textarea id="note" rows="5" maxlength="8000" placeholder="记录你的理解或疑问…"></textarea><div class="actions"><button id="dismiss">取消</button><button id="ok" class="primary">保存标注</button></div>');
 $('quote').textContent=value.text;$('note').value=m?.note||'';
 const choose=i=>{c=i;paintPalette($('noteColors'),c,choose)};choose(c);
 $('dismiss').onclick=close;$('ok').onclick=()=>{addMark(c,$('note').value.trim(),value);close();notice('笔记已保存')};
 $('note').focus();$('note').onkeydown=e=>{if(e.ctrlKey&&e.key==='Enter')$('ok').click()};
}
function editMark(mark,r){
 clearSelection();editingMark=mark;activeMark=mark.id;
 showActions(mark,mark,false);placeActions(r);
}
function onSelect(value,r){
 if(loading)return;
 clearLink();
 lastRange=true;activeMark=editingMark=null;
 const mark=existing(value);activeMark=mark?.id;
 if(pen){addMark(activeColor,undefined,value);return}
 if(view==='dictionary'&&$('translate').hidden===false&&!$('right').hidden){
  lexicon.search(value.text);lastRange=false;
  return;
 }
 showTab('translate');
 showOriginal(value,true);
 if($('auto').checked)translate();
 showActions(current,mark,false);placeActions(r);
}
function showActions(target,mark,linked){
 $('translateSelected').hidden=linked;$('highlightLinked').hidden=!linked;
 paintPalette($('bColors'),mark?.color??-1,c=>{setColor(c);addMark(c,undefined,target)});
 $('delSel').hidden=!mark;
 $('write').title=mark?.note?'编辑笔记':'添加笔记';
 $('copySel').title=linked?'复制对应原文':'复制选区';
}
function placeActions(r){
 const panel=$('reader').getBoundingClientRect(),bar=$('bubble');
 const right=Math.min(panel.right,$('right').hidden?innerWidth:$('right').getBoundingClientRect().left);
 const left=Math.max(panel.left,r.left),end=Math.min(right,r.right);
 bar.style.maxWidth=Math.max(142,right-panel.left-12)+'px';
 bar.hidden=false;
 const w=bar.offsetWidth,h=bar.offsetHeight;
 const above=r.top-h-9,below=r.bottom+9;
 const x=Math.max(panel.left+4,Math.min((left+end-w)/2,right-w-7));
 // Prefer a free side of the selection. In particular, the previous
 // highlighted paragraph often ends immediately above a continuous drag.
 const fits=([a,b])=>a>=panel.left+4&&a+w<=right-3&&b>=panel.top+4&&b+h<=panel.bottom-5;
 const spots=[[x,above],[x,below],[r.right+9,r.top],[r.left-w-9,r.top]].filter(fits);
 let pos;
 if(spots.length){
  const ink=[...$('pages').querySelectorAll('.inkLayer .mark,.inkLayer .readingPin')]
   .map(node=>node.getBoundingClientRect()).filter(k=>k.bottom>panel.top&&k.top<panel.bottom);
  const clear=([a,b])=>!ink.some(k=>k.left<a+w&&k.right>a&&k.top<b+h&&k.bottom>b);
  pos=spots.find(clear);
  // If both adjoining paragraphs are marked, move past the nearest
  // marked lines. Limit travel so the toolbar stays close to the selection.
  if(!pos){
   const blocks=ink.filter(k=>k.left<x+w&&k.right>x).sort((a,b)=>a.top-b.top);
   let up=above,down=below;
   for(const k of blocks)if(k.top<down+h&&k.bottom>down)down=k.bottom+7;
   for(const k of blocks.reverse())if(k.top<up+h&&k.bottom>up)up=k.top-h-7;
   pos=[[x,up],[x,down]].find(point=>fits(point)&&clear(point)&&point[1]>=above-2*h&&point[1]<=below+2*h);
  }
 }
 const [bx,by]=pos||spots[0]||[x,above>=panel.top+4?above:below+h<=panel.bottom-5?below:panel.top+6];
 bar.style.left=Math.min(bx,innerWidth-w-4)+'px';bar.style.top=by+'px';
}
function placeLinked(){
 if(!linkedSelection||$('modal').open||$('right').hidden)return;
 const panel=$('reader').getBoundingClientRect();
 const rects=[...$('pages').querySelectorAll('.inkLayer .linked')].map(el=>el.getBoundingClientRect())
  .filter(r=>r.bottom>panel.top&&r.top<panel.bottom&&r.right>panel.left&&r.left<panel.right);
 if(!rects.length){$('bubble').hidden=true;return}
 placeActions({top:rects[0].top,bottom:rects.at(-1).bottom,left:Math.min(...rects.map(r=>r.left)),right:Math.max(...rects.map(r=>r.right))});
}
function linkedActions(value){
 if(!value){
  if(linkedSelection){$('bubble').hidden=true;linkedSelection=null;activeMark=null}
  return;
 }
 lastRange=false;activeMark=null;linkedSelection=value;
 const mark=existing(value);activeMark=mark?.id;
 showActions(value,mark,true);placeLinked();
}
$('reader').addEventListener('scroll',()=>{if(linkedSelection)requestAnimationFrame(placeLinked)},{passive:true});
$('highlightLinked').onclick=()=>{if(linkedSelection)addMark(activeColor)};
$('bubble').onpointerdown=e=>e.preventDefault();
$('colors').onpointerdown=e=>e.preventDefault();
$('write').onclick=()=>noteDialog(actionTarget());
$('copySel').onclick=()=>{copy(actionTarget()?.text);clearSelection()};
$('delSel').onclick=()=>erase(activeMark);
$('translateSelected').onclick=()=>{
 if(editingMark){const mark=editingMark;clearSelection();showOriginal(mark,true)}
 showTab('translate');if(current&&!current.translation&&!busy)translate();$('bubble').hidden=true;
};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#bubble,#colors,dialog')){lastRange=false;activeMark=editingMark=null}},true);
function renderMarks(){
 const list=$('markList');list.replaceChildren();if(!doc)return;
 const all=[...doc.marks.filter(m=>filter<0||m.color===filter),...(filter<0?doc.bookmarks.map(page=>({bookmark:true,page})):[])];
 all.sort((a,b)=>a.page-b.page||(a.pieces?.[0].rects[0][1]||0)-(b.pieces?.[0].rects[0][1]||0));
 if(!all.length){empty(list,'highlighter','暂无标注',filter>=0?'试试其他颜色。':'在文献里拖选文字，点击色点高亮，或选择笔记图标写下想法。');return}
 for(const m of all){
  const item=node('article','entry'),cap=node('div','caption');
  const jump=()=>viewer.locate(m);
  cap.append(button(m.bookmark?'bookmark':'locate-fixed','在文中定位',jump,'第 '+m.page+' 页'+(m.bookmark?' · 书签':'')),node('div','flex'));
  if(!m.bookmark)cap.append(button('languages','翻译这条标注',()=>{jump();showOriginal(m,true);showTab('translate');translate()}),button('message-square-pen','编辑笔记',()=>noteDialog(m)));
  cap.append(button('trash-2','移除',()=>m.bookmark?bookmark(m.page):erase(m.id)));item.append(cap);
  if(!m.bookmark){
   const quote=node('div','excerpt',m.text);quote.style.setProperty('--c',color(m.color));quote.ondblclick=jump;item.append(quote);
   if(m.note)item.append(node('p','memo',m.note));
   const p=node('div','palette');paintPalette(p,m.color,c=>{if(c!==m.color){snapshot();m.color=c;syncMarks()}});item.append(p);
  }
  list.append(item);
 }
}
function empty(container,ic,title,text){
 const panel=node('div','empty');panel.append(icon(ic),node('strong','',title),node('p','',text));container.append(panel);
}
$('colorFilter').onclick=()=>{
 menu($('colorFilter'),['全部颜色',...palette.map(p=>p[0])].map((name,i)=>[filter===i-1?'check':'',name,()=>{filter=i-1;$('colorFilter').firstChild.textContent=name;renderMarks()}]));
};
function renderHistory(){
 const list=$('historyList');list.replaceChildren();if(!doc)return;
 $('clearHistory').disabled=!doc.history.length;
 if(!doc.history.length){empty(list,'history','暂无翻译记录','本篇文献的翻译记录会保存在这台电脑上。');return}
 for(const value of doc.history){
  const item=node('article','entry'),cap=node('div','caption');
  const restore=()=>{if(value.page)viewer.locate(value);showOriginal(value,true);showTab('translate');result(value.translation,value.by,value.mode)};
  cap.append(button('corner-up-left','查看这条译文',restore,value.page?'第 '+value.page+' 页':'手动输入'),node('div','flex'),button('copy','复制译文',()=>copy(value.translation)),button('trash-2','删除记录',()=>{doc.history=doc.history.filter(v=>v!==value);persist();renderHistory()}));
  const quote=node('div','excerpt',value.text);quote.style.setProperty('--c','var(--tonal)');quote.ondblclick=restore;
  item.append(cap,quote,node('p','historyText',value.translation));list.append(item);
 }
}
$('clearHistory').onclick=async()=>{if(await ask('清空选段历史','将删除这份文献在本机的选段翻译记录。全文译文、高亮和笔记会保留。','清空')){doc.history=[];persist();renderHistory()}};
function termList(){
 const list=$('termList');list.replaceChildren();if(!current)return;
 const terms=matches(current.text,custom);
 if(!terms.length){
  const btn=button('plus','添加到个人术语库',()=>dictionary(current.text.length<=100?current.text:''),'添加术语');btn.className='hint';list.append(btn);
 }
 for(const t of terms){
  const row=node('div','term');
  const b=button(t.custom?'star':'star',t.custom?'编辑个人术语':'收藏术语',()=>{
   if(t.custom)dictionary(t.en,t.zh);
   else{custom[t.en]=t.zh;save('dict',custom);termList();notice('已加入个人术语库')}
  });if(t.custom)b.className='saved';
  row.append(node('span','',t.en),node('span','',t.zh),b);list.append(row);
 }
}
// Selection, dictionary and paper views share one translation engine per tab.
let view='excerpt';
const pair=()=>({source:$('sourceLang').value,target:$('targetLang').value});
// Keep every segment, including the active one, in original selection order.
// Navigation changes the current reference only. Jobs stay bound to their segment.
const pins=[],jobs=new Map(),errors=new Map(),pinCards=new WeakMap();
function continuous(){return $('continuous').checked}
function pinValues(){return continuous()?pins:[]}
const whole=installWhole({viewer,settings:()=>cfg,pair,terms:()=>custom,beforeStart:()=>cancelAll(),loading:()=>loading});
const lexicon=installDictionary({
 getCustom:()=>custom,saveWord:(en,zh)=>dictionary(en,zh),
 useText:text=>{setView('excerpt');edit({text},true)}
});
for(const [id,source]of [['sourceLang',true],['targetLang',false]]){
 for(const [code,name]of Object.entries(languages))if(source||code!=='auto')$(id).add(new Option(name,code));
}
function usePair(value){
 const a=Object.hasOwn(languages,value?.source)?value.source:'en';
 let b=Object.hasOwn(languages,value?.target)&&value.target!=='auto'?value.target:'zh';
 if(a===b)b=a==='zh'?'en':'zh';
 $('sourceLang').value=a;$('targetLang').value=b;
}
usePair(pref('languages-v14',null));
function refreshMode(){
 const inSelection=view==='excerpt',inDict=view==='dictionary';
 $('languages').hidden=inDict;$('selectionToggles').hidden=!inSelection;
 $('typeText').hidden=!inSelection;
 $('transScroll').hidden=!inSelection;$('paperPane').hidden=view!=='paper';$('dictionaryPane').hidden=!inDict;
 $('needsCloud').hidden=inDict||cfg.mode!=='local'||localPair(pair());
 $('pinBar').hidden=!inSelection||!continuous();
 for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===view));
 if(view==='paper')whole.show();
}
function setView(next){
 if(next!=='excerpt')clearLink();
 view=next;refreshMode();
 if(view==='dictionary')lexicon.focus();
}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
function directionChanged(){
 whole.pauseTranslation('翻译方向已更改。');cancelAll();
 save('languages-v14',pair());refreshMode();
 if(current?.translation)notice('翻译方向已切换，点击重译更新当前译文。',2150);
}
$('sourceLang').onchange=()=>{
 const {source,target}=pair();if(source===target)$('targetLang').value=source==='zh'?'en':'zh';
 directionChanged();
};
$('targetLang').onchange=()=>{
 const {source,target}=pair();if(source===target)$('sourceLang').value=target==='zh'?'en':'zh';
 directionChanged();
};
$('swapLang').onclick=()=>{
 const {source,target}=pair();
 usePair({source:target,target:source==='auto'?(target==='en'?'zh':'en'):source});
 directionChanged();
};
$('needsCloud').onclick=configure;
function stop(value=current){
 const controller=jobs.get(value);
 if(controller){controller.abort();jobs.delete(value)}
 if(value===current)busy=false;
}
function cancelAll(){
 const pending=busy;
 for(const v of jobs.keys())stop(v);
 if(pending&&current){
  if(current.translation)result(current.translation,current.by,current.mode);
  else state('ready');
 }
 renderPins();
}
function showOriginal(value,append=false){
 const item={text:value.text,rawText:value.rawText||value.text,page:value.page,pieces:value.pieces||[],fragment:!!value.fragment,
             source:value.source,target:value.target};
 if(!continuous()||!append){stop();errors.delete(current)}
 if(continuous()){
  const index=append?-1:pins.indexOf(current);
  if(index<0)pins.push(item);
  else pins[index]=item; // An edit replaces just the active segment.
 }
 displaySegment(item);
}
function displaySegment(value){
 current=value;
 setView('excerpt');
 $('noSelection').hidden=true;$('selection').hidden=false;$('locate').hidden=!value.page;
 $('source').textContent=value.text;$('sourcePage').textContent=value.page?'第 '+value.page+' 页':'';
 $('source').lang=value.source||pair().source;$('source').dir='auto';$('translated').dir='auto';
 termList();
 if(jobs.has(value))state('busy','正在翻译…');
 else if(errors.has(value))state('error',errors.get(value));
 else if(value.translation)result(value.translation,value.by,value.mode);
 else state('ready');
 renderPins();
 if(continuous()){viewer.focus=null;viewer.paint()}
 revealSegment();
}
function revealSegment(){
 const scroller=$('transScroll');
 scroller.scrollTop=$('pinned').offsetHeight;
}
function selectPin(value){
 if(!value||!continuous()||!pins.includes(value))return;
 clearSelection();
 displaySegment(value);
 if(value.page)viewer.locate(value);
}
function removePin(value){
 const i=pins.indexOf(value);
 if(i<0)return;
 if(pins.length===1){clearPins(true);return}
 stop(value);errors.delete(value);pins.splice(i,1);
 if(value===current)selectPin(pins[Math.min(i,pins.length-1)]);
 else{renderPins();viewer.paint()}
}
function pinCard(value,index){
 let parts=pinCards.get(value);
 if(!parts){
  const card=node('article','pinCard'),row=node('div','caption');
  const open=button('','查看此段',()=>selectPin(value));
  const title=node('strong'),page=node('span','pinOrigin',value.page?'第 '+value.page+' 页':'手动输入');
  open.className='openPin';
  open.append(title,page,node('span','flex'),node('span','pinAction','查看'));
  const duplicate=button('copy','复制这段译文',()=>copy(value.translation));
  row.append(open,duplicate,button('x','从连翻中移除此段',()=>removePin(value)));
  const src=node('details'),label=node('summary','',value.text);
  src.append(label,node('div','pinSource',value.text));
  const content=node('div','pinTranslation');content.dir='auto';
  card.append(row,src,content);
  parts={card,open,title,duplicate,content};pinCards.set(value,parts);
 }
 const {card,open,title,duplicate,content}=parts;
 const name='第 '+(index+1)+' 段';
 if(title.textContent!==name){
  title.textContent=name;
  open.title='查看'+name+(value.page?'并定位原文':'');
  open.setAttribute('aria-label',open.title);
 }
 duplicate.hidden=!value.translation;
 const text=jobs.has(value)?'正在翻译…':errors.get(value)||value.translation||'已保留选段，点击「查看」可翻译。';
 if(content.textContent!==text)content.textContent=text;
 content.classList.toggle('error',errors.has(value));
 return card;
}
function placeCards(list,from,to){
 // Leave unchanged cards in place while other translations complete.
 let cursor=list.firstElementChild;
 for(let i=from;i<to;i++){
  const card=pinCard(pins[i],i);
  if(cursor===card)cursor=cursor.nextElementSibling;
  else list.insertBefore(card,cursor);
 }
 while(cursor){const next=cursor.nextElementSibling;cursor.remove();cursor=next}
}
function renderPins(){
 const all=pinValues(),i=all.indexOf(current),n=all.length;
 $('pinCount').textContent=n?(i+1)+' / '+n+' 段':'等待选段';
 $('pinPrev').disabled=i<=0;$('pinNext').disabled=i<0||i>=n-1;
 $('sourceTitle').textContent=i<0?'原文':'第 '+(i+1)+' 段';
 $('activeBadge').hidden=$('removeCurrent').hidden=i<0;
 $('copyStack').disabled=!all.some(v=>v.translation);
 $('clearStack').disabled=!n;
 placeCards($('pinned'),0,i);
 placeCards($('afterPins'),i+1,n);
}
function clearPins(includeCurrent=false){
 for(const v of pins)if(v!==current){stop(v);errors.delete(v)}
 pins.length=0;
 if(includeCurrent){stop();current=null;errors.clear();clearSelection();$('noSelection').hidden=false;$('selection').hidden=true;termList()}
 renderPins();revealSegment();if(viewer.pdf)viewer.paint();
}
$('pinPrev').onclick=()=>selectPin(pins[pins.indexOf(current)-1]);
$('pinNext').onclick=()=>selectPin(pins[pins.indexOf(current)+1]);
$('removeCurrent').onclick=()=>removePin(current);
$('continuous').checked=pref('continuous',false);
$('continuous').onchange=()=>{
 save('continuous',continuous());
 if(!continuous())clearPins();
 else{if(current)pins.push(current);renderPins();if(viewer.pdf)viewer.paint()}
 refreshMode();notice(continuous()?'连翻已开启，选段会依次保留。':'已退出连翻，译文可在历史中查看。');
};
$('copyStack').onclick=()=>copy(pinValues().map(v=>v.translation).filter(Boolean).join('\n\n'));
$('clearStack').onclick=()=>clearPins(true);
$('typeText').onclick=()=>edit();
function record(item){
 doc.history=[{...item},...doc.history.filter(t=>t.text!==item.text||t.page!==item.page||t.target!==item.target||t.source!==item.source)].slice(0,160);
 persist();renderHistory();
}
async function translate(retry=false){
 if(loading||!current?.text||!doc)return;
 whole.pauseTranslation('已切换至选段翻译。');
 const item=current,engine=cfg,lang=pair(),owner=doc;
 stop(item);errors.delete(item);
 const controller=new AbortController();jobs.set(item,controller);
 const isCurrent=()=>!controller.signal.aborted&&jobs.get(item)===controller&&owner===doc;
 state('busy','正在翻译…');
 try{
  const blocks=blocksOf(item.text,item.rawText);
  const {translation,by}=await translateBlocks(blocks,{
   engine,pair:lang,custom:{...custom},signal:controller.signal,reference,retry,
   progress:(i,n)=>{if(item===current&&isCurrent())$('translated').textContent=n>1?'正在翻译第 '+i+' / '+n+' 段…':'正在翻译…'}
  });
  if(!isCurrent())return;
  Object.assign(item,lang,{translation,by,mode:engine.mode});
  if(item===current)result(translation,by,engine.mode);
  record(item);
 }catch(e){
  if(!isCurrent())return;
  errors.set(item,e.message);
  if(item===current)state('error',e.message);
 }finally{
  if(isCurrent()){jobs.delete(item);renderPins()}
 }
}
$('cancelTranslate').onclick=()=>{stop();if(current.translation)result(current.translation,current.by,current.mode);else state('ready')};


function state(stage,text='',by=''){
 clearLink();
 busy=stage==='busy';
 $('translated').classList.toggle('error',stage==='error');
 $('translated').textContent=text;$('translated').hidden=!text;
 $('attribution').textContent=by;$('attribution').hidden=!by;
 $('doTranslate').hidden=busy||stage==='done';$('cancelTranslate').hidden=!busy;
 $('doTranslate').textContent=stage==='error'?'重试':'翻译选区';
 $('copyZh').disabled=stage!=='done';$('retry').disabled=busy;
 updateRetranslate();
}
function numbers(s){return (s.replace(/(\d),(?=\d{3}\b)/g,'$1').match(/\d+(?:\.\d+)?/g)||[]).sort().join('|')}
function result(translation,by,mode){
 current.translation=translation;current.by=by;current.mode=mode;
 current.source??='en';current.target??='zh';
 if(continuous())$('copyStack').disabled=false;
 $('source').lang=current.source;$('translated').lang=current.target;
 const warn=numbers(current.text)!==numbers(translation);
 state('done',translation,pairName(current)+' · '+by+(warn?' · 数字可能有出入，请对照原文核实。':'')+(current.fragment?' · 选区截断了单词，建议调整后重译。':''));
}
function reference(text){
 if(docKey!=='demo-v1')return;
 let part=clean(text),zh='';
 while(part){
  const passage=sample.passages.find(p=>part===p.en||part.startsWith(p.en+' '));
  if(!passage)return;
  zh+=passage.zh;part=part.slice(passage.en.length).trim();
 }
 return zh;
}
$('copySrc').onclick=()=>copy(current.text);$('copyZh').onclick=()=>copy(current.translation);
$('retry').onclick=()=>translate(true);$('doTranslate').onclick=()=>translate();
$('retranslateHere').onclick=()=>{if(cfg.mode==='local')translate(true)};
$('locate').onclick=()=>viewer.locate(current);
$('auto').checked=pref('auto',true);$('auto').onchange=()=>{save('auto',$('auto').checked);if($('auto').checked&&current&&!current.translation&&!busy)translate()};
function edit(value,append=!value){
 modal('编辑原文','<p>可修正断行、公式或识别错误。这里只修改待译文本。</p><p id="editDirection" class="hint"></p><textarea id="edit" rows="8" maxlength="12000" aria-label="待翻译的文字" placeholder="输入或粘贴文字，按 Ctrl + Enter 翻译"></textarea><div class="actions"><button id="dismiss">取消</button><button id="ok" class="primary">翻译</button></div>');
 $('editDirection').textContent=pairName(pair())+' · '+(cfg.mode==='local'?'本机翻译':cfg.model);
 $('edit').value=value?.rawText||value?.text||'';$('edit').onkeydown=e=>{if(e.ctrlKey&&e.key==='Enter')$('ok').click()};$('edit').focus();$('dismiss').onclick=close;
 $('ok').onclick=()=>{const text=$('edit').value.trim();if(!text)return;close();showOriginal({...value,text,rawText:text,fragment:false},append);translate()};
}
$('editSrc').onclick=()=>edit(current);$('paste').onclick=()=>edit();
function dictionary(en='',zh=''){
 modal('个人术语库','<p>整词选中时优先使用个人译法。段落翻译时，本地模型会校正常见别译，学术接口会参考命中的术语。</p><div class="row"><input id="trEn" placeholder="英文术语" aria-label="英文术语" maxlength="120"><input id="trZh" placeholder="中文译法" aria-label="中文译法" maxlength="120"><button class="primary" id="saveTerm">保存</button></div><p id="termError" class="error"></p><div id="vocabulary"></div>');
 $('trEn').value=en;$('trZh').value=zh;
 const list=()=>{
  $('vocabulary').replaceChildren();
  for(const [a,b]of Object.entries(custom)){
   const item=node('div','term');
   item.append(node('span','',a),node('span','',b),button('pencil','编辑',()=>{$('trEn').value=a;$('trZh').value=b;$('trZh').focus()}),button('trash-2','移除',()=>{delete custom[a];save('dict',custom);list();termList()}));$('vocabulary').append(item);
  }
 };
 list();$('saveTerm').onclick=()=>{
  const a=$('trEn').value.trim(),b=$('trZh').value.trim();
  if(!/[A-Za-z]/.test(a)||!b){$('termError').textContent='请填写英文术语和中文译法。';return}
  for(const name of Object.keys(custom))if(name.toLowerCase()===a.toLowerCase())delete custom[name];
  Object.defineProperty(custom,a,{value:b,enumerable:true,configurable:true,writable:true});
  save('dict',custom);$('termError').textContent='';$('trEn').value=$('trZh').value='';list();termList();$('trEn').focus();
 };
}
$('dict').onclick=()=>dictionary();
installAppearance();
window.addEventListener('storage',e=>{
 if(e.key==='dict'){custom=pref('dict',{});termList();clearLink()}
 if(e.key==='auto')$('auto').checked=pref('auto',true);
});


function updateRetranslate(){
 const oldCloud=current?.mode?current.mode!=='local':current?.by&&!/^(本地|示例|学术术语库|个人术语库)/.test(current.by);
 $('retranslateHere').hidden=cfg.mode!=='local'||$('copyZh').disabled||!oldCloud;
}
function engineName(){
 refreshMode();
 const label=cfg.mode==='local'?'本地离线翻译':cfg.model;
 $('engineName').textContent=label;
 $('engine').title='当前引擎 · '+(cfg.mode==='local'?'OPUS-MT 中英互译 · 本机 CPU':label)+' · 点击切换';
 $('engine').setAttribute('aria-label',$('engine').title);
 $('localNow').hidden=cfg.mode==='local';updateRetranslate();
}
function configure(){
 modal('翻译设置','<label for="mode">翻译引擎</label><select id="mode"><option value="local">本地离线翻译</option><option value="deepseek">DeepSeek 官方 API</option><option value="api">自定义接口 · OpenAI 兼容</option></select><p id="localHint"><strong>OPUS-MT 中英互译</strong> · Helsinki-NLP<br>Argos Translate 1.9 模型包，使用 CTranslate2 在本机 CPU 上运行。无需联网或密钥，其他语种请接入在线模型。</p><div id="endpointForm"><div id="urlRow"><label for="endpoint">API 地址</label><input id="endpoint" placeholder="https://…/v1 或 http://localhost:11434/v1"></div><div class="row"><label for="key">API Key</label><div class="flex"></div><button id="probe" type="button" title="匿名访问模型列表，不发送密钥或选区">检查连接</button><button id="forget" class="error" type="button">移除已保存密钥</button></div><div class="row"><input type="password" id="key" autocomplete="off" spellcheck="false"><button id="fetchModels" class="lineBtn">获取模型</button></div><p id="connectMsg"></p><label for="modelPick">翻译模型</label><select id="modelPick"></select><input id="model" aria-label="手动填写模型 ID" style="margin-top:8px" placeholder="填写模型 ID" spellcheck="false" maxlength="240"><label id="thinkRow"><input id="thinking" type="checkbox"> 开启 DeepSeek 思考模式</label><p id="privacy"></p></div><div class="actions"><button id="manage">个人术语库</button><div class="flex"></div><button id="dismiss">取消</button><button class="primary" id="ok">保存设置</button></div><div role="alert" class="error" id="cfgError"></div>');
 const mode=$('mode'),pick=$('modelPick'),key=$('key'),url=$('endpoint'),info=$('connectMsg'),load=$('fetchModels'),probe=$('probe');
 const needsKey=()=>mode.value==='deepseek'&&!key.value.trim()&&!cfg.deepseek?.hasKey;
 let list=[],serial=0;
 const options=selected=>{
  pick.replaceChildren();
  const locked=needsKey();
  pick.disabled=locked;load.disabled=locked;$('model').disabled=locked;$('ok').disabled=locked;
  if(locked){
   list=[];pick.append(new Option('请先填写 API Key',''));$('model').value='';$('model').hidden=true;
   return;
  }
  for(const name of list)pick.append(new Option(name,name));
  pick.append(new Option('手动填写模型 ID…',''));
  pick.value=list.includes(selected)?selected:'';
  $('model').value=selected||'';$('model').hidden=!!pick.value;
 };
 pick.onchange=()=>{$('model').hidden=!!pick.value;if(!pick.value){$('model').value='';$('model').focus()}};
 const refresh=()=>{
  ++serial;load.disabled=needsKey();probe.disabled=false;probe.textContent='检查连接';load.textContent='获取模型';info.textContent='';$('cfgError').textContent='';
  const same=url.value.trim().replace(/\/+$/,'')===cfg[mode.value]?.endpoint;
  const hasKey=cfg[mode.value]?.hasKey&&same;
  key.placeholder=hasKey?'已加密保存，留空沿用':mode.value==='deepseek'?'粘贴你的 DeepSeek API Key':'本机无鉴权服务可留空';
  $('forget').hidden=!hasKey;
 };
 mode.onchange=()=>{
  const local=mode.value==='local',ds=mode.value==='deepseek';
  $('endpointForm').hidden=local;$('localHint').hidden=!local;$('thinkRow').hidden=!ds;$('urlRow').hidden=ds;
  const profile=cfg[mode.value];key.value='';url.value=profile?.endpoint||'';
  $('thinking').checked=!!profile?.thinking;list=profile?.models||[];
  options(profile?.model);refresh();
  $('privacy').textContent=(ds?'DeepSeek 官方接口 https://api.deepseek.com。':'请使用兼容 Chat Completions 的服务。')+'密钥用当前 Windows 账户加密保存。翻译时只提交待译文本和匹配术语，自动翻译可能产生费用。';
 };
 mode.value=cfg.mode;mode.onchange();
 key.oninput=()=>{
  const saved=cfg[mode.value],reuse=!key.value.trim()&&saved?.endpoint===url.value.trim();
  list=reuse?saved.models||[]:[];options(reuse?saved.model:'');refresh();
 };
 url.oninput=()=>{key.value='';key.oninput()};
 const params=()=>({mode:mode.value,endpoint:url.value,key:key.value,model:pick.value||$('model').value.trim(),models:list,thinking:String($('thinking').checked)});
 async function testService(anonymous){
  const token=++serial;load.disabled=probe.disabled=true;info.textContent='';$('cfgError').textContent='';
  if(anonymous)probe.textContent='检查中…';else load.textContent='获取中…';
  try{
   if(anonymous){
    const status=await call('probe',{mode:mode.value,endpoint:url.value});
    if(token===serial&&probe.isConnected){info.textContent=status;info.style.color='var(--brand)'}
    return;
   }
   const models=await call('models',params());
   if(token!==serial||!load.isConnected)return;
   const old=pick.value||$('model').value;list=models;options(models.includes(old)?old:models[0]);
   info.textContent='连接成功，已获取 '+models.length+' 个模型。';info.style.color='var(--brand)';
  }catch(e){if(token===serial&&load.isConnected)$('cfgError').textContent=e.message}
  finally{if(token===serial){load.disabled=needsKey();probe.disabled=false;load.textContent='获取模型';probe.textContent='检查连接'}}
 }
 probe.onclick=()=>testService(true);
 load.onclick=()=>testService(false);
 $('forget').onclick=async()=>{
  const provider=mode.value;cfg=await call('forget',{mode:provider});engineName();mode.value=provider;mode.onchange();info.textContent='此服务的密钥已移除。';
 };
 $('dismiss').onclick=close;$('manage').onclick=()=>{key.value='';dictionary()};
 $('ok').onclick=async()=>{
  try{
   await saveEngine(params());close();
  }catch(e){$('cfgError').textContent=e.message}
 };
}
async function saveEngine(params){
 const next=await call('configure',params.mode==='local'?{mode:'local'}:params);
 const interrupted=busy;
 whole.pauseTranslation('模型设置已更新。');cancelAll();cfg=next;
 if(current&&(interrupted||!current.translation)){
  if(current.translation)result(current.translation,current.by,current.mode);
  else state('ready');
 }
 engineName();
 if(cfg.mode==='local')notice($('retranslateHere').hidden?'当前使用本地离线翻译 · OPUS-MT':'已切回离线，点击「用本地重译」可更新当前译文');
 else notice('已选用 '+cfg.model+'，下次翻译生效');
}
$('localNow').onclick=()=>saveEngine({mode:'local'}).catch(fail);
$('about').onclick=()=>{
 const linkIcon='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7m0-7L10 14M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/></svg>';
 modal('关于译页',`<div class="aboutInfo">
  <div class="aboutName"><div><strong>译页</strong><span>v1.5.1</span><small>英文文献阅读器</small></div>
   <button type="button" id="aboutChanges" aria-controls="releaseText" aria-expanded="false">更新公告</button>
  </div>
  <div class="usageNote"><strong>仅限非商业使用</strong>
   <p>个人学习、非商业教学和科研可免费使用。禁止转售、收费代装、提供有偿服务或用于企业经营。未经书面许可，请勿重新分发程序或修改版。</p>
  </div>
  <div class="aboutContact">
   <div><small>许可咨询与使用反馈</small><span id="contactEmail">yiyeservice@163.com</span></div>
   <button type="button" id="copyEmail">复制邮箱</button>
  </div>
  <div id="licenseDetails">
   <div id="licenseText" role="region" tabindex="0" aria-label="译页非商业使用许可全文">正在读取许可…</div>
   <section id="releaseText" tabindex="0" aria-label="更新公告" hidden>
    <h3>v1.5.1 更新公告</h3>
    <h4>中文按段落自然换行</h4>
    <p>双栏论文保留原栏和段落起点，中文按可用宽度换行，减少半行空白。行内短公式可随正文整体换行，上下标跟随原符号。独立公式和图表留在原处。</p>
    <h4>只重试未匹配的段落</h4>
    <p>在线全文翻译会按编号把译文放回原位。遇到漏段、空段或重复编号，先保存已匹配的部分。点「分批重试」前可查看请求次数上限和费用提示，也可以取消，稍后继续。</p>
    <h4>重新导出旧译文</h4>
    <p>打开英文原稿，在「全文」里重新导出即可使用新版排版。旧记录缺少位置信息时，可只排入匹配的译文，或补译缺少的部分。放不下的段落保留原文，导出后会提示页码。</p>
   </section>
  </div>
  <div class="aboutFooter">
   <small>版权所有 © 2026 TTtangtangTT。仅限非商业使用。</small>
   <div id="aboutMessage" role="status"></div>
   <div class="aboutLinks">
    <button type="button" id="projectHome" title="在浏览器中打开项目主页">项目主页${linkIcon}</button>
    <button type="button" id="projectSource" title="在浏览器中查看 GitHub 源码">GitHub 源码${linkIcon}</button>
    <button type="button" id="aboutClose" class="primary">关闭</button>
   </div>
  </div>
 </div>`);
 const logo=$('about').querySelector('svg').cloneNode(true);
 document.querySelector('.aboutName').prepend(logo);
 const text=$('licenseText'),status=$('aboutMessage'),copyButton=$('copyEmail');
 const news=$('releaseText'),toggle=$('aboutChanges');
 toggle.onclick=()=>{
  const show=news.hidden;
  text.hidden=show;news.hidden=!show;
  toggle.textContent=show?'许可全文':'更新公告';
  toggle.setAttribute('aria-expanded',String(show));
 };
 call('license').then(value=>{text.textContent=value},()=>{text.textContent='无法读取使用许可，请查看程序目录中的 LICENSE.txt。'});
 copyButton.onclick=async()=>{
  status.textContent='';
  try{await call('copy',{text:$('contactEmail').textContent});copyButton.textContent='已复制';setTimeout(()=>copyButton.textContent='复制邮箱',1800)}
  catch{status.textContent='剪贴板忙，请重试或直接选择邮箱地址。'}
 };
 for(const [id,target] of [['projectHome','home'],['projectSource','source']])$(id).onclick=()=>{
  status.textContent='';
  call('projectLink',{target}).catch(e=>status.textContent=e.message||'无法打开页面，请检查默认浏览器设置。');
 };
 $('aboutClose').onclick=close;
};
$('settings').onclick=configure;
$('engine').onclick=()=>{
 const choices=[['local','本地离线翻译']];
 for(const mode of ['deepseek','api']){
  const profile=cfg[mode];
  if(!profile?.model||(!profile.hasKey&&cfg.mode!==mode))continue;
  choices.push(...Array.from(new Set([profile.model,...profile.models])).map(name=>[mode,name]));
 }
 if(choices.length===1)return configure();
 menu($('engine'),['切换翻译模型',...choices.map(([mode,model])=>[
  cfg.mode===mode&&(mode==='local'||cfg.model===model)?'check':'',model,
  ()=>saveEngine({mode,model,endpoint:cfg[mode]?.endpoint,models:cfg[mode]?.models,thinking:String(!!cfg[mode]?.thinking)})
 ]),null,['settings','翻译设置与 API Key',configure]]);
};
async function loadDocument(file){
 if(loading)return;loading=true;whole.pause();cancelAll();clearSelection();
 const banner=$('opening');
 $('right').inert=true;$('export').disabled=true;
 banner.querySelector('span').textContent='正在打开 PDF…';banner.hidden=false;
 const late=setTimeout(()=>{$('reloadApp').hidden=false},25000);
 $('newWindow').disabled=$('open').disabled=true;
 const demo=!file;
 try{
  const bytes=demo?await fetch('sample.pdf').then(r=>r.arrayBuffer()):await call('read',{url:file.url});
  const key=demo?'demo-v1':Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(!demo&&workspace.enabled&&!(await call('claim',{key,url:file.url})))return;
  const pdf=await readPdf(new Uint8Array(bytes),wrong=>ask('打开加密文献',wrong?'密码错误，请重新输入。':'请输入此 PDF 的打开密码。','打开',true));
  const stored=await store(key);
  position();docKey=key;doc=stored||{marks:[],history:[],bookmarks:[]};
  undo.length=redo.length=0;filter=-1;$('colorFilter').firstChild.textContent='全部颜色';editControls();
  current=null;errors.clear();pins.length=0;renderPins();setView('excerpt');$('noSelection').hidden=false;$('selection').hidden=true;
  $('filename').textContent=demo?sample.title+'.pdf':file.name;
  $('file').title=$('filename').textContent+' · 最近打开';$('searchBox').hidden=true;$('query').value='';
  showTab('translate');const progress=pref('pos-'+key,null);
  await viewer.open(pdf,progress);
  await whole.reset(key,pdf);
  if(demo){
   const value=viewer.rangeOnPage(1,sampleText);
   if(!stored&&value)doc.marks.push({...value,id:'sample-reference',color:0});
   if(viewer.page===1&&pair().target==='zh'&&['auto','en'].includes(pair().source)){
    showOriginal({text:sampleText,page:1,pieces:value?.pieces||doc.marks.find(m=>m.id==='sample-reference')?.pieces||[]});
    result(sample.passages.slice(4,6).map(p=>p.zh).join(''),'示例参考译文');
   }
  }
  syncMarks();
  cfg=await call('opened',{url:demo?'sample':file.url});
  if(!demo)notice('拖选文字即可翻译或标注，点「全文」可逐页翻译。',2600);
 }catch(e){
  console.error(e);
  if(!demo&&workspace.enabled)await call('openFailed',{url:file.url}).catch(()=>{});
  if(e.name==='InvalidPDFException')notice('文件不是有效的 PDF，或文件已损坏。');
  else if(e.name!=='PasswordException')fail(e);
 }finally{
  clearTimeout(late);banner.hidden=true;$('reloadApp').hidden=true;loading=false;
  $('right').inert=false;$('export').disabled=$('newWindow').disabled=$('open').disabled=false;
  whole.show();
 }
}
async function openFile(type='open',data={},file){
 if(loading)return;
 const info=await call(type,data,file);if(info)await loadDocument(info);
}
$('open').onclick=()=>openFile();
$('file').onclick=()=>{
 const recent=cfg.recent||[];
 menu($('file'),[['folder-open','打开 PDF…',()=>openFile()],['book-open','阅读示例文献',()=>workspace.enabled?openFile('sample'):loadDocument(null)],...workspace.menu(),
  ...(recent.length?[null,'最近打开',...recent.map((path,index)=>['file-text',path.split(/[\\/]/).at(-1),()=>openFile('recent',{index,path}),path]),null,['trash-2','清空最近打开列表',async()=>{cfg=await call('clear');notice('已清空最近打开列表')}]]:[])]);
};
let dragDepth=0;
document.addEventListener('dragenter',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();dragDepth++;$('drop').hidden=false}});
document.addEventListener('dragover',e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))e.dataTransfer.dropEffect='copy'});
document.addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;$('drop').hidden=true}});
document.addEventListener('drop',e=>{e.preventDefault();dragDepth=0;$('drop').hidden=true;
 const files=Array.from(e.dataTransfer.files).filter(file=>/\.pdf$/i.test(file.name));
 if(!files.length)return notice('请拖入 PDF 文件');openFile('drop',{},files);
});
const narrowRail=matchMedia('(max-width:960px)');
narrowRail.addEventListener('change',e=>{$('sidebar').hidden=e.matches||!pref('rail',true)});
$('navtoggle').onclick=()=>{$('sidebar').hidden=!$('sidebar').hidden;if(!narrowRail.matches)save('rail',!$('sidebar').hidden)};
$('reader').addEventListener('pointerdown',()=>{if(narrowRail.matches)$('sidebar').hidden=true});
$('sidetoggle').onclick=()=>{$('split').hidden=$('right').hidden=!$('right').hidden};
$('thTab').onclick=$('olTab').onclick=e=>{
 const isThumb=e.currentTarget===$('thTab');
 $('thumbs').hidden=!isThumb;$('outline').hidden=isThumb;$('thTab').classList.toggle('on',isThumb);$('olTab').classList.toggle('on',!isThumb);
 if(isThumb)viewer.jumpThumb(viewer.page);
};
$('previous').onclick=()=>viewer.go(viewer.page-1);$('next').onclick=()=>viewer.go(viewer.page+1);
$('pageNum').onfocus=e=>e.target.select();$('pageNum').onkeydown=e=>{if(e.key==='Enter')e.target.blur();if(e.key==='Escape'){e.target.value=viewer.page;e.target.blur()}};
$('pageNum').onblur=e=>{if(e.target.value&&Number.isInteger(+e.target.value))viewer.go(+e.target.value);e.target.value=viewer.page};
$('plus').onclick=()=>viewer.step(10);$('minus').onclick=()=>viewer.step(-10);
$('fit').onclick=()=>viewer.setZoom('width');
$('scale').onclick=()=>menu($('scale'),[['move-horizontal','适合宽度',()=>viewer.setZoom('width')],['scan','整页显示',()=>viewer.setZoom('page')],null,...[60,75,90,100,125,150,200,250,300].map(v=>[v===Math.round(viewer.scale*75)?'check':'',v+'%',()=>viewer.setZoom(v/75)])]);
$('reader').addEventListener('wheel',e=>{if(e.ctrlKey){e.preventDefault();viewer.step(e.deltaY>0?-10:10)}},{passive:false});
installDivider(viewer);
let searchTimer;
$('find').onclick=()=>{$('searchBox').hidden=false;$('query').focus();$('query').select()};
$('closeSearch').onclick=()=>{clearTimeout(searchTimer);$('searchBox').hidden=true;$('query').value='';viewer.clearSearch()};
$('query').oninput=e=>{clearTimeout(searchTimer);const q=e.target.value;searchTimer=setTimeout(()=>viewer.search(q.trim()),230)};
$('query').onkeydown=e=>{if(e.key==='Enter')viewer.navigate(e.shiftKey?-1:1)};
$('down').onclick=()=>viewer.navigate(1);$('up').onclick=()=>viewer.navigate(-1);
$('scan').onclick=async()=>{
 $('scan').disabled=true;$('scan').querySelector('span').textContent='正在识别…';
 try{await viewer.ocr(img=>call('ocr',{img}))}catch(e){fail(e)}
 finally{$('scan').disabled=false;$('scan').querySelector('span').textContent='识别本页英文'}
};
function exportNotes(){
 if(!doc)return;
 if(!doc.marks.length&&!doc.history.length&&!doc.bookmarks.length)return notice('暂无标注或翻译记录可导出');
 const lines=['# '+$('filename').textContent,''];
 if(doc.bookmarks.length)lines.push('书签页码　'+[...doc.bookmarks].sort((a,b)=>a-b).join('、'),'');
 if(doc.marks.length)lines.push('## 标注与笔记','');
 for(const m of [...doc.marks].sort((a,b)=>a.page-b.page)){
  lines.push('### 第 '+m.page+' 页 · '+palette[m.color][0],'','> '+m.text.replaceAll('\n','\n> '),'');
  const zh=doc.history.find(t=>t.page===m.page&&t.text===m.text)?.translation;if(zh)lines.push(zh,'');
  if(m.note)lines.push(m.note,'');
 }
 if(doc.history.length)lines.push('## 翻译记录','');
 for(const h of doc.history)lines.push('### '+(h.page?'第 '+h.page+' 页':'手动输入')+' · '+h.by,'','> '+h.text.replaceAll('\n','\n> '),'',h.translation,'');
 download($('filename').textContent.replace(/\.pdf$/i,'')+' - 阅读笔记.md','\ufeff'+lines.join('\r\n'),'text/markdown');
}
async function exportPdf(){
 if(!doc?.marks.length)return notice('请先为文献添加高亮或笔记');
 $('export').disabled=true;notice('正在生成标注副本…',1200);
 try{
  const name=$('filename').textContent.replace(/\.pdf$/i,'')+' - 标注版.pdf';
  download(name,await annotated(viewer.pdf,doc.marks,color),'application/pdf');
 }catch{notice('无法导出此 PDF，可能受加密或文件格式限制。可改为导出阅读笔记。',5200)}
 finally{$('export').disabled=false}
}
$('export').onclick=()=>menu($('export'),[
 ['languages',whole.running?'查看全文任务':whole.hasText()?'导出已译页 PDF':'翻译并导出 PDF',()=>{
  showTab('translate');setView('paper');
  if(!whole.running)return whole.hasText()?whole.exportSaved():whole.translatePdf();
 }],
 ['file-text','另存带标注的 PDF',exportPdf],['notebook-pen','导出 Markdown 阅读笔记',exportNotes],
 ...(whole.hasText()?[['languages','导出全文双语笔记',whole.exportNotes]]:[])
],'right');
$('saveNotes').onclick=exportNotes;
document.addEventListener('keydown',e=>{
 if($('modal').open)return;
 if(e.key==='Escape'){
  if(!$('menu').hidden)$('menu').hidden=true;
  else if(!$('searchBox').hidden)$('closeSearch').click();
  else if(pen){pen=false;updatePen()}
  else clearSelection();
  return;
 }
 if((e.target.isContentEditable||e.target.matches('input,textarea,select'))&&!(e.ctrlKey&&e.key==='f'))return;
 const k=e.key.toLowerCase();
 if(e.ctrlKey&&!e.altKey){
  const action=({o:'open',f:'find',d:'bookmark',z:e.shiftKey?'redo':'undo',y:'redo','+':'plus','=':'plus','-':'minus','0':'fit'})[k];
  if(action){e.preventDefault();$(action).click()}
  if(k==='c'&&lastRange&&current&&!getSelection().isCollapsed){e.preventDefault();copy(current.text)}
 }else if(!e.altKey&&!e.shiftKey&&doc){
  if(k==='pageup'||k==='pagedown'){e.preventDefault();viewer.go(viewer.page+(k==='pageup'?-1:1))}
  if(k==='h'&&(lastRange||linkedSelection||editingMark))addMark(activeColor);
  if(k==='t'&&(lastRange||editingMark))$('translateSelected').click();
 }
});
document.addEventListener('contextmenu',e=>{if(e.target.closest('input,textarea'))return;e.preventDefault()});
async function start(){
 setColor(activeColor);
 $('sidebar').hidden=innerWidth<=1050||!pref('rail',true);
 const init=await call('init');cfg=init.config;engineName();workspace.render(init.workspace);
 await loadDocument(init.file);
 if(!viewer.pdf&&init.file)await loadDocument(null);
}
export const ready=start();






