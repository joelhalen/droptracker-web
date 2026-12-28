(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  for(let i=0;i<120&&!document.getElementById('msg').hidden;i++)await wait(500);
  if(!document.getElementById('msg').hidden)return 'not loaded: '+document.getElementById('msg').textContent;
  const made=await window.lab.exportVideo(!!window.SAVE);
  if(!made)return 'failed: '+document.getElementById('exported').textContent;
  const {file,...rest}=made;
  const bytes=new Uint8Array(await file.arrayBuffer());let bin='';for(let i=0;i<bytes.length;i+=32768)bin+=String.fromCharCode(...bytes.subarray(i,i+32768));
  window.MP4=btoa(bin);
  return JSON.stringify({...rest,note:document.getElementById('exported').textContent,clip:document.getElementById('clip').value,chunks:Math.ceil(window.MP4.length/900000)});
})()
