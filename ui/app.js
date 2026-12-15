import {Viewer,readPdf,clean,annotated} from './viewer.js';
import {installDivider} from './split.js';
import {installLink} from './link.js';
import {installWorkspace} from './workspace.js';
import {matches,lookup,refine} from './terms.js';
import {$,node,button,icon,notice,fail,copy,call,menu,modal,close,ask,download,store,pref,save} from './common.js';
const palette=[['麦黄','#ffdc63','#b29430'],['薄荷绿','#7ddfb2','#389d79'],['天蓝','#86c6fa','#4495ce'],['樱粉','#ffa2b3','#da6d84'],['薰衣草紫','#bdabfa','#9381cb']];
const color=i=>palette[i][1];
const sample=await fetch('sample.json').then(r=>r.json());
const sampleText=sample.passages.slice(4,6).map(p=>p.en).join(' ');
let cfg={},docKey,doc,loading=false,current,activeMark,lastRange,job=0,busy=false;
let activeColor=pref('color',0),pen=false,filter=-1,custom=pref('dict',{}),font=pref('font',16),dark=pref('night',false);
const undo=[],redo=[];
let linkedSelection=null,editingMark=null;
const viewer=new Viewer({data:()=>doc,select:onSelect,editMark,hide:()=>{$('bubble').hidden=true;editingMark=null},color,notice,changed:position});
const clearLink=installLink(viewer,()=>current,text=>matches(text,custom),linkedActions);
const workspace=installWorkspace(openFile,config=>{cfg=config;engineName()});
let pendingSave=Promise.resolve();
window.flushPaper=()=>{position();return pendingSave};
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
 if(!mark){mark={id:crypto.randomUUID(),text:value.text,page:value.page,pieces:value.pieces};doc.marks.push(mark)}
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
 clearLink();
 lastRange=true;activeMark=editingMark=null;
 const mark=existing(value);activeMark=mark?.id;
 current={text:value.text,page:value.page,pieces:value.pieces,fragment:value.fragment};
 if(pen){addMark(activeColor);return}
 showOriginal(current);showTab('translate');
 if($('auto').checked)translate();
 showActions(current,mark,false);placeActions(r);
}
function showActions(target,mark,linked){
 $('translateSelected').hidden=linked;$('highlightLinked').hidden=!linked;
 paintPalette($('bColors'),mark?.color??-1,c=>{setColor(c);addMark(c,undefined,target)});
 $('delSel').hidden=!mark;
 $('write').title=mark?.note?'编辑笔记':'添加笔记';
 $('copySel').title=linked?'复制对应英文':'复制选区';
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
 const y=above>=panel.top+4?above:below+h<=panel.bottom-5?below:panel.top+6;
 bar.style.left=Math.min(x,innerWidth-w-4)+'px';bar.style.top=y+'px';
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
 if(editingMark){const mark=editingMark;clearSelection();showOriginal(mark)}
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
  if(!m.bookmark)cap.append(button('languages','翻译这条标注',()=>{jump();showOriginal(m);showTab('translate');translate()}),button('message-square-pen','编辑笔记',()=>noteDialog(m)));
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
  const restore=()=>{if(value.page)viewer.locate(value);showOriginal(value);showTab('translate');result(value.translation,value.by,value.mode)};
  cap.append(button('corner-up-left','查看这条译文',restore,value.page?'第 '+value.page+' 页':'手动输入'),node('div','flex'),button('copy','复制译文',()=>copy(value.translation)),button('trash-2','删除记录',()=>{doc.history=doc.history.filter(v=>v!==value);persist();renderHistory()}));
  const quote=node('div','excerpt',value.text);quote.style.setProperty('--c','var(--tonal)');quote.ondblclick=restore;
  item.append(cap,quote,node('p','historyText',value.translation));list.append(item);
 }
}
$('clearHistory').onclick=async()=>{if(await ask('清空翻译历史','将删除这份文献在本机的全部翻译历史，已保存的高亮和笔记会保留。','清空')){doc.history=[];persist();renderHistory()}};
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
function stop(){
 ++job;if(busy)call('cancel').catch(()=>{});busy=false;
}
function showOriginal(value){
 stop();current={text:value.text,page:value.page,pieces:value.pieces||[],fragment:!!value.fragment};
 $('noSelection').hidden=true;$('selection').hidden=false;$('locate').hidden=!value.page;
 $('source').textContent=value.text;$('sourcePage').textContent='第 '+value.page+' 页';
 $('transScroll').scrollTop=0;termList();state('ready');
}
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
 const warn=numbers(current.text)!==numbers(translation);
 state('done',translation,'译文来源 · '+by+(warn?' · 数字可能有出入，请对照原文核实。':'')+(current.fragment?' · 选区截断了单词，建议调整后重译。':''));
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
async function translate(retry=false){
 if(!current?.text||!doc)return;
 const text=current.text,engine=cfg;
 stop();const token=job;
 state('busy','正在翻译…');
 try{
  const terms=matches(text,custom),word=lookup(text,custom);
  const preset=!retry&&engine.mode==='local'&&!terms.some(t=>t.custom)&&reference(text);
  let zh,by;
  if(word&&!retry&&(word.custom||engine.mode==='local')){zh=word.zh;by=word.custom?'个人术语库':'学术术语库'}
  else if(preset){zh=preset;by='示例参考译文'}
  else{
   const raw=await call('translate',{text,revision:engine.revision,terms:terms.map(t=>t.en+' = '+t.zh).join('\n')});
   if(token!==job)return;
   zh=engine.mode==='local'?refine(text,raw,custom):raw;
   by=engine.mode!=='local'?engine.model:'本地离线 · OPUS-MT';
  }
  if(token!==job)return;result(zh,by,engine.mode);
  doc.history=[{...current},...doc.history.filter(t=>t.text!==text||t.page!==current.page)].slice(0,160);
  persist();renderHistory();
 }catch(e){if(token===job)state('error',e.message)}
}
$('cancelTranslate').onclick=()=>{stop();state('ready')};
$('copySrc').onclick=()=>copy(current.text);$('copyZh').onclick=()=>copy(current.translation);
$('retry').onclick=()=>translate(true);$('doTranslate').onclick=()=>translate();
$('retranslateHere').onclick=()=>{if(cfg.mode==='local')translate(true)};
$('locate').onclick=()=>viewer.locate(current);
$('auto').checked=pref('auto',true);$('auto').onchange=()=>{save('auto',$('auto').checked);if($('auto').checked&&current&&!current.translation&&!busy)translate()};
function edit(value){
 modal('编辑原文','<p>可修正断行、公式或识别错误。这里只修改待译文本。</p><textarea lang="en" id="edit" rows="8" maxlength="12000" aria-label="待翻译的英文"></textarea><div class="actions"><button id="dismiss">取消</button><button id="ok" class="primary">翻译</button></div>');
 $('edit').value=value?.text||'';$('edit').focus();$('dismiss').onclick=close;
 $('ok').onclick=()=>{const text=$('edit').value.trim();if(!text)return;close();showOriginal({...value,text,fragment:false});translate()};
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
function fontSize(n){font=Math.min(24,Math.max(13,n));document.body.style.setProperty('--sz',font+'px');save('font',font)}
$('fontMinus').onclick=()=>fontSize(font-1);$('fontPlus').onclick=()=>fontSize(font+1);
function theme(n){dark=n;document.body.classList.toggle('dark',n);save('night',n);$('theme').replaceChildren(icon(n?'sun':'moon'));$('theme').title=n?'日间模式':'夜间模式'}
$('theme').onclick=()=>theme(!dark);
window.addEventListener('storage',e=>{
 if(e.key==='dict'){custom=pref('dict',{});termList();clearLink()}
 if(e.key==='auto')$('auto').checked=pref('auto',true);
 if(e.key==='night')theme(pref('night',false));
 if(e.key==='font')fontSize(pref('font',16));
});


function updateRetranslate(){
 const oldCloud=current?.mode?current.mode!=='local':current?.by&&!/^(本地|示例|学术术语库|个人术语库)/.test(current.by);
 $('retranslateHere').hidden=cfg.mode!=='local'||$('copyZh').disabled||!oldCloud;
}
function engineName(){
 const label=cfg.mode==='local'?'本地离线翻译':cfg.model;
 $('engineName').textContent=label;
 $('engine').title='当前引擎 · '+(cfg.mode==='local'?'OPUS-MT 英译中 · 本机 CPU':label)+' · 点击切换';
 $('engine').setAttribute('aria-label',$('engine').title);
 $('localNow').hidden=cfg.mode==='local';updateRetranslate();
}
function configure(){
 modal('翻译设置','<label for="mode">翻译引擎</label><select id="mode"><option value="local">本地离线翻译</option><option value="deepseek">DeepSeek 官方 API</option><option value="api">自定义接口 · OpenAI 兼容</option></select><p id="localHint"><strong>OPUS-MT 英译中</strong> · Helsinki-NLP<br>Argos Translate 1.9 模型包，使用 CTranslate2 在本机 CPU 上运行。无需联网或密钥，切换时保留已保存的 API 配置。</p><div id="endpointForm"><div id="urlRow"><label for="endpoint">API 地址</label><input id="endpoint" placeholder="https://…/v1 或 http://localhost:11434/v1"></div><div class="row"><label for="key">API Key</label><div class="flex"></div><button id="probe" type="button" title="匿名访问模型列表，不发送密钥或选区">检查连接</button><button id="forget" class="error" type="button">移除已保存密钥</button></div><div class="row"><input type="password" id="key" autocomplete="off" spellcheck="false"><button id="fetchModels" class="lineBtn">获取模型</button></div><p id="connectMsg"></p><label for="modelPick">翻译模型</label><select id="modelPick"></select><input id="model" aria-label="手动填写模型 ID" style="margin-top:8px" placeholder="填写模型 ID" spellcheck="false" maxlength="240"><label id="thinkRow"><input id="thinking" type="checkbox"> 开启 DeepSeek 思考模式</label><p id="privacy"></p></div><div class="actions"><button id="manage">个人术语库</button><div class="flex"></div><button id="dismiss">取消</button><button class="primary" id="ok">保存设置</button></div><div role="alert" class="error" id="cfgError"></div>');
 const mode=$('mode'),pick=$('modelPick'),key=$('key'),url=$('endpoint'),info=$('connectMsg'),load=$('fetchModels'),probe=$('probe');
 let list=[],serial=0;
 const options=selected=>{
  pick.replaceChildren();
  for(const name of list)pick.append(new Option(name,name));
  pick.append(new Option('手动填写模型 ID…',''));
  pick.value=list.includes(selected)?selected:'';
  $('model').value=selected||'';$('model').hidden=!!pick.value;
 };
 pick.onchange=()=>{$('model').hidden=!!pick.value;if(!pick.value){$('model').value='';$('model').focus()}};
 const refresh=()=>{
  ++serial;load.disabled=probe.disabled=false;probe.textContent='检查连接';load.textContent='获取模型';info.textContent='';$('cfgError').textContent='';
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
 key.oninput=refresh;url.oninput=()=>{key.value='';refresh();list=[];options('')};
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
  finally{if(token===serial){load.disabled=probe.disabled=false;load.textContent='获取模型';probe.textContent='检查连接'}}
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
 stop();cfg=next;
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
 modal('关于译页',`<div class="aboutInfo">
  <div class="row"><strong>译页 · 英文文献阅读器</strong><span>v1.3.2</span></div>
  <p>版权所有 © 2026 TTtangtangTT</p>
  <div class="usageNote"><strong>仅限非商业使用</strong>
   <p>可免费用于个人学习、非商业教学和科研。禁止转售、收费代装、提供有偿服务或用于企业经营和商业产品。</p>
   <p>第三方组件、模型和词库按各自许可使用。</p>
  </div>
  <details id="licenseDetails"><summary>查看非商业使用许可全文</summary>
   <div id="licenseText" tabindex="0" aria-label="许可全文"></div>
  </details>
  <div class="contact">许可咨询与使用反馈</div>
  <div class="row"><span id="contactEmail">xzf4725200685@gmail.com</span>
   <button type="button" id="copyEmail" class="lineBtn">复制邮箱</button>
  </div>
 </div>`);
 $('copyEmail').onclick=()=>copy($('contactEmail').textContent);
 const details=$('licenseDetails'),text=$('licenseText');
 details.ontoggle=async()=>{
  if(!details.open||text.textContent)return;
  text.textContent='正在读取许可…';
  try{text.textContent=await call('license')}
  catch{text.textContent='无法读取使用许可，请查看程序目录中的 LICENSE.txt。'}
 };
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
 if(loading)return;loading=true;stop();clearSelection();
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
  current=null;$('noSelection').hidden=false;$('selection').hidden=true;
  $('filename').textContent=demo?sample.title+'.pdf':file.name;
  $('file').title=$('filename').textContent+' · 最近打开';$('searchBox').hidden=true;$('query').value='';
  showTab('translate');const progress=pref('pos-'+key,null);
  await viewer.open(pdf,progress);
  if(demo){
   const value=viewer.rangeOnPage(1,sampleText);
   if(!stored&&value)doc.marks.push({...value,id:'sample-reference',color:0});
   if(viewer.page===1){
    showOriginal({text:sampleText,page:1,pieces:value?.pieces||doc.marks.find(m=>m.id==='sample-reference')?.pieces||[]});
    result(sample.passages.slice(4,6).map(p=>p.zh).join(''),'示例参考译文');
   }
  }
  syncMarks();
  cfg=await call('opened',{url:demo?'sample':file.url});
  if(!demo)notice('按住鼠标左键拖选英文，即可翻译或标注',2600);
 }catch(e){
  console.error(e);
  if(!demo&&workspace.enabled)await call('openFailed',{url:file.url}).catch(()=>{});
  if(e.name==='InvalidPDFException')notice('文件不是有效的 PDF，或文件已损坏。');
  else if(e.name!=='PasswordException')fail(e);
 }finally{loading=false;$('newWindow').disabled=$('open').disabled=false}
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
$('export').onclick=()=>menu($('export'),[['file-text','另存带标注的 PDF',exportPdf],['notebook-pen','导出 Markdown 阅读笔记',exportNotes]],'right');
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
 setColor(activeColor);fontSize(font);theme(dark);
 $('sidebar').hidden=innerWidth<=1050||!pref('rail',true);
 const init=await call('init');cfg=init.config;engineName();workspace.render(init.workspace);
 await loadDocument(init.file);
 if(!viewer.pdf&&init.file)await loadDocument(null);
}
start().catch(fail);






