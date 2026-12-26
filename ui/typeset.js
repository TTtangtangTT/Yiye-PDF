// Each original baseline is a distinct slot. Do not invent a new line over
// a figure, a neighbouring column, an equation or the next paragraph.
const cjk=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const forbidStart=/^[，。！？、；：…）》」』】〉”’％,.;:!?%)\]}]/u;
const forbidEnd=/[（《「『【〈“‘([{]$/u;
const monoNumber=/^[-+−]?\d+(?:[.,]\d+)*%?$/;
const words=/[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Arabic}\p{M}\p{N}]+(?:[-'’./:][\p{L}\p{N}]+)*|\s+|./gu;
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
  const size=scale*slot.h,w=Math.max(0,slot.end-slot.x-.12*size);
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
  const x=slot.x+size*.06+(w-width)*align;
  out.push({text:line,x,y:slot.y-(style.east ? .015 : .022)*size,size,ratio,style,colour:slot.colour});
 }
 if(i<tokens.length&&tokens.slice(i).join('').trim())return null;
 return out.length?out:null;
}

export function fitBlock(block,text,measure){
 text=text.replace(/\s+/gu,' ').trim();
 const slots=block.slots;
 if(!text||!slots?.length||slots.some(s=>s.end<=s.x||s.h<=0))return null;
 const style=fontStyle(text,slots.some(s=>s.bold)&&slots.filter(s=>s.bold).length>=slots.length/2);
 const max=style.east ? .94 : 1,min=style.east ? .69 : .67;
 const natural=wrap(text,style,slots,max,measure);
 if(natural)return natural;
 let fit=wrap(text,style,slots,min,measure);
 if(!fit)return null;
 let lo=min,hi=max;
 for(let n=0;n<6;n++){
  const mid=(lo+hi)/2,trial=wrap(text,style,slots,mid,measure);
  if(trial){lo=mid;fit=trial}else hi=mid;
 }
 return fit;
}

// When the original is a scan or a translation cannot fit, the source page
// remains intact. Put the *complete* translation on numbered companion pages.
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
