'use strict';
// Run with `node --test tests/album.test.cjs`; no assets or browser required.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const scope = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/album.js'), 'utf8'), scope);
const album = scope.window.FrameletAlbum;

function context() {
  let depth = 0;
  const labels = [];
  const alphas = [];
  return new Proxy({
    globalAlpha: 1,
    save() { alphas.push(this.globalAlpha); depth++; },
    restore() { assert.ok(depth > 0, 'restore without save'); this.globalAlpha = alphas.pop(); depth--; },
    measureText(s) { return { width: Array.from(s).length * 27 }; },
    fillText(s) { labels.push(s); },
    labels,
    getDepth() { return depth; }
  }, {
    get(target, key) { return key in target ? target[key] : () => {}; },
    set(target, key, value) { target[key] = value; return true; }
  });
}

test('position mapping reserves the requested tail for collections of 1–64 items', () => {
  for (let n = 1; n <= 64; n++) {
    const p = album.mapping(n), tail = Math.min(11, Math.ceil(n * 0.26));
    assert.equal(p.recurring.length, tail);
    assert.deepEqual(Array.from(p.recurring), Array.from({ length: tail }, (_, j) => n - tail + j));
    assert.equal(p.body.length, Math.max(1, n - tail));
    assert.equal(p.wall[1][2][0], p.gallery[4], 'gallery and wall share the transition photograph');
    assert.equal(p.orbit[0], p.gallery[1], 'ring and gallery share the transition photograph');
    assert.equal(p.recurringStarts[0], 36);
    if (tail > 1) assert.equal(p.recurringStarts[tail - 1], 44.45);
    const all = [...p.orbit, ...p.gallery, ...p.wall.flat(2), ...p.recurring];
    assert.ok(all.every(i => Number.isInteger(i) && i >= 0 && i < n));
    assert.equal(new Set(all).size, n, 'every selected photograph has a place');
    assert.ok(Object.isFrozen(p) && Object.isFrozen(p.wall[0][0]));
  }
});

test('date-only metadata shows its real year without inventing a capture time', () => {
  const ctx = context();
  const items = Array.from({ length: 4 }, () => ({ width: 1600, height: 1000, date: '2037-09-21' }));
  album.render(ctx, 36.4, { items, photo() {}, text: {} });
  assert.ok(ctx.labels.join('').includes('09/21') && ctx.labels.includes('2037'));
  assert.ok(ctx.labels.every(s => !s.includes(':')));
});

test('all scene boundaries preserve state and schedule at most one moving foreground', () => {
  const times = [0, .4, 1.5, 3.159, 3.16, 3.72, 6.94, 7.64, 8.099, 8.1, 9.6, 11.46, 12.29, 14.77, 15.749, 15.75, 16.7, 18.2, 20.65, 23.65, 26.3, 28.53, 29.47, 31.999, 32, 32.8, 35.14, 35.42, 36.039, 36.04, 37.8, 44.45, 45.58, 46.31, 46.73, 47.8, 49.45, 50.5, 52];
  for (const n of [1, 2, 3, 8, 22, 64]) {
    const ctx = context(), items = Array.from({ length: n }, (_, i) => ({ width: i % 2 ? 1200 : 800, height: i % 2 ? 800 : 1200, x: .5, y: .5, zoom: 1, date: i % 2 ? '2037-09-21 16:08' : '' }));
    for (const t of times) {
      const calls = [];
      ctx.globalAlpha = .73;
      album.render(ctx, t, { items, photo(i, x, y, w, h, o) { calls.push({ i, x, y, w, h, o }); }, text: { title: 'A very long collection title', year: '2037 / 2038', opening: 'A customizable opening question?', tags: ['Spring', 'A long tag label', 'Autumn', 'Winter'], tabA: 'Landscapes', tabB: 'Together', noteA: 'A longer annotation', noteB: 'Another annotation', bridge: 'A recurring scene across the whole collection.', endingA: 'A first ending sentence,', endingB: 'and the second sentence.' } });
      assert.equal(ctx.getDepth(), 0, `unbalanced canvas state at ${t}`);
      assert.equal(ctx.globalAlpha, .73, `changed caller alpha at ${t}`);
      assert.ok(calls.filter(p => p.o.time !== null).length <= 1, `multiple moving images at ${t}`);
      for (const p of calls) {
        assert.ok([p.i, p.x, p.y, p.w, p.h, p.o.alpha, p.o.radius, p.o.zoom].every(Number.isFinite), `invalid geometry at ${t}`);
        assert.ok(p.i >= 0 && p.i < n && p.w > 0 && p.h > 0 && p.o.alpha >= 0 && p.o.alpha <= 1);
        if (p.o.time !== null) assert.ok(Number.isFinite(p.o.time) && p.o.time >= 0);
      }
    }
  }
});

test('all 1,561 export frames are seekable and finite', () => {
  const ctx = context(), items = Array.from({ length: 64 }, () => ({ width: 1600, height: 1000, x: .5, y: .5, zoom: 1, date: '' }));
  let draws = 0;
  const env = { items, photo(i, x, y, w, h, o) { assert.ok([i, x, y, w, h, o.alpha].every(Number.isFinite)); draws++; }, text: {} };
  // Reverse order deliberately checks that render does not depend on playback.
  for (let frame = 1560; frame >= 0; frame--) { album.render(ctx, frame / 30, env); assert.equal(ctx.getDepth(), 0); }
  assert.ok(draws > 5000);
});
