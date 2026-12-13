#!/usr/bin/env python3
"""Framelet 离线剪辑。Python 3.10+ / Playwright / 桌面 Chrome。

无需服务。示例：python render.py --demo --template album -o 相册.mp4
settings 支持 FrameletMedia.applySettings 的字段，另加按素材顺序的 items 数组。
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata

MEDIA = {'.jpg', '.jpeg', '.png', '.webp', '.avif', '.heic', '.heif', '.bmp', '.gif',
         '.mov', '.mp4', '.webm', '.m4v'}
ITEM_RANGES = {'x': (0, 1), 'y': (0, 1), 'zoom': (1, 3.5), 'trim': (0, 86400), 'rate': (.2, 2)}


class CLIError(Exception):
    pass


def note(message):
    print(message, file=sys.stderr, flush=True)


def error_text(exc):
    text = str(exc).strip()
    if not isinstance(exc, CLIError):
        text = text.splitlines()[0] if text else type(exc).__name__
        text = re.sub(r'^(?:Page\.[\w]+: |Error: )+', '', text)
    return text


def natural_key(value):
    return tuple((1, int(p)) if p.isdigit() else (0, p.casefold())
                 for p in re.split(r'(\d+)', unicodedata.normalize('NFC', str(value))))


def read_settings(value):
    if not value:
        return {}
    try:
        text = value if value.lstrip().startswith('{') else Path(value).expanduser().read_text(encoding='utf-8')
        data = json.loads(text)
    except (OSError, ValueError) as exc:
        raise CLIError(f'无法读取 settings JSON：{exc}') from exc
    if not isinstance(data, dict):
        raise CLIError('settings 须为 JSON 对象。')
    if 'items' in data:
        if not isinstance(data['items'], list) or len(data['items']) > 52:
            raise CLIError('settings.items 须为最多 52 项的数组。')
        for index, item in enumerate(data['items'], 1):
            if not isinstance(item, dict):
                raise CLIError(f'settings.items 第 {index} 项须为对象。')
            for key, bounds in ITEM_RANGES.items():
                if key in item and (isinstance(item[key], bool) or not isinstance(item[key], (int, float))
                                    or not math.isfinite(item[key]) or not bounds[0] <= item[key] <= bounds[1]):
                    raise CLIError(f'第 {index} 项 {key} 须介于 {bounds[0]} 和 {bounds[1]}。')
            if 'date' in item and not isinstance(item['date'], str):
                raise CLIError(f'第 {index} 项 date 须为日期字符串或空字符串。')
    return data


def find_html(explicit=None):
    script = Path(__file__).resolve()
    candidates = [Path(explicit).expanduser()] if explicit else [
        script.parents[1] / 'assets' / 'Framelet.html',
        script.parents[3] / 'dist' / 'Framelet.html',
    ]
    for path in candidates:
        if path.is_file():
            return path.resolve()
    raise CLIError('找不到 Framelet.html。请使用完整发行包，或用 --html 指定本地编辑器 HTML。')


def output_paths(args, source=None):
    source = source.resolve() if source else None
    paths = {}
    for key in ('output', 'project_out', 'poster'):
        value = getattr(args, key)
        if not value:
            continue
        path = Path(value).expanduser().resolve()
        suffix = {'output': '.mp4', 'project_out': '.framelet', 'poster': '.png'}[key]
        if path.suffix.lower() != suffix:
            raise CLIError(f'{key.replace("_", "-")} 文件扩展名须为 {suffix}。')
        if path in paths.values():
            raise CLIError('各输出文件必须使用不同路径。')
        if source and (path == source or source.is_dir() and path.is_relative_to(source)
                       and path.exists() and path.suffix.lower() in MEDIA):
            raise CLIError('输出不可覆盖输入工程或相册中的原始素材；请换一个输出路径。')
        if getattr(args, 'audio', None) and path == Path(args.audio).expanduser().resolve():
            raise CLIError('输出不可覆盖输入音乐；请换一个输出路径。')
        if path.exists() and not args.force:
            raise CLIError(f'文件已存在：{path.name}。需要覆盖时加 --force。')
        if path.exists() and not path.is_file():
            raise CLIError(f'输出路径不是文件：{path}')
        paths[key] = path
    if not paths:
        raise CLIError('请指定 -o 影片.mp4、--project-out 工程.framelet 或 --poster 封面.png。')
    return paths


def album_files(source, work, ffmpeg):
    files = sorted((p for p in source.rglob('*') if p.is_file() and p.suffix.lower() in MEDIA
                    and not any(part.startswith('.') for part in p.relative_to(source).parts)),
                   key=lambda p: (natural_key(p.relative_to(source)), str(p)))
    if not files:
        raise CLIError('相册里没有支持的照片或短视频。')
    mapped = []
    for index, original in enumerate(files):
        path, name = original, original.relative_to(source).as_posix()
        if original.suffix.lower() in ('.heic', '.heif'):
            path = work / f'converted-{index:04d}.jpg'
            commands = []
            sips = shutil.which('sips')
            if sips:
                commands.append([sips, '-s', 'format', 'jpeg', str(original), '--out', str(path)])
            if ffmpeg:
                commands.append([ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', str(original), '-frames:v', '1', str(path)])
            for command in commands:
                result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                if result.returncode == 0 and path.is_file() and path.stat().st_size:
                    break
            else:
                raise CLIError(f'无法转换 {original.name}；需要可读取 HEIC 的 sips 或 FFmpeg。原图未改动。')
            name = str(Path(name).with_suffix('.jpg'))
            note(f'HEIC 已在临时目录转换：{original.name}')
        mapped.append((str(path), name))
    return mapped


def launch_context(playwright, profile):
    options = dict(headless=True, accept_downloads=True,
                   args=['--disable-background-networking', '--disable-component-update',
                         '--disable-sync', '--no-first-run', '--disable-default-apps',
                         '--autoplay-policy=no-user-gesture-required'])
    errors = []
    for channel in ('chrome', None):
        try:
            context = playwright.chromium.launch_persistent_context(str(profile), channel=channel, **options)
            context.set_offline(True)
            context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(('file:', 'data:', 'blob:')) else route.abort())
            return context
        except Exception as exc:
            errors.append(str(exc).splitlines()[0])
    raise CLIError('无法启动隔离的 Chrome / Chromium。请安装桌面 Chrome 或执行 playwright install chromium。' + '；'.join(errors))


def put_files(page, files, variable):
    """Dedicated input: never trigger the editor's import handlers."""
    handle = page.evaluate_handle("""() => {
      const input = document.createElement('input'); input.type='file'; input.multiple=true;
      input.hidden=true; document.body.append(input); return input;
    }""")
    handle.as_element().set_input_files(files)
    handle.evaluate('(input, name) => { window[name]=Array.from(input.files); input.remove(); }', variable)
    handle.dispose()


