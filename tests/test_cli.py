"""python -m unittest discover -s tests -p test_cli.py

完整离线验证：FRAMELET_CLI_HTML=/绝对路径/Framelet.html python -m unittest ...
测试使用临时文件和内置原创示例；不联网、不读取用户素材。
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'skill' / 'framelet' / 'scripts' / 'render.py'
SPEC = importlib.util.spec_from_file_location('framelet_cli', SCRIPT)
cli = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cli)


class CLIValidationTests(unittest.TestCase):
    def test_natural_sort_unicode_and_numbers(self):
        names = ['旅行 10.webp', '旅行 2.webp', '旅行 1.webp']
        self.assertEqual(sorted(names, key=cli.natural_key), ['旅行 1.webp', '旅行 2.webp', '旅行 10.webp'])
        self.assertEqual(cli.natural_key('e\u0301 2.jpg'), cli.natural_key('é 2.jpg'))

    def test_settings_reject_bad_item_values(self):
        for value in ['[]', '{"items":[{"x":2}]}', '{"items":[{"trim":-1}]}',
                      '{"items":[{"zoom":true}]}', '{"items":[{"y":NaN}]}']:
            with self.subTest(value=value), self.assertRaises(cli.CLIError):
                cli.read_settings(value)

    def test_settings_file_and_valid_values(self):
        data = {'template': 'album', 'items': [{'x': .3, 'y': .7, 'zoom': 1.5, 'trim': .2, 'date': '2026-12-13'}]}
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / '设置 空格.json'
            path.write_text(json.dumps(data), encoding='utf-8')
            self.assertEqual(cli.read_settings(str(path)), data)

    def test_existing_outputs_need_explicit_force(self):
        with tempfile.TemporaryDirectory() as temp:
            target = Path(temp) / '成片.mp4'
            target.write_bytes(b'existing')
            args = argparse.Namespace(output=str(target), project_out=None, poster=None, force=False)
            with self.assertRaises(cli.CLIError):
                cli.output_paths(args)
            self.assertEqual(target.read_bytes(), b'existing')
            args.force = True
            self.assertEqual(cli.output_paths(args)['output'], target.resolve())

    def test_input_project_is_never_overwritten(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / 'original.framelet'
            source.write_bytes(b'original')
            args = argparse.Namespace(output=None, project_out=str(source), poster=None, force=True)
            with self.assertRaises(cli.CLIError):
                cli.output_paths(args, source)
            self.assertEqual(source.read_bytes(), b'original')

    def test_album_sources_and_music_are_protected(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp).resolve()
            original = source / '原片.mp4'
            original.write_bytes(b'original')
            args = argparse.Namespace(output=str(original), project_out=None, poster=None, force=True, audio=None)
            with self.assertRaises(cli.CLIError):
                cli.output_paths(args, source)
            args.output = str(source / '新成片.mp4')
            self.assertIn('output', cli.output_paths(args, source))
            args.audio = args.output
            with self.assertRaises(cli.CLIError):
                cli.output_paths(args, source)


@unittest.skipUnless(os.environ.get('FRAMELET_CLI_HTML') and shutil.which('ffmpeg') and shutil.which('ffprobe'),
                     '完整导出需设置 FRAMELET_CLI_HTML，且安装 FFmpeg / ffprobe / Playwright / Chrome')
class CLIOfflineExportTests(unittest.TestCase):
    def test_complete_browser_and_ffmpeg_films(self):
        with tempfile.TemporaryDirectory(prefix='framelet-cli-test-') as temp:
            directory = Path(temp)
            html = os.environ['FRAMELET_CLI_HTML']
            for template, engine, duration, fps in [('album', 'browser', 52, 30), ('story', 'ffmpeg', 72, 25)]:
                with self.subTest(engine=engine):
                    target = directory / f'{engine}.mp4'
                    command = [sys.executable, str(SCRIPT), '--demo', '--html', html,
                               '--template', template, '--width', '960', '--engine', engine,
                               '-o', str(target)]
                    result = subprocess.run(command, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=600)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    probe = subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format',
                                            '-of', 'json', str(target)], text=True, capture_output=True, check=True)
                    info = json.loads(probe.stdout)
                    video = next(s for s in info['streams'] if s['codec_type'] == 'video')
                    audio = next(s for s in info['streams'] if s['codec_type'] == 'audio')
                    self.assertEqual(video['codec_name'], 'h264')
                    self.assertEqual((video['width'], video['height']), (960, 540))
                    self.assertEqual(video['avg_frame_rate'], f'{fps}/1')
                    self.assertEqual(int(video['nb_frames']), duration * fps)
                    self.assertAlmostEqual(float(video['duration']), duration, places=5)
                    self.assertAlmostEqual(float(audio['duration']), duration, places=3)
                    self.assertEqual(audio['codec_name'], 'aac')
                    self.assertEqual(audio['channels'], 2)
                    self.assertAlmostEqual(float(info['format']['duration']), duration, places=3)
                    decoded = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(target), '-map', '0:a:0',
                                              '-t', '1', '-f', 'f32le', '-'], capture_output=True, check=True)
                    self.assertGreater(len(decoded.stdout), 48000)
                    self.assertNotEqual(set(decoded.stdout), {0}, '音轨不可为空白')


if __name__ == '__main__':
    unittest.main()
