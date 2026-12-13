/* Synthetic error / cancellation / repeatability and file:// playback checks. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const playwright = require(process.env.FRAMELET_PLAYWRIGHT || 'playwright-core');
const out = process.env.FRAMELET_TEST_OUT || path.resolve(__dirname, '../dist/encode-test');
(async () => {
  fs.mkdirSync(out, {recursive: true});
  const fixture = path.join(out, 'failure-harness.html');
  fs.writeFileSync(fixture, '<!doctype html><canvas width="320" height="180"></canvas>');
  const browser = await playwright.chromium.launch({executablePath: process.env.FRAMELET_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--disable-background-networking']});
  const page = await browser.newPage(); const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('file://' + fixture);
  await page.addScriptTag({path: path.resolve(__dirname, '../src/encode.js')});
  try {
    const result = await page.evaluate(async () => {
      const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
      const audio = new AudioBuffer({length: 96000, numberOfChannels: 2, sampleRate: 48000});
      const report = {};
      const expect = (value, text) => { if (!value) throw new Error(text); };
      async function rejects(options, match) {
        try { await FrameletEncoder.exportFilm({canvas, frames: 20, fps: 25, draw() {}, ...options}); }
        catch (error) { expect(match.test(error.name + ': ' + error.message), 'wrong error: ' + error); return true; }
        throw new Error('Expected export to reject');
      }
      const original = AudioEncoder.isConfigSupported;
      try {
        AudioEncoder.isConfigSupported = async () => ({supported: false});
        const support = await FrameletEncoder.support(320, 180, true);
        expect(!support.ok && /AAC/.test(support.reason), 'missing AAC must be explicit');
        expect((await FrameletEncoder.support(320, 180, false)).ok, 'intentional mute must remain available');
        report.missingAAC = await rejects({audio}, /AAC/);
      } finally { AudioEncoder.isConfigSupported = original; }
      const before = new AbortController(); before.abort();
      report.abortBeforeStart = await rejects({signal: before.signal}, /AbortError/);
      const during = new AbortController();
      report.abortAsyncDraw = await rejects({signal: during.signal, draw() {setTimeout(() => during.abort(), 10); return new Promise(() => {});}}, /AbortError/);
      const musicAbort = new AbortController(); setTimeout(() => musicAbort.abort(), 10);
      report.abortWithMusic = await rejects({audio, signal: musicAbort.signal}, /AbortError/);
      report.drawError = await rejects({draw(n) {if (n === 3) throw new Error('test draw failure');}}, /test draw failure/);
      report.progressError = await rejects({progress(p) {if (p > .1) throw new Error('test progress failure');}}, /test progress failure/);
      report.audioFormat = await rejects({audio: new AudioBuffer({length: 44100, numberOfChannels: 2, sampleRate: 44100})}, /48 kHz/);
      report.canvasResize = await rejects({draw(n) {if (n === 1) canvas.width = 322;}}, /画布尺寸/);
      canvas.width = 320;
      for (const fps of [25, 30]) {
        const blob = await FrameletEncoder.exportFilm({canvas, frames: 1, fps, audio, draw() {ctx.fillRect(0, 0, 320, 180);}});
        expect(blob.size > 0 && blob.type === 'video/mp4', 'repeat after error failed');
      }
      report.repeatAfterFailures = true;
      // Generate an independent film, so this test can also run in an empty directory.
      try {
        const url = URL.createObjectURL(await FrameletEncoder.exportFilm({
          canvas, frames: 60, fps:30, audio, draw(n) {ctx.fillRect(n, 0, 20, 180);}
        }));
        const video = document.createElement('video'); video.preload = 'auto'; video.muted = true;
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('playback metadata timeout')), 8000);
          video.onloadeddata = () => {clearTimeout(timer); resolve();};
          video.onerror = () => {clearTimeout(timer); reject(new Error('playback error: ' + (video.error && video.error.message)));};
          video.src = url; video.load();
        });
        expect(video.videoWidth === 320 && video.videoHeight === 180 && video.duration === 2, 'wrong playback metadata');
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('playback seek timeout')), 8000);
          video.onseeked = () => {clearTimeout(timer); resolve();}; video.currentTime = 1.99;
        });
        ctx.drawImage(video, 0, 0, 320, 180);
        expect(video.readyState >= 2, 'last frame could not be decoded');
        video.removeAttribute('src'); video.load();URL.revokeObjectURL(url);
        report.playbackAndSeek = true;
      } catch (error) { throw new Error('Generated MP4 playback test: ' + error.message); }
      return report;
    });
    if (errors.length) throw new Error(errors.join('; '));
    console.log(JSON.stringify(result, null, 2));
    fs.writeFileSync(path.join(out, 'failure-report.json'), JSON.stringify(result, null, 2));
  } finally {await browser.close();}
})().catch(error => {console.error(error); process.exitCode = 1;});