def prepare(page, args, source, settings, work, ffmpeg):
    if args.demo:
        page.evaluate('async () => { window.__frameletCLIState=await FrameletMedia.demo(); }')
    elif source.is_file():
        if source.suffix.lower() != '.framelet':
            raise CLIError('输入文件须为 .framelet；照片请放入相册目录。')
        put_files(page, [str(source)], '__frameletCLIFiles')
        page.evaluate('async () => { window.__frameletCLIState=await FrameletMedia.unpack(__frameletCLIFiles[0]); }')
    else:
        mapped = album_files(source, work, ffmpeg)
        put_files(page, [p for p, _ in mapped], '__frameletCLIFiles')
        page.evaluate("""async names => {
          const files=__frameletCLIFiles.map((f,i) => {
            const name=names[i].split('/').pop();
            const copy=new File([f],name,{type:f.type,lastModified:f.lastModified});
            Object.defineProperty(copy,'webkitRelativePath',{value:names[i]}); return copy;
          });
          const paired=FrameletMedia.pair(files);
          if(paired.groups.length>FrameletMedia.MAX)throw Error('最多支持 52 组素材；请精简相册后重试。');
          const loaded=await FrameletMedia.load(paired.groups,[],()=>{},true);
          window.__frameletCLIState=FrameletMedia.defaults(); __frameletCLIState.items=loaded.items;
        }""", [name for _, name in mapped])
    if args.audio:
        audio = Path(args.audio).expanduser().resolve()
        if not audio.is_file():
            raise CLIError('找不到 --audio 音乐文件。')
        put_files(page, [str(audio)], '__frameletCLIAudio')
    overrides = {key: getattr(args, key) for key in ('template', 'name', 'title', 'year') if getattr(args, key) is not None}
    page.evaluate("""({settings,overrides,audio,silent,width}) => {
      const s=__frameletCLIState;
      FrameletMedia.applySettings(s,settings);
      if(settings.items?.length>s.items.length)throw Error('settings.items 超过素材组数。');
      (settings.items||[]).forEach((p,i)=>{
        for(const k of ['x','y','zoom','trim','rate'])if(k in p)s.items[i][k]=p[k];
        if('date' in p){
          if(p.date&&!FrameletMedia.validateDate(p.date))throw Error('第 '+(i+1)+' 项 date 无效，请用 YYYY-MM-DD 或 YYYY-MM-DD HH:mm。');
          s.items[i].date=FrameletMedia.validateDate(p.date);
        }
      });
      const prefs={}; if(overrides.template)prefs.template=overrides.template;
      if('name' in overrides)prefs.name=overrides.name;
      prefs.scripts={};
      for(const kind of ['story','album']){
        prefs.scripts[kind]={};
        for(const key of ['title','year'])if(key in overrides)prefs.scripts[kind][key]=overrides[key];
      }
      FrameletMedia.applySettings(s,prefs);
      if(audio){s.custom=__frameletCLIAudio[0];s.sound='custom';}
      if(silent)s.sound='silent';
      const cv=document.createElement('canvas'); cv.width=width; cv.height=width*9/16;
      window.__frameletCLICanvas=cv;
    }""", dict(settings=settings, overrides=overrides, audio=bool(args.audio), silent=args.silent, width=args.width))
    return page.evaluate("""() => {
      const s=__frameletCLIState, t=FrameletCore.templates[s.template];
      return {template:s.template,duration:t.duration,fps:t.fps,frames:t.duration*t.fps,items:s.items.length};
    }""")


