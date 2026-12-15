import {wordFinder} from './words.js';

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
export function createAlignment(en,zh,terms=[],dictionary=null) {
  if (!en?.trim()||!zh?.trim()) return ()=>null;
  const enLinks=links(en),zhLinks=links(zh);
  const A=split(en,false,enLinks),B=split(zh,true,zhLinks);
  const pairs=anchors(en,zh,enLinks,zhLinks,terms);
  const groups=groupSentences(en,zh,A,B,pairs);
  const targetRanges=groups.map(g=>g.b);
  const findWord=wordFinder(en,zh,terms,dictionary);
  return (start,end)=>{
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end||end>zh.length) return null;
    while(start<end&&edge.test(zh[start])) start++;
    while(start<end&&edge.test(zh[end-1])&&!zhLinks.some(r=>r.end===end)) end--;
    if(start>=end) return null;
    const first=containing(targetRanges,start),last=containing(targetRanges,end-1);
    const group=groups[first];
    if(first!==last) return {start:group.a.start,end:groups[last].a.end,kind:'group'};
    for(const pair of pairs) {
      if(!pair.b.some(r=>r.start===start&&r.end===end)) continue;
      if(pair.a.length===1&&pair.b.length===1) return {...pair.a[0],kind:'term'};
      // Resolve repetitions only when the enclosing sentence(s) disambiguate.
      const inside=span=>r=>r.start>=span.start&&r.end<=span.end;
      const a=pair.a.filter(inside(group.a)),b=pair.b.filter(inside(group.b));
      if(a.length===1&&b.length===1) return {...a[0],kind:'term'};
      if(a.length&&a.length===b.length) {
        const i=b.findIndex(r=>r.start===start&&r.end===end);
        if(i>=0)return {...a[i],kind:'term'};
      }
    }
    // A name can occur inside an English hyphenated modifier, for example
    // "Koopman" within "Koopman-inspired", but stand alone in the translation.
    const label=zh.slice(start,end);
    if(/^[a-z0-9]+$/i.test(label)){
      const src=en.slice(group.a.start,group.a.end);
      const hits=[...src.matchAll(new RegExp('\\b'+label+'\\b','gi'))];
      if(hits.length===1){
        const at=group.a.start+hits[0].index;
        return {start:at,end:at+label.length,kind:'term'};
      }
    }
    // Only complete sentences are safe to expand to the entire source span.
    // Partial phrases without lexical evidence require a finer alignment.
    const blank=s=>[...s].every(c=>edge.test(c));
    if(blank(zh.slice(group.b.start,start))&&blank(zh.slice(end,group.b.end))&&
       (end-start>=9||/[.。！？!?]/.test(zh.slice(end,group.b.end))))
      return {...group.a,kind:group.kind};
    return findWord(start,end,group.a,group.b)||{...group.a,kind:'unresolved'};
  };
}
