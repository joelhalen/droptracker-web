"""Serve a replay-lab folder, open it in headless Chromium, run a JS file in the page, print the result.
usage: cdp.py <site dir> <js file> [clip bundle.gz] [query]   (env WAIT=seconds before running, OUT=dir for downloads,
META=the clip's entry in the clip list as JSON, MP4=where to save the video export.js made)"""
import http.server,subprocess,json,time,sys,os,threading,base64,tempfile,urllib.request,socket,struct
root,js=sys.argv[1:3]; clip=sys.argv[3] if len(sys.argv)>3 else ''; query=sys.argv[4] if len(sys.argv)>4 else ''
PORT=int(os.environ.get('PORT','8794')); DBG=PORT+1000
F={'':('index.html','text/html; charset=utf-8'),'viewer':('viewer.js','text/javascript'),'runtime':('runtime.js','text/javascript'),'wasm':('viewer.wasm','application/wasm'),'mp4':('mp4.js','text/javascript')}
for c in('doom','gauntlet','obor'):F[c]=(c+'.bundle.gz','application/gzip')
CL=[];B={}
META=json.loads(os.environ.get('META') or '{}')
if clip: M={'id':'20261225151000-0123abcd','from':int(os.environ.get('FROM','0')),'bytes':1,'name':'Tester','moments':[['DROP','Drop: Test item','g',0]],**META}; B['clip/'+M['id']]=clip; CL.append(M)
class H(http.server.BaseHTTPRequestHandler):
  def log_message(s,*a):pass
  def do_GET(s):
    k=s.path.split('?')[0].replace('/replay-lab','',1).strip('/'); f=F.get(k)
    if k=='clips': f=('','application/json');b=json.dumps(CL).encode()
    elif k in B: f=('','application/gzip');b=open(B[k],'rb').read()
    elif not f: s.send_error(404);return
    else: b=open(root+"/"+f[0],"rb").read()
    s.send_response(200); s.send_header('Content-Type',f[1]); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
d=tempfile.mkdtemp(prefix='replay-chrome.')
p=subprocess.Popen([os.environ.get('CHROME','chromium'),'--headless=new','--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=%d'%DBG,'--remote-allow-origins=*','--window-size=1400,1000','--user-data-dir='+d]+os.environ.get('FLAGS','').split()+['http://127.0.0.1:%d/replay-lab%s'%(PORT,query)],stdout=-3,stderr=-3)
try:
  for _ in range(60):
    try: t=[x for x in json.load(urllib.request.urlopen('http://127.0.0.1:%d/json'%DBG)) if x['type']=='page'][0]; break
    except Exception: time.sleep(.5)
  k=socket.create_connection(('127.0.0.1',DBG)); path=t['webSocketDebuggerUrl'].split(str(DBG),1)[1]
  k.sendall(('GET %s HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n'%(path,DBG,base64.b64encode(os.urandom(16)).decode())).encode())
  r=k.makefile('rb')
  while r.readline().strip(): pass
  n=0
  def call(m,**a):
    global n; n+=1; b=json.dumps({'id':n,'method':m,'params':a}).encode(); mask=os.urandom(4); L=len(b)
    head=bytes([0x80|L]) if L<126 else bytes([0xfe])+struct.pack('>H',L) if L<65536 else bytes([0xff])+struct.pack('>Q',L)
    k.sendall(bytes([0x81])+head+mask+bytes(c^mask[i%4] for i,c in enumerate(b)))
    while True:
      buf=b''
      while True:
        h=r.read(2); l=h[1]&127
        if l==126:l=struct.unpack('>H',r.read(2))[0]
        elif l==127:l=struct.unpack('>Q',r.read(8))[0]
        buf+=r.read(l)
        if h[0]&128:break
      j=json.loads(buf)
      if j.get('id')==n:return j.get('result',j)
  def ev(e):
    v=call('Runtime.evaluate',expression=e,returnByValue=True,awaitPromise=True)
    return v['result'].get('value') if 'result' in v and 'exceptionDetails' not in v else 'ERROR '+json.dumps(v)[:1500]
  call('Runtime.enable')
  out=os.environ.get('OUT')
  if out: call('Browser.setDownloadBehavior',behavior='allow',downloadPath=out)
  time.sleep(float(os.environ.get('WAIT','10')))
  def cpu():
    total=0
    for pid in os.listdir('/proc'):
      if not pid.isdigit(): continue
      try:
        if d.encode() not in open('/proc/%s/cmdline'%pid,'rb').read(): continue
        f=open('/proc/%s/stat'%pid).read().rsplit(')',1)[1].split(); total+=int(f[11])+int(f[12])
      except OSError: pass
    return total/os.sysconf('SC_CLK_TCK')
  def rss():
    total=0
    for pid in os.listdir('/proc'):
      if not pid.isdigit(): continue
      try:
        if d.encode() not in open('/proc/%s/cmdline'%pid,'rb').read(): continue
        total+=int(open('/proc/%s/statm'%pid).read().split()[1])-int(open('/proc/%s/statm'%pid).read().split()[2])
      except OSError: pass
    return total*4096/1e6
  t0=time.time(); c0=cpu()
  ev("window.VIDEO="+(os.environ.get("VIDEO") or "null"))
  res=ev(open(js).read()); print(res)
  print('wall %.1fs cpu %.1fs private-mem %.0fMB'%(time.time()-t0,cpu()-c0,rss()))
  save=os.environ.get('MP4')
  if save and res and res.startswith('{'):
    with open(save,'wb') as f:
      data=''.join(ev('window.MP4.slice(%d,%d)'%(i*900000,(i+1)*900000)) for i in range(json.loads(res)['chunks']))
      f.write(base64.b64decode(data))
  if os.environ.get('SHOT'): open(os.environ['SHOT'],'wb').write(base64.b64decode(call('Page.captureScreenshot')['data']))
  if out: time.sleep(2)
finally:
  p.terminate(); p.wait(); subprocess.run(['rm','-rf',d])
