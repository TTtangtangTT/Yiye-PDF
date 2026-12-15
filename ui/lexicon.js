// The compact EN/ZH index is local. Inflate only the buckets needed by the
// Chinese selection, and discard old buckets in each document's WebView.
let data;
const buckets=new Map();
async function load(id){
 data??=fetch('lexicon.dat').then(r=>{if(!r.ok)throw Error('lexicon');return r.arrayBuffer()});
 const bytes=await data,offsets=new DataView(bytes);
 const start=offsets.getUint32(4*id,true),end=offsets.getUint32(4*(id+1),true);
 const stream=new Blob([new Uint8Array(bytes,start,end-start)]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Response(stream).text();
}
function bucket(id){
 const item=buckets.get(id)||load(id);
 buckets.delete(id);buckets.set(id,item);
 if(buckets.size>16)buckets.delete(buckets.keys().next().value);
 return item;
}
function find(table,key){
 let lo=0,hi=table.length;
 while(lo<hi){
  const mid=lo+Math.floor((hi-lo)/2);
  const row=mid===0?0:table.lastIndexOf('\n',mid-1)+1;
  const tab=table.indexOf('\t',row),end=table.indexOf('\n',tab);
  if(tab<0||end<0)break;
  const word=table.slice(row,tab);
  if(word===key)return table.slice(tab+1,end).split('|');
  if(word<key)lo=end+1;
  else hi=row;
 }
}
export async function entriesFor(text){
 const terms=Object.create(null),queries=new Map();
 for(const m of text.matchAll(/[\u3400-\u9fff]+/g)){
  const chars=m[0];
  for(let i=0;i<chars.length;i++){
   const id=chars.charCodeAt(i)%128;
   if(!queries.has(id))queries.set(id,new Set());
   for(let j=i+1;j<=Math.min(i+12,chars.length);j++)queries.get(id).add(chars.slice(i,j));
  }
 }
 await Promise.all([...queries].map(async([id,keys])=>{
  const table=await bucket(id);
  for(const key of keys){
   const matches=find(table,key);
   if(matches)terms[key]=matches;
  }
 }));
 return terms;
}
