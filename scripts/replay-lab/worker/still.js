(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms)),msg=document.getElementById('msg');
  for(let i=0;i<120&&!msg.hidden;i++)await wait(500);
  if(!msg.hidden)return 'not loaded: '+msg.textContent;
  // window.AT is put in front of this file by the worker.
  let quality=.8,file;
  do{file=await window.lab.still(window.AT,640,360,quality);quality-=.2;}while(file&&file.size>window.MOST&&quality>0);
  if(!file)return 'failed';
  const bytes=new Uint8Array(await file.arrayBuffer());let bin='';for(let i=0;i<bytes.length;i+=32768)bin+=String.fromCharCode(...bytes.subarray(i,i+32768));
  window.MP4=btoa(bin);
  return JSON.stringify({bytes:file.size,chunks:Math.ceil(window.MP4.length/900000)});
})()
