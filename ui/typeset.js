// Retain the original paragraph start and column. Baselines are available
// space, not an instruction to spread a short translation over every line.
const cjk=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const forbidStart=/^[，。！？、；：…）》」』】〉］”’％,.;:!?%)\]}]/u;
const forbidEnd=/[（《「『【〈［“‘([{]$/u;
const monoNumber=/^[-+−]?\d+(?:[.,]\d+)*%?$/;
const words=/\([a-z]\d?\)|\[\d{1,4}\]|[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Arabic}\p{M}\p{N}]+(?:[-'’./:][\p{L}\p{N}]+)*|\s+|./gu;
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'word'}):null;
// Keep short Chinese words together whenever that costs less than one
// character of line width. Latin names and technical identifiers stay intact.
function inlineTokens(value){
 const tokens=value.match(words)||[];
 if(!segmenter||!cjk.test(value))return tokens;
 const joins=new Set();
 for(const {segment,index} of segmenter.segment(value)){
  if(/^\p{Script=Han}{2}$/u.test(segment))joins.add(index+segment.length);
 }
 let pos=0;
 const out=[];
 for(const item of tokens){
  pos+=item.length;
  if(joins.has(pos)&&out.length&&/^\p{Script=Han}$/u.test(out.at(-1)))out[out.length-1]+=item;
  else out.push(item);
 }
 return out;
}
export function fontStyle(text,bold){
 const east=cjk.test(text);
 return {east,bold,font:bold?'"Microsoft YaHei", "Segoe UI", sans-serif':
   east?'"SimSun", "Microsoft YaHei", "Yu Mincho", serif':'"Times New Roman", "Microsoft YaHei", serif'};
}
export function measurer(){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 ctx.fontKerning='none';
 const cache=new Map();
 return (style,s)=>{
  const font=(style.bold?'700 ':'400 ')+'100px '+style.font;
  const key=font+'\n'+s;
  if(cache.has(key))return cache.get(key);
  ctx.font=font;
  const width=ctx.measureText(s).width/100;
  if(cache.size>12000)cache.clear();
  cache.set(key,width);
  return width;
 };
}

function wrap(text,style,slots,scale,measure,allowNumberBreak=false){
 const tokens=text.match(words)||[],out=[];
 let i=0;
 for(const slot of slots){
  while(i<tokens.length&&!tokens[i].trim())i++;
  if(i===tokens.length)break;
  const size=scale*slot.h,inset=slot.end-slot.x<size*1.4 ? .035 : .06;
  const w=Math.max(0,slot.end-slot.x-2*inset*size);
  let used=0,start=i;
  while(i<tokens.length){
   const width=measure(style,tokens[i])*size;
   if(used+width>w+.001){
    if(i===start){
     if(width>w*1.18&&tokens[i].length>10&&(allowNumberBreak||!monoNumber.test(tokens[i]))){
      const t=tokens[i];
      const cut=/[\ud800-\udbff]/.test(t[2047])?2047:2048;
      tokens.splice(i,1,...Array.from(t.slice(0,cut)),...(t.length>cut?[t.slice(cut)]:[]));continue;
     }
     if(width>w*1.18)break;
    }else if(!forbidStart.test(tokens[i])||used+width>w*1.1)break;
   }
   used+=width;i++;
  }
  if(start===i)continue;
  if(i<tokens.length&&i>start+1&&forbidEnd.test(tokens[i-1]))i--;
  const line=tokens.slice(start,i).join('').trim();
  if(!line)continue;
  const actual=size*measure(style,line),ratio=Math.min(1,w/Math.max(.01,actual));
  if(ratio<.82)return null;
  const width=ratio*actual;
  // Finish a phrase immediately before the unchanged inline expression.
  const align=slot.centered||slot.after&&slot.before ? .5 : slot.after&&i===tokens.length ? 1 : 0;
  const x=slot.x+size*inset+(w-width)*align;
  out.push({text:line,x,y:slot.y+(slot.insetY||0)-(style.east ? .015 : .022)*size,size,ratio,style,colour:slot.colour});
 }
 if(i<tokens.length&&tokens.slice(i).join('').trim())return null;
 return out.length?out:null;
}

// A compact translation often needs fewer baselines. Use a little of the
// remaining height for leading, without spreading short lines horizontally.
// Never move text into a different column, a cutout or the next paragraph.
function occupiedByArt(ink,row,y){
 return ink?.obstacles?.some(r=>r.left<row.end+row.h*.1&&r.right>row.x-row.h*.1&&
   r.top<y+row.h*.43&&r.bottom>y-row.h*1.08);
}
function leading(rows,used,lastEnd){
 if(used<2||used>=rows.length)return 0;
 const first=rows[0],last=rows.at(-1),h=first.h;
 if(rows.some((s,i)=>s.centered||s.tight||s.before||s.after||Math.abs(s.h-h)>h*.06||
  i&&(Math.abs(s.x-rows[1].x)>h*.45||s.y-rows[i-1].y<h*.93||s.y-rows[i-1].y>h*1.6)||
  i>0&&s!==last&&Math.abs(s.end-first.end)>h*.6))return 0;
 const bottom=lastEnd>last.end+.1?rows.at(-2).y:last.y;
 const step=Math.min(h*1.52,(bottom-first.y)/(used-1));
 return step>(rows[used-1].y-first.y)/(used-1)+.05?step:0;
}

// A shorter translation still needs to meet an immovable inline formula.
// Reserve the slots at both ends and balance the lines inside that column.
// Do not interpolate across changes in type size, irregular cuts or art.
function balance(slots,text,style,scale,measure,greedy,ink){
 const first=slots[0],last=slots.at(-1),N=slots.length;
 if(N<2)return greedy;
 if(!last.after&&!first.centered){
  const tail=greedy.at(-1);
  if(style.east&&greedy.length<N&&greedy.every((l,i)=>Math.abs(l.y-slots[i].y)<first.h*.12)){
   const step=leading(slots,greedy.length,tail.x+tail.size*tail.ratio*measure(style,tail.text));
   if(step&&!greedy.some((_,i)=>occupiedByArt(ink,slots[i],first.y+step*i)))
    greedy.forEach((line,i)=>{line.y=greedy[0].y+step*i});
  }
  return greedy;
 }
 const tokens=text.match(words)||[];
 const unit=tokens.map(t=>measure(style,t)),total=unit.reduce((a,b)=>a+b,0);
 const middle=slots.slice(1,-1);
 const even=slots.every((s,i)=>!s.tight&&s.h>first.h*.94&&s.h<first.h*1.06&&
  (!i||s.y-slots[i-1].y>first.h*.9&&s.y-slots[i-1].y<first.h*1.62))&&
  middle.every(s=>!s.after&&!s.before&&Math.abs(s.x-middle[0].x)<first.h*.6&&Math.abs(s.end-middle[0].end)<first.h*.8);
 const minRows=Math.min(N,Math.max(greedy.length,first.before&&last.after?2:1,
   even&&N>2?1+Math.floor((last.y-first.y)/(1.5*first.h)):1));
 // Keep interior lines strictly inside the shared free part of the column.
 const mid=middle.length?{...middle[0],x:Math.max(...middle.map(s=>s.x)),end:Math.min(...middle.map(s=>s.end))}:null;
 function compose(rows){
  const capacities=rows.map(s=>Math.max(.001,(s.end-s.x)/(s.h*scale)-.12));
  let weight=capacities.reduce((a,b)=>a+b,0),i=0,left=total;
  const lines=[];
  for(const [j,s] of rows.entries()){
   while(i<tokens.length&&!tokens[i].trim())left-=unit[i++];
   const start=i,limit=capacities[j],lastLine=j===rows.length-1;
   const target=lastLine?left:Math.min(limit*1.02,left*limit/weight);
   let used=0;
   while(i<tokens.length){
    const next=used+unit[i];
    if(!lastLine&&i>start&&next>target&&next-target>target-used&&
     !forbidStart.test(tokens[i])&&!forbidEnd.test(tokens[i-1]))break;
    used=next;i++;
   }
   if(i===start)return null;
   const value=tokens.slice(start,i).join('').trim(),size=s.h*scale;
   const actual=measure(style,value);
   if(!value||actual>limit*1.2||i<tokens.length&&forbidEnd.test(value))return null;
   const ratio=Math.min(1,limit/actual);
   const available=limit-actual*ratio;
   // Use modest character spacing for short Chinese lines. No horizontal
   // stretching of formulas or the letters of technical identifiers.
   const chars=Array.from(value).length;
   const tracking=style.east&&chars>5&&(!lastLine||s.after||s.centered)?
     Math.max(0,Math.min(.075,available/chars)):0;
   const align=s.centered||s.before&&s.after ? .5 : s.after?1:0;
   const x=s.x+size*(.06+Math.max(0,available-chars*tracking)*align);
   lines.push({text:value,x,y:s.y+(s.insetY||0)-(style.east ? .015 : .022)*size,ratio,tracking:tracking*size,
     size,colour:s.colour,style});
   left-=used;weight-=limit;
  }
  return i===tokens.length?lines:null;
 }
 for(let n=even?minRows:N;n<=N;n++){
  if(n>tokens.length)break;
  const rows=n===N?slots:n===1?[last.after?last:first]:
   Array.from({length:n},(_,i)=>!i?first:i===n-1?last:{...mid,y:first.y+i*(last.y-first.y)/(n-1)});
  const result=compose(rows);
  if(result)return result;
 }
 if(last.after&&greedy.at(-1).y<last.y-last.h*.5){
  // Some formulae start on a new line after just a label "(c)" or
  // a single connective. Only this token should shrink to fit that slot.
  if(tokens.length>1&&!forbidStart.test(tokens.at(-1))){
   const tail=fitBlock({slots:[last]},tokens.at(-1),measure);
   const head=tokens.slice(0,-1).join('').trim();
   const rest=tail&&head&&!forbidEnd.test(head)&&fitBlock({slots:slots.slice(0,-1)},head,measure);
   if(rest)return [...rest,...tail];
  }
  // Even a one-token fragment can fit in its trailing slot.
  const terminal=wrap(text,style,[last],scale,measure);
  if(terminal&&!first.before)return terminal;
 }
 return greedy;
}

export function fitBlock(block,text,measure,ink){
 text=text.replace(/\s+/gu,' ').trim();
 const slots=block.slots;
 if(!text||!slots?.length||slots.some(s=>s.end<=s.x||s.h<=0))return null;
 const style=fontStyle(text,slots.some(s=>s.bold)&&slots.filter(s=>s.bold).length>=slots.length/2);
 const max=slots.some(s=>s.tight) ? .91 : style.east&&style.bold ? .95 : 1;
 const min=style.east ? .69 : .67;
 const finish=(lines,scale)=>balance(slots,text,style,scale,measure,lines,ink);
 const natural=wrap(text,style,slots,max,measure);
 if(natural)return finish(natural,max);
 let fit=wrap(text,style,slots,min,measure);
 if(!fit)return null;
 let lo=min,hi=max;
 for(let n=0;n<6;n++){
  const mid=(lo+hi)/2,trial=wrap(text,style,slots,mid,measure);
  if(trial){lo=mid;fit=trial}else hi=mid;
 }
 return finish(fit,lo);
}

// A translation is split into separate model requests around mathematics.
// For printing, put the pieces back in reading order. Only original runs
// made entirely of movable PDF text operators may travel with the prose.
// The untouched English slots are still used to remove the old text.
export function fitParagraph(blocks,values,measure,ink){
 if(ink.fixed||!blocks.some(b=>b.atom)||!values.some(v=>v&&cjk.test(v)))return null;
 const rows=[],tokens=[];
 const linked=(x,end,top,bottom)=>ink.links?.some(r=>r.left<end&&r.right>x&&r.top<bottom&&r.bottom>top);
 function addRow(s){
  const prev=rows.at(-1);
  if(prev&&Math.abs(s.y-prev.y)<prev.h*.2){
   if(s.x<prev.end-prev.h*.25)return false;
   prev.end=Math.max(prev.end,s.end);
   prev.pad=Math.max(prev.pad,s.insetY||0);
  }else{
   if(prev&&(s.y-prev.y<prev.h*1.04||s.y-prev.y>prev.h*1.65))return false;
   rows.push({x:s.x,end:s.end,y:s.y,h:s.h,pad:s.insetY||0});
  }
  return s.h>0&&s.end>s.x&&Math.abs(s.h-rows[0].h)<rows[0].h*.085;
 }
 for(const [i,b] of blocks.entries()){
  if(b.keep){
   const a=b.atom;
   if(!a||!addRow(a)||a.y-a.top>a.h*1.1||a.bottom-a.y>a.h*.47||linked(a.x,a.end,a.top,a.bottom))return null;
   tokens.push({atom:a,w:a.end-a.x+a.h*.32});
   continue;
  }
  const value=values[i]?.replace(/\s+/gu,' ').trim();
  if(!value||b.heading||!b.slots?.length||b.slots.some(s=>s.centered||!addRow(s)))return null;
  const first=b.slots[0],style=fontStyle(value,first.bold);
  for(const text of inlineTokens(value)){
   tokens.push({text,em:measure(style,text),style,colour:first.colour,space:!text.trim()});
  }
 }
 if(!rows.length||!tokens.length)return null;
 // A row may contain a radical, an overbar or a fraction rule even when
 // the surrounding text is editable. Keep such paragraphs anchored.
 if(rows.some(row=>occupiedByArt(ink,row,row.y)))return null;
 const h=rows[0].h;
 function layout(scale,step=0){
  const size=h*scale,lines=[],moves=new Map();
  let next=0,above=[],used=0,lastEnd=0,gap=0;
  for(const row of rows){
   while(tokens[next]?.space)next++;
   if(next===tokens.length)break;
   const start=next,width=row.end-row.x-h*.1,base=step?rows[0].y+step*used:row.y;
   used++;
   let fixed=0,flex=0,cut=next;
   // A closing mark may hang slightly into the line by tightening just
   // the prose. A formula always keeps its original width and font.
   for(let i=start;i<tokens.length;i++){
    const t=tokens[i],following=tokens[i+1];
    if(t.atom)fixed+=t.w;else flex+=t.em*size;
    const close=t.atom||t.text.length>1||forbidStart.test(t.text);
    if(fixed+flex*(close ? .946 : .989)>width+.001)break;
    if(!forbidEnd.test(t.text||'')&&!forbidStart.test(following?.text||''))cut=i+1;
   }
   if(cut===start)return null;
   next=cut;
   while(cut>start&&tokens[cut-1].space)cut--;
   const parts=[];
   for(let i=start;i<cut;i++){
    const t=tokens[i],last=parts.at(-1);
    if(!t.atom&&last?.style===t.style)last.text+=t.text;
    else parts.push({...t});
   }
   flex=0;fixed=0;
   for(const t of parts){
    if(t.atom)fixed+=t.w;
    else{t.w=size*measure(t.style,t.text);flex+=t.w}
   }
   const ratio=flex?Math.min(1,(width-fixed)/flex):1;
   if(ratio<.94||fixed>width+.001)return null;
   let x=row.x+h*.05,y=base+row.pad;
   // Moving a subscript can put it over a different word on the line
   // below. Add clearance only in the actual horizontal overlap.
   for(const t of parts){
    const end=x+t.w*(t.atom?1:ratio);
    const ascent=t.atom?t.atom.y-t.atom.top:size*.8;
    for(const p of above)if(p.end>x&&p.x<end)y=Math.max(y,p.bottom+ascent+h*.018);
    x=end;
   }
   if(y>base+Math.max(h*.09,row.pad)||y!==row.y&&occupiedByArt(ink,row,y))return null;
   x=row.x+h*.05;
   const occupied=[];
   for(const t of parts){
    const a=t.atom;
    const end=x+t.w*(a?1:ratio);
    const top=a?y+a.top-a.y:y-size*.8,bottom=a?y+a.bottom-a.y:y+size*.21;
    occupied.push({x,end,bottom});
    if(a){
     if(linked(x+h*.16,end-h*.16,top,bottom))return null;
     const motion={dx:x+h*.16-a.x,dy:y-a.y};
     for(const op of a.ops){
      if(moves.has(op))return null;
      moves.set(op,motion);
     }
    }else{
     lines.push({text:t.text,x,y:y-size*.015,size,style:t.style,ratio,colour:t.colour});
    }
    x=end;
   }
   above=occupied;lastEnd=x;
   if(next<tokens.length)gap=Math.max(gap,(row.end-x)/h);
  }
  if(next!==tokens.length||!lines.length)return null;
  const extra=!step&&leading(rows,used,lastEnd);
  return extra&&layout(scale,extra)||{lines,moves,gap};
 }
 // A formula wider than the remaining space can leave a conspicuous
 // hole. Compare a couple of nearby sizes before accepting the break.
 let best,firstFit;
 for(const scale of [1,.985,.97,.95,.93,.91,.88,.84,.8,.76]){
  if(best&&scale<firstFit-.05)break;
  const fit=layout(scale);
  if(!fit)continue;
  firstFit??=scale;
  const score=fit.gap+30*(firstFit-scale);
  if(!best||score<best.score)best={...fit,score};
  if(fit.gap<2)break;
 }
 return best||null;
}

// Only scanned pages have no reliable source coordinates for the OCR text.
// Leave the original scan intact and append numbered translations for it.
export function companionSheets(n,paras,measure){
 const width=595,height=842,result=[];
 const labelStyle=fontStyle('译文',true);
 let y=0,sheet;
 function next(){
  sheet={width,height,lines:[{text:'第 '+n+' 页  /  译文'+(result.length?'（续）':''),x:48,y:55,size:14,ratio:1,style:labelStyle,colour:'#126c64'}]};
  result.push(sheet);y=88;
 }
 for(let text of paras){
  for(const paragraph of text.split(/\n+/)){
   text=paragraph.trim();
   if(!text)continue;
   const style=fontStyle(text,false),size=11;
   function* rows(){
    const slot={x:48,end:547,y:0,h:size,colour:'#18272d'};
    for(let i=0;i<=text.length;i++)yield slot;
   }
   const lines=wrap(text,style,rows(),1,measure,true);
   if(!lines)throw Error('附页排版失败，原 PDF 未修改。请另存双语笔记。');
   for(const line of lines){
    if(!sheet||y>790)next();
    line.y=y;sheet.lines.push(line);y+=18;
   }
   y+=8;
  }
 }
 return result;
}
