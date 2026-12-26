import {appendLine,asLine,equation,extent,flows,paragraphBreak,rowsFor} from './paper.js';
import {inspectInk,splitSpan} from './pageInk.js';

const mathsFont=/(?:math|symbol|cmsy|cmmi|cmex|msam|msbm|newtxmi|tx(?:mi|sy|ex)|mt(?:mi|sy|ex)|stix.*(?:it|sy)|euclid|wasy|euler|rsfs|esint|lmsy|lmmi|ldmi)/i;
const mathChar=/[∑∏∮∫√∇∂∞⋃⋂∀∃≈≠≤≥⩽⩾≡∝∼≃≅∈∉⊆⊂⊃∋↦⇔⇒±^_α-ωΑ-Ω\u210e\u2070-\u209f\u{1d400}-\u{1d7ff}]/u;
const words=/[\p{L}]{3,}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const caption=/^(?:fig(?:ure)?\.?|table|algorithm|scheme|图|表)\s*[\dIVX一二三四五六七八九十]+\b/i;
const numberLine=/^(?:[([]?\d+(?:\.\d+)?[a-z]?[)\]]?|(?:page\s*)?\d+\s*(?:\/|of)\s*\d+)[.,]?$/i;
// Word processors sometimes encode the equation and the surrounding
// paragraph as a single literal string in one non-mathematical font.
const inlineExpression=(()=>{
 const id=String.raw`(?:[A-Za-zα-ωΑ-Ω]{1,2}\d*|[A-Z]{3,7}|sin|cos|log|exp|sqrt|lim|var|Var|ln|argmax|argmin)`;
 const arg=String.raw`\([^()\n]{1,32}\)`;
 const sup=String.raw`(?:[²³¹⁰-⁹₀-₉]+|[_^](?:\{[^{}]{1,12}\}|[+\-−]?[A-Za-zα-ωΑ-Ω0-9]{1,6}))`;
 const atom=String.raw`(?:-?(?:\d+(?:\.\d+)?%?|${id}(?:${arg})?|${arg})(?:${sup})*)`;
 const op=String.raw`[=≈≠≥≤∈→∝<>+×÷±*/−^]`;
 return new RegExp(String.raw`(?<![a-zA-Z0-9_])(?:${atom}(?:\s*${op}\s*${atom})+|${id}${sup}+|[α-ωΑ-Ω](?:${sup})*)(?![a-zA-Z0-9_])`,'gu');
})();
function mixedRuns(text){
 if(!/[=≈≠≥≤∈→∝<>+×÷±*/−^_α-ωΑ-Ω²³¹⁰-⁹₀-₉]/u.test(text)||!words.test(text)||
  /(?:https?:\/\/|www\.|10\.\d{4,}\/)/i.test(text))return null;
 const parts=[];
 let start=0;
 function add(end,math){
  if(text.slice(start,end).trim())parts.push({start,end,math});
  start=end;
 }
 for(const match of text.matchAll(inlineExpression)){
  add(match.index,false);add(match.index+match[0].length,true);
 }
 if(!parts.length)return null;
 add(text.length,false);
 return parts;
}

function pageView(page,items){
 const vote=[0,0,0,0];
 for(const {transform:[a,b],str} of items)vote[(Math.round(Math.atan2(b,a)*2/Math.PI)+4)%4]+=str.length;
 const rotate=vote.indexOf(Math.max(...vote))*90;
 return page.getViewport({scale:1,rotation:rotate});
}
function partsFor(items,view,ink){
 const [a,b,c,d]=view.transform;
 const spans=[],parts=[];
 for(const [id,item] of items.entries()){
  const {transform:[u,v,k,l,left,bottom],fontName:name,str,width,dir}=item;
  const [x,y]=view.convertToViewportPoint(left,bottom);
  const font=ink.fonts.get(name)||'',h=(item.height||Math.hypot(k,l)||10)*view.scale*(view.userUnit||1);
  const w=Math.abs(width||0)*view.scale*(view.userUnit||1),s=str.trim();
  const flat=a*u+c*v>0&&Math.abs(b*u+d*v)<h*.06;
  let math=mathsFont.test(font)||mathChar.test(s)&&(!words.test(s)||s.length<=4);
  const common={y,h,rtl:dir==='rtl',flat,
   bold:/bold|medium|black|demi/i.test(font),colour:ink.spans[id]?.colour||'#1b1e21'};
  const mixed=flat&&!math&&dir==='ltr'&&mixedRuns(str);
  if(mixed){
   const split=splitSpan(ink,id,str,mixed);
   if(split){
    for(const segment of split){
     const t=str.slice(segment.start,segment.end);
     parts.push({...common,id:spans.length,mixed:true,x:x+w*segment.left,end:x+w*segment.right,
      s:t.trim(),math:segment.math,space:/^\s/.test(t),after:/\s$/.test(t)});
     spans.push(segment.span);
    }
    continue;
   }
   // No trustworthy glyph boundaries. Do not cover the expression.
   math=true;
  }
  parts.push({...common,id:spans.length,x,end:x+w,s,space:/^\s/.test(str),after:/\s$/.test(str),math});
  spans.push(ink.spans[id]);
 }
 ink.spans=spans;
 return parts.filter(p=>Number.isFinite(p.x+p.y+p.end+p.h)&&p.h>0);
}

