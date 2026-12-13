#!/usr/bin/env python3
"""Render the documentation from the *bundled* example. Does not accept user media."""
from base64 import b64decode
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SHOTS = {
    'story': [
        (2.00,'窗形片名'), (4.44,'从窗格进入'), (10.53,'问题散开'),
        (13.02,'雪山'), (17.70,'字幕抬升'), (35.98,'烟火'),
        (38.34,'光点揭幕'), (54.94,'同一扇窗'), (62.53,'相片嵌进答案'),
    ],
    'album': [
        (2.68,'给「我」添上「们」'), (5.37,'环形相册'), (11.39,'切换视角'),
        (14.82,'点亮爱心'), (16.77,'退到照片墙'), (30.26,'双人气泡'),
        (34.22,'再回到窗边'), (41.91,'日期与胶片'), (48.88,'两句话合拢'),
    ],
}

PAINT = """([id,shots])=>{
 const cv=document.createElement('canvas');cv.width=1500;cv.height=984;
 const g=cv.getContext('2d',{alpha:false});g.fillStyle='#f7f5f0';g.fillRect(0,0,1500,984);
 const tile=document.createElement('canvas');tile.width=960;tile.height=540;
 const s=FrameletStudio.state;
 if(!s.example||s.items.length!==22)throw Error('Expected clean illustration set');
 shots.forEach(([t,title],i)=>{
   const x=18+(i%3)*492,y=18+Math.floor(i/3)*320;
   const fps=FrameletCore.templates[id].fps;
   FrameletCore.draw(tile,{...s,template:id},Math.round(t*fps)/fps,{high:true,still:true});
   g.imageSmoothingQuality='high';g.drawImage(tile,x,y,480,270);
   g.strokeStyle='rgba(40,38,30,.1)';g.strokeRect(x+.5,y+.5,479,269);
   g.fillStyle='#a94a2b';g.font='500 16px Menlo, Consolas, monospace';
   g.fillText(t.toFixed(2).padStart(5,'0')+'s',x+3,y+297);
   g.fillStyle='#33312b';g.font='500 17px "PingFang SC",system-ui,sans-serif';
   g.fillText(title,x+88,y+297);
 });
 return cv.toDataURL('image/jpeg',.935).split(',')[1]
}"""

def main():
    docs = ROOT / 'docs'
    docs.mkdir(exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True)
        ctx = browser.new_context(offline=True, viewport={'width': 1440, 'height': 910}, locale='zh-CN')
        page = ctx.new_page()
        page.goto((ROOT / 'dist' / 'Framelet.html').as_uri())
        assert page.evaluate('FrameletStudio.ready')
        for key, shots in SHOTS.items():
            (docs / (key+'.jpg')).write_bytes(b64decode(page.evaluate(PAINT,[key,shots])))
        page.screenshot(path=str(docs / 'editor.jpg'), type='jpeg', quality=92, full_page=True)
        browser.close()


if __name__ == '__main__':
    main()
