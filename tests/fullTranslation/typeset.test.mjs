// node --test tests/fullTranslation/typeset.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as paper from '../../ui/paper.js';
import {fitBlock,fitParagraph} from '../../ui/typeset.js';

// No browser, PDF.js bundle, real document, fonts or model required.
function load(file,env,names){
 const code=readFileSync(new URL('../../ui/'+file+'.js',import.meta.url),'utf8')
  .replace(/^import .*$/gm,'').replace(/^export /gm,'');
 return Function(...Object.keys(env),'"use strict";\n'+code+'\nreturn {'+names+'};')(...Object.values(env));
}
const inkAPI=load('pageInk',{OPS:new Proxy({},{get:(_,name)=>name})},'inspectInk,movableOps,removeTranslatedText');
const {inspectInk,movableOps,removeTranslatedText}=inkAPI;
const layoutAPI=load('pageLayout',{...paper,...inkAPI},'pageLayout,textOf,slotKey');
const {pageLayout,textOf}=layoutAPI;
const measure=(_,s)=>[...s].length;
const slot=(x,end,y)=>({x,end,y,h:10});
const right=l=>l.x+measure(l.style,l.text)*l.size*l.ratio;

test('compact prose fills the column before wrapping and uses spare height for readable leading',()=>{
 const slots=Array.from({length:7},(_,i)=>slot(i?40:50,290,100+i*12));
 const original=structuredClone(slots),text='春夏秋冬'.repeat(23)+'初夏时';
 const lines=fitBlock({slots},text,measure);
 assert.deepEqual(slots,original); // Erasure must still cover all seven original rows.
 assert.equal(lines.map(l=>l.text).join(''),text);
 assert.equal(lines.length,4);
 for(const [i,l] of lines.entries()){
  assert.ok(Math.abs(l.x-slots[i].x)<1&&right(l)<=290);
  if(i<lines.length-1)assert.ok(290-right(l)<l.size);
  if(i)assert.ok(l.y-lines[i-1].y>12&&l.y-lines[i-1].y<16);
 }
 assert.ok(Math.abs(lines[0].y-100)<1&&lines.at(-1).y<slots.at(-1).y);
 slots[1].tight=true;
 const tight=fitBlock({slots},text,measure);
 assert.ok(tight.every((l,i)=>Math.abs(l.y-slots[i].y)<1));
});

test('a short inline symbol follows the translation and the word 窗口 stays together',()=>{
 const atom={...slot(82,88,100),top:92,bottom:102,ops:[1,2]};
 const blocks=[{slots:[slot(40,80,100)]},{keep:true,atom},{slots:[slot(90,93,100),slot(40,165,112)]}];
 const {lines,moves}=fitParagraph(blocks,['移动',null,'的窗口大小保持不变'],measure,{});
 assert.equal(lines.map(l=>l.text).join(''),'移动的窗口大小保持不变');
 assert.ok(lines.some(l=>l.text.includes('窗口')));
 assert.deepEqual(moves.get(1),moves.get(2));
 const dx=moves.get(1).dx;
 assert.ok(right(lines[0])<atom.x+dx&&atom.end+dx<lines[1].x);
 assert.ok(lines.every(l=>right(l)<=(l.y<105?93:165)));
});
test('extra leading cannot move prose or formulas over a thin rule between original rows',()=>{
 const atom={...slot(82,88,128),top:120,bottom:130,ops:[1]};
 const blocks=[{slots:[slot(40,160,100),slot(40,160,112),slot(40,80,128)]},
  {keep:true,atom},{slots:[slot(90,160,128),slot(40,160,140)]}];
 const values=['一二三四五六七八九十一二三四',null,'窗口。'];
 const rule={left:40,right:120,top:116.5,bottom:116.64};
 const prose={slots:[100,112,128,140].map(y=>slot(40,160,y))};
 const plain=fitBlock(prose,values[0],measure,{obstacles:[rule]});
 assert.equal(plain.map(l=>l.text).join(''),values[0]);
 assert.ok(plain[1].y+plain[1].size*.21<rule.top);
 const compact=fitParagraph(blocks,values,measure,{});
 assert.ok(compact.moves.get(1).dy<0);
 const safe=fitParagraph(blocks,values,measure,{obstacles:[rule]});
 if(!safe)return; // Keeping the formula anchored is also safe.
 const {dx,dy}=safe.moves.get(1);
 assert.ok(atom.end+dx<=rule.left||atom.x+dx>=rule.right||atom.bottom+dy<=rule.top||atom.top+dy>=rule.bottom);
});

const view={width:600,height:800,scale:1,transform:[1,0,0,-1,0,800],
 convertToViewportPoint:(x,y)=>[x,800-y],convertToViewportRectangle:([x,y,r,t])=>[x,800-y,r,800-t]};
