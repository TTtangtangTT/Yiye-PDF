// Match PDF.js text spans to actual drawing operators before changing any
// content stream. A PDF string is font-encoded, so never rewrite it as UTF-8.
import {OPS} from './pdf/pdf.js';

const compact=s=>s.normalize('NFKC').replace(/[\s\u00ad\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu,'');
const unit=[1,0,0,1,0,0];
function multiply([a,b,c,d,x,y],[A,B,C,D,X,Y]){
 return [a*A+c*B,b*A+d*B,a*C+c*D,b*C+d*D,a*X+c*Y+x,b*X+d*Y+y];
}
const fontOf=(page,name)=>page.commonObjs.has(name)?page.commonObjs.get(name):null;
export async function inspectInk(page,view,items){
 const rectangles=[],rules=[],obstacles=[],ops=[],spans=[],fonts=new Map();
 let chars='',seen='',depth=0,state={matrix:unit,text:unit,scale:1,rise:0,colour:'#202124',size:0,word:0,char:0,mode:0},stack=[];
 for(const item of items){
  const from=chars.length;chars+=compact(item.str);
  spans.push({from,to:chars.length});
 }
 function bounds(box,image=false){
  if(!box||box.length!==4)return;
  const [a,b,c,d,e,f]=multiply(view.transform,state.matrix);
  const [x,y,r,t]=box,xx=[a*x,a*r],yy=[c*y,c*t],bb=[b*x,b*r],dd=[d*y,d*t];
  const left=Math.min(...xx)+Math.min(...yy)+e,top=Math.min(...bb)+Math.min(...dd)+f;
  const w=Math.abs(a*(r-x))+Math.abs(c*(t-y)),h=Math.abs(b*(r-x))+Math.abs(d*(t-y));
  // Fractions, radicals and overbars may have a path only a fraction of
  // a point high. Never move the glyphs away from their accompanying ink.
  if((w>.15||h>.15)&&w*h<view.width*view.height*.82&&obstacles.length<6000)
   obstacles.push({left,top,right:left+w,bottom:top+h});
  if(!image&&w>view.width*.22&&h<2&&rules.length<1000)rules.push({left,right:left+w,y:top+h/2});
  if(w>3&&h>3&&w*h<view.width*view.height*.82&&rectangles.length<4000)
   rectangles.push({left,top,right:left+w,bottom:top+h,image});
 }
 const list=await page.getOperatorList();
 for(let i=0;i<list.fnArray.length;i++){
  const fn=list.fnArray[i],p=list.argsArray[i];
  switch(fn){
   case OPS.save:stack.push({...state});break;
   case OPS.restore:state=stack.pop()||state;break;
   case OPS.transform:state.matrix=multiply(state.matrix,p);break;
   case OPS.beginText:state.text=unit;break;
   case OPS.setTextMatrix:state.text=p.length===1?p[0]:p;break;
   case OPS.setHScale:state.scale=p[0]/100;break;
   case OPS.setTextRise:state.rise=p[0];break;
   case OPS.clip:case OPS.eoClip:state.clipped=true;break;
   case OPS.paintFormXObjectBegin:
    depth++;stack.push({...state});if(p[0])state.matrix=multiply(state.matrix,p[0]);break;
   case OPS.paintFormXObjectEnd:depth--;state=stack.pop()||state;break;
   case OPS.paintImageXObject:case OPS.paintInlineImageXObject:case OPS.paintImageMaskXObject:bounds([0,0,1,1],true);break;
   case OPS.constructPath:bounds(p[2]);break;
   case OPS.setFillRGBColor:if(/^#[a-f0-9]{6}$/i.test(p[0]))state.colour=p[0];break;
   case OPS.setFont:{
    const face=fontOf(page,p[0]);
    state.size=p[1];state.font=face;fonts.set(p[0],face?.name||'');break;
   }
   case OPS.setCharSpacing:state.char=p[0];break;
   case OPS.setWordSpacing:state.word=p[0];break;
   case OPS.setTextRenderingMode:state.mode=p[0];break;
   case OPS.showText:case OPS.showSpacedText:{
    const {font,size,mode}=state,from=seen.length,glyphs=[];
    let advance=0;
    for(const g of p[0]){
     if(typeof g==='number'){advance-=g;continue}
     if(!g)continue;
     const start=seen.length,x=advance;
     seen+=compact(g.unicode||'');
     advance+=g.width*(font?.fontMatrix?.[0]??.001)*1000+
       (state.char+(g.isSpace?state.word:0))*1000/size;
     glyphs.push({from:start,to:seen.length,x,end:advance,code:g.originalCharCode});
    }
    // Text inside a reusable Form XObject is never edited in place.
    if(depth===0){
     const [a,b,c,d]=multiply(multiply(view.transform,state.matrix),state.text);
     const safe=size>0&&!!font&&!font.vertical&&!font.isType3Font&&mode<=2&&Number.isFinite(advance);
     const canShift=safe&&!state.clipped&&a>0&&d<0&&state.scale>0&&Math.abs(b)+Math.abs(c)<1e-6;
     ops.push({from,to:seen.length,advance,glyphs,colour:state.colour,safe,
      shift:canShift?{xUnit:a*size*state.scale/1000,yUnit:d,rise:state.rise}:null});
    }
    break;
   }
  }
 }
 const match=seen===chars;
 let j=0;
 for(const s of spans){
  while(j<ops.length&&ops[j].to<=s.from)j++;
  if(match&&ops[j]?.from<s.to){s.colour=ops[j].colour;s.op=j}
 }
 return {rectangles,rules,obstacles,fixed:obstacles.length>=6000,fonts,spans,ops:match?ops:[]};
}

// Return complete text-show operations only. If part of an operand also
// draws unrelated text, or a Form owns it, the formula stays anchored.
export function movableOps(ink,ids){
 const covered=new Map();
 for(const id of ids){
  const span=ink.spans[id];
  if(!span||span.op==null||span.to<=span.from)return null;
  let cursor=span.from;
  for(let j=span.op;cursor<span.to;j++){
   const op=ink.ops[j];
   if(!op?.shift||op.from>cursor)return null;
   if(op.to<=cursor)continue;
   const end=Math.min(span.to,op.to);
   covered.set(j,(covered.get(j)||0)+end-cursor);
   cursor=end;
  }
 }
 for(const [i,n] of covered)if(n!==ink.ops[i].to-ink.ops[i].from)return null;
 // A missing operation inside an expression can be its raised radical
 // sign or another detached glyph. Never move just the operands.
 const indices=[...covered.keys()].sort((a,b)=>a-b);
 if(!indices.length||indices.at(-1)-indices[0]+1!==indices.length)return null;
 return indices;
}

// Convert cuts in a mixed text string to exact glyph edges. Whitespace and
// TJ kerning are advances, not a guessed fraction of the character count.
export function splitSpan(ink,id,str,parts){
 const s=ink.spans[id],op=ink.ops[s.op];
 if(!op?.safe||op.from>s.from||op.to<s.to)return null;
 const first=op.glyphs.find(g=>g.from===s.from&&g.to>g.from);
 const last=op.glyphs.find(g=>g.to===s.to&&g.to>g.from);
 if(!first||!last||last.end<=first.x)return null;
 const width=last.end-first.x;
 const chunks=[];
 for(const p of parts){
  const from=s.from+compact(str.slice(0,p.start)).length;
  const to=from+compact(str.slice(p.start,p.end)).length;
  const a=op.glyphs.find(g=>g.from===from&&g.to>g.from);
  const b=op.glyphs.find(g=>g.to===to&&g.to>g.from);
  if(!a||!b||b.end<=a.x||a.x<first.x||b.end>last.end)return null;
  chunks.push({...p,left:(a.x-first.x)/width,right:(b.end-first.x)/width,span:{...s,from,to}});
 }
 return chunks;
}

// Return byte ranges for complete Tj/TJ operands. Skip strings, comments,
// nested arrays, names, dictionaries and hex strings. Inline image data may
// contain operator bytes; prefer the visual overlay fallback for such pages.
function operands(bytes){
 const s=new TextDecoder('latin1').decode(bytes);
 const found=[];let i=0,depth=0,start=-1;
 const delimiter=/[\x00\t\n\f\r ()<>[\]{}/%]/;
 while(i<s.length){
  const c=s[i++];
  if(/[\x00\t\n\f\r ]/.test(c))continue;
  if(c==='%'){while(i<s.length&&!/[\r\n]/.test(s[i]))i++;continue}
  if(c==='('){
   if(!depth)start=i-1;
   let n=1;
   while(i<s.length&&n){
    const k=s[i++];if(k==='\\')i++;else if(k==='(')n++;else if(k===')')n--;
   }
   if(n)return null;
   continue;
  }
  if(c==='<'&&s[i]!=='<'){
   if(!depth)start=i-1;
   const end=s.indexOf('>',i);if(end<0)return null;i=end+1;continue;
  }
  if(c==='['||c==='<'){
   if(!depth)start=i-1;
   if(c==='<')i++;depth++;continue;
  }
  if(c===']'||c==='>'){
   if(c==='>')i++;if(--depth<0)return null;continue;
  }
  const at=i-1;
  while(i<s.length&&!delimiter.test(s[i]))i++;
  if(depth)continue;
  const op=s.slice(at,i);
  if(op==='BI'||op==="'"||op==='"')return null;
  if(op==='Tj'||op==='TJ'){
   if(start<0)return null;
   found.push({start,end:i});
  }
  start=-1;
 }
 return depth?null:found;
}

// Collect the actual font-encoded bytes, respecting PDF literal-string
// escapes. Reject unfamiliar codes rather than re-encoding protected maths.
function encodedString(data){
 const bytes=[];
 for(let i=0;i<data.length;i++){
  if(data[i]===37){while(i<data.length&&data[i]!==10&&data[i]!==13)i++;continue}
  if(data[i]===60){
   let hex='';
   while(++i<data.length&&data[i]!==62){
    const c=String.fromCharCode(data[i]);
    if(/\s/.test(c))continue;
    if(!/[\da-f]/i.test(c))return null;
    hex+=c;
   }
   if(i===data.length)return null;
   if(hex.length%2)hex+='0';
   for(let j=0;j<hex.length;j+=2)bytes.push(parseInt(hex.slice(j,j+2),16));
  }else if(data[i]===40){
   let depth=1;
   while(++i<data.length){
    let c=data[i];
    if(c===92){
     c=data[++i];
     if(c===10)continue;
     if(c===13){if(data[i+1]===10)i++;continue}
     if(c>=48&&c<=55){
      let n=c-48;
      for(let k=0;k<2&&data[i+1]>=48&&data[i+1]<=55;k++)n=n*8+data[++i]-48;
      c=n&255;
     }else c=({110:10,114:13,116:9,98:8,102:12})[c]??c;
    }else if(c===40)depth++;
    else if(c===41&&--depth===0)break;
    else if(c===13){if(data[i+1]===10)i++;c=10}
    bytes.push(c);
   }
   if(depth)return null;
  }
 }
 return bytes;
}
function partialOperand(bytes,op,selected){
 const raw=encodedString(bytes),step=raw?.length/op.glyphs.length;
 if(!Number.isInteger(step)||step<1||step>4)return null;
 let at=0,x=0,hex='',j=0;
 const output=[];
 const flush=()=>{if(hex){output.push('<'+hex+'>');hex=''}};
 const move=to=>{
  if(Math.abs(x-to)>.0000001){flush();output.push((x-to).toFixed(6))}
 };
 for(const glyph of op.glyphs){
  let code=0;
  for(let k=0;k<step;k++)code=code*256+raw[at++];
  if(code!==glyph.code)return null;
  while(j<selected.length&&selected[j].to<=glyph.from)j++;
  const s=selected[j];
  if(glyph.from===glyph.to)continue;
  if(s&&s.from<glyph.to){
   if(s.from>glyph.from||s.to<glyph.to)return null;
   continue;
  }
  move(glyph.x);
  hex+=code.toString(16).padStart(step*2,'0');
  x=glyph.end;
 }
 move(op.advance);flush();
 return '['+output.join(' ')+'] TJ';
}

export function removeTranslatedText(out,page,ink,ids,lib,moves){
 const {ops,spans}=ink;
 const fallback=()=>moves?.size?null:new Set();
 if(!ops.length||!ids.size)return fallback();
 const contents=page.node.Contents();
 if(!contents)return fallback();
 const list=contents instanceof lib.PDFArray?contents.asArray().map(r=>out.context.lookup(r)):[contents];
 let streams;
 try{
  streams=list.map(raw=>{
   const data=lib.decodePDFRawStream(raw).decode(),shows=operands(data);
   if(!shows)throw Error('Unsupported stream');
   return {raw,data,shows};
  });
 }catch{return fallback()}
 if(streams.reduce((n,s)=>n+s.shows.length,0)!==ops.length)return fallback();
 // TJ with the original advance preserves the pen for adjacent maths.
 const coverage=new Map();
 const result=out.context.obj([]);
 let index=0,j=0,moved=0;
 const encoder=new TextEncoder();
 for(const {data,shows,raw} of streams){
  const chunks=[];let at=0;
  for(const show of shows){
   const motion=moves?.get(index),op=ops[index++];
   if(!op.safe||op.from===op.to)continue;
   if(motion){
    // Keep the original encoded operand and font. Opposite adjustments
    // restore both the text pen and the rise before the next operation.
    if(!op.shift)return null;
    const {xUnit,yUnit,rise}=op.shift;
    const dx=motion.dx/xUnit,dy=motion.dy/yUnit;
    if(!Number.isFinite(dx+dy+rise)||Math.abs(dx)>1e7||Math.abs(dy)>1e5)return null;
    chunks.push(data.subarray(at,show.start),
     encoder.encode(' '+(rise+dy).toFixed(6)+' Ts ['+(-dx).toFixed(6)+'] TJ '),
     data.subarray(show.start,show.end),
     encoder.encode(' ['+dx.toFixed(6)+'] TJ '+rise.toFixed(6)+' Ts '));
    at=show.end;moved++;continue;
   }
   while(j<spans.length&&spans[j].to<=op.from)j++;
   const selected=[];
   let covered=0;
   for(let k=j;k<spans.length&&spans[k].from<op.to;k++){
    if(!ids.has(k))continue;
    const {from,to}=spans[k],n=Math.min(to,op.to)-Math.max(from,op.from);
    if(n>0){selected.push({from,to,k,n});covered+=n}
   }
   if(!covered)continue;
   const replacement=covered===op.to-op.from?'['+(-op.advance).toFixed(5)+'] TJ':
    partialOperand(data.subarray(show.start,show.end),op,selected);
   if(!replacement)continue;
   for(const {k,n} of selected)coverage.set(k,(coverage.get(k)||0)+n);
   chunks.push(data.subarray(at,show.start),encoder.encode(replacement));
   at=show.end;
  }
  if(!chunks.length){result.push(out.context.getObjectRef(raw)||out.context.register(raw));continue}
  chunks.push(data.subarray(at));
  const merged=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));
  let pos=0;for(const c of chunks){merged.set(c,pos);pos+=c.length}
  result.push(out.context.register(out.context.flateStream(merged)));
 }
 const removed=new Set([...ids].filter(i=>coverage.get(i)===spans[i].to-spans[i].from));
 // A mask for unremoved prose could erase a moved symbol. Commit only
 // if every requested edit succeeded, otherwise retry with fixed ink.
 if(moves?.size&&(moved!==moves.size||removed.size!==ids.size))return null;
 page.node.set(lib.PDFName.of('Contents'),result);
 return removed;
}
