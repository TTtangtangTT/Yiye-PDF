import {wordFinder,clauseWords} from './words.js';

// Offsets always refer to the two original strings (UTF-16, end exclusive).
// Only fold characters with a one-code-unit replacement, never the whole text
// with NFKC: ligatures and combining characters would change offsets.
const fold = s => s.replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  .replace(/[\u2010-\u2015\u2212~～]/g, '-');
const keyLabel = /(?:\b(?:key\s*words|index\s+terms)\b|关键词|关键字|索引词|主题词)/gi;
const positions = (s, re) => [...s.matchAll(re)].map(m => ({start:m.index,end:m.index+m[0].length}));
const part = (s, r) => s.slice(r.start, r.end);
const span = (a, first, last) => ({start:a[first].start,end:a[last-1].end});

function links(s) {
  const out = positions(s, /(?:https?:\/\/|www\.)[^\s<>"'，。、！？；：“”‘’（）【】\p{Script=Han}]+/giu);
  for (const r of out) {
    let url = part(s,r).replace(/[.,;:!?]+$/, '');
    // Keep balanced parentheses inside paths, e.g. a DOI or a wiki page.
    while (/[)\]}]$/.test(url)) {
      const close = url.at(-1), open = {')':'(',']':'[','}':'{'}[close];
      if (url.split(close).length <= url.split(open).length) break;
      url = url.slice(0,-1).replace(/[.,;:!?]+$/, '');
    }
    r.end = r.start + url.length;
  }
  return out;
}