const glyphs=s=>[...s].map(unicode=>({unicode,width:500,originalCharCode:unicode.codePointAt(0)}));
const font={has:()=>true,get:name=>({name:name==='M'?'CMMI10':'Times-Roman'})};
const list=ops=>({fnArray:ops.map(op=>op[0]),argsArray:ops.map(op=>op.slice(1))});
async function sample({bar=false,links=[],clipped=false}={}){
 const ops=[['beginText']],items=[];
 if(clipped)ops.push(['clip']);
 if(bar)ops.push(['constructPath',null,null,[134,708,141,708.15]]);
 for(const [str,x,end,y,fontName] of [['Observed response',40,130,100,'R'],['x',134,141,100,'M'],
  ['in this region.',144,235,100,'R'],['Next paragraph.',52,235,126,'R']]){
  items.push({str,width:end-x,height:10,transform:[10,0,0,10,x,800-y],fontName,dir:'ltr'});
  ops.push(['setFont',fontName,10],['showText',glyphs(str)]);
 }
 const page={getTextContent:async()=>({items}),getViewport:()=>view,commonObjs:font,
  getOperatorList:async()=>list(ops),getAnnotations:async()=>links.map(rect=>({rect}))};
 return pageLayout({getPage:async()=>page},1);
}
const values=['设',null,'表示局部窗口。','下一段。'];
const fit=({blocks,ink})=>fitParagraph(blocks.slice(0,3),values.slice(0,3),measure,ink);
test('inline text is one paragraph, without absorbing the next paragraph or its indent',async()=>{
 const layout=await sample(),{blocks}=layout;
 assert.equal(blocks[0].paragraph,blocks[2].paragraph);
 assert.notEqual(blocks[2].paragraph,blocks[3].paragraph);
 assert.ok(fit(layout).moves.get(1).dx<0);
 assert.ok(Math.abs(fitBlock(blocks[3],values[3],measure)[0].x-52)<1);
});
test('thin radical bars, clipping and links at the source or destination prevent relocation',async()=>{
 for(const opts of [{bar:true},{clipped:true},{links:[[132,697,143,710]]},{links:[[45,697,71,710]]}]){
  assert.equal(fit(await sample(opts)),null,JSON.stringify(opts));
 }
});
test('only complete, contiguous operators may move together',()=>{
 const ops=[0,1,2].map(from=>({from,to:from+1,shift:{}}));
 const spans=ops.map(({from,to},op)=>({from,to,op}));
 assert.deepEqual(movableOps({ops,spans},[0,1]),[0,1]);
 assert.equal(movableOps({ops,spans},[0,2]),null);
 assert.equal(movableOps({ops:[{from:0,to:2,shift:{}}],spans},[0]),null);
});

// Only the PDF stream container is mocked. The operand parser, validation
// and rewritten Ts/TJ instructions come from the application.
const lib={PDFArray:class{},PDFName:{of:k=>k},decodePDFRawStream:bytes=>({decode:()=>bytes})};
function stream(program){
 const contents=new TextEncoder().encode(program),writes=[];
 const page={node:{Contents:()=>contents,set:(_,parts)=>writes.push(new TextDecoder().decode(parts[0]))}};
 const out={getPage:()=>page,context:{obj:v=>v,register:v=>v,flateStream:v=>v}};
 return {page,out,writes};
}
test('shift in viewport units preserves the encoded formula, kerning, pen and original rise',async()=>{
 const page={commonObjs:font,getOperatorList:async()=>list([
  ['beginText'],['setFont','M',10],['setHScale',80],['setTextRise',2],
  ['showText',glyphs('P')],['showSpacedText',[...glyphs('x'),-20,...glyphs('2')]],['showText',glyphs('Z')]
 ])};
 const ink=await inspectInk(page,view,['P','x2','Z'].map(str=>({str})));
 const pdf=stream('BT /M 10 Tf 80 Tz 2 Ts (P) Tj [(x) -20 <32>] TJ (Z) Tj ET');
 const moves=new Map([[1,{dx:-4,dy:-12}]]);
 assert.deepEqual(removeTranslatedText(pdf.out,pdf.page,ink,new Set([0]),lib,moves),new Set([0]));
 assert.equal(pdf.writes[0].replace(/\.0+\b/g,'').replace(/\s+/g,' '),
  'BT /M 10 Tf 80 Tz 2 Ts [-500] TJ 14 Ts [500] TJ [(x) -20 <32>] TJ [-500] TJ 2 Ts (Z) Tj ET');
});
test('failed removal discards all moves before falling back to masks on the original prose only',async()=>{
 const layout=await sample(),{blocks,ink}=layout;
 const pdf=stream('BT (Observed response) Tj (x) Tj (in this region.) Tj (Next paragraph.) Tj ET');
 ink.ops[0].safe=false;
 assert.equal(removeTranslatedText(pdf.out,pdf.page,ink,new Set([0,2,3]),lib,fit(layout).moves),null);
 assert.deepEqual(pdf.writes,[]);
 const {composePage}=load('pdfExport',{...layoutAPI,pageLayout:async()=>layout,fitBlock,fitParagraph,removeTranslatedText},'composePage');
 const row={n:1,text:textOf(blocks),translation:textOf(blocks,values),runs:values};
 const {sheet}=await composePage({},pdf.out,row,measure,lib);
 assert.equal(pdf.writes.length,1);
 assert.match(pdf.writes[0],/\(x\) Tj/);assert.doesNotMatch(pdf.writes[0],/ Ts/);
 assert.equal(sheet.masks.length,1);assert.ok(sheet.masks[0].x+sheet.masks[0].w<134);
 assert.ok(right(sheet.lines[0])<134&&sheet.lines[1].x>141);
 assert.ok(Math.abs(sheet.lines.at(-1).y-126)<1);
});
