import {$,call,close,icon,modal,notice,pref} from './common.js';

const key='appearance-v15';
// Default spacing follows each pane's original typography. Once adjusted, the
// slider applies the same ratio everywhere, including at the preview's 1.93.
const previewLeading=193;
const defaults={mode:'light',accent:'#08786A',ui:'',font:'',size:16,leading:null,bold:false};
const modes=[['light','浅色'],['dark','深色'],['system','跟随系统']];
const paints=[
 ['#08786A','译页绿'],['#2563EB','湖蓝'],['#258347','松绿'],['#7251DD','靛紫'],
 ['#C43272','莓红'],['#D74A3A','珊瑚'],['#C17C11','琥珀'],['#526279','石墨']
];
const recommended=[
 ['Microsoft YaHei UI','微软雅黑 UI'],['Microsoft YaHei','微软雅黑'],['DengXian','等线'],['SimSun','宋体'],
 ['KaiTi','楷体'],['FangSong','仿宋'],['SimHei','黑体'],['Source Han Serif SC','思源宋体'],
 ['Source Han Sans SC','思源黑体'],['Noto Sans SC','Noto Sans SC'],['Noto Serif SC','Noto Serif SC'],
 ['Segoe UI','Segoe UI'],['Georgia','Georgia'],['Times New Roman','Times New Roman'],['Arial','Arial']
];
const safeFont=s=>typeof s==='string'&&s.length<=128&&!/[@,;:/\\#%?"'\x00-\x1f\x7f]/.test(s)&&
 !/(?:symbol|wingdings|webdings|dingbat|icons|iconfont|mdl2|emoji|marlett|math|segoe ui historic|-ext[bg])/i.test(s);
const hex=s=>/^#?[\da-f]{6}$/i.test(s)?'#'+s.slice(-6).toUpperCase():null;
function savedLook(){
 const s=pref(key,null)??{mode:pref('night',false)?'dark':'light',size:pref('font',16)};
 const clamp=(v,low,high,fallback)=>Number.isFinite(v)?Math.max(low,Math.min(high,Math.round(v))):fallback;
 return {
  mode:modes.some(([m])=>m===s.mode)?s.mode:defaults.mode,
  accent:typeof s.accent==='string'&&hex(s.accent)||defaults.accent,
  ui:safeFont(s.ui)?s.ui:'',font:safeFont(s.font)?s.font:'',
  size:clamp(s.size,13,34,defaults.size),leading:clamp(s.leading,125,210,defaults.leading),bold:s.bold===true
 };
}

// Adjust foreground tones, never the user's saved colour or PDF annotations.
const rgb=s=>s.slice(1).match(/../g).map(v=>parseInt(v,16));
const css=c=>'rgb('+c.join(' ')+')';
const mix=(a,b,t)=>a.map((v,i)=>Math.round(v+(b[i]-v)*t));
function brightness(c){
 const [r,g,b]=c.map(v=>v/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 return .2126*r+.7152*g+.0722*b;
}
function readable(raw,against,toward){
 const y=brightness(against);
 for(let i=0;i<100;i++){
  const tone=mix(raw,toward,i*.01),z=brightness(tone);
  if((Math.max(y,z)+.05)/(Math.min(y,z)+.05)>=4.6)return tone;
 }
 return toward;
}
function tint(accent,dark){
 const style=document.body.style;
 const names=['--brand','--btn','--tint','--tonal','--over'];
 if(accent===defaults.accent){for(const name of names)style.removeProperty(name);return}
 const raw=rgb(accent),white=rgb('#ffffff'),black=rgb('#121820'),base=dark?rgb('#1B2528'):white;
 const layer=mix(base,raw,dark ? .19 : .08),tonal=mix(base,raw,dark ? .25 : .14);
 const over=mix(base,raw,dark ? .14 : .06),wash=dark?rgb('#202b2e'):rgb('#f7f9f9');
 const grounds=[base,wash,layer,tonal,over].sort((a,b)=>brightness(a)-brightness(b));
 const link=readable(raw,dark?grounds.at(-1):grounds[0],dark?white:black);
 const button=readable(raw,white,black);
 const values=[link,button,layer,tonal,over];
 names.forEach((name,i)=>style.setProperty(name,css(values[i])));
}

let catalog;
async function fonts(){
 if(!catalog){
  catalog=call('readingFonts').then(rows=>{
   const installed=new Set(rows.filter(s=>s&&safeFont(s)));
   const fav=[];
   for(const [english,local] of recommended){
    const id=installed.has(english)?english:installed.has(local)?local:null;
    if(id){fav.push([id,local]);installed.delete(english);installed.delete(local)}
   }
   if(!fav.length&&!installed.size)throw Error();
   return [fav,[...installed].sort((a,b)=>a.localeCompare(b,'zh-CN')).map(s=>[s,s])];
  }).catch(()=>{catalog=null;return [recommended,[]]});
 }
 return catalog;
}
function fontOptions(select,groups){
 const value=select.value;
 select.length=1;
 for(const [index,fonts] of groups.entries()){
  if(!fonts.length)continue;
  const group=document.createElement('optgroup');
  group.label=index?'其他已安装字体':'常用字体';
  for(const [id,label] of fonts)group.append(new Option(label,id));
  select.append(group);
 }
 select.value=value;
 if(select.selectedIndex<0)select.value='';
}
function choiceRow(row,values,key,choose){
 for(const [id,label] of values){
  const b=document.createElement('button');
  b.type='button';b.dataset[key]=id;b.setAttribute('role','radio');b.setAttribute('aria-label',label);
  if(key==='mode'){
   b.innerHTML='<span class="modeSketch" aria-hidden="true"><i></i><i></i></span><span></span>';
   b.lastChild.append(icon('check'),label);
  }else{
   b.title=label+'  '+id;b.style.setProperty('--chip',id);b.append(icon('check'));
  }
  b.onclick=()=>choose(id);row.append(b);
 }
 row.onkeydown=e=>{
  const n=row.children.length,index=Array.prototype.indexOf.call(row.children,e.target);
  const next={ArrowRight:(index+1)%n,ArrowDown:(index+1)%n,ArrowLeft:(index+n-1)%n,ArrowUp:(index+n-1)%n,Home:0,End:n-1}[e.key];
  if(next===undefined)return;
  e.preventDefault();row.children[next].click();row.children[next].focus();
 };
 return selected=>{
  let found=false;
  for(const b of row.children){
   const on=b.dataset[key]===selected;
   b.setAttribute('aria-checked',String(on));b.tabIndex=on?0:-1;found||=on;
  }
  if(!found)row.firstChild.tabIndex=0;
 };
}

export function installAppearance(){
 const system=matchMedia('(prefers-color-scheme: dark)');
 let current=savedLook(),draft=null,lastHue='',lastNight;
 function apply(s){
  const body=document.body,night=s.mode==='system'?system.matches:s.mode==='dark';
  if(lastNight!==night){
   body.classList.toggle('dark',night);
   $('theme').replaceChildren(icon(night?'sun':'moon'));
   $('theme').title=night?'日间模式':'夜间模式';
   $('theme').setAttribute('aria-label',$('theme').title);
  }
  if(lastNight!==night||lastHue!==s.accent){
   tint(s.accent,night);
   body.classList.toggle('customAccent',s.accent!==defaults.accent);
   lastHue=s.accent;lastNight=night;
  }
  const style=body.style;
  style.setProperty('--sz',s.size+'px');
  style.setProperty('--look-ui',s.ui?JSON.stringify(s.ui):'');
  style.setProperty('--look-font',s.font?JSON.stringify(s.font):'');
  style.setProperty('--look-weight',s.bold?'700':'');
  style.setProperty('--look-line',s.leading===defaults.leading?'':String(s.leading/100));
  $('fontMinus').disabled=s.size<=13;$('fontPlus').disabled=s.size>=34;
 }
 function commit(next){
  try{localStorage.setItem(key,JSON.stringify(next))}
  catch{return false}
  current=next;apply(current);return true;
 }
 function quick(patch){
  if(!commit({...current,...patch}))notice('外观未保存，请检查本地可用空间。');
 }
 $('theme').onclick=()=>quick({mode:lastNight?'light':'dark'});
 $('fontMinus').onclick=()=>quick({size:Math.max(13,current.size-1)});
 $('fontPlus').onclick=()=>quick({size:Math.min(34,current.size+1)});
 system.addEventListener('change',()=>apply(draft||current));
 window.addEventListener('storage',e=>{
  if(e.key!==key&&e.key!==null)return;
  current=savedLook();if(!draft)apply(current);
 });
 apply(current);

 $('appearance').onclick=()=>{
  const original=current;
  draft={...original};
  modal('外观',$('lookTemplate').innerHTML);
  const form=$('lookForm'),ui=$('lookUI'),font=$('lookFont'),bold=$('lookBold');
  const custom=$('lookHex'),save=$('lookSave'),size=$('lookSize'),line=$('lookLeading'),issue=$('lookError');
  const selectMode=choiceRow($('lookModes'),modes,'mode',mode=>{draft.mode=mode;preview()});
  const selectPaint=choiceRow($('lookSwatches'),paints,'accent',color=>{custom.value=color;preview()});
  function preview(){
   const color=hex(custom.value.trim());
   custom.setAttribute('aria-invalid',String(!color));
   save.disabled=!color;
   issue.textContent=color?'':'请输入六位十六进制颜色，例如 #08786A。';
   draft={...draft,accent:color||draft.accent,ui:ui.value,font:font.value,
    bold:bold.getAttribute('aria-pressed')==='true',size:+size.value};
   selectMode(draft.mode);selectPaint(draft.accent);
   $('lookColorName').textContent=paints.find(([id])=>id===draft.accent)?.[1]||'自定义';
   $('lookChip').value=draft.accent;
   $('lookSizeValue').value=size.value+' px';
   $('lookLineValue').value=draft.leading===null?'默认':(draft.leading/100).toFixed(2)+'×';
   size.setAttribute('aria-valuetext',$('lookSizeValue').value);
   line.setAttribute('aria-valuetext',$('lookLineValue').value);
   apply(draft);
  }
  function populate(s){
   draft={...s};custom.value=s.accent;
   for(const [select,value] of [[ui,s.ui],[font,s.font]]){
    select.value=value;
    if(select.selectedIndex<0)select.add(new Option(value,value,false,true));
   }
   size.value=s.size;line.value=s.leading??previewLeading;
   bold.setAttribute('aria-pressed',String(s.bold));preview();
  }
  populate(draft);
  fonts().then(groups=>{
   if(!form.isConnected||!draft)return;
   fontOptions(ui,groups);fontOptions(font,groups);preview();
  });
  for(const input of [custom,size])input.oninput=preview;
  line.oninput=()=>{draft.leading=+line.value;preview()};
  for(const select of [ui,font])select.onchange=preview;
  $('lookChip').oninput=e=>{custom.value=e.target.value.toUpperCase();preview()};
  bold.onclick=()=>{bold.setAttribute('aria-pressed',String(!draft.bold));preview()};
  $('lookReset').onclick=()=>populate(defaults);
  $('lookCancel').onclick=close;
  form.onsubmit=e=>{
   e.preventDefault();preview();
   if(save.disabled){custom.focus();return}
   // Do not undo settings changed in another tab while this dialog was open.
   const next={...current};
   for(const k of Object.keys(draft))if(draft[k]!==original[k])next[k]=draft[k];
   if(commit(next))close();else issue.textContent='外观未保存，请检查本地可用空间。';
  };
  $('modal').addEventListener('close',()=>{draft=null;apply(current)},{once:true});
 };
}
