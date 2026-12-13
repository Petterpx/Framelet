"""End-to-end checks on the built file, with a fresh, offline Chrome profile."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

PROJECT = Path(__file__).resolve().parents[1]
EDITOR = Path(os.environ.get('FRAMELET_EDITOR', PROJECT / 'dist' / 'Framelet.html')).resolve()


@unittest.skipUnless(os.environ.get('FRAMELET_UI_TEST'), 'set FRAMELET_UI_TEST=1 to run offline browser tests')
class Editor(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(channel='chrome', args=['--autoplay-policy=no-user-gesture-required'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.base = Path(self.temp.name)
        self.context = self.browser.new_context(offline=True, accept_downloads=True, locale='zh-CN',
                                                viewport={'width': 1366, 'height': 850})
        self.page = p = self.context.new_page()
        self.errors, self.network = [], []
        p.on('pageerror', lambda err: self.errors.append(str(err)))
        p.on('request', lambda req: self.network.append(req.url[:100]) if not req.url.startswith(('file:', 'blob:', 'data:')) else None)
        p.set_default_timeout(12000)
        p.goto(EDITOR.as_uri())
        self.assertTrue(p.evaluate('FrameletStudio.ready'))

    def tearDown(self):
        self.context.close()
        self.temp.cleanup()
        self.assertEqual(self.errors, [])
        self.assertEqual(self.network, [])

    def download(self, button, name):
        dest = self.base / name
        with self.page.expect_download() as dl:
            self.page.locator(button).click()
        dl.value.save_as(dest)
        return dest

    def test_two_templates_layout_and_timing(self):
        p = self.page
        self.assertEqual(p.locator('#cards .choice').count(), 2)
        self.assertEqual(p.locator('#strip .shot').count(), 22)
        for width, height in [(1440, 900), (1280, 720), (900, 720), (390, 844), (360, 782), (320, 580)]:
            p.set_viewport_size({'width': width, 'height': height})
            self.assertLessEqual(p.evaluate('document.body.scrollWidth'), width + 1)
        p.set_viewport_size({'width': 1280, 'height': 800})
        p.click('#album')
        self.assertEqual(p.inner_text('#duration'), '00:52')
        p.click('#start')
        p.click('#play')
        p.wait_for_function('()=>FrameletStudio.frame>6 && FrameletStudio.playing')
        p.keyboard.press('Space')
        self.assertFalse(p.evaluate('FrameletStudio.playing'))
        frame = p.evaluate('FrameletStudio.frame')
        p.keyboard.press('Shift+ArrowRight')
        self.assertEqual(p.evaluate('FrameletStudio.frame'), frame+30)
        p.fill('#word-bridge', '有一盏灯，我看了很久。')
        p.click('#story')
        self.assertEqual(p.inner_text('#duration'), '01:12')
        p.fill('#word-q1', '我 / 会 / 把 / 哪 / 张 / 放 / 最 / 前？')
        p.click('#album')
        self.assertEqual(p.input_value('#word-bridge'), '有一盏灯，我看了很久。')
        p.click('#story')
        self.assertIn('最', p.input_value('#word-q1'))

    def test_reorder_replace_settings_project_and_clean_share(self):
        p = self.page
        source = PROJECT / 'assets' / 'demo'
        paths = [self.base / name for name in ['20260702-private.webp', '20260202.webp', '03.webp', '04.webp']]
        for i, path in enumerate(paths):
            shutil.copyfile(source / f'{i+1:02}.webp', path)
        p.set_input_files('#mediaInput', paths)
        p.wait_for_function('()=>FrameletStudio.state.items.length===4 && !document.querySelector("dialog").open')
        self.assertEqual(p.evaluate('FrameletStudio.state.items[0].date'), '2026-07-02')
        p.click('#arrange')
        p.click('.slotgrid button:nth-child(1)')
        p.click('.slotgrid button:nth-child(3)')
        p.click('dialog .text')
        self.assertTrue(p.locator('#buttons .primary').is_disabled())
        p.click('.slotgrid button:nth-child(1)')
        p.click('.slotgrid button:nth-child(2)')
        p.click('#buttons .primary')
        self.assertEqual(p.evaluate('FrameletStudio.state.items[1].name'), paths[0].name)
        p.drag_and_drop('#strip button:nth-child(2)', '#strip button:nth-child(1)')
        self.assertEqual(p.evaluate('FrameletStudio.state.items[0].name'), paths[0].name)
        p.click('#strip button:nth-child(1)')
        p.locator('#focus').click(position={'x': 210, 'y': 70})
        p.locator('#zoom').evaluate("e=>{e.value=1.31;e.dispatchEvent(new Event('input'))}")
        self.assertGreater(p.evaluate('FrameletStudio.state.items[0].x'), .5)
        p.fill('#name', '未公开的相册')
        p.click('[data-tab=words]')
        p.fill('#word-q2', '</textarea><img src=x> 只在工程里')
        p.set_input_files('#audioInput', PROJECT / 'assets' / 'audio' / 'album.mp3')
        p.wait_for_function('()=>FrameletStudio.state.sound==="custom"')
        p.click('#save')
        project = self.download('#buttons .primary', 'test.framelet')
        self.assertIn('未公开的相册'.encode(), project.read_bytes())
        p.click('#share')
        self.assertEqual(self.download('#buttons .primary', 'copy.html').read_bytes(), EDITOR.read_bytes())
        p.click('#example')
        p.click('#buttons .primary')
        p.wait_for_function('()=>FrameletStudio.state.example && !document.querySelector("dialog").open')
        p.set_input_files('#projectInput', project)
        p.wait_for_function('()=>FrameletStudio.state.items.length===4 && !document.querySelector("dialog").open')
        self.assertIn('</textarea>', p.input_value('#word-q2'))
        self.assertEqual(p.evaluate('FrameletStudio.state.items[0].zoom'), 1.31)
        self.assertEqual(p.evaluate('FrameletStudio.state.custom.name'), 'album.mp3')
        p.click('#save')
        self.assertEqual(self.download('#buttons .primary', 'again.framelet').read_bytes(), project.read_bytes())

    def test_corrupt_project_and_cancel_export(self):
        p = self.page
        p.set_input_files('#projectInput', {'name': 'damaged.framelet', 'mimeType': 'application/octet-stream', 'buffer': b'FRAMELET/1\n1\n{'})
        p.wait_for_function('()=>document.querySelector("#dialogTitle").textContent.includes("无法打开")')
        self.assertEqual(p.evaluate('FrameletStudio.state.items.length'), 22)
        p.click('#close')
        p.click('#export')
        p.click('#buttons .primary')
        p.get_by_text('取消导出', exact=True).click()
        p.wait_for_function('()=>!document.querySelector("dialog").open')
        p.click('#album')
        self.assertEqual(p.evaluate('FrameletStudio.state.template'), 'album')
        p.click('#export')
        self.assertTrue(p.locator('#buttons .primary').is_enabled())

    @unittest.skipUnless(shutil.which('ffmpeg'), 'requires FFmpeg for a synthetic 2-second video')
    def test_short_video_and_date_settings(self):
        p = self.page
        path = self.base / '01.mp4'
        subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=25:duration=2',
                        '-c:v','libx264','-pix_fmt','yuv420p','-g','8',str(path)], check=True)
        p.set_input_files('#mediaInput', [PROJECT / 'assets' / 'demo' / '01.webp', path])
        p.wait_for_function('()=>FrameletStudio.state.items.length===1 && !document.querySelector("dialog").open')
        self.assertTrue(p.evaluate('!!FrameletStudio.state.items[0].video'))
        p.click('#strip .shot')
        p.locator('#trim').evaluate("e=>{e.value=.35;e.dispatchEvent(new Event('input'))}")
        x = p.evaluate("""async()=> {
           const s=FrameletStudio.state, c=document.createElement('canvas');
           c.width=320;c.height=180;
           await FrameletCore.exact(c,s,130);
           return s.items[0].video.currentTime;
        }""")
        self.assertAlmostEqual(x, .91, places=2)
        p.locator('input[type=date]').fill('2026-06-09')
        p.locator('input[type=time]').fill('14:32')
        self.assertEqual(p.evaluate('FrameletStudio.state.items[0].date'),'2026-06-09 14:32')


if __name__ == '__main__':
    unittest.main()
