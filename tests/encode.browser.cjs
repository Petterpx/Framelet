/* Run with FRAMELET_PLAYWRIGHT=/absolute/path/to/playwright-core node tests/encode.browser.cjs
   Synthetic media only. Writes fixtures under dist/encode-test, never reads user media. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const playwright = require(process.env.FRAMELET_PLAYWRIGHT || 'playwright-core');
const root = path.resolve(__dirname, '..');
const out = process.env.FRAMELET_TEST_OUT || path.resolve(__dirname, '../dist/encode-test');
const executablePath = process.env.FRAMELET_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const assert = (condition, text) => { if (!condition) throw new Error(text); };
(async () => {
  fs.mkdirSync(out, {recursive: true});
  const file = path.join(out, 'encode-harness.html');
  fs.writeFileSync(file, '<!doctype html><meta charset="utf-8"><canvas width="1280" height="720"></canvas>');
  const browser = await playwright.chromium.launch({executablePath, headless: true, args: ['--no-first-run', '--disable-background-networking', '--disable-component-update']});
  const page = await browser.newPage();
  const log = [], requests = [];
  page.on('pageerror', error => log.push(error.message));
  page.on('request', request => { if (!request.url().startsWith('file:')) requests.push(request.url()); });
  await page.goto('file://' + file + (process.env.FRAMELET_LONG_TEST === '1' ? '?long=1' : ''));
  await page.addScriptTag({path: path.join(root, 'src/encode.js')});
  await page.exposeFunction('saveEncoded', (name, parts) => fs.writeFileSync(path.join(out, name), Buffer.from(parts)));
  try {
    const info = await page.evaluate(async () => {
      const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
      const support = await FrameletEncoder.support(1280, 720, true);
      const invalid = await FrameletEncoder.support(1279, 720, true);
      if (!support.ok) throw new Error(support.reason);
      if (invalid.ok) throw new Error('Odd width incorrectly supported');
      const results = [];
      async function film(name, frames, fps, withAudio = true) {
        const duration = frames / fps;
        let audio = null;
        if (withAudio) {
          audio = new AudioBuffer({length: Math.round(duration * 48000), sampleRate: 48000, numberOfChannels: 2});
          for (let c = 0; c < 2; c++) {
            const data = audio.getChannelData(c);
            for (let i = 0; i < data.length; i++) {
              const t = i / 48000;
              // Tone is audible only at 0.1–0.3 s, so decoded alignment is measurable.
              data[i] = t >= 0.1 && t < 0.3 ? Math.sin(2 * Math.PI * (c ? 1499 : 997) * t) * 0.5 : 0;
            }
          }
        }
        let last = -1, drawn = 0;
        const t = performance.now();
        const blob = await FrameletEncoder.exportFilm({canvas, frames, fps, audio,
          draw(n) {
            if (n !== drawn++) throw new Error('non-sequential frame');
            ctx.fillStyle = `hsl(${n % 360} 45% 24%)`; ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#fff'; ctx.fillRect((n * 11) % 1200, 100, 80, 520);
            ctx.font = '80px monospace'; ctx.fillText(String(n).padStart(5, '0'), 180, 380);
          }, progress(p) { if (p < last || p < 0 || p > 1) throw new Error('bad progress'); last = p; }
        });
        if (last !== 1 || drawn !== frames || blob.type !== 'video/mp4') throw new Error('bad export result');
        await saveEncoded(name, Array.from(new Uint8Array(await blob.arrayBuffer())));
        results.push({name, frames, fps, bytes: blob.size, elapsedMs: Math.round(performance.now() - t)});
      }
      await film('short-30fps.mp4', 60, 30);
      await film('fractional-25fps.mp4', 113, 25);
      if (new URLSearchParams(location.search).has('long')) {
        await film('stress-52s-30fps.mp4', 1560, 30);
        await film('stress-72s-25fps.mp4', 1800, 25);
      }
      const controller = new AbortController(); let aborted = false;
      try {
        await FrameletEncoder.exportFilm({canvas, frames: 100, fps: 25, signal: controller.signal, draw(n) { if (n === 5) controller.abort(); }});
      } catch (error) { aborted = error.name === 'AbortError'; }
      if (!aborted) throw new Error('abort failed');
      await film('repeat-no-audio.mp4', 10, 25, false);
      return {support, results, aborted, userAgent: navigator.userAgent};
    });
    for (const entry of info.results) {
      const media = path.join(out, entry.name);
      const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', media], {encoding: 'utf8'}));
      const video = probe.streams.find(stream => stream.codec_type === 'video');
      const audio = probe.streams.find(stream => stream.codec_type === 'audio');
      assert(video.codec_name === 'h264', entry.name + ': missing H264');
      assert(Number(video.nb_read_frames) === entry.frames, entry.name + ': wrong frame count');
      assert(video.r_frame_rate === entry.fps + '/1', entry.name + ': wrong fps');
      assert(Math.abs(Number(video.duration) - entry.frames / entry.fps) < 1e-5, entry.name + ': wrong video duration');
      assert(Number(video.start_time) === 0, entry.name + ': wrong video start');
      if (!entry.name.includes('no-audio')) {
        assert(audio && audio.codec_name === 'aac' && audio.channels === 2 && audio.sample_rate === '48000', entry.name + ': wrong audio');
        assert(Math.abs(Number(audio.duration) - entry.frames / entry.fps) < 1e-5, entry.name + ': wrong audio duration');
        assert(Number(audio.start_time) === 0, entry.name + ': wrong audio start');
      } else assert(!audio, 'unexpected audio');
      // Decode both tracks fully: catches broken offsets, sample lengths and MP4 structures.
      execFileSync('ffmpeg', ['-v', 'error', '-i', media, '-f', 'null', '-'], {stdio: 'pipe'});
      const bytes = fs.readFileSync(media);
      assert(bytes.indexOf(Buffer.from('moov')) < bytes.indexOf(Buffer.from('mdat')), entry.name + ': not faststart');
      entry.probe = {video: {codec: video.codec_name, frames: video.nb_read_frames, fps: video.r_frame_rate, duration: video.duration, start: video.start_time}, audio: audio && {codec: audio.codec_name, rate: audio.sample_rate, channels: audio.channels, duration: audio.duration, start: audio.start_time}};
    }
    // Check the audible pulse starts/ends at the intended time after AAC delay trimming.
    const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(out, 'short-30fps.mp4'), '-map', '0:a:0', '-ac', '1', '-f', 'f32le', '-']);
    const samples = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
    let first = -1, last = -1;
    for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i]) > 0.02) { if (first < 0) first = i; last = i; }
    assert(Math.abs(first - 4800) < 24, 'AAC delay not trimmed: pulse begins at ' + first);
    assert(Math.abs(last - 14400) < 64, 'AAC tail not aligned: pulse ends at ' + last);
    assert(!log.length, 'browser errors: ' + log.join('; '));
    assert(!requests.length, 'external requests: ' + requests.join(', '));
    info.audioPulse = {first, last, expectedFirst: 4800, expectedLast: 14400};
    info.browserErrors = log; info.externalRequests = requests;
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(info, null, 2));
    console.log(JSON.stringify(info, null, 2));
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
