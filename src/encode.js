/* Framelet offline MP4 exporter. Original implementation; no runtime dependencies. */
(function (global) {
  'use strict';
  const AUDIO_RATE = 48000, AUDIO_CHANNELS = 2, AUDIO_BITRATE = 192000;
  const MOVIE_RATE = 90000, MAX_BYTES = 0x7fffffff;
  const calibration = new Map();
  const message = '此浏览器无法离线导出带音乐的 MP4。请用最新版桌面 Chrome，或使用本机导出工具。';
  const abortError = () => new DOMException('已取消导出', 'AbortError');
  function guard(signal) { if (signal && signal.aborted) throw abortError(); }
  function problem(text) { return new Error(text); }
  function audioConfig() { return { codec: 'mp4a.40.2', sampleRate: AUDIO_RATE, numberOfChannels: AUDIO_CHANNELS, bitrate: AUDIO_BITRATE }; }
  function videoConfig(width, height, fps, bitrate) {
    const area = width * height;
    const codec = area <= 1280 * 720 && fps <= 30 ? 'avc1.42001f' : area <= 1920 * 1080 && fps <= 30 ? 'avc1.420028' : area <= 1920 * 1080 ? 'avc1.42002a' : 'avc1.420033';
    return { codec, width, height, framerate: fps, bitrate: bitrate || Math.round(Math.max(2000000, Math.min(20000000, area * fps * 0.18))), latencyMode: 'realtime', hardwareAcceleration: 'prefer-hardware', avc: { format: 'avc' } };
  }
  function dimensions(width, height) {
    return Number.isInteger(width) && Number.isInteger(height) && width >= 16 && height >= 16 && !(width % 2) && !(height % 2) && width <= 4096 && height <= 4096 && width * height <= 3840 * 2160;
  }
  async function support(width, height, withAudio) {
    if (withAudio === undefined) withAudio = true;
    const no = reason => ({ ok: false, reason, format: 'mp4' });
    if (!dimensions(width, height)) return no('MP4 画布宽高须为 16–4096 之间的偶数，且总像素不超过 4K。');
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return no('此浏览器没有 WebCodecs 视频编码能力。请使用最新版桌面 Chrome，或本机导出工具。');
    try {
      if (!(await VideoEncoder.isConfigSupported(videoConfig(width, height, 30))).supported) return no('此设备不支持当前尺寸的 H.264 编码，请降低画布尺寸或使用本机导出工具。');
      if (withAudio) {
        if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined' || typeof AudioDecoder === 'undefined') return no(message);
        if (!(await AudioEncoder.isConfigSupported(audioConfig())).supported || !(await AudioDecoder.isConfigSupported(audioConfig())).supported) return no('此浏览器不支持 AAC 音频编码或解码，无法保留音乐导出 MP4。请使用 macOS 上的最新版 Chrome，或本机导出工具。');
      }
      return { ok: true, reason: '', format: 'mp4' };
    } catch (error) { return no('浏览器编码能力检查失败：' + error.message); }
  }
  function raceAbort(value, signal) {
    if (!signal) return Promise.resolve(value);
    guard(signal);
    return new Promise((resolve, reject) => {
      const cancel = () => { cleanup(); reject(abortError()); };
      const cleanup = () => signal.removeEventListener('abort', cancel);
      signal.addEventListener('abort', cancel, { once: true });
      Promise.resolve(value).then(result => { cleanup(); resolve(result); }, error => { cleanup(); reject(error); });
    });
  }
  async function queueRoom(encoder, limit, check) {
    while (encoder.encodeQueueSize >= limit) {
      check();
      await new Promise(resolve => {
        const finish = () => { clearTimeout(timer); encoder.removeEventListener('dequeue', finish); resolve(); };
        const timer = setTimeout(finish, 20);
        encoder.addEventListener('dequeue', finish, { once: true });
      });
    }
    check();
  }
  function close(codec) { if (codec && codec.state !== 'closed') { try { codec.close(); } catch (_) {} } }
  function copyDescription(config) {
    if (!config || !config.description) return null;
    const data = config.description;
    return (ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data)).slice();
  }
  function equal(a, b) { return a.length === b.length && a.every((value, i) => value === b[i]); }

  // WebCodecs does not expose AAC encoder priming. Measure this device's encoder /
  // decoder pair once with synthetic noise, then express the exact skip in elst.
  // This avoids hardcoding Apple's 2112-sample priming or shifting the soundtrack.
  async function measureAudioDelay(signal) {
    const key = AUDIO_RATE + ':' + AUDIO_CHANNELS + ':' + AUDIO_BITRATE;
    if (calibration.has(key)) return calibration.get(key);
    guard(signal);
    let encoder, decoder, failure, config;
    const encoded = [], decoded = [], length = 8192;
    let state = 0x6d2b79f5, low = 0;
    const reference = new Float32Array(length), planar = new Float32Array(length * 2);
    for (let i = 512; i < length - 512; i++) {
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      low = low * 0.35 + ((state >>> 0) / 0xffffffff - 0.5) * 0.45;
      reference[i] = planar[i] = planar[length + i] = low;
    }
    const check = () => { guard(signal); if (failure) throw failure; };
    try {
      encoder = new AudioEncoder({ output(chunk, metadata) {
        const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
        encoded.push({ data, timestamp: chunk.timestamp, duration: chunk.duration });
        if (metadata.decoderConfig) config = metadata.decoderConfig;
      }, error(error) { failure = error; } });
      encoder.configure(audioConfig());
      const input = new AudioData({ format: 'f32-planar', sampleRate: AUDIO_RATE, numberOfChannels: 2, numberOfFrames: length, timestamp: 0, data: planar });
      try { encoder.encode(input); } finally { input.close(); }
      await raceAbort(encoder.flush(), signal); check(); close(encoder);
      if (!config || !encoded.length) throw problem('AAC 校准没有收到编码数据。');
      decoder = new AudioDecoder({ output(data) {
        try {
          const samples = new Float32Array(data.numberOfFrames);
          data.copyTo(samples, { planeIndex: 0, format: 'f32-planar' }); decoded.push(samples);
        } finally { data.close(); }
      }, error(error) { failure = error; } });
      decoder.configure(config);
      for (const chunk of encoded) {
        check();
        decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: chunk.timestamp, duration: chunk.duration, data: chunk.data }));
      }
      await raceAbort(decoder.flush(), signal); check(); close(decoder);
      const samples = new Float32Array(decoded.reduce((n, part) => n + part.length, 0));
      let offset = 0; for (const part of decoded) { samples.set(part, offset); offset += part.length; }
      let best = -Infinity, delay = -1, energy = 0, decodedEnergy = 0;
      const start = 1024, end = 6144, maxDelay = Math.min(8192, samples.length - end);
      for (let i = start; i < end; i++) energy += reference[i] * reference[i];
      for (let d = 0; d <= maxDelay; d++) {
        let score = 0;
        for (let i = start; i < end; i++) score += reference[i] * samples[i + d];
        if (score > best) { best = score; delay = d; }
      }
      for (let i = start; i < end; i++) decodedEnergy += samples[i + delay] * samples[i + delay];
      check();
      if (delay < 0 || best / Math.sqrt(energy * decodedEnergy) < 0.65) throw problem('无法可靠校准此设备的 AAC 编码延迟，请使用本机导出工具。');
      calibration.set(key, delay);
      return delay;
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw problem('音乐编码初始化失败：' + error.message);
    } finally { close(encoder); close(decoder); }
  }

  // Small ISO BMFF writer. One compressed sample per chunk keeps all offsets
  // explicit. Only compressed data is retained; moov precedes mdat (fast start).
  const bytes = (...values) => new Uint8Array(values);
  const zeros = count => new Uint8Array(count);
  const str = value => new TextEncoder().encode(value);
  function u16(value) { return bytes(value >>> 8, value); }
  function u32(value) { return bytes(value >>> 24, value >>> 16, value >>> 8, value); }
  function cat(...parts) {
    parts = parts.flat();
    const result = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
    let at = 0; for (const part of parts) { result.set(part, at); at += part.length; } return result;
  }
  function box(type, ...parts) { const content = cat(...parts); return cat(u32(8 + content.length), str(type), content); }
  function full(type, flags, ...parts) { return box(type, u32(flags), ...parts); }
  const matrix = () => cat(u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000));
  function descriptor(type, data) {
    let size = data.length, fields = [size & 0x7f];
    while ((size >>>= 7)) fields.unshift((size & 0x7f) | 0x80);
    return cat(bytes(type, ...fields), data);
  }
  function sampleDescription(track) {
    if (track.kind === 'video') return box('avc1', zeros(6), u16(1), zeros(16), u16(track.width), u16(track.height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff), box('avcC', track.description));
    const codec = descriptor(4, cat(bytes(0x40, 0x15), zeros(3), u32(AUDIO_BITRATE), u32(AUDIO_BITRATE), descriptor(5, track.description)));
    const esds = full('esds', 0, descriptor(3, cat(u16(track.id), bytes(0), codec, descriptor(6, bytes(2)))));
    return box('mp4a', zeros(6), u16(1), zeros(8), u16(2), u16(16), u16(0), u16(0), u32(AUDIO_RATE * 65536), esds);
  }
  function sampleTable(track) {
    const samples = track.samples, runs = [];
    for (const sample of samples) {
      const last = runs[runs.length - 1];
      if (last && last.duration === sample.duration) last.count++;
      else runs.push({ count: 1, duration: sample.duration });
    }
    const stts = full('stts', 0, u32(runs.length), runs.map(run => cat(u32(run.count), u32(run.duration))));
    const stsc = full('stsc', 0, u32(1), u32(1), u32(1), u32(1));
    const stsz = full('stsz', 0, u32(0), u32(samples.length), samples.map(sample => u32(sample.data.length)));
    const stco = full('stco', 0, u32(samples.length), samples.map(sample => u32(sample.offset || 0)));
    const stss = track.kind === 'video' ? full('stss', 0, u32(samples.filter(sample => sample.key).length), samples.map((sample, i) => sample.key ? u32(i + 1) : null).filter(Boolean)) : zeros(0);
    return box('stbl', full('stsd', 0, u32(1), sampleDescription(track)), stts, stsc, stsz, stco, stss);
  }
  function trackBox(track, movieDuration) {
    const video = track.kind === 'video';
    const tkhd = full('tkhd', 7, u32(0), u32(0), u32(track.id), u32(0), u32(movieDuration), zeros(8), u16(0), u16(0), u16(video ? 0 : 0x100), u16(0), matrix(), u32(video ? track.width * 65536 : 0), u32(video ? track.height * 65536 : 0));
    const edit = video ? zeros(0) : box('edts', full('elst', 0, u32(1), u32(movieDuration), u32(track.delay), u16(1), u16(0)));
    const mdhd = full('mdhd', 0, u32(0), u32(0), u32(track.timescale), u32(track.samples.reduce((n, sample) => n + sample.duration, 0)), u16(0x55c4), u16(0));
    const hdlr = full('hdlr', 0, u32(0), str(video ? 'vide' : 'soun'), zeros(12), str(video ? 'Framelet video\0' : 'Framelet music\0'));
    const header = video ? full('vmhd', 1, zeros(8)) : full('smhd', 0, zeros(4));
    const dinf = box('dinf', full('dref', 0, u32(1), full('url ', 1)));
    return box('trak', tkhd, edit, box('mdia', mdhd, hdlr, box('minf', header, dinf, sampleTable(track))));
  }
  function movieBox(tracks, duration) {
    const mvhd = full('mvhd', 0, u32(0), u32(0), u32(MOVIE_RATE), u32(duration), u32(0x10000), u16(0x100), zeros(10), matrix(), zeros(24), u32(tracks.length + 1));
    return box('moov', mvhd, ...tracks.map(track => trackBox(track, duration)));
  }
  function mux(tracks, duration, check) {
    check();
    const ftyp = box('ftyp', str('isom'), u32(0x200), str('isomiso2avc1mp41'));
    let moov = movieBox(tracks, duration);
    const interleaved = tracks.flatMap(track => track.samples.map((sample, i) => ({ sample, time: (i * sample.duration - (track.delay || 0)) / track.timescale, id: track.id })));
    interleaved.sort((a, b) => a.time - b.time || a.id - b.id);
    let offset = ftyp.length + moov.length + 8;
    const data = [];
    for (const item of interleaved) { item.sample.offset = offset; offset += item.sample.data.length; data.push(item.sample.data); }
    if (offset > MAX_BYTES) throw problem('影片超过浏览器内存导出限制，请降低码率或使用本机导出工具。');
    moov = movieBox(tracks, duration);
    check();
    return new Blob([ftyp, moov, u32(8 + data.reduce((n, part) => n + part.length, 0)), str('mdat'), ...data], { type: 'video/mp4' });
  }

  async function exportFilm(options) {
    const { canvas, frames, draw, audio = null, signal, progress = function () {}, bitrate } = options || {};
    const fps = options && options.fps !== undefined ? options.fps : 25;
    if (!canvas || !dimensions(canvas.width, canvas.height)) throw problem('导出画布尺寸无效，请使用偶数宽高。');
    if (!Number.isInteger(fps) || fps < 1 || fps > 60 || MOVIE_RATE % fps) throw problem('导出帧率须为可精确计时的整数（推荐 25 或 30 fps）。');
    if (!Number.isInteger(frames) || frames < 1 || frames / fps > 3600) throw problem('导出帧数无效，最长支持一小时。');
    if (typeof draw !== 'function' || typeof progress !== 'function') throw problem('导出需要 draw 函数和可选 progress 函数。');
    if (bitrate !== undefined && (!Number.isFinite(bitrate) || bitrate < 100000 || bitrate > 100000000)) throw problem('视频码率须为 100000–100000000 bit/s。');
    if (audio && (audio.sampleRate !== AUDIO_RATE || audio.numberOfChannels !== 2 || !Number.isInteger(audio.length) || typeof audio.getChannelData !== 'function')) throw problem('音乐须先转换为 48 kHz 双声道 AudioBuffer。');
    guard(signal);
    const ability = await raceAbort(support(canvas.width, canvas.height, !!audio), signal);
    if (!ability.ok) throw problem(ability.reason);
    let failure, videoEncoder, audioEncoder, byteCount = 0;
    const tracks = [], movieDuration = frames * (MOVIE_RATE / fps);
    const video = { id: 1, kind: 'video', width: canvas.width, height: canvas.height, timescale: MOVIE_RATE, samples: [], description: null };
    tracks.push(video);
    const check = () => { guard(signal); if (failure) throw failure; };
    const cancel = () => { close(videoEncoder); close(audioEncoder); };
    const keep = (chunk, metadata, track, duration) => {
      if (failure || (signal && signal.aborted)) return;
      try {
        const description = copyDescription(metadata && metadata.decoderConfig);
        if (description) {
          if (track.description && !equal(track.description, description)) throw problem('编码器在导出中改变了格式，请重试或使用本机导出工具。');
          track.description = description;
        }
        const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); byteCount += data.length;
        if (byteCount > MAX_BYTES - 10000000) throw problem('压缩影片超过 2 GB，请降低码率或使用本机导出工具。');
        if (track.kind === 'video' && Math.abs(chunk.timestamp - Math.round(track.samples.length * 1e6 / fps)) > 2) throw problem('此设备的视频编码器重排了帧，无法保证时间精度，请使用本机导出工具。');
        track.samples.push({ data, duration, key: chunk.type === 'key' });
      } catch (error) { failure = error; }
    };
    if (signal) signal.addEventListener('abort', cancel, { once: true });
    try {
      progress(0);
      if (audio) {
        const delay = await measureAudioDelay(signal); check();
        const track = { id: 2, kind: 'audio', timescale: AUDIO_RATE, delay, description: null, samples: [] }; tracks.push(track);
        audioEncoder = new AudioEncoder({ output: (chunk, metadata) => keep(chunk, metadata, track, 1024), error: error => { failure = problem('AAC 音乐编码失败：' + error.message); } });
        audioEncoder.configure(audioConfig());
        const totalSamples = Math.round(frames * AUDIO_RATE / fps);
        const channels = [audio.getChannelData(0), audio.getChannelData(1)];
        for (let start = 0; start < totalSamples; start += 4096) {
          await queueRoom(audioEncoder, 4, check);
          const count = Math.min(4096, totalSamples - start), data = new Float32Array(count * 2);
          for (let channel = 0; channel < 2; channel++) {
            const available = Math.max(0, Math.min(count, audio.length - start));
            if (available) data.set(channels[channel].subarray(start, start + available), channel * count);
          }
          const input = new AudioData({ format: 'f32-planar', sampleRate: AUDIO_RATE, numberOfChannels: 2, numberOfFrames: count, timestamp: Math.round(start * 1e6 / AUDIO_RATE), data });
          try { audioEncoder.encode(input); } finally { input.close(); }
          progress(0.08 * Math.min(1, (start + count) / totalSamples));
        }
        await raceAbort(audioEncoder.flush(), signal); check(); close(audioEncoder);
        if (!track.description || track.samples.length * 1024 < delay + totalSamples) throw problem('AAC 输出长度不足，无法完整保留配乐，请使用本机导出工具。');
      }
      const config = videoConfig(canvas.width, canvas.height, fps, bitrate);
      if (!(await VideoEncoder.isConfigSupported(config)).supported) throw problem('此设备不支持所选 H.264 参数，请降低分辨率、帧率或码率。');
      check();
      videoEncoder = new VideoEncoder({ output: (chunk, metadata) => keep(chunk, metadata, video, MOVIE_RATE / fps), error: error => { failure = problem('H.264 视频编码失败：' + error.message); } });
      videoEncoder.configure(config);
      const base = audio ? 0.08 : 0;
      for (let frame = 0; frame < frames; frame++) {
        await queueRoom(videoEncoder, 4, check);
        await raceAbort(draw(frame), signal); check();
        if (canvas.width !== video.width || canvas.height !== video.height) throw problem('导出期间画布尺寸发生变化，请重试。');
        const timestamp = Math.round(frame * 1e6 / fps);
        const picture = new VideoFrame(canvas, { timestamp, duration: Math.round((frame + 1) * 1e6 / fps) - timestamp, alpha: 'discard' });
        try { videoEncoder.encode(picture, { keyFrame: frame % (fps * 2) === 0 }); } finally { picture.close(); }
        progress(base + (0.96 - base) * (frame + 1) / frames);
      }
      await raceAbort(videoEncoder.flush(), signal); check(); close(videoEncoder);
      if (video.samples.length !== frames || !video.description || !video.samples[0].key) throw problem('视频编码结果不完整，请重试或使用本机导出工具。');
      progress(0.98); check();
      const blob = mux(tracks, movieDuration, check);
      check(); progress(1); check();
      return blob;
    } catch (error) {
      if (signal && signal.aborted) throw abortError();
      throw error;
    } finally {
      if (signal) signal.removeEventListener('abort', cancel);
      close(videoEncoder); close(audioEncoder);
      for (const track of tracks) track.samples.length = 0;
    }
  }
  global.FrameletEncoder = Object.freeze({ support, exportFilm });
})(window);
