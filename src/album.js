/* Framelet — 52-second album. Canvas coordinates are 1920 × 1080. */
(function (global) {
  'use strict';

  var W = 1920, H = 1080, X = 960, Y = 540;
  var C = { bg: '#f8f7f3', ink: '#201f1c', rust: '#c85d3e', gray: '#76746c', white: '#fff', purple: '#8861b1', blue: '#3a76b0', olive: '#637847' };
  var fonts = {
    s: '"Songti SC","STSong","Noto Serif CJK SC",serif',
    sb: '"Songti SC","STSong","Noto Serif CJK SC",serif',
    p: '"PingFang SC","Noto Sans CJK SC",sans-serif',
    en: 'Baskerville,Georgia,serif',
    it: 'Baskerville,Georgia,serif',
    mono: 'Menlo,Consolas,monospace'
  };
  var planCache = Object.create(null);
  var backgroundSlots = null;
  var textWidths = new Map();
  var originalStarts = [36, 36.98, 37.8, 38.4, 39.43, 40.04, 40.55, 41.06, 41.96, 43.2, 44.45];
  var moves = [
    [15.77, 18.20, 4, 1, 1, 0.372],
    [19.37, 20.65, 3, 2, 1, 0.62],
    [22.48, 23.65, 4, 3, 1, 0.615],
    [24.88, 26.30, 2, 3, 1.09, 0.50],
    [27.43, 28.53, 2, 4, 1.08, 0.69]
  ];
  var focusCells = [[2, 1], [4, 1], [3, 2], [4, 3], [2, 3], [2, 4]];
  var cellCounts = [
    [3, 2, 3, 2, 3, 3],
    [2, 3, 1, 3, 2, 3],
    [3, 2, 2, 3, 2, 2],
    [3, 3, 1, 2, 3, 2],
    [2, 2, 1, 3, 2, 3],
    [3, 2, 2, 2, 3, 1]
  ];

  function sat(n) { return Math.max(0, Math.min(1, n)); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function smooth(t, a, b) { var u = sat((t - a) / (b - a)); return u * u * (3 - 2 * u); }
  function ease(t, a, b, p) { var u = sat((t - a) / (b - a)); p = p || 3; var x = Math.pow(u, p); return x / (x + Math.pow(1 - u, p)); }
  function out(t, a, b) { return 1 - Math.pow(1 - sat((t - a) / (b - a)), 3); }
  function bean(t, a, b) { var u = sat((t - a) / (b - a)); return 1 + (u - 1) * (u - 1) * (2.3 * u - 1); }
  function pulse(t, at, sd) { var u = (t - at) / (sd || 0.065); return Math.exp(-u * u); }
  function curve(t, points) {
    for (var n = 0; n < points.length - 1; n++) {
      if (t < points[n + 1][0]) return lerp(points[n][1], points[n + 1][1], smooth(t, points[n][0], points[n + 1][0]));
    }
    return points[points.length - 1][1];
  }
  function mod(n, m) { return ((n % m) + m) % m; }
  function cameraAt(t) {
    var cx = 2, cy = 1, sc = 1;
    for (var n = 0; n < moves.length; n++) {
      var m = moves[n];
      if (t < m[0]) break;
      var p = sat((t - m[0]) / (m[1] - m[0]));
      var k = ease(p, 0.13, 0.89, 1.94);
      cx = lerp(cx, m[2], k); cy = lerp(cy, m[3], k);
      sc = curve(p, [[0, sc], [0.345, m[5]], [0.62, m[5]], [1, m[4]]]);
    }
    if (t > 28.53) sc += 0.024 * smooth(t, 28.53, 31.7);
    return { x: cx, y: cy, scale: sc };
  }

  // All indexes are zero based. The tail is reserved for the recurring subject.
  // Background slots are ranked by usable screen area, so a large collection
  // is represented by actual photographs rather than slivers at the edge.
  function mapping(count) {
    count = Math.max(1, Math.floor(Number(count) || 1));
    if (planCache[count]) return planCache[count];
    var tailCount = Math.min(11, Math.ceil(count * 0.26));
    var bodyCount = Math.max(1, count - tailCount);
    var body = [], tail = [], orbit = [], gallery = [], wall = [], starts = [];
    for (var n = 0; n < bodyCount; n++) body.push(n);
    for (n = count - tailCount; n < count; n++) tail.push(n);
    for (n = 0; n < Math.min(18, bodyCount); n++) orbit.push(n);
    for (n = -1; n < 5; n++) gallery.push(mod(n, bodyCount));
    for (var row = 0; row < 6; row++) { wall[row] = []; for (var col = 0; col < 6; col++) wall[row][col] = null; }
    wall[1][2] = [gallery[4]];
    var next = 4;
    for (n = 1; n < focusCells.length; n++) {
      var p = focusCells[n], cell = [];
      for (var j = 0; j < cellCounts[p[1]][p[0]]; j++) cell.push(mod(next++, bodyCount));
      wall[p[1]][p[0]] = cell;
    }
    var ordered = backgroundSlots || [];
    for (row = 0; row < 6; row++) for (col = 0; col < 6; col++) {
      if (wall[row][col]) continue;
      var length = cellCounts[row][col]; wall[row][col] = new Array(length);
      if (backgroundSlots) continue;
      for (var slot = 0; slot < length; slot++) {
        var best = 0, first = 100;
        for (var t = 16; t < 28.5; t += 0.10) {
          var cam = cameraAt(t), sc = cam.scale;
          var alpha = smooth(t, 15.76, 16.21) * (1 - smooth(t, 28.03, 28.57));
          if (t > 16.33) alpha *= 1 - smooth(sc, 0.75, 0.985);
          if (alpha < 0.4) continue;
          var cy = Y + (row - cam.y) * 910 * sc;
          var height = Math.max(0, Math.min(H, cy + 420 * sc) - Math.max(0, cy - 420 * sc));
          // Two-card arrangements change with aspect ratio. Rank them using
          // the smaller visible width of both possible offsets.
          var offsets = length === 3 ? [(slot - 1) * 578] : length === 2 ? [(slot ? 1 : -1) * 298.5, (slot ? 1 : -1) * 573.5] : [0];
          var width = (length === 3 ? 546 : length === 2 ? 565 : 1412) * sc, visible = Infinity;
          offsets.forEach(function (offset) {
            var cx = X + ((col - cam.x) * 1792 + offset) * sc;
            visible = Math.min(visible, Math.max(0, Math.min(W, cx + width / 2) - Math.max(0, cx - width / 2)) * height);
          });
          best = Math.max(best, visible); if (visible > 30000) first = Math.min(first, t);
        }
        ordered.push({ x: col, y: row, slot: slot, score: best, first: first });
      }
    }
    if (!backgroundSlots) {
      ordered.sort(function (a, b) { return b.score - a.score || a.first - b.first || a.y - b.y || a.x - b.x || a.slot - b.slot; });
      backgroundSlots = ordered;
    }
    // The first eighteen positions have already appeared in the opening ring.
    next = Math.min(18, bodyCount);
    ordered.forEach(function (p) { wall[p.y][p.x][p.slot] = mod(next++, bodyCount); });
    for (n = 0; n < tail.length; n++) {
      var f = tail.length === 1 ? 0 : n * 10 / (tail.length - 1), lo = Math.floor(f), hi = Math.min(10, lo + 1);
      starts.push(lerp(originalStarts[lo], originalStarts[hi], f - lo));
    }
    var scenes = [
      { start: 0, end: 8.1, type: 'orbit', indexes: orbit.slice() },
      { start: 8.1, end: 15.75, type: 'gallery', indexes: gallery.slice() },
      { start: 15.75, end: 32, type: 'wall', indexes: body.slice() },
      { start: 35.14, end: 46.73, type: 'recurring', indexes: tail.slice(), starts: starts.slice() }
    ];
    var plan = { count: count, body: body, recurring: tail, orbit: orbit, gallery: gallery, wall: wall, recurringStarts: starts, focusCells: focusCells, scenes: scenes };
    // Protect the cached plan from accidental edits in the editor panel.
    function freeze(value) { if (value && typeof value === 'object') { Object.keys(value).forEach(function (k) { freeze(value[k]); }); Object.freeze(value); } return value; }
    return (planCache[count] = freeze(plan));
  }

  function render(ctx, t, env) {
    if (!ctx || !env || !env.items || !env.items.length || typeof env.photo !== 'function') return;
    t = Math.max(0, Math.min(52, Number(t) || 0));
    var plan = mapping(env.items.length), text = env.text || {};
    function value(key) { return text[key] == null ? '' : String(text[key]); }
    function item(i) { return typeof env.item === 'function' ? env.item(i) : env.items[mod(Math.floor(i), env.items.length)]; }
    function group(x, y, scale, deg) { ctx.save(); ctx.translate(x, y); ctx.scale(scale == null ? 1 : scale, scale == null ? 1 : scale); if (deg) ctx.rotate(deg * Math.PI / 180); }
    function end() { ctx.restore(); }
    function pathRect(x, y, w, h, r) {
      var l = x - w / 2, top = y - h / 2, right = x + w / 2, bottom = y + h / 2;
      r = Math.max(0, Math.min(r || 0, w / 2, h / 2));
      ctx.beginPath(); ctx.moveTo(l + r, top); ctx.lineTo(right - r, top); ctx.quadraticCurveTo(right, top, right, top + r);
      ctx.lineTo(right, bottom - r); ctx.quadraticCurveTo(right, bottom, right - r, bottom); ctx.lineTo(l + r, bottom);
      ctx.quadraticCurveTo(l, bottom, l, bottom - r); ctx.lineTo(l, top + r); ctx.quadraticCurveTo(l, top, l + r, top); ctx.closePath();
    }
    function box(x, y, w, h, r, color, a, stroke) {
      if (a <= 0 || w <= 0 || h <= 0) return;
      ctx.save(); ctx.globalAlpha *= sat(a == null ? 1 : a); pathRect(x, y, w, h, r);
      if (stroke) { ctx.strokeStyle = color; ctx.lineWidth = stroke; ctx.stroke(); } else { ctx.fillStyle = color; ctx.fill(); } ctx.restore();
    }
    function circ(x, y, r, color, a) { if (a <= 0 || r <= 0) return; ctx.save(); ctx.globalAlpha *= sat(a == null ? 1 : a); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    function line(x, y, xx, yy, color, a, width) { if (a <= 0) return; ctx.save(); ctx.globalAlpha *= sat(a); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(xx, yy); ctx.stroke(); ctx.restore(); }
    function shade(x, y, w, h, r, a, scale) {
      if (a < 0.005) return;
      // Canvas shadow distances ignore the current transform. Convert their
      // logical units explicitly so thumbnails and 1080p exports match.
      var transform = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
      var pixelScale = transform && Number.isFinite(transform.a) ? Math.hypot(transform.a, transform.b) : 1;
      ctx.save(); ctx.globalAlpha *= sat(a); ctx.shadowColor = 'rgba(48,41,31,.18)'; ctx.shadowBlur = 26 * (scale || 1) * pixelScale; ctx.shadowOffsetY = 12 * (scale || 1) * pixelScale;
      pathRect(x, y, w, h, r); ctx.fillStyle = C.bg; ctx.fill(); ctx.restore();
    }
    function fontString(size, key) { return (key === 'it' ? 'italic ' : '') + (key === 'sb' ? '700 ' : '400 ') + size.toFixed(3) + 'px ' + (fonts[key] || fonts.s); }
    function measure(s, size, key, track) {
      var fs = fontString(size, key), cacheKey = fs + '|' + (track || 0) + '|' + s;
      if (textWidths.has(cacheKey)) return textWidths.get(cacheKey);
      ctx.save(); ctx.font = fs;
      var chars = Array.from(s), w = 0;
      if (track) chars.forEach(function (c) { w += ctx.measureText(c).width; }); else w = ctx.measureText(s).width;
      ctx.restore(); w += Math.max(0, chars.length - 1) * (track || 0);
      if (textWidths.size > 1600) textWidths.clear(); textWidths.set(cacheKey, w); return w;
    }
    function fit(s, size, key, maxWidth, track) { return size * Math.min(1, maxWidth / Math.max(1, measure(s, size, key, track))); }
    function txt(s, x, y, size, key, color, alpha, align, track, maxWidth) {
      if (!s || alpha < 0.002) return;
      key = key || 's'; color = color || C.ink; alpha = alpha == null ? 1 : alpha; align = align == null ? 0.5 : align; track = track || 0;
      s = String(s); if (maxWidth) { var base = size; size = fit(s, size, key, maxWidth, track); track *= size / base; }
      ctx.save(); ctx.font = fontString(size, key); ctx.fillStyle = color; ctx.globalAlpha *= sat(alpha); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      y += size * (key === 'en' || key === 'it' ? 0.32 : key === 'mono' ? 0.36 : 0.35);
      x -= measure(s, size, key, track) * align;
      if (track) Array.from(s).forEach(function (ch) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + track; }); else ctx.fillText(s, x, y);
      ctx.restore();
    }
    function phrase(s, start, x, y, size, alpha, step, maxWidth) {
      if (!s || alpha < 0.002) return;
      size = fit(s, size, 's', maxWidth || 1620, 1);
      var chars = Array.from(s), width = measure(s, size, 's', 1), left = x - width / 2;
      // Keep arbitrary-length text within its cue without changing scene timing.
      step = Math.min(step, 1.5 / Math.max(1, chars.length));
      chars.forEach(function (ch, n) { var z = out(t, start + n * step, start + n * step + 0.28); txt(ch, left, y + 18 * (1 - z), size, 's', C.ink, alpha * z, 0); left += measure(ch, size, 's') + 1; });
    }
    function arrow(x, y, color, alpha, scale, dir) {
      if (alpha < 0.002) return; dir = dir || 1; group(x, y, scale || 1);
      ctx.save(); ctx.globalAlpha *= sat(alpha); ctx.beginPath(); ctx.moveTo(0, 0);
      [[3, 36], [11.5, 27], [20, 45], [26.8, 41.7], [18.3, 23.2], [31, 23.5]].forEach(function (p) { ctx.lineTo(p[0] * dir, p[1]); });
      ctx.closePath(); ctx.lineJoin = 'round'; ctx.strokeStyle = C.white; ctx.lineWidth = 5; ctx.stroke(); ctx.fillStyle = color; ctx.fill(); ctx.restore(); end();
    }
    function marker(s, x, y, color, z, dx, dy, size) {
      if (z <= 0.001 || !s) return;
      var fontSize = fit(s, 27, 'p', 300, 0), w = Math.min(342, measure(s, fontSize, 'p') + 42);
      group(x, y, size * (0.7 + 0.3 * z)); ctx.scale(dx, dy); ctx.save(); ctx.globalAlpha *= sat(z);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(10, 30); ctx.lineTo(16, 16); ctx.lineTo(30, 10); ctx.closePath();
      ctx.strokeStyle = C.bg; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = color; ctx.fill(); ctx.restore(); end();
      x += dx * (w / 2 + 27) * size; y += dy * 54 * size;
      group(x, y, size * z); box(0, 0, w, 51, 14, color, z); txt(s, 0, -1, fontSize, 'p', C.white, z); end();
    }
    function camera(x, y, z, alpha, deg) {
      if (alpha < 0.005) return; group(x, y, z, deg); ctx.save(); ctx.globalAlpha *= sat(alpha);
      ctx.beginPath(); ctx.moveTo(-39, -25); ctx.lineTo(-22, -25); ctx.lineTo(-15, -35); ctx.lineTo(12, -35); ctx.lineTo(20, -25); ctx.lineTo(39, -25);
      ctx.quadraticCurveTo(47, -25, 47, -16); ctx.lineTo(47, 20); ctx.quadraticCurveTo(47, 30, 37, 30); ctx.lineTo(-38, 30); ctx.quadraticCurveTo(-47, 30, -47, 20); ctx.lineTo(-47, -15); ctx.quadraticCurveTo(-47, -25, -39, -25); ctx.closePath(); ctx.fillStyle = C.rust; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 2, 16, 0, Math.PI * 2); ctx.strokeStyle = C.bg; ctx.lineWidth = 5; ctx.stroke(); ctx.restore(); circ(32, -12, 3.8, C.bg, alpha); end();
    }
    function heart(x, y, z, alpha, fill) {
      group(x, y, z); ctx.save(); ctx.globalAlpha *= sat(alpha); ctx.beginPath(); ctx.moveTo(0, 19);
      ctx.bezierCurveTo(-4, 16, -22, 5, -22, -7); ctx.bezierCurveTo(-22, -21, -7, -24, 0, -13); ctx.bezierCurveTo(7, -24, 22, -21, 22, -7); ctx.bezierCurveTo(22, 5, 4, 16, 0, 19); ctx.closePath();
      ctx.strokeStyle = fill ? C.rust : C.ink; ctx.lineWidth = 3; ctx.stroke(); if (fill) { ctx.fillStyle = C.rust; ctx.fill(); } ctx.restore(); end();
    }
    function photo(i, x, y, w, h, options) {
      options = options || {}; var alpha = options.alpha == null ? 1 : options.alpha;
      if (w < 1 || h < 1 || alpha < 0.004 || x + w * 0.7 < 0 || y + h * 0.7 < 0 || x - w * 0.7 > W || y - h * 0.7 > H) return;
      var r = Math.min(options.radius == null ? 24 : options.radius, w * 0.28, h * 0.28);
      if (options.angle) group(x, y, 1, options.angle);
      var px = options.angle ? 0 : x, py = options.angle ? 0 : y;
      if (options.shadow !== 0) shade(px, py, w, h, r, alpha * (options.shadow == null ? 0.78 : options.shadow), Math.min(1, Math.max(0.3, w / 900)));
      env.photo(i, px, py, w, h, { radius: r, alpha: alpha, zoom: options.zoom == null ? 1 : options.zoom, time: options.time == null ? null : options.time });
      box(px, py, w, h, r, '#392f23', 0.085 * alpha, 1.2);
      if (options.angle) end();
    }
    function windowmark(x, y, scale, alpha, peek) {
      if (alpha <= 0 || scale <= 0) return; group(x, y, scale);
      box(0, -3, 105, 96, 9, C.rust, alpha, 7.5); line(-61, 47, 61, 47, C.rust, alpha, 8.5); line(1, -49, 1, 43, C.rust, alpha, 6.5);
      box(26, -3, 36, 79, 2, C.rust, 0.14 * alpha); line(15, -13, 28, -26, C.rust, 0.85 * alpha, 4.5); line(19, 3, 37, -15, C.rust, 0.85 * alpha, 4.5);
      ctx.save(); ctx.beginPath(); ctx.rect(-48, -42, 44, 85); ctx.clip(); group(-23, 26 + 45 * (1 - peek), 0.87);
      ctx.save(); ctx.globalAlpha *= sat(alpha); ctx.beginPath(); ctx.moveTo(-21, 18); ctx.quadraticCurveTo(-28, 3, -20, -21); ctx.lineTo(-8, -12); ctx.quadraticCurveTo(0, -14, 7, -12); ctx.lineTo(20, -22); ctx.quadraticCurveTo(28, 2, 20, 20); ctx.lineTo(-20, 22); ctx.closePath(); ctx.fillStyle = C.rust; ctx.fill(); ctx.restore();
      circ(-9, 1, 2.6, C.bg, alpha); circ(9, 1, 2.6, C.bg, alpha); end(); ctx.restore(); end();
    }
    function tabs() {
      var a = out(t, 7.47, 8.2) * (1 - smooth(t, 15.2, 15.74)); if (a < 0.003) return;
      var k = bean(t, 11.46, 11.98), b = pulse(t, 11.46), labels = [value('tabA'), value('tabB')];
      var labelSize = Math.min(fit(labels[0], 39, 'p', 170, 2), fit(labels[1], 39, 'p', 170, 2));
      group(960, 105 - 55 * (1 - a), (0.86 + 0.14 * a) * (1 - 0.045 * b));
      shade(0, 0, 406, 94, 26, a, 1); box(0, 0, 406, 94, 26, '#eeede6', a); box(0, 0, 406, 94, 26, '#cfcdc6', a, 1.2); box(-98 + 196 * k, 0, 194, 81, 22, C.white, a);
      labels.forEach(function (label, j) { txt(label, -98 + j * 196, -2, labelSize, 'p', C.ink, a * (1 - 0.45 * Math.abs(j - k)), 0.5, 2, 170); }); end();
      if (t > 10.38 && t < 12.39) { var h = out(t, 10.38, 11.31), d = smooth(t, 11.58, 12.39); arrow(lerp(1320, 1091, h) + 123 * d, lerp(360, 113, h) + 160 * d - 35 * Math.sin(Math.PI * h), C.ink, smooth(t, 10.38, 10.71) * (1 - d), 1.38 - 0.25 * b); }
    }
    function intro() {
      if (t < 3.72) {
        var a = 1 - smooth(t, 3.12, 3.6), q = bean(t, 1.39, 1.92), opening = value('opening');
        group(960, 534 - 30 * (1 - a), 1 - 0.045 * (1 - a));
        var sz = fit(opening, 84, 's', 1640, 1), insert = opening.indexOf('们');
        if (insert >= 0) {
          var left = opening.slice(0, insert), right = opening.slice(insert + 1), lw = measure(left, sz, 's', 1), rw = measure(right, sz, 's', 1), gap = (measure('们', sz, 's') + 1) * q;
          var split = (lw - rw) / 2;
          txt(left, split - gap / 2, 0, sz, 's', C.ink, a, 1, 1); txt(right, split + gap / 2, 0, sz, 's', C.ink, a, 0, 1); txt('们', split, -30 * (1 - q), sz, 's', C.ink, sat(q) * a);
        } else phrase(opening, 0.12, 0, 0, sz, a, 0.04, 1640);
        end();
        var tags = Array.isArray(text.tags) ? text.tags : [], tagMoves = [
          [0.35, C.purple, 90, 867, 450, 648, -1, 1], [1.14, C.rust, 1725, 54, 1270, 406, 1, -1],
          [1.82, C.blue, 1400, 978, 1080, 675, 1, 1], [2.12, C.olive, 447, 158, 675, 380, -1, -1]
        ];
        tagMoves.forEach(function (v, n) { var k = out(t, v[0], v[0] + 0.86), z = bean(t, v[0], v[0] + 0.36) * (1 - smooth(t, 3.06, 3.46)); marker(tags[n] == null ? '' : String(tags[n]), lerp(v[2], v[4], k) + 16 * Math.sin(t * 3 + v[0]), lerp(v[3], v[5], k) + 9 * Math.cos(t * 4 + v[0]), v[1], z, v[6], v[7], 1.15); });
      }
      if (t < 3.16) return;
      var z = bean(t, 3.7, 4.48), alpha = out(t, 3.7, 4.32) * (1 - smooth(t, 6.86, 7.35));
      if (alpha > 0.001) {
        group(X, Y - 32 * (1 - alpha), 0.85 + 0.15 * z); camera(0, -147, 0.68, alpha, -9 + 5 * Math.sin(3 * t));
        txt(value('title'), 0, -64, 59, 's', C.ink, alpha, 0.5, 4, 550); txt(value('year'), 0, 62, 205, 'en', C.ink, alpha, 0.5, -4, 590); end();
      }
      var n = plan.orbit.length, spin = (t - 7.18) * 1.15 - 0.90 * Math.pow(Math.max(0, 5.1 - t), 2), k = ease(t, 6.94, 8.1, 2.55), cards = [];
      // Repeat a small collection around the ring to preserve its silhouette.
      var ringCount = Math.max(8, n);
      for (var j = 0; j < ringCount; j++) {
        var theta = Math.PI / 2 + 2 * Math.PI * j / ringCount + spin, depth = Math.sin(theta);
        var entry = out(t, 3.16 + ((j + 7) % ringCount) * 0.068, 3.90 + ((j + 7) % ringCount) * 0.068); if (!entry) continue;
        var x = X + 726 * Math.cos(theta) + 64 * depth, y = Y + 363 * depth - 58 * Math.cos(theta), w = 228 + 40 * depth, h = w * 0.70;
        if (!j) { x = lerp(x, X, k); y = lerp(y, 573, k); w = lerp(w, 1300, k); h = lerp(h, 792, k); } else { x += (x - X) * k * 1.65; y += (y - Y) * k * 1.55; }
        x += (1 - entry) * 1160; y += (1 - entry) * 160;
        cards.push({ depth: depth + (!j && t > 6.8 ? 4 : 0), n: j, i: plan.orbit[j % n], x: x, y: y, w: w, h: h, entry: entry });
      }
      cards.sort(function (a, b) { return a.depth - b.depth; }).forEach(function (p) {
        photo(p.i, p.x, p.y, p.w, p.h, { radius: 15 + 17 * (!p.n ? k : 0), alpha: Math.min(1, p.entry * 1.85) * (p.n ? 1 - smooth(t, 7.09, 7.86) : 1), shadow: 0.7 });
      });
      if (t > 7.04) { var arrive = out(t, 7.64, 8.1); photo(plan.gallery[0], X - (1255 + 230 * (1 - arrive)), 573, 925, 572, { radius: 25, alpha: arrive, shadow: 0.86 }); photo(plan.gallery[2], X + 1255 + 230 * (1 - arrive), 573, 925, 572, { radius: 25, alpha: arrive, shadow: 0.86 }); tabs(); }
    }
    function gallery() {
      var motion = ease(t, 9.01, 10.12, 2.48) + ease(t, 11.44, 12.29, 2.45) + ease(t, 13.23, 14.18, 2.45), hide = smooth(t, 15.14, 15.74);
      plan.gallery.forEach(function (i, n) {
        var loc = n - 1 - motion, d = Math.min(1, Math.abs(loc)), x = X + loc * 1255 + (loc < 0 ? -1 : 1) * hide * 590 * d;
        var w = 1300 - 375 * d, h = 792 - 220 * d, y = 573 - 33 * hide;
        if (n === 4) { w += 112 * hide; h += 48 * hide; }
        var shotStart = n === 1 ? 8.1 : n === 2 ? 9.01 : n === 3 ? 11.44 : 13.23;
        photo(i, x, y, w, h, { radius: 32 - 7 * d, shadow: 0.86, zoom: n === 1 ? 1 + Math.max(0, t - 8.1) * 0.017 : n === 2 ? 1 + 0.02 * Math.max(0, t - 9.68) : 1, time: Math.abs(loc) < 0.15 ? Math.max(0, t - shotStart) : null });
      });
      tabs();
      if (t > 13.84) {
        var a = smooth(t, 13.84, 14.26) * (1 - hide), p = bean(t, 14.68, 15.07), sc = 1 + 0.37 * pulse(t, 14.77, 0.117);
        if (a > 0.002) {
          var x = 1539, y = 898; circ(x, y, 39, C.white, 0.95 * a); heart(x, y, 0.87 * sc, a, t > 14.68);
          if (p > 0 && p < 1) for (var j = 0; j < 7; j++) { var ang = 2 * Math.PI * j / 7; line(x + Math.cos(ang) * (30 + p * 37), y + Math.sin(ang) * (30 + p * 37), x + Math.cos(ang) * (55 + p * 27), y + Math.sin(ang) * (55 + p * 27), C.rust, (1 - p) * a, 4); }
          arrow(x + 120 * (1 - out(t, 13.92, 14.59)) + 110 * hide, y + 18 + 155 * (1 - out(t, 13.92, 14.59)) + 112 * hide, C.ink, a, 1.18 - 0.2 * pulse(t, 14.66));
        }
      }
    }
    function wallscene() {
      var cam = cameraAt(t), sc = cam.scale, retreat = ease(t, 31.5, 32, 2.2);
      plan.wall.forEach(function (row, l) { row.forEach(function (cell, j) {
        var x = X + (j - cam.x) * 1792 * sc, y = Y + (l - cam.y) * 910 * sc;
        if (x < -920 * sc || x > W + 920 * sc || y < -435 * sc || y > H + 435 * sc) return;
        var m = 1, isFirst = j === 2 && l === 1, isLast = j === 2 && l === 4;
        if (!isFirst) m *= smooth(t, 15.76, 16.21);
        if (!isLast) { m *= 1 - smooth(t, 28.03, 28.57); if (t > 16.33) m *= 1 - smooth(sc, 0.75, 0.985); }
        if (isFirst && t > 17.4) m *= 1 - smooth(sc, 0.75, 0.985);
        if ((j === 4 && (l === 1 || l === 3)) || (j === 3 && l === 2) || (j === 2 && l === 3)) m = Math.max(m, 1 - smooth(Math.hypot(j - cam.x, l - cam.y), 0.06, 0.35));
        if (m < 0.005) return;
        var widths = cell.map(function (i) { if (cell.length === 1) return isLast ? 690 : j === 2 && l === 3 ? 1262 : 1412; if (cell.length === 3) return 546; var im = item(i); return im && im.height > im.width ? 565 : 1115; });
        if (cell.length === 2 && widths[0] + widths[1] > 1860) widths = [835, 835];
        var pos = -(widths.reduce(function (a, b) { return a + b; }, 0) + (cell.length - 1) * 32) / 2;
        var onPlane = Math.hypot(j - cam.x, l - cam.y) < 0.06 && sc > 0.96;
        cell.forEach(function (i, n) {
          var w = widths[n], h = 840, ox = x + (pos + w / 2) * sc, py = y; pos += w + 32;
          if (isLast) { ox += retreat * 32; py -= retreat * 180; w *= 1 - retreat * 0.78; h *= 1 - retreat * 0.78; }
          var shotStart = isFirst ? 13.23 : isLast ? 28.53 : j === 2 && l === 3 ? 26.3 : j === 4 && l === 3 ? 23.65 : j === 3 && l === 2 ? 20.65 : 18.2;
          photo(i, ox, py, w * sc, h * sc, { radius: Math.min(34, 32 * sc), alpha: m * (isLast ? 1 - retreat : 1), shadow: 0.64, time: onPlane && n === Math.floor(cell.length / 2) && t >= shotStart ? t - shotStart : null });
        });
      }); });
      if (t > 28.35 && t < 32) {
        [[28.62, 31.43, value('noteA'), 726, 443, C.purple, -1, -1], [29.47, 31.57, value('noteB'), 1164, 405, C.rust, 1, -1]].forEach(function (v) {
          var k = bean(t, v[0], v[0] + 0.46), e = 1 - smooth(t, v[1], v[1] + 0.32), x = v[3] + v[6] * 508 * (1 - out(t, v[0], v[0] + 0.56)), y = v[4] - 165 * (1 - out(t, v[0], v[0] + 0.59));
          marker(v[2], x + 8 * Math.sin(4 * t), y + 7 * Math.cos(4.5 * t) + smooth(t, 30.2, 31.6) * (v[6] === 1 ? 62 : 0), v[5], k * e, v[6], v[7], 1.36);
        });
      }
    }
    function home() {
      var tail = plan.recurring, starts = plan.recurringStarts;
      if (t < 36.04) {
        var a = out(t, 32.38, 32.86) * (1 - smooth(t, 35.02, 35.54)), b = bean(t, 32.43, 32.96), c = ease(t, 35.14, 36.02, 2.3);
        if (t < 35.69) { windowmark(X, 426 - 18 * (1 - b), 0.84 * b + 0.24 * c, a, bean(t, 32.84, 33.35)); group(X, 590 + 54 * c); phrase(value('bridge'), 32.49, 0, 0, 83, a, 0.103, 1660); end(); }
        if (t >= 35.14) photo(tail[0], lerp(X, 1207, c), lerp(427, 467, c), lerp(92, 828, c), lerp(84, 818, c), { radius: lerp(10, 30, c), alpha: out(t, 35.27, 35.62), shadow: 0.84 });
        if (t < 35.42) return;
      }
      if (t < 46.73) {
        var enter = ease(t, 35.38, 36.05, 2.1), idx = 0;
        starts.forEach(function (at, j) { if (t >= at) idx = j; });
        var i = tail[idx], show = out(t, starts[idx], starts[idx] + 0.32), blow = ease(t, 44.57, 45.58, 1.88), leave = ease(t, 45.97, 46.73, 2.15);
        var x = lerp(1207, X, blow), y = lerp(467, Y, blow), k = 1 - 0.62 * leave;
        if (t >= 36.04) photo(i, x, y - 50 * leave, (828 + 352 * blow) * k, (818 + 142 * blow) * k, { radius: 30, alpha: 1 - leave, zoom: 1 + 0.022 * show + 0.10 * blow, shadow: 0.84, time: Math.max(0, t - starts[idx]) });
        var u = enter * (1 - smooth(t, 44.66, 45.29));
        if (u > 0.001) {
          var metadata = item(i), dt = metadata && typeof metadata.date === 'string' ? metadata.date : '', match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(dt);
          group(486 - 76 * (1 - u), 460, 1); windowmark(0, -146, 0.61, u, bean(t, 35.64, 36.11));
          if (match) {
            txt(match[2], -34, -5, 128, 'en', C.ink, u, 1, -3); txt('/', 0, -6, 96, 'it', C.rust, u); txt(match[3], 33, -5 + (1 - show) * 13, 128, 'en', C.ink, u, 0, -3);
            box(0, 119, 208, 65, 18, '#ebeae4', u); circ(-69, 119, 6, C.rust, u); txt(match[4] ? match[4] + ' : ' + match[5] : match[1], 11, 118, 31, 'mono', '#55534f', u);
          } else {
            txt(String(idx + 1).padStart(2, '0'), 0, -5 + (1 - show) * 13, 146, 'en', C.ink, u);
            box(0, 119, 208, 65, 18, '#ebeae4', u);
            for (var gy = 0; gy < 2; gy++) for (var gx = 0; gx < 2; gx++) box(-68 + gx * 11, 113 + gy * 11, 7, 7, 1, C.rust, u * (gx + gy === 0 ? 1 : 0.45));
            txt(String(idx + 1).padStart(2, '0') + ' / ' + String(tail.length).padStart(2, '0'), 15, 118, 29, 'mono', '#55534f', u, 0.5, 0, 128);
          }
          end();
          var centered = idx;
          starts.forEach(function (at, j) { if (j && t >= at - 0.11 && t <= at + 0.15) centered = j - 1 + smooth(t, at - 0.11, at + 0.15); });
          var pitch = 99, ty = 970 + 105 * (1 - u), middle = (tail.length - 1) / 2;
          tail.forEach(function (v, j) { var s = 1 - Math.min(Math.abs(j - centered), 1); photo(v, X + (j - middle) * pitch, ty, 85, 83, { radius: 11, alpha: u * (0.72 + s * 0.28), shadow: 0 }); });
          box(X + (centered - middle) * pitch, ty, 94, 92, 15, C.rust, u, 4.8);
          if (t < 42.68) { var m = out(t, 36.12, 36.87), ma = m * (1 - smooth(t, 41.76, 42.54)) * u; arrow(X + (centered - middle) * pitch + 22 - (1 - m) * 295 + smooth(t, 41.87, 42.52) * 128, ty + 24 + (1 - m) * 100 - 10 * pulse(t, starts[idx], 0.08) + 110 * smooth(t, 41.87, 42.52), C.ink, ma, 1.04); }
        }
      }
      if (t >= 46.31) {
        var alpha = 1 - smooth(t, 49.16, 49.68), endingA = value('endingA'), endingB = value('endingB');
        // Re-center both phrases as one line, while retaining their stagger.
        var size = Math.min(fit(endingA, 78, 's', 790, 1), fit(endingB, 78, 's', 790, 1));
        var aw = measure(endingA, size, 's', 1), bw = measure(endingB, size, 's', 1), gap = endingA && endingB ? 30 : 0;
        phrase(endingA, 46.42, X - (bw + gap) / 2, 530, size, alpha, 0.052, 790); phrase(endingB, 47.27, X + (aw + gap) / 2, 530, size, alpha, 0.055, 790);
        var z = bean(t, 49.45, 50.13);
        if (z > 0) {
          var reveal = smooth(t, 49.53, 50.21), title = value('title'), year = value('year'), titleSize = fit(title, 78, 's', 470, 2), yearSize = fit(year, 106, 'en', 370, 0);
          var tw = measure(title, titleSize, 's', 2), yw = measure(year, yearSize, 'en', 0), labelWidth = tw + yw + (title && year ? 30 : 0), total = 124 + (labelWidth ? 44 + labelWidth : 0), start = -total / 2;
          group(X, Y + 18 * (1 - z), 0.92 + 0.08 * z); windowmark(lerp(0, start + 62, reveal), 0, 0.86, z, bean(t, 49.86, 50.5));
          txt(title, start + 168 + tw / 2, -1, titleSize, 's', C.ink, reveal, 0.5, 2, 470); txt(year, start + 168 + tw + (title && year ? 30 : 0) + yw / 2, 0, yearSize, 'en', C.ink, reveal, 0.5, 0, 370); end();
        }
      }
    }

    ctx.save();
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    if (t < 8.1) intro(); else if (t < 15.75) gallery(); else if (t < 32) wallscene(); else home();
    ctx.restore();
  }

  global.FrameletAlbum = Object.freeze({ render: render, mapping: mapping, duration: 52, fps: 30 });
})(window);
