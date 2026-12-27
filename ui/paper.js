// Pure text and PDF.js page extraction. Keep equations separate from translation requests.
const east=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー、。！？：；，]/u;
function joinWords(a,b){
 if(!a||!b||/^[,.:;?!%)}\]，。、：；！？）】]/.test(b)||/[(\[{（【]$/.test(a))return '';
 return east.test(a.at(-1))&&east.test(b[0])?'':' ';
}
function appendLine(a,b){
 b=b.replace(/[\ufb00-\ufb06]/g,c=>c.normalize('NFKC')).replace(/\s+/g,' ').trim();
 // A soft hyphen is always discretionary. Preserve common hyphenated compounds.
 if(a.endsWith('\u00ad'))return a.slice(0,-1)+b;
 if(/[A-Za-z]{2,}[-‐]$/.test(a)&&/^[a-z]/.test(b)){
  if(!/\b(?:self|semi|cross|pre|post|multi|non|co|re|well|real|high|low|long|short|state|deep|two|three|four|data|task|time|model|image)[-‐]$/i.test(a)&&!/^[a-z]+-/.test(b))a=a.slice(0,-1);
  return a+b;
 }
 return a+joinWords(a,b)+b;
}
const mathEnv=/^\\begin\{((?:equation|align(?:ed|at)?|gather|multline|displaymath|eqnarray|cases|[bpv]?matrix|split)\*?)\}/;
function mathEnd(line){
 if(line.startsWith('$$'))return '$$';
 if(line.startsWith('\\['))return '\\]';
 const env=line.match(mathEnv);
 return env?'\\end{'+env[1]+'}':null;
}
const relation=/[=≈≠≤≥⩽⩾≡∝∼≃≅<>∈∉⊆⊂⊃∋→↦⇔⇒±]/;
const calculus=/[∑∏∮∫√∇∂∞⋃⋂∀∃]|\\(?:sum|int|frac|dfrac|sqrt|prod|lim|partial|nabla|begin)\b/;
const operand=/[\p{L}\p{N})}\]]\s*[+×·÷⋅^_∗*−/]\s*[\p{L}\p{N}({\[]/u;
const functions=/^(?:sin|cos|tan|cot|exp|log|ln|sqrt|sum|det|tr|diag|arg|argmin|argmax|max|min|mean|var|lim|inf|sup|softmax|relu|sigmoid|tanh|dist|norm|frac|partial|nabla|div|mod|cov|abs|rank|vec|adj|sgn|floor|ceil|sinus|mathrm|mathbf|mathcal|mathbb|cdot|times|left|right|text)$/i;
function equation(line){
 if(/^(?:\$[^$]+\$|\\\(.+\\\))\s*(?:\(\w+\))?[,.;:]?$/.test(line))return true;
 if(!line||east.test(line)||/[\uac00-\ud7a3\u0600-\u06ff]/.test(line))return false;
 const s=line.replace(/\s*\(\d+(?:[.:-]\d+)*[a-z]?\)[,.;]?\s*$/i,'');
 const rel=relation.test(s),math=calculus.test(s);
 if(!rel&&!math&&!operand.test(s)&&!/[a-zα-ωΑ-Ω][²³⁰-⁹₀-₉]|[a-z)]\s+-\s+[a-z\d(]|^(?:[a-z]|sin|cos|tan|log|exp|lim)\s*\([^()]+\)$/i.test(s))return false;
 // Exclude page counters, dates, DOI/URLs and prose with an inline number or comparison.
 if(!rel&&!math&&(!/\p{L}/u.test(s)||/(?:https?:|www\.|\bdoi:|10\.\d{4,}\/)/i.test(s)))return false;
 // Named functions and subscripts are identifiers in an expression such as
 // Attention(Q,K,V) = softmax(QKᵀ/√d)V, not words in the surrounding prose.
 const tokens=s.replace(/\\[a-zA-Z]+/g,'').replace(/_\{?[\p{L}\d]+\}?/gu,'')
   .replace(/[a-zA-Z]{3,}(?=\()/g,'').replace(/ᵀ/g,'');
 const words=tokens.match(/[\p{L}]{3,}/gu)||[];
 const prose=words.filter(w=>!functions.test(w)&&!(/^[A-Z]{2,7}$/.test(w)&&(rel||math)));
 if(prose.length){
  // Descriptive variable names on the left are common, e.g. Accuracy = TP / N.
  if(!rel||prose.length>1||!s.trimStart().startsWith(prose[0])||!relation.test(s.trimStart().slice(prose[0].length).trimStart()[0]||''))return false;
 }
 return !/\b(?:is|in|we|of|by|to|as|an|at|it|or|if|on|be)\b/i.test(s);
}

// Raw line boundaries matter here. Never reflow a formula or send a surrounding
// paragraph through the mathematical classifier merely because it contains "=".
export function splitBlocks(rawText){
 const lines=String(rawText??'').split(/\r\n?|\n|\u2028|\u2029|\f/);
 const out=[];let para='';
 function flush(){
  if(para)out.push({text:para.replace(/\u00ad/g,''),formula:false});
  para='';
 }
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();
  if(!line){flush();continue}
  let end=i;
  const close=mathEnd(line);
  if(close&&!line.slice(close==='$$'?2:0).includes(close)){
   // Ignore unclosed delimiters rather than swallowing the rest of a paper.
   for(let j=i+1;j<lines.length&&j<=i+100;j++){
    if(lines[j].includes(close)){end=j;break}
   }
  }
  if(end>i||close&&line.slice(close==='$$'?2:0).includes(close)||equation(line)){
   flush();
   out.push({text:lines.slice(i,end+1).join('\n').trim(),formula:true});
   i=end;
  }else para=appendLine(para,line);
 }
 flush();return out;
}

const byX=(a,b)=>a.x-b.x;
const byY=(a,b)=>a.y-b.y||byX(a,b);
const average=(a,b)=>(a+b)/2;
function extent(parts){
 let x=Infinity,end=-Infinity,h=0;
 for(const p of parts){x=Math.min(x,p.x);end=Math.max(end,p.end);h=Math.max(h,p.h)}
 return {x,end,h};
}
function asLine(parts,y){
 const {x,end,h}=extent(parts);
 const rtl=parts.filter(p=>p.rtl).length>parts.length/2;
 let text='',last;
 for(const part of (rtl?[...parts].reverse():parts)){
  const gap=last?(rtl?last.x-part.end:part.x-last.end):0;
  if(last&&!last.initial&&(part.space||last.after||gap>=Math.min(last.h,part.h)*.105))text+=joinWords(text,part.s);
  text+=part.s;last=part;
 }
 return {x,end,y,h,text,parts};
}
function rowsFor(parts,attach=true){
 // Group by baseline, not by overlap of font boxes; overlap occurs on tight lines.
 const rows=[];
 for(const p of parts.sort(byY)){
  let r=rows.at(-1);
  if(!r||p.y-r.y>Math.min(p.h,r.h)*.28){
   r={y:p.y,h:p.h,parts:[]};rows.push(r);
  }
  r.parts.push(p);r.h=Math.max(r.h,p.h);
 }
 // Reattach small displaced runs, e.g. subscripts and superscripts.
 for(let i=0;attach&&i<rows.length;i++){
  const r=rows[i];
  const base=[rows[i-1],rows[i+1]].filter(b=>b&&b.h>r.h*1.13&&b.h<r.h*2.2&&
    Math.abs(r.y-b.y)<=b.h*.63&&b.parts.length&&
    r.parts.every(p=>b.parts.some(q=>Math.max(p.x-q.end,q.x-p.end)<b.h)))
   .sort((a,b)=>Math.abs(a.y-r.y)-Math.abs(b.y-r.y))[0];
  if(base){base.parts.push(...r.parts);r.parts=[]}
 }
 return rows.filter(r=>r.parts.length).map(r=>{
  r.parts.sort(byX);
  r.parts=r.parts.filter((p,i,a)=>!i||p.s!==a[i-1].s||Math.abs(p.x-a[i-1].x)>.04*r.h);
  return r;
 });
}
function gutter(rows){
 // Vote for a persistent vertical whitespace band in the middle of the text
 // area. Titles and full-width figures need not share the columns below them.
 const boxes=rows.map(r=>({...extent(r.parts),y:r.y}));
 const {x,end}=extent(boxes),w=end-x;
 let best=0,cut;
 if(w<=0)return;
 for(let step=0;step<=32;step++){
  const mid=x+w*(.34+step*.01);
  let left=0,right=0,both=0,clear=w;
  for(const r of rows){
   let l=-Infinity,b=Infinity;
   for(const part of r.parts){
    if(part.x<mid)l=Math.max(l,part.end);else b=Math.min(b,part.x);
   }
   const gap=Math.min(mid-l,b-mid);
   if(gap<Math.max(w*.005,r.h*.33))continue;
   if(l!==-Infinity)left++;
   if(b!==Infinity)right++;
   if(l!==-Infinity&&b!==Infinity)both++;
   clear=Math.min(clear,gap);
  }
  if(Math.min(left,right)<2)continue;
  const score=Math.min(left,right)+both+Math.min(.5,clear*5/w)-Math.abs(step-16)*.008;
  if(score>best){best=score;cut=mid}
 }
 return cut;
}
function flows(rows,splitFirst=false,cut=gutter(rows)){
 if(cut===undefined)return [(splitFirst?rowsFor(rows.flatMap(r=>r.parts)):rows).map(r=>asLine(r.parts,r.y))];
 const result=[];let group=[],full=[];
 function finishFull(){if(full.length){result.push(full);full=[]}}
 const dense=ls=>ls.some((p,i)=>i&&p.y-ls[i-1].y<=2*Math.max(p.h,ls[i-1].h));
 function finish(){
  if(!group.length)return;
  const left=[],right=[];
  for(const r of group){
   const a=r.parts.filter(p=>p.x<cut),b=r.parts.filter(p=>p.x>=cut);
   if(a.length)left.push(asLine(a,r.y));
   if(b.length)right.push(asLine(b,r.y));
  }
  // Two columns must coexist vertically; a pair of separated captions or
  // labels by themselves do not establish the reading order of a whole page.
  const paired=dense(left)&&dense(right)&&Math.min(left.at(-1).y,right.at(-1).y)>Math.max(left[0].y,right[0].y);
  if(paired||splitFirst&&left.length&&right.length&&group.some(r=>{
   const a=r.parts.filter(p=>p.x<cut),b=r.parts.filter(p=>p.x>=cut);
   return a.length&&b.length&&extent(b).x-extent(a).end>r.h*.7;
  })){
   finishFull();result.push(left,right);
  }else for(const r of group)full.push(asLine(r.parts,r.y));
  group=[];
 }
 for(const r of rows){
  const previous=group.at(-1);
  if(previous&&r.y-previous.y>Math.max(previous.h,r.h)*4)finish();
  if(r.parts.some(p=>p.x<cut&&p.end>cut-p.h*.2||p.x>=cut&&p.x<cut+p.h*.2)){
   finish();full.push(asLine(r.parts,r.y));
  }else group.push(r);
 }
 finish();finishFull();
 // First separate the columns. Only then may scripts rejoin a nearby base.
 return splitFirst?result.map(ls=>rowsFor(ls.flatMap(l=>l.parts)).map(r=>asLine(r.parts,r.y))):result;
}
function paragraphBreak(a,b,width){
 if(!a)return false;
 const h=average(a.h,b.h);
 return b.y-a.y>h*1.83||Math.max(a.h,b.h)>Math.min(a.h,b.h)*1.23||
  /^[•●◆▪◦]\s|^\d+(?:\.\d+)*[.)]\s/.test(b.text)||
  (/[.!?。！？:]$/.test(a.text)&&(b.x-a.x>h*.95||a.end-a.x<width*.76));
}
function layout(parts){
 let text='';
 for(const flow of flows(rowsFor(parts))){
  const {x,end}=extent(flow);
  let prev;
  for(const line of flow){
   if(paragraphBreak(prev,line,end-x))text+='\n';
   text+=line.text+'\n';prev=line;
  }
  text+='\n';
 }
 return splitBlocks(text);
}

function pdfParts(items){
 const orientation=[0,0,0,0];
 for(const i of items){
  const [a,b]=i.transform;
  const rotate=(Math.round(Math.atan2(b,a)/(Math.PI/2))+4)%4;
  orientation[rotate]+=i.str.length;
 }
 const angle=orientation.indexOf(Math.max(...orientation));
 const c=[1,0,-1,0][angle],s=[0,1,0,-1][angle];
 return items.map(i=>{
  const [,,tx,ty,left,bottom]=i.transform;
  const x=c*left+s*bottom,y=s*left-c*bottom,h=i.height||Math.hypot(tx,ty)||10;
  return {x,y,h,end:x+Math.abs(i.width||0),s:i.str.trim(),space:/^\s/u.test(i.str),after:/\s$/u.test(i.str),rtl:i.dir==='rtl'};
 });
}
function ocrBlocks(lines){
 const rows=lines.filter(r=>r?.some(w=>w.t?.trim()));
 if(!rows.length)return [];
 if(rows.some(r=>r.some(w=>![w.x,w.y,w.h,w.w].every(Number.isFinite))))
  return splitBlocks(rows.map(r=>r.map(w=>w.t).join(' ')).join('\n'));
 const parts=[];
 for(const words of rows){
  const y=words.reduce((s,w)=>s+w.y+w.h,0)/words.length;
  for(const w of words)if(w.t?.trim())parts.push({x:w.x,y,h:w.h||.01,end:w.x+w.w,s:w.t.trim(),space:true});
 }
 return layout(parts);
}
export async function extractPage(pdf,pageNumber,ocrLines){
 if(ocrLines?.length)return ocrBlocks(ocrLines);
 const page=await pdf.getPage(pageNumber);
 const content=await page.getTextContent({disableNormalization:true});
 const items=content.items.filter(i=>i.str?.trim());
 if(!items.length)return [];
 if(items.some(i=>i.transform?.length!==6)){
  return splitBlocks(content.items.map(i=>(i.str||'')+(i.hasEOL?'\n':'')).join(''));
 }
 return layout(pdfParts(items));
}

// Geometry and the reader's plain-text extractor must agree on columns,
// dehyphenation and displaced glyphs. Keep these helpers independent of DOM.
export {rowsFor,flows,asLine,extent,paragraphBreak,appendLine,equation};
