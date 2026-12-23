import base64,subprocess,time,io,os
from PIL import Image
from playwright.sync_api import sync_playwright
os.makedirs('frames',exist_ok=True)
srv=subprocess.Popen(['python3','-m','http.server','8765'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(.8)
N=180; box=(120,150,1160,630)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    g=b.new_page(viewport={'width':1280,'height':720}); g.goto('http://127.0.0.1:8765/index.html'); g.wait_for_function('window.ready',timeout=60000)
    for i in range(N):
      a=-35+i*360/N
      d=g.evaluate(f'window.render({a})'); im=Image.open(io.BytesIO(base64.b64decode(d.split(',')[1]))).crop(box)
      im.save(f'frames/car_{i:03d}.webp',quality=82,method=4)
finally: srv.kill()
