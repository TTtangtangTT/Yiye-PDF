import {appendLine,asLine,equation,extent,flows,paragraphBreak,rowsFor} from './paper.js';
import {inspectInk,movableOps,splitSpan} from './pageInk.js';

const mathsFont=/(?:math|symbol|cmsy|cmmi|cmex|msam|msbm|newtxmi|tx(?:mi|sy|ex)|mt(?:mi|sy|ex)|stix.*(?:it|sy)|euclid|wasy|euler|rsfs|esint|lmsy|lmmi|ldmi)/i;
const mathChar=/[∑∏∮∫√∇∆∂∞⋃⋂∀∃≈≠≤≥⩽⩾≡∝∼≃≅∈∉⊆⊂⊃∋↦⇔⇒±⊙∥⋆^_α-ωΑ-Ω\u210e\u2070-\u209f\u{1d400}-\u{1d7ff}]/u;
// TeX sets functions, operators, digits and upright vectors in roman fonts.
// Those same fonts are also used to write entire articles. Inspect prose use
// on the current page before treating any companion font as mathematical.
const texFace=/(?:^|\+)(?:cm(?:r|bx|ss|b|tt|ti|sl|csc)|lm(?:r|bx|ss|tt|roman|sans))[\d-]/i;
const texFunction=/^(?:a?(?:sin|cos|tan)h?|log|exp|ln|min|max|arg|lim|det|ker|col|rank|diag|softmax|relu|norm|proj|tr|vol)(?:\b|\()/i;
const words=/[\p{L}]{3,}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const prosePart=p=>!p.math&&(words.test(p.s)||!p.tex&&/\b(?:at|by|to|of|is|in|as|or|we)\b/.test(p.s));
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
 const faces=new Set();
 let roman=0,other=0;
 for(const item of items){
  const face=ink.fonts.get(item.fontName)||'';
  if(!/[A-Za-z]{3}/.test(item.str))continue;
  if(texFace.test(face)){
   if(/[a-z]{3,}\s+[a-z]{3,}/i.test(item.str)&&!/^(?:arg (?:min|max)|log (?:min|max|det))$/i.test(item.str.trim()))faces.add(face);
   roman+=item.str.length;
  }else if(!mathsFont.test(face))other+=item.str.length;
 }
 for(const [id,item] of items.entries()){
  const {transform:[u,v,k,l,left,bottom],fontName:name,str,width,dir}=item;
  const [x,y]=view.convertToViewportPoint(left,bottom);
  const font=ink.fonts.get(name)||'',h=(item.height||Math.hypot(k,l)||10)*view.scale*(view.userUnit||1);
  const w=Math.abs(width||0)*view.scale*(view.userUnit||1),s=str.trim();
  const flat=a*u+c*v>0&&Math.abs(b*u+d*v)<h*.06;
  const tex=texFace.test(font);
  let math=mathsFont.test(font)||mathChar.test(s)&&(!words.test(s)||s.length<=4)||
   tex&&!faces.has(font)&&(other>roman*2&&other>=60||texFunction.test(s)&&s.length<22&&/[([]/.test(s));
  const common={y,h,rtl:dir==='rtl',flat,
   bold:/bold|medi(?:um|ital)?$|black|demi/i.test(font),
   tex,colour:ink.spans[id]?.colour||'#1b1e21'};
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

function attachInitials(parts,body){
 for(const p of parts){
  if(p.math||p.h<body*1.65||!/^\p{Lu}$/u.test(p.s))continue;
  const near=parts.filter(q=>!q.math&&q.flat&&q.h>=body*.7&&q.h<=body*1.25&&
   q.x>=p.end-q.h*.12&&q.x<=p.end+q.h*.75&&
   q.y>=p.y-p.h*.9&&q.y<=p.y+q.h*.25&&/[A-Za-z]{2}/.test(q.s)).sort((a,b)=>a.y-b.y);
  if(near.length<2||near.at(-1).y-near[0].y<near[0].h*.8)continue;
  const next=near[0];
  // The large initial owns only the first character, not the baselines
  // below it. Keep the actual text operator ID, so both pieces are removed.
  Object.assign(p,{initial:true,y:next.y,h:next.h,bold:next.bold});
 }
}
function ruledAreas(rules,body){
 const groups=[];
 for(const line of rules||[]){
  const match=groups.find(g=>Math.abs(g.left-line.left)<1&&Math.abs(g.right-line.right)<1);
  if(match)match.ys.push(line.y);
  else groups.push({...line,ys:[line.y]});
 }
 const areas=[];
 for(const {left,right,ys} of groups){
  const h=[...new Set(ys.map(y=>Math.round(y*2)/2))].sort((a,b)=>a-b);
  // A table or a ruled algorithm has a header between the first two
  // rules. Do not join two adjacent tables into one giant protected box.
  for(let i=0;i<h.length-2;){
   if(h[i+1]-h[i]>body*3.8||h[i+1]-h[i]<body*.45){i++;continue}
   let j=i+2;
   while(j+1<h.length&&h[j+1]-h[j]<body*3.5&&
    !(j+2<h.length&&h[j+2]-h[j+1]<=body*2&&h[j+1]-h[j]>body*2.4))j++;
   areas.push({left,right,top:h[i],bottom:h[j],ruled:true});
   i=j+1;
  }
 }
 return areas;
}
// Repeated paragraph edges are stronger evidence than a large number of
// short table cells or chart labels. In a two-column paper, neither the
// caption spanning the top nor a table in just one column sets the gutter.
function proseGutter(rows,body,art){
 const bands=[];
 for(const row of rows){
  let band;
  for(const p of row.parts){
   if(!p.flat||p.math||p.h<body*.78||p.h>body*1.35)continue;
   const mid=(p.x+p.end)/2;
   if(art.some(r=>r.left<=mid&&mid<=r.right&&r.top<=p.y&&p.y<=r.bottom))continue;
   if(!band||p.x-band.end>body*.65){
    band={x:p.x,end:p.end,y:p.y,count:0};bands.push(band);
   }
   band.end=Math.max(band.end,p.end);
   if(/\p{L}/u.test(p.s))band.count+=p.s.length;
  }
 }
 const prose=bands.filter(r=>r.end-r.x>=body*7&&r.count>=10);
 if(prose.length<6)return;
 const {x,end}=extent(prose),width=end-x;
 let best=0,cut;
 for(let step=-12;step<=12;step++){
  const mid=(x+end)*.5+width*step/100;
  let l=0,r=0,cross=0,nearLeft=0,nearRight=0;
  for(const b of prose){
   if(b.end<mid-body*.16){l++;if(mid-b.end<body*1.45)nearLeft++}
   else if(b.x>mid+body*.16){r++;if(b.x-mid<body*1.45)nearRight++}
   else cross++;
  }
  if(Math.min(l,r)<3||cross>Math.min(l,r)||Math.min(nearLeft,nearRight)<2)continue;
  const merit=Math.min(l,r)+Math.min(nearLeft,nearRight)-cross*2-Math.abs(step)*.3;
  if(merit>best){cut=mid;best=merit}
 }
 return cut;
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
 // Small running titles and publication footers can be bold and wide.
 // Body baselines in narrow-margin journals also reach below 94%.
 if(topOrBottom&&(numberLine.test(text)||!line.caption&&
   (y<view.height*.05||y>view.height*.967||h<body*.92&&(y<view.height*.5||y>view.height*.947))))return 'margin';
 if(art.some(r=>r.ruled&&x<r.right&&end>r.left&&y>=r.top&&y<=r.bottom))return 'table';
 const math=parts.some(p=>p.math);
 const prose=parts.some(prosePart);
 if((equation(text)&&!(math&&parts.some(p=>!p.math&&/[a-z]{3,}/.test(p.s))))||math&&!prose||/^\(\d+(?:\.\d+)*[a-z]?\)$/.test(text))return 'math';
 if(!prose||!parts.every(p=>p.flat)||numberLine.test(text))return 'fixed';
 if(!line.caption){
  const center=(x+end)/2;
  if(art.some(r=>!r.ruled&&center>=r.left-h&&center<=r.right+h&&y>r.top-h*.4&&y<r.bottom+h*.5))return 'figure';
  // The axis label often sits below both the axes and their tick values.
  if(h<body*.86&&text.length<40&&!math&&art.some(r=>!r.ruled&&!r.image&&
   y>=r.bottom&&y<r.bottom+h*4&&x>r.left&&end<r.right&&
   Math.abs(center-(r.left+r.right)/2)<h*1.5))return 'figure';
  if(parts.some((p,i)=>i&&p.x-parts[i-1].end>h*1.55)||
     h<body*.78&&text.length<18&&!main.bold)return 'fixed';
  if(text.length<105&&/^(?:doi[:\s]|https?:\/\/|www\.|\S+@\S+)/i.test(text))return 'fixed';
 }
 if(math&&!parts.some(p=>prosePart(p)&&(p.mixed||!p.tex))&&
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
    if(/^[A-Z]$/.test(p.s)&&/^[A-Z]{2}/.test(parts[i+1]?.s)&&parts[i+1].x-p.end<line.h*.1)continue;
    if(/^[Aa]$/.test(p.s)&&!p.tex&&/^\d/.test(parts[i+1]?.s)&&parts[i+1].x-p.end>line.h*.14)continue;
    if(protectedPart[i]||!(/^(?:[\d\s.,;:+\/\-(){}[\]×÷%]+|[A-Za-z])$/.test(p.s)||
      p.tex&&texFunction.test(p.s)&&p.s.length<22))continue;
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
 art.push(...ruledAreas(ink.rules,body));
 attachInitials(parts,body);
 const rows=rowsFor(parts,false);
 const groups=flows(rows,true,proseGutter(rows,body,art));
 const lines=groups.flat();
 const references=/^(?:references|bibliography|参考文献)$/i;
 const bibPage=lines.filter(l=>/^\[\d+\]\s*\p{L}/u.test(l.text)).length>=4&&
  lines.filter(l=>/\b(?:vol\.|pp\.|doi:|et al\.|proceedings)\s/i.test(l.text)).length>=3;
 let bibliography=bibPage&&!lines.some(l=>references.test(l.text));
 for(const flow of groups){
  const region=extent(flow),width=region.end-region.x;
  let last=null,active=null,paragraph=blocks.length;
  for(const line of flow){
   if(bibPage&&references.test(line.text))bibliography=true;
   line.kind=bibliography?'bibliography':classify(line,body,art,view);
   line.tableLabel=/^table\s+(?:[IVX]+|\d+)[.:]?$/i.test(line.text);
   line.tableTitle=!!(last?.tableLabel&&line.kind==='prose'&&line.y-last.y<=last.h*1.8&&
    Math.abs(line.x+line.end-last.x-last.end)<body*1.8);
   line.heading=line.kind==='prose'&&!line.caption&&!line.tableTitle&&!line.parts.some(p=>p.math)&&line.text.length<110&&
    (/^(?:[IVX]{1,6}|[A-Z])\.\s+[A-Z]/.test(line.text)||
    /^[A-Z][A-Z\s\d-]{3,}$/.test(line.text)&&line.end-line.x<width*.88);
   if(!last||paragraphBreak(last,line,width)||line.caption||line.heading||last.heading||line.tableTitle||last.tableTitle||last.bold!==line.bold||
      line.y-last.y<.75*Math.min(line.h,last.h)||line.x>last.end||
      line.y-last.y>1.58*Math.max(line.h,last.h)&&/[.!?。！？]$/.test(last.text)){
    active=null;paragraph=blocks.length;
   }
   if(line.kind!=='prose'||last?.kind!=='prose')paragraph=blocks.length;
   for(const run of fragments(line)){
    const {text,kind,parts:members}=run;
    if(!text.trim())continue;
    if(kind!=='prose'){
     const kept={text,kind,keep:true,formula:kind==='math',inline:!!run.before,paragraph};
     if(line.kind==='prose'&&(run.before||run.after)&&members.every(p=>p.flat&&!p.rtl)){
      const ops=movableOps(ink,members.map(p=>p.id));
      if(ops)kept.atom={ops,x:run.x,end:run.end,y:line.y,h:line.h,
       top:Math.min(...members.map(p=>p.y-p.h*.8)),bottom:Math.max(...members.map(p=>p.y+p.h*.21))};
     }
     blocks.push(kept);
     active=null;continue;
    }
    const primary=principal(members);
    if(!active){
     active={text:'',kind,slots:[],inline:!!run.before,heading:line.heading,paragraph};
     blocks.push(active);
    }
    active.text=appendLine(active.text,text).replace(/\u00ad/g,'');
    const initial=last?.parts.find(p=>p.initial);
    const x=initial&&active.slots.length&&Math.abs(run.x-initial.end)<body*.8?initial.x:run.x,end=run.end;
    const centered=!run.before&&!run.after&&(line.tableTitle||line.tableLabel||
     (line.heading||line.h>body*1.2||line.bold&&line.end-line.x<width*.9)&&
     (Math.abs(x+end-view.width)<body*2||Math.abs(x+end-region.x-region.end)<body&&x-region.x>body));
    const h=line.tableTitle?Math.min(last.h,Math.max(primary.h,last.h*.94)):primary.h;
    active.slots.push({x,end,y:primary.y,h,colour:primary.colour,
     bold:primary.bold||line.heading,centered,after:!!run.after,before:!!run.before,ids:members.map(p=>p.id)});
   }
   last=line;
  }
 }
 // A lowered subscript can extend into the ascender area of the next
 // translated line. Leave a little extra air without moving the formula.
 const scripts=parts.filter(p=>p.math&&p.h<body*.88).sort((a,b)=>a.y-b.y);
 const slots=blocks.flatMap(b=>b.slots||[]).sort((a,b)=>a.y-b.y);
 let start=0;
 for(const s of slots){
  while(start<scripts.length&&scripts[start].y<s.y-body*2)start++;
  for(let i=start;i<scripts.length&&scripts[i].y<s.y-s.h*.48;i++){
   const p=scripts[i];
   if(s.y-p.y<s.h*1.04&&p.end>s.x&&p.x<s.end&&p.h<s.h*.86){
    s.tight=true;
    // Lower limits of inline sums hang further down than ordinary indices.
    // Reserve the ink descent of that script as well as the next ascender.
    // Leave half a point of visible separation at a 10 pt body size.
    const pad=p.y+p.h*.24+s.h*.855-s.y;
    if(pad>0)s.insetY=Math.min(s.h*.13,Math.max(s.insetY||0,pad));
   }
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
 // A linked symbol must remain inside its original clickable area.
 ink.links=[];
 if(page.getAnnotations)try{
  for(const annotation of await page.getAnnotations({intent:'display'})){
   if(!annotation.rect)continue;
   const [x,y,r,t]=view.convertToViewportRectangle(annotation.rect);
   ink.links.push({left:Math.min(x,r),right:Math.max(x,r),top:Math.min(y,t),bottom:Math.max(y,t)});
  }
 }catch{ink.fixed=true}
 const parts=partsFor(items,view,ink);
 const blocks=summarize(parts,view,ink);
 return {view,ink,blocks};
}
// A page can have identical joined text with different formula boundaries.
// A checkpoint is reusable only for the same ordered, segmented source.
export function slotKey(blocks){
 return JSON.stringify(blocks.map(b=>[b.text,!!b.keep,!!b.inline,!!b.slots?.at(-1)?.after,
  !!b.slots?.[0]?.bold&&b.slots.length<=2]));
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
