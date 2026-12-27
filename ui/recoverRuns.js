// Migrate saved text to a new set of PDF slots. Never infer a translation
// boundary from relative lengths: different languages reorder and omit words.
const paragraphs=s=>s.trim().split(/\r?\n(?:[^\S\n]*\n)+/u).map(p=>p.trim());
const key=s=>s.normalize('NFKC').replace(/\u00ad\s*|[\u200b\ufeff]/g,'')
 .replace(/[‐‑]/g,'-').replace(/(\p{L})-\s+(?=\p{Ll})/gu,'$1')
 .replace(/\s+/gu,' ').replace(/ +([,.;:!?%)\]])/g,'$1').trim();
const numbers=s=>(s.normalize('NFKC').replace(/−/g,'-').replace(/\s+%/g,'%')
 .match(/[+-]?\d+(?:[.,]\d+)*%?/g)||[]).join('|');
const notation=/\\(?:[a-zA-Z]|[()[\]{}$])|\$[^$]+\$|[\p{Sm}α-ωΑ-Ω¹²³⁰-⁹₀-₉\u{1d400}-\u{1d7ff}]|[_^][\w{(]/u;
const expression=/(?:\d|(?<![A-Za-z])[A-Za-z])\s*[*\/]\s*(?:\d|[A-Za-z](?![A-Za-z]))|\b(?:sin|cos|tanh|asinh|log|exp|ker|col|min|max)\s*\(/u;
const math=s=>notation.test(s)||expression.test(s);
const locked=b=>!b?.text||b.keep||b.formula;

function unique(strings){
 const map=new Map();
 strings.forEach((s,i)=>map.set(s,map.has(s)?-1:i));
 return map;
}

// A translated paragraph may have acquired an extra blank line (or two
// paragraphs may have merged). Only align gaps with equal counts between
// unambiguous, unchanged anchors. Reject contradictory anchor order.
function align(source,target){
 const a=unique(source.map(key)),b=unique(target.map(key)),pairs=[];
 let left=0,right=0;
 function gap(i,j){
  if(i-left===j-right)for(let k=0;k<i-left;k++)pairs[left+k]=target[right+k];
  left=i+1;right=j+1;
 }
 for(const [s,i] of a){
  const j=b.get(s);
  if(i<0||!(j>=0)||!s||s.length===1&&!/\d/.test(s))continue;
  if(j<right)return [];
  gap(i,j);
 }
 gap(source.length,target.length);
 return pairs;
}

// Locate the literal, unchanged protected object. Spaces in PDF formulae can
// be synthetic; all other characters (including exponents) must match.
function compact(text){
 const offsets=[];
 for(let i=0;i<text.length;i++)if(!/\s/.test(text[i]))offsets.push(i);
 return {text,offsets,plain:text.replace(/\s/g,'')};
}
function locate({text,offsets,plain},token){
 const needle=token.replace(/\s/g,'');
 if(!/[\p{L}\p{N}]/u.test(needle))return null;
 const index=plain.indexOf(needle);
 if(index<0||plain.indexOf(needle,index+1)>=0)return null;
 const start=offsets[index],end=offsets[index+needle.length-1]+1;
 const before=text.slice(0,start),after=text.slice(end);
 if(/^[a-z\d]/i.test(needle)&&/[a-z\d]$/i.test(before)||
    /[a-z\d]$/i.test(needle)&&/^[a-z\d]/i.test(after)||
    /^\d/.test(needle)&&/\d[.,]$/.test(before)||
    /\d$/.test(needle)&&/^[.,]\d/.test(after))return null;
 return {start,end};
}

function anchoredParts(group,source,target){
 const result=[];
 const leftText=compact(source),rightText=compact(target);
 let from=0,to=0,pending=null;
 function take(a,b){
  const left=source.slice(from,a).trim(),right=target.slice(to,b).trim();
  if(!pending)return !left&&!right;
  if(key(left)!==key(pending.text)||!/\p{L}/u.test(right))return false;
  result.push([pending.index,right]);
  pending=null;return true;
 }
 for(const piece of group){
  if(!piece.fixed){
   if(pending)return []; // Two adjacent prose slots have no verifiable cut.
   pending=piece;continue;
  }
  const a=locate(leftText,piece.text),b=locate(rightText,piece.text);
  if(!a||!b||a.start<from||b.start<to||!take(a.start,b.start))return [];
  from=a.end;to=b.end;
 }
 return take(source.length,target.length)?result:[];
}

export function recoverRuns(row,blocks,canPlace){
 const result=Array(blocks.length).fill(null);
 if(!row||row.ocr||typeof row.text!=='string'||!row.text.trim()||
    typeof row.translation!=='string'||!row.translation.trim())return result;
 const runs=Array.isArray(row.runs)?row.runs:null;
 function accept(i,t){
  const b=blocks[i];
  if(locked(b)||typeof t!=='string'||!t.trim()||math(t)||math(b.text))return;
  if(key(b.text)===key(t)||numbers(b.text)!==numbers(t))return;
  if(canPlace&&!canPlace(b,t.trim()))return;
  result[i]=t.trim();
 }
 // The same run map can be reused only if both stored strings round-trip.
 const join=values=>blocks.map((b,i)=>(i?(b.inline?' ':'\n\n'):'')+(values?.[i]||b.text)).join('');
 if(runs?.length===blocks.length&&join()===row.text&&join(runs)===row.translation){
  runs.forEach((t,i)=>accept(i,t));
  return result;
 }
 const source=paragraphs(row.text),target=paragraphs(row.translation);
 const explicit=runs?.length===source.length&&runs.every(t=>t==null||typeof t==='string')&&
   source.map((s,i)=>runs[i]||s).join('\n\n')===row.translation;
 const mapped=explicit?runs:align(source,target);
 const old=unique(source.map(key)),groups=[];
 for(const [index,b] of blocks.entries()){
  if(!b?.text)continue;
  if(!b.inline||!groups.length)groups.push([]);
  const current=groups.at(-1),prev=current.at(-1);
  if(locked(b)&&prev?.fixed)prev.text+=' '+b.text;
  else current.push({index,text:b.text,fixed:locked(b)});
 }
 const fresh=unique(groups.map(g=>key(g.map(p=>p.text).join(' '))));
 for(const [s,i] of fresh){
  const j=old.get(s);
  if(i<0||!(j>=0)||!mapped[j])continue;
  const group=groups[i];
  if(group.length===1){accept(group[0].index,mapped[j]);continue}
  // Limit repeated scans on pathological pages with hundreds of inline items.
  if(group.length>65)continue;
  const pieces=anchoredParts(group,source[j],mapped[j]);
  for(const [index,t] of pieces)accept(index,t);
  // A reordered clause can move content from one side of a number to the
  // other. Never combine half of a cached sentence with a fresh translation.
  if(pieces.some(([index])=>!result[index]))for(const [index] of pieces)result[index]=null;
 }
 return result;
}