def save_blob(page, expression, destination):
    page.evaluate(f'async () => {{window.__frameletCLIBlob=await ({expression});}}')
    with page.expect_download(timeout=30000) as pending:
        page.evaluate("""() => {
          const url=URL.createObjectURL(__frameletCLIBlob),a=document.createElement('a');
          a.href=url;a.download='framelet-output';a.click();
          setTimeout(()=>{URL.revokeObjectURL(url);window.__frameletCLIBlob=null;},1000);
        }""")
    pending.value.save_as(str(destination))
    error = pending.value.failure()
    if error:
        raise CLIError('保存导出文件失败：' + error)


def browser_export(page, destination):
    save_blob(page, """FrameletEncoder.exportFilm({
      canvas:__frameletCLICanvas,
      frames:FrameletCore.templates[__frameletCLIState.template].duration*FrameletCore.templates[__frameletCLIState.template].fps,
      fps:FrameletCore.templates[__frameletCLIState.template].fps,
      audio:await FrameletMedia.soundtrack(__frameletCLIState),
      draw:n=>FrameletCore.exact(__frameletCLICanvas,__frameletCLIState,n,{high:true}),
      progress:p=>{const n=Math.floor(p*10);if(n!==window.__frameletCLIProgress){window.__frameletCLIProgress=n;window.frameletCLIProgress(n*10);}}
    })""", destination)


