const banner=document.getElementById('opening'),reload=document.getElementById('reloadApp');
reload.onclick=()=>location.reload();
const slow=setTimeout(()=>{if(!banner.hidden)reload.hidden=false},25000);
try{
 const app=await import('./app.js');
 await app.ready;
 banner.hidden=true;
}catch(error){
 console.error(error);
 banner.querySelector('span').textContent='阅读器加载失败，请检查是否完整解压并更新 WebView2。'+(error.message||'');
 banner.hidden=reload.hidden=false;
}finally{clearTimeout(slow)}