function terminalDot(s, start, i) {
  const before = s.slice(Math.max(i-25,start),i+1);
  const after = s.slice(i+1,i+45), next = after.trimStart();
  if (!next || /^\s*\n\s*\n/.test(after)) return true;
  if (/\d\.$/.test(before) && /^\d/.test(after)) return false;
  if (/[A-Za-z]\.$/.test(before) && /^[A-Za-z0-9]/.test(after)) return false;
  if (/^\s*\d{1,3}\.$/.test(before) && i-start<6) return false; // 1. Introduction
  if (/\b(?:figs?|eqs?|refs?|secs?|vols?|nos?|pp?|tab|ch|dr|mr|ms|mrs|prof|cf|vs|resp|incl|approx|e\.g|i\.e|viz)\.$/i.test(before)) return false;
  if (/\b(?:et al|etc|al|[a-z](?:\.[a-z])+)\.$/i.test(before)) {
    return /^(?:The|These|This|Those|A|An|We|Our|It|In|However|Results|Here|By|For|To|Finally|Thus|Keywords)\b/.test(next);
  }
  if (/\b[A-Z]\.$/.test(before) && /^[A-Z]/.test(next)) {
    if (/^(?:The|These|This|We|Our|It|In|However|Finally|To|Keywords)\b/.test(next)) return true;
    if (/^[A-Z]\.(?:\s*$|\s+[A-Z]\.)/.test(next)) return true;
    if (/(?:^|\b(?:by|and|from|see|authors?)\s+|[,;(]\s*|[A-Z]\.\s+)[A-Z]\.$/i.test(before.trimStart())) return false;
    return !/^[A-Z][a-z]+\s+et al\./.test(next);
  }
  return true;
}

function split(s, chinese, urls) {
  const spans = [];
  let start = 0, u = 0;
  const cut = end => {
    const last = end;
    while(start < end && /\s/.test(s[start])) start++;
    while(start < end && /\s/.test(s[end-1])) end--;
    if (end > start) spans.push({start,end});
    start = last;
  };
  const labels = new Set(positions(s,keyLabel).filter(r =>
    /^[\s]*[：:—–-]/.test(s.slice(r.end,r.end+10)) ||
    !r.start || /[\n。.!?！？]/.test(s.slice(Math.max(0,r.start-3),r.start)) ||
    (/[A-Z]/.test(s[r.start]) && /^[A-Z]/.test(s.slice(r.end).trimStart()))
  ).map(r=>r.start));
  for(let i=0; i<s.length; i++) {
    if (labels.has(i)) cut(i);
    if (urls[u]?.start === i) {
      i=urls[u++].end-1;
      continue;
    }
    const c=s[i];
    if (c==='\n' && (chinese || /^\s*\n/.test(s.slice(i+1,i+10)))) {
      cut(i+1);
      continue;
    }
    if (!'。！!？?.．'.includes(c)) continue;
    if ((c==='.'||c==='．') && !terminalDot(s,start,i)) continue;
    while (i+1<s.length && /[。！？!?.．”’"')）\]】」』]/.test(s[i+1])) i++;
    cut(i+1);
  }
  cut(s.length);
  return spans;
}

export function splitEnglish(en) {
  return split(en,false,links(en));
}

// Only exact shared strings and explicit bilingual terms are eligible for
// word-level highlighting. Distinguish a measurement from its numeric parts.
function shared(s, urls) {
  const out=new Map();
  function add(key, r, weight) {
    if (!out.has(key)) out.set(key,{ranges:[],weight});
    out.get(key).ranges.push(r);
  }
  for (const u of urls) add('url:'+part(s,u),u,9);
  const clean = s.split('');
  for (const u of urls) clean.fill(' ',u.start,u.end);
  const t=fold(clean.join(''));
  for (const r of positions(t,keyLabel)) add('keywords',r,10);
  for (const r of positions(t,/^(?:\s*)(?:abstract\b|摘要)/gi)) {
    r.start+=part(t,r).search(/\S/);
    add('abstract',r,5);
  }
  for (const r of positions(t,/\b[a-z0-9]+(?:[-.][a-z0-9]+)*\b/gi)) {
    const w=part(t,r);
    if (w.length<2 || !/[a-z]/i.test(w)) continue;
    add('word:'+w.toLowerCase(),r,/[A-Z0-9]/.test(w)?4:1);
  }
  const digits = positions(t,/(?<!\w)(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][+-]?\d+)?(?!\.\d)(?=(?!\w)|(?:dB|[kmg]?Hz|[kcmnµμ]?m|ms|kg)(?![a-z]))/gi);
  const value = r=>part(t,r).replaceAll(',','');
  function quantity(key,r) {
    add('num:'+key,r,4);
    const unit=/^\s*(?:%|dB|分贝|[kmg]?Hz|[kcmnµμ]?m(?:[²³])?|ms|kg|°C)(?![a-z])/i.exec(t.slice(r.end,r.end+15));
    if (unit) add('num:'+key+unit[0].trim().toLowerCase().replace('分贝','db'),{start:r.start,end:r.end+unit[0].length},5);
  }
  for (let i=0;i<digits.length;i++) {
    const r=digits[i], prev=digits[i-1];
    quantity(value(r),r);
    const sign=t[r.start-1];
    if ((sign==='-'||sign==='+') && !/\d/.test(t[r.start-2]||''))
      quantity(sign+value(r),{start:r.start-1,end:r.end});
    if (prev && /^\s*(?:(?:dB|分贝)\s*)?(?:-|to|至|到)\s*$/i.test(t.slice(prev.end,r.start)))
      quantity(value(prev)+'-'+value(r),{start:prev.start,end:r.end});
  }
  return out;
}

const extra = [
  ['hyperspectral','高光谱','HSI'],['multispectral','多光谱','MSI'],
  ['hyperspectral image','高光谱图像','HSI'],['multispectral image','多光谱图像','MSI'],
  ['hyperspectral image','高光谱影像','HSI'],['multispectral image','多光谱影像','MSI'],
  ['signal-to-noise ratio','信噪比','SNR'],['peak signal-to-noise ratio','峰值信噪比','PSNR']
];
const escape = s=>s.replace(/[.*+?^$()|{}[\]\\]/g, '\\$&');
function expression(term) {
  const base=fold(term).trim().split(/[\s-]+/).map(escape).join('[\\s-]+');
  // The glossary normally supplies singular forms, except river floodplains.
  const plural=/floodplains$/i.test(base) ? base+'?'
    : /[^aeiou]y$/i.test(base) ? base.slice(0,-1)+'(?:y|ies)'
    : /(?:hypothesis|analysis)$/i.test(base) ? base.slice(0,-2)+'(?:is|es)'
    : /(?:matrix|index)$/i.test(base) ? base.slice(0,-2)+'(?:ix|ex|ices|ixes|exes)'
    : /[a-z]$/i.test(base) ? base+'(?:es|s)?' : base;
  return new RegExp('(?<![a-z0-9_])'+plural+'(?![a-z0-9_])','gi');
}

function anchors(en,zh,enLinks,zhLinks,terms) {
  const a=shared(en,enLinks), b=shared(zh,zhLinks);
  const pairs=[];
  for (const [key,{ranges,weight}] of a) {
    if (b.has(key)) pairs.push({a:ranges,b:b.get(key).ranges,weight,priority:0});
  }
  const src=fold(en), dst=fold(zh);
  function add(e,z,abbr,priority) {
    if(!e?.trim() || !z?.trim()) return;
    const targets=positions(dst,new RegExp(escape(fold(z.trim())),'gi'));
    if(!targets.length) return;
    let sources=positions(src,expression(e));
    if (!sources.length && abbr) sources=positions(src,expression(abbr));
    if (sources.length) pairs.push({a:sources,b:targets,weight:3,priority});
  }
  for (const {en:e,zh:z,custom} of terms) add(e,z,null,custom?3:2);
  for (const [e,z,abbr] of extra) add(e,z,abbr,1);
  return pairs.sort((a,b)=>b.priority-a.priority);
}

function containing(sentences, offset) {
  let lo=0, hi=sentences.length;
  while(lo<hi) {
    const mid=(lo+hi)>>>1;
    if (sentences[mid].end<=offset) lo=mid+1;
    else hi=mid;
  }
  return Math.min(lo,sentences.length-1);
}
function lengths(s, sentences) {
  const cumulative=[0];
  for(const r of sentences){
    let length=0;
    for (const c of part(s,r))
      length+=/[a-zA-Z]/.test(c) ? .34 : /[\s\p{P}]/u.test(c) ? .10 : 1;
    cumulative.push(cumulative.at(-1)+length);
  }
  return cumulative;
}

// Monotone sentence alignment with an explicit cost for separating anchors.
// Lengths break ties among possible joins; they never create new boundaries.
function groupSentences(en,zh,A,B,pairs) {
  const m=A.length,n=B.length;
  const group=(i,j,k,l)=>({a:span(A,i,k),b:span(B,j,l),kind:k-i===1&&l-j===1?'sentence':'group'});
  if (m===1||n===1) return [group(0,0,m,n)];
  const hints=A.map(()=>new Map());
  for(const p of pairs) {
    if (p.a.length!==1||p.b.length!==1) continue;
    const i=containing(A,p.a[0].start), j=containing(B,p.b[0].start);
    hints[i].set(j,Math.max(hints[i].get(j)||0,p.weight));
  }
  if (m===n && hints.every((h,i)=>!h.size||(h.size===1&&h.has(i))))
    return A.map((_,i)=>group(i,i,i+1,i+1));
  // Bound memory for pathological text, such as a PDF table of tiny cells.
  if (m*n>450000 || Math.max(m,n)>8*Math.min(m,n)) return [group(0,0,m,n)];
  const a=lengths(en,A),b=lengths(zh,B),scale=b[n]/a[m];
  const costs=new Float64Array((m+1)*(n+1)).fill(Infinity),prev=new Uint8Array(costs.length);
  costs[0]=0;
  const moves=[[1,1],[2,2]];
  const max=Math.max(4,Math.ceil(Math.max(m/n,n/m)));
  for(let i=2;i<=max;i++) moves.push([1,i],[i,1]);
  for(let i=1;i<=m;i++) for(let j=1;j<=n;j++){
    const dest=i*(n+1)+j;
    for(const [x,y] of moves){
      if(x>i||y>j) continue;
      let cost=costs[dest-x*(n+1)-y]+(x+y-2)*1.05;
      if(cost>=costs[dest]) continue;
      const ratio=((a[i]-a[i-x])*scale+4)/(b[j]-b[j-y]+4);
      cost+=2.3*Math.abs(Math.log(ratio))**1.7;
      for(let k=i-x;k<i;k++) for(const [target,weight] of hints[k])
        if(target<j-y||target>=j) cost+=weight;
      if(cost<costs[dest]) {costs[dest]=cost;prev[dest]=(x<<4)|y;}
    }
  }
  const groups=[];
  for(let i=m,j=n;i&&j;){
    const move=prev[i*(n+1)+j],x=move>>4,y=move&15;
    if(!move) return [group(0,0,m,n)];
    groups.push(group(i-x,j-y,i,j));
    i-=x;j-=y;
  }
  return groups.reverse();
}

const edge=/[\s。．，、！？：；,.!?;:”“’‘"'()（）【】\[\]《》「」『』…—–]/u;

const inside=box=>r=>r.start>=box.start&&r.end<=box.end;
const blank=s=>[...s].every(c=>edge.test(c));
const covers=(s,r,start,end)=>blank(s.slice(r.start,start))&&blank(s.slice(end,r.end));
const paired={'(':')','（':'）','[':']','【':'】','{':'}','《':'》','「':'」','『':'』','“':'”','‘':'’','"':'"'};

// Keep offsets in the original strings, including brackets, citations and URL
// parameters. Trim only outer punctuation so the result can be marked in PDF.
function clauses(s,box,sentences,urls) {
  const out=[];
  for(let k=containing(sentences,box.start);k<sentences.length&&sentences[k].start<box.end;k++){
    let {start,end}=sentences[k];
    const stack=[];
    const emit=limit=>{
      while(start<limit&&/\s/.test(s[start]))start++;
      while(start<limit&&/[\s。．.!?！？]/.test(s[limit-1]))limit--;
      if(start<limit)out.push({start,end:limit});
    };
    let u=containing(urls,start);
    for(let i=start;i<end;i++){
      if(urls[u]?.start===i){i=urls[u++].end-1;continue}
      const c=s[i];
      if(stack.at(-1)===c){stack.pop();continue}
      if(paired[c]){stack.push(paired[c]);continue}
      if(stack.length||(c!==','&&c!=='，'))continue;
      if(c===','&&/\d/.test(s[i-1])&&/\d/.test(s[i+1]))continue;
      if(/\b(?:e\.g|i\.e)\.$/i.test(s.slice(Math.max(start,i-5),i)))continue;
      emit(i);start=i+1;
    }
    emit(end);
  }
  return out;
}

// Chinese often inserts a comma where English only has a conjunction,
// relative pronoun, or a trailing time/place phrase. A bilingual cue can
// move the latter to the beginning of the Chinese sentence.
const cues=[
  [/^when\b/i,/^当|时$/],
  [/^after\b/i,/后$/],
  [/^(?:until|before)\b/i,/^直到|前$/],
  [/^(?:because|since)\b/i,/^(?:由于|因为)/],
  [/^if\b/i,/^(?:如果|若)/],
  [/^at\b/i,/^在.+(?:时刻|时|下|处)$/],
  [/^in\b/i,/^在.+(?:里|中|内|上)$/],
  [/^to\b/i,/^(?:以便|以此|用于|为了)/],
  [/^by\b/i,/^(?:通过|借助)/],
  [/^(?:must|should)\b/i,/^(?:就)?(?:必须|应当|应)/],
  [/^(?:can|may|might|could|would|cannot)\b/i,/^(?:就会|会|能够|可能|可以|尚无法|不能|无法)/],
  [/^and\b/i,/^(?:并且|并|且|还|以及|同时|也)/],
  [/^(?:while|but|whereas)\b/i,/^(?:而|但|却|然而)/],
  [/^how\b/i,/^(?:如何|怎样)/]
];
function withConnectives(en,zh,A,B,hints) {
  if(A.length>=B.length)return A;
  // A translated transition can stand alone even though it occurs inside
  // the English predicate ("We then ...", "The map therefore needs ...").
  if(A.length===1&&B.length<=3){
    const {start,end}=A[0];
    for(const {a:[a],b:[b]} of hints){
      if(!B.some(r=>r.start===b.start&&r.end===b.end)||
         !/^(?:then|however|therefore|thus|hence|finally|subsequently|meanwhile)$/i.test(part(en,a)))continue;
      const left=en.slice(start,a.start).trimEnd(),right=en.slice(a.end,end).trimStart();
      const pieces=[];
      if(left&&!/^(?:we|it|they|this)$/i.test(left))pieces.push({start,end:start+left.length});
      pieces.push({start:a.start,end:a.end});
      if(right)pieces.push({start:end-right.length,end});
      if(pieces.length===B.length)return pieces;
    }
  }
  const labels=B.map(r=>part(zh,r));
  const cuts=[],stack=[];
  for(const r of A){
    stack.length=0;
    for(let i=r.start;i<r.end;i++){
      const c=en[i];
      if(stack.at(-1)===c){stack.pop();continue}
      if(paired[c]){stack.push(paired[c]);continue}
      if(stack.length||!/\s/.test(c)||i-r.start<3||/\s/.test(en[i+1]))continue;
      const start=i+1,tail=en.slice(start,Math.min(start+38,r.end));
      const cue=cues.find(([re])=>re.test(tail))?.[1];
      const j=cue?labels.findIndex(s=>cue.test(s)):-1;
      const target=j>=0&&labels.findLastIndex(s=>cue.test(s))===j?B[j]:null;
      const strong=/^(?:whereas|while|although|because|but|which|where|when|until|so that|and then|that [a-z]+s|by [a-z]+ing|how)\b/i.test(tail);
      const weak=/^(?:and|or)\b/i.test(tail)&&/^\S+\s+\S+\s+\S+/.test(tail)||
        /^(?:can|could|may|would)\b/i.test(tail)&&/\bhow\b/i.test(en.slice(Math.max(r.start,i-80),i));
      if(target||strong||weak)cuts.push({start,target,rank:target?3:strong?2:1});
    }
  }
  const needed=B.length-A.length;
  // Do not guess between equally plausible boundaries, e.g. a noun list.
  const selected=cuts.sort((a,b)=>b.rank-a.rank);
  if(selected.length<needed||selected[needed]?.rank===selected[needed-1].rank)return A;
  const extra=selected.slice(0,needed).sort((a,b)=>a.start-b.start);
  const out=[];
  for(const r of A){
    let start=r.start;
    for(const cut of extra){
      if(cut.start<=start||cut.start>=r.end)continue;
      let end=cut.start;
      while(end>start&&/\s/.test(en[end-1]))end--;
      if(cut.target)hints.push({a:[{start:cut.start,end:cut.start+1}],b:[cut.target],weight:4});
      out.push({start,end});start=cut.start;
    }
    out.push({start,end:r.end});
  }
  return out;
}

function pairClauses(en,zh,A,B,hints) {
  // With differing punctuation, permit one-to-many joins. Never infer offsets
  // within a word by taking a fraction of the source length.
  if(A.length!==B.length)return groupSentences(en,zh,A,B,hints);
  const scores=A.map(()=>new Float64Array(B.length));
  for(const {a:[a],b:[b],weight} of hints){
    const i=containing(A,a.start),j=containing(B,b.start);
    if(!inside(A[i])(a)||!inside(B[j])(b))continue;
    scores[i][j]+=weight+(a.start===A[i].start&&a.end===A[i].end&&b.start===B[j].start&&b.end===B[j].end?8:0);
  }
  // Lock only mutually strongest matches. A moved "however" should not
  // displace the place name before it or shift all remaining clauses by one.
  function best(row){
    const max=Math.max(...row);
    return max>=3&&row.indexOf(max)===row.lastIndexOf(max)?row.indexOf(max):-1;
  }
  const order=B.map(()=>-1),remaining=[];
  scores.forEach((row,i)=>{
    const j=best(row);
    if(j>=0&&best(scores.map(r=>r[j]))===i)order[j]=i;
    else remaining.push(i);
  });
  let next=0;
  return B.map((b,j)=>({a:A[order[j]<0?remaining[next++]:order[j]],b}));
}

function clausePlan(en,zh,group,A,B,enLinks,zhLinks,pairs,findWord) {
  const b=clauses(zh,group.b,B,zhLinks);
  if(b.length<2||b.length>64)return [];
  const hints=[];
  for(const p of pairs){
    const x=p.a.filter(inside(group.a)),y=p.b.filter(inside(group.b));
    if(x.length===1&&y.length===1)hints.push({a:x,b:y,weight:p.priority===3?8:p.weight});
  }
  if(group.b.end-group.b.start<=3000&&group.a.end-group.a.start<=6000)
    hints.push(...clauseWords(zh,group.a,group.b,findWord));
  const a=withConnectives(en,zh,clauses(en,group.a,A,enLinks),b,hints);
  if(a.length<2||a.length>64)return [];
  return pairClauses(en,zh,a,b,hints);
}

function selectionPart(plan,start,end) {
  const targets=plan.map(p=>p.b);
  const first=containing(targets,start),last=containing(targets,end-1);
  if(first===last)return plan[first];
  const chosen=plan.slice(first,last+1);
  const a={start:Math.min(...chosen.map(p=>p.a.start)),end:Math.max(...chosen.map(p=>p.a.end))};
  // A single PDF range must not swallow an unrelated, reordered clause.
  if(plan.some((p,i)=>(i<first||i>last)&&inside(a)(p.a)))return null;
  return {a,b:{start:chosen[0].b.start,end:chosen.at(-1).b.end},multiple:true};
}

export function createAlignment(en,zh,terms=[],dictionary=null) {
  if (!en?.trim()||!zh?.trim()) return ()=>null;
  const enLinks=links(en),zhLinks=links(zh);
  const A=split(en,false,enLinks),B=split(zh,true,zhLinks);
  if(!A.length||!B.length)return ()=>null;
  const pairs=anchors(en,zh,enLinks,zhLinks,terms);
  const groups=groupSentences(en,zh,A,B,pairs);
  const targetRanges=groups.map(g=>g.b);
  const findWord=wordFinder(en,zh,terms,dictionary);

  function exact(start,end,scope){
    for(const pair of pairs) {
      if(!pair.b.some(r=>r.start===start&&r.end===end))continue;
      const a=pair.a.filter(inside(scope.a)),b=pair.b.filter(inside(scope.b));
      if(a.length&&a.length===b.length){
        const i=b.findIndex(r=>r.start===start&&r.end===end);
        if(i>=0)return {...a[i],kind:'term'};
      }
    }
    const label=zh.slice(start,end);
    if(/^[a-z0-9]+$/i.test(label)){
      const hits=[...part(en,scope.a).matchAll(new RegExp('\\b'+label+'\\b','gi'))];
      if(hits.length===1){
        const at=scope.a.start+hits[0].index;
        return {start:at,end:at+label.length,kind:'term'};
      }
    }
    return null;
  }

  return (start,end)=>{
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end||end>zh.length)return null;
    while(start<end&&edge.test(zh[start]))start++;
    while(start<end&&edge.test(zh[end-1])&&!zhLinks.some(r=>r.end===end))end--;
    if(start>=end)return null;
    const first=containing(targetRanges,start),last=containing(targetRanges,end-1);
    const group=groups[first];
    if(first!==last)return {start:group.a.start,end:groups[last].a.end,kind:'group'};
    const complete=covers(zh,group.b,start,end)&&
      (end-start>=9||/[.。！？!?，,]/.test(zh.slice(start,group.b.end)));
    if(complete)return exact(start,end,group)||{...group.a,kind:group.kind};
    group.plan??=clausePlan(en,zh,group,A,B,enLinks,zhLinks,pairs,findWord);
    const local=group.plan.length>1?selectionPart(group.plan,start,end):null;
    const clause=local&&{...local.a,kind:'clause'};
    if(local?.multiple)return clause;
    const token=(local&&exact(start,end,local))||exact(start,end,group);
    if(token)return token;
    const wholePart=local&&covers(zh,local.b,start,end);
    if(wholePart&&end-start>4)return clause;
    const hit=local&&findWord(start,end,local.a,local.b);
    if(hit)return hit;
    if(wholePart)return clause;
    const word=findWord(start,end,group.a,group.b);
    if(word)return word;
    // Allow a small miss at the edge of a long drag, but give the optional
    // offline dictionary a chance to resolve short selections first.
    if(local&&end-start>=(dictionary?8:13)&&end-start>=(local.b.end-local.b.start)*.8)return clause;
    return {...group.a,kind:'unresolved'};
  };
}