def ffmpeg_export(page, destination, info, ffmpeg, work):
    if not ffmpeg:
        raise CLIError('未找到 FFmpeg。请安装 FFmpeg，或用 --ffmpeg 指定路径；也可改用 --engine browser。')
    has_audio = page.evaluate('async () => {window.__frameletCLISound=await FrameletMedia.soundtrack(__frameletCLIState);return !!__frameletCLISound;}')
    pcm = work / 'music.f32le'
    if has_audio:
        # Bounded transfers preserve precisely the same 48 kHz stereo mix as the UI.
        with pcm.open('wb') as stream:
            for start in range(0, info['duration'] * 48000, 48000):
                encoded = page.evaluate("""start => {
                  const a=__frameletCLISound,n=Math.min(48000,a.length-start),v=new Float32Array(n*2);
                  const l=a.getChannelData(0),r=a.getChannelData(1);
                  for(let j=0;j<n;j++){v[j*2]=l[start+j];v[j*2+1]=r[start+j];}
                  const bytes=new Uint8Array(v.buffer);let binary='';
                  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
                  return btoa(binary);
                }""", start)
                stream.write(base64.b64decode(encoded))
    command = [ffmpeg, '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
               '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', str(info['fps']), '-i', 'pipe:0']
    if has_audio:
        command += ['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', str(pcm)]
    command += ['-map', '0:v:0', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
                '-pix_fmt', 'yuv420p', '-r', str(info['fps']), '-frames:v', str(info['frames'])]
    if has_audio:
        command += ['-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k', '-t', str(info['duration'])]
    else:
        command += ['-an']
    command += ['-movflags', '+faststart', str(destination)]
    log_path = work / 'ffmpeg.log'
    with log_path.open('wb') as log:
        process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=log)
        try:
            for start in range(0, info['frames'], 8):
                batch = page.evaluate("""async ({start,count}) => {
                  const parts=[];
                  for(let n=start;n<start+count;n++){
                    await FrameletCore.exact(__frameletCLICanvas,__frameletCLIState,n,{high:true});
                    parts.push(__frameletCLICanvas.toDataURL('image/jpeg',.96).split(',')[1]);
                  }
                  return parts;
                }""", dict(start=start, count=min(8, info['frames'] - start)))
                for encoded in batch:
                    process.stdin.write(base64.b64decode(encoded))
                percent = int((start + len(batch)) * 100 / info['frames'])
                if percent // 10 != int(start * 100 / info['frames']) // 10:
                    note(f'FFmpeg 导出 {percent}%')
            process.stdin.close()
            result = process.wait(timeout=180)
            if result:
                raise CLIError('FFmpeg 编码失败：' + log_path.read_text(errors='replace')[-2500:])
        except BaseException as exc:
            process.kill()
            process.wait()
            if isinstance(exc, BrokenPipeError):
                raise CLIError('FFmpeg 编码失败：' + log_path.read_text(errors='replace')[-2500:]) from exc
            raise


def parser():
    p = argparse.ArgumentParser(description='片语 Framelet：两个完整模板，离线导出可编辑工程和 MP4。')
    p.add_argument('input', nargs='?', help='相册目录（含子目录，自然排序）或 .framelet 工程')
    p.add_argument('--demo', action='store_true', help='使用内置原创示例')
    p.add_argument('--template', choices=('story', 'album'), help='story 72 秒 / album 52 秒')
    p.add_argument('--year', help='片中年份；工程内两个模板同步更新')
    p.add_argument('--title', help='片中标题前半句，例如「我们的」')
    p.add_argument('--name', help='封面名称')
    p.add_argument('--settings', help='JSON 文件路径或 JSON 对象；支持 items 数组的逐项设置')
    sound = p.add_mutually_exclusive_group()
    sound.add_argument('--audio', help='自选音乐（MP3、WAV、M4A 等，循环并淡入淡出）')
    sound.add_argument('--silent', action='store_true', help='明确导出静音影片')
    p.add_argument('-o', '--output', help='MP4 输出路径')
    p.add_argument('--project-out', help='可编辑 .framelet 工程输出路径')
    p.add_argument('--poster', help='PNG 封面输出路径')
    p.add_argument('--width', type=int, choices=(1920, 1280, 960), default=1920, help='16:9 输出宽度（默认 1920）')
    p.add_argument('--engine', choices=('auto', 'browser', 'ffmpeg'), default='auto', help='auto 优先浏览器精确编码，失败时回退 FFmpeg')
    p.add_argument('--ffmpeg', help='可选 FFmpeg 可执行文件路径（默认从 PATH 查找）')
    p.add_argument('--html', help='显式指定本地 Framelet.html')
    p.add_argument('--force', action='store_true', help='允许覆盖已有输出文件')
    return p