function principal(parts){
 return parts.reduce((a,p)=>p.end-p.x>a.end-a.x?p:a);
}
function classify(line,body,art,view){
 const {parts,text}=line;
 const main=principal(parts),{h,x,y,end}=main;
 line.y=y;line.bold=main.bold;line.h=h;
 line.caption=caption.test(text);
 const topOrBottom=y<view.height*.066||y>view.height*.934;
 if(topOrBottom&&(h<body*.97||y>view.height*.94||numberLine.test(text)||text.length<30&&!main.bold))return 'margin';
 const math=parts.some(p=>p.math);
 const prose=parts.some(p=>!p.math&&words.test(p.s));
 if(equation(text)||math&&!prose||/^\(\d+(?:\.\d+)*[a-z]?\)$/.test(text))return 'math';
 if(!prose||!parts.every(p=>p.flat)||numberLine.test(text))return 'fixed';
 if(!line.caption){
  const center=(x+end)/2;
  if(art.some(r=>center>=r.left-h&&center<=r.right+h&&y>r.top-h&&y<r.bottom+h*1.6))return 'figure';
  if(parts.some((p,i)=>i&&p.x-parts[i-1].end>h*1.55)||
     h<body*.84&&text.length<28&&!main.bold)return 'fixed';
  if(text.length<105&&/^(?:doi[:\s]|https?:\/\/|www\.|\S+@\S+)/i.test(text))return 'fixed';
 }
 if(math&&!parts.some(p=>p.mixed&&!p.math&&words.test(p.s))&&
    (text.replace(/[^\p{L}]/gu,'').length<6||
    /[=∑√∫]/.test(text)&&!parts.some(p=>!p.math&&/\p{L}{4,}\s+\p{L}{2,}/u.test(p.s))))return 'math';
 return 'prose';
}

// Consecutive mathematical glyphs, shifted scripts and adjacent operands
// stay in the original PDF. A text line can have several disjoint free slots.
function fragments(line){
 const {parts,kind}=line;
 if(kind!=='prose')return [{...line,kind}];
 const protectedPart=parts.map(p=>p.math||p.h<line.h*.8&&Math.abs(p.y-line.y)>line.h*.09||
   !words.test(p.s)&&/[=<>×÷±−+^]/.test(p.s));
 if(protectedPart.some(Boolean)){
  let change;
  do{
   change=false;
   for(const [i,p] of parts.entries()){
    if(protectedPart[i]||!/^(?:[\d\s.,;:+\/\-(){}[\]×÷%]+|[A-Za-z])$/.test(p.s))continue;
    if((protectedPart[i-1]&&p.x-parts[i-1].end<line.h*.48)||
       (protectedPart[i+1]&&parts[i+1].x-p.end<line.h*.48)){
     protectedPart[i]=true;change=true;
    }
   }
  }while(change);
 }
 const out=[];
 for(let i=0,j;i<parts.length;i=j){
  j=i+1;while(j<parts.length&&protectedPart[j]===protectedPart[i])j++;
  const run=asLine(parts.slice(i,j),line.y);
  run.kind=protectedPart[i]?'math':'prose';
  if(!protectedPart[i]&&!/[\p{L}]/u.test(run.text))run.kind='fixed';
  run.before=i>0;run.after=j<parts.length;
  out.push(run);
 }
 return out;
}
function summarize(parts,view,ink){
 const blocks=[];
 const counts=new Map();
 for(const p of parts){
  if(!p.flat||p.math)continue;
  const size=Math.round(p.h*2)/2;
  counts.set(size,(counts.get(size)||0)+p.s.length);
 }
 const body=[...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]||10;
 const art=ink.rectangles.filter(r=>r.right-r.left>body*2.8&&r.bottom-r.top>body*1.4);
 for(const flow of flows(rowsFor(parts))){
  const region=extent(flow),width=region.end-region.x;
  let last=null,active=null;
  for(const line of flow){
   line.kind=classify(line,body,art,view);
   if(!last||paragraphBreak(last,line,width)||line.caption||last.bold!==line.bold||
      line.y-last.y<.75*Math.min(line.h,last.h)||line.x>last.end||
      line.y-last.y>1.58*Math.max(line.h,last.h)&&/[.!?。！？]$/.test(last.text))active=null;
   for(const run of fragments(line)){
    const {text,kind,parts:members}=run;
    if(!text.trim())continue;
    if(kind!=='prose'){
     blocks.push({text,kind,keep:true,formula:kind==='math',inline:!!run.before});
     active=null;continue;
    }
    const primary=principal(members);
    if(!active){
     active={text:'',kind,slots:[],inline:!!run.before};
     blocks.push(active);
    }
    active.text=appendLine(active.text,text).replace(/\u00ad/g,'');
    const x=run.x,end=run.end;
    const centered=!run.before&&!run.after&&(line.bold||line.h>body*1.2)&&
     (Math.abs(x+end-view.width)<body*2||Math.abs(x+end-region.x-region.end)<body&&x-region.x>body);
    active.slots.push({x,end,y:primary.y,h:primary.h,colour:primary.colour,
     bold:primary.bold,centered,after:!!run.after,before:!!run.before,ids:members.map(p=>p.id)});
   }
   last=line;
  }
 }
 return blocks;
}
export async function pageLayout(pdf,n){
 const page=await pdf.getPage(n);
 const data=await page.getTextContent({disableNormalization:true});
 const items=data.items.filter(p=>p.str?.trim()&&p.transform?.length===6);
 if(!items.length)return null;
 const view=pageView(page,items),ink=await inspectInk(page,view,items);
 const parts=partsFor(items,view,ink);
 const blocks=summarize(parts,view,ink);
 return {view,ink,blocks};
}
export function textOf(blocks,values){
 let s='';
 for(const [i,b] of blocks.entries()){
  const t=values?.[i]||b.text;
  if(!t)continue;
  s+=(s?(b.inline?' ':'\n\n'):'')+t;
 }
 return s;
}