def main(argv=None):
    args = parser().parse_args(argv)
    try:
        if bool(args.input) == bool(args.demo):
            raise CLIError('请指定一个输入相册 / 工程，或使用 --demo。')
        source = Path(args.input).expanduser().resolve() if args.input else None
        if source and not source.exists():
            raise CLIError('输入路径不存在。')
        settings = read_settings(args.settings)
        targets = output_paths(args, source)
        html = find_html(args.html)
        ffmpeg = shutil.which(str(Path(args.ffmpeg).expanduser())) if args.ffmpeg else shutil.which('ffmpeg')
        if args.ffmpeg and not ffmpeg:
            raise CLIError('--ffmpeg 指定的可执行文件不存在或不可执行。')
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as exc:
            raise CLIError('缺少 Playwright。请执行 python -m pip install playwright，并安装桌面 Chrome。') from exc
        for target in targets.values():
            target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='framelet-') as temporary:
            work = Path(temporary)
            with sync_playwright() as playwright:
                context = launch_context(playwright, work / 'chrome-profile')
                try:
                    page = context.new_page()
                    page.set_default_timeout(1800000)
                    page.expose_function('frameletCLIProgress', lambda n: note(f'浏览器导出 {n}%'))
                    page.goto(html.as_uri() + '?render=1', wait_until='load')
                    page.wait_for_function('()=>window.FrameletCore && window.FrameletMedia && window.FrameletEncoder', timeout=30000)
                    info = prepare(page, args, source, settings, work, ffmpeg)
                    note(f'{info["template"]} · {info["items"]} 组素材 · {info["duration"]} 秒 · {info["fps"]} fps')
                    staged = {}
                    for key, target in targets.items():
                        # Same filesystem staging keeps the final replacement atomic.
                        fd, name = tempfile.mkstemp(prefix='.framelet-', suffix=target.suffix, dir=target.parent)
                        os.close(fd)
                        staged[key] = Path(name)
                    try:
                        if 'project_out' in staged:
                            save_blob(page, 'FrameletMedia.pack(__frameletCLIState)', staged['project_out'])
                        if 'poster' in staged:
                            page.evaluate('() => FrameletCore.exact(__frameletCLICanvas,__frameletCLIState,0,{cover:true,high:true,still:true})')
                            encoded = page.evaluate('() => __frameletCLICanvas.toDataURL("image/png").split(",")[1]')
                            staged['poster'].write_bytes(base64.b64decode(encoded))
                        if 'output' in staged:
                            if args.engine == 'ffmpeg':
                                ffmpeg_export(page, staged['output'], info, ffmpeg, work)
                            else:
                                try:
                                    browser_export(page, staged['output'])
                                except Exception as exc:
                                    if args.engine == 'browser':
                                        raise
                                    if not ffmpeg:
                                        raise CLIError(f'浏览器导出失败，且未找到 FFmpeg。{error_text(exc)}') from exc
                                    note(f'浏览器导出不可用，回退 FFmpeg：{error_text(exc)}')
                                    ffmpeg_export(page, staged['output'], info, ffmpeg, work)
                        for key, temp in staged.items():
                            if not temp.stat().st_size:
                                raise CLIError('导出得到空文件，原有输出未改动。')
                        for key, temp in staged.items():
                            target = targets[key]
                            if not args.force:
                                # link fails atomically if another process created the destination meanwhile.
                                os.link(temp, target)
                                temp.unlink()
                            else:
                                os.replace(temp, target)
                            note(f'已保存：{target}')
                    finally:
                        for temp in staged.values():
                            temp.unlink(missing_ok=True)
                finally:
                    context.close()
        return 0
    except KeyboardInterrupt:
        note('已取消；未完成的临时文件已清理。')
        return 130
    except Exception as exc:
        note('导出失败：' + error_text(exc))
        return 1


if __name__ == '__main__':
    sys.exit(main())
