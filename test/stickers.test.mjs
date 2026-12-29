import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as Cut from '../renderer/js/cutout.mjs';
import * as Stickers from '../lib/stickers.mjs';

/** A photo drawn by rule: at(x, y) → [r, g, b, a?]. */
function photo(w, h, at) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b, a = 255] = at(x, y); data.set([r, g, b, a], (y * w + x) * 4); }
  return { w, h, data };
}
const inDisc = (x, y, cx, cy, r) => Math.hypot(x + .5 - cx, y + .5 - cy) < r;
const share = (mask, want) => { let same = 0; for (let i = 0; i < mask.length; i++) if ((mask[i] >= 128) === want(i)) same++; return same / mask.length; };
const W = 200, H = 160;
/** A red ball with a white dot in it, on a white wall that gets darker to the right, and a speck of dust. */
const ball = photo(W, H, (x, y) => (inDisc(x, y, 100, 80, 6) ? [250, 250, 250] : inDisc(x, y, 100, 80, 45) ? [200, 30, 40] : inDisc(x, y, 20, 20, 1.5) ? [0, 0, 0] : [250 - x / 5, 250 - x / 5, 250 - x / 5]));
const isBall = i => inDisc(i % W, Math.floor(i / W), 100, 80, 45);

test('a plain wall goes, what stands before it stays, holes and all', () => {
  assert.equal(Cut.plainGround(photo(60, 60, (x, y) => (inDisc(x, y, 30, 30, 20) ? [200, 30, 40] : [240, 240, 238]))), true);
  assert.equal(Cut.alreadyCut(ball), false);
  const mask = Cut.byColour(ball);
  assert.ok(share(mask, isBall) > .995, String(share(mask, isBall)));
  assert.ok(mask[80 * W + 100] === 255); // the white dot does not touch the border
  assert.equal(mask[20 * W + 20], 0); // dust
  const [x, y, w, h] = Cut.bounds(mask, W, H);
  assert.ok(Math.abs(x - 55) <= 1 && Math.abs(y - 35) <= 1 && Math.abs(w - 90) <= 2 && Math.abs(h - 90) <= 2, [x, y, w, h].join());
});

test('views of a photo: held within, clear, made firm', () => {
  const see = f => ({ w: 40, h: 40, data: Float32Array.from({ length: 1600 }, (_, i) => f(i % 40, Math.floor(i / 40))) }), face = see((x, y) => +(x > 14 && x < 25 && y > 14 && y < 25)), hair = see((x, y) => +(x > 4 && x < 35 && y > 4)), faint = see((x, y) => (x > 14 && x < 25 && y > 14 ? .6 : 0));
  assert.ok(Cut.agree(hair, face) < .5); assert.equal(Cut.holds(hair, face), 1); assert.ok(Cut.holds(face, hair) < .3);
  assert.equal(Cut.clear(face, .1), 1); assert.equal(Cut.clear(faint, .5), 0); assert.equal(Cut.clear(see(() => 0), .1), 0);
  assert.ok(Cut.clear(Cut.firm(faint), .5) === 1); assert.equal(Cut.firm(faint).data[0], 0); assert.equal(Math.max(...Cut.firm(see(() => .3)).data), Math.fround(.3));
});

test('the edge keeps nothing of the wall', () => {
  const mask = Cut.byColour(ball), out = Cut.finish(ball, mask);
  for (let i = 0; i < mask.length; i++) if (mask[i] && mask[i] < 250) assert.ok(out[i * 4 + 1] < 60, `green ${out[i * 4 + 1]} at ${i}`);
  assert.ok(ball.data[(80 * W + 57) * 4 + 1] < 60 && out.length === ball.data.length);
});

test('a picture without its background is seen as such', () => {
  const cut = photo(60, 60, (x, y) => (inDisc(x, y, 30, 30, 20) ? [10, 120, 200] : [0, 0, 0, 0]));
  assert.equal(Cut.alreadyCut(cut), true);
  assert.ok(share(Cut.byColour(cut), i => cut.data[i * 4 + 3] > 0) > .99);
  const rainbow = photo(60, 60, (x, y) => [x * 4, y * 4, (x * y) % 255]);
  assert.equal(Cut.plainGround(rainbow), false);
});

test('a tap takes a part away and gives it back', () => {
  const mask = Cut.byColour(ball), before = mask.slice();
  const without = Cut.tap(ball, mask, 100, 80); // the white dot
  assert.equal(without[80 * W + 100], 0);
  assert.equal(without[80 * W + 120], 255);
  assert.deepEqual(mask, before); // undo needs the old one untouched
  assert.equal(Cut.tap(ball, without, 100, 80)[80 * W + 100], 255);
});

test('a loop keeps its inside, or brings back what was gone there', () => {
  const mask = Cut.byColour(ball), half = Cut.lasso(ball, mask, [[0, 0], [100, 0], [100, H], [0, H]]);
  assert.ok(share(half, i => isBall(i) && i % W < 100) > .99);
  const wall = Cut.lasso(ball, mask, [[150, 5], [195, 5], [195, 40], [150, 40]]);
  assert.equal(wall[20 * W + 170], 255);
  assert.equal(wall[80 * W + 120], 0);
  assert.equal(Cut.lasso(ball, mask, [[5, 5], [5, 5]]), mask); // a click is no loop
});

test('by hand one says whether to add or to take away', () => {
  const none = new Uint8Array(W * H), [ax, ay] = [150, 5], loop = [[ax, ay], [195, ay], [195, 40], [ax, 40]], area = Cut.within(ball, loop), at = 20 * W + 170;
  const more = Cut.join(ball, Cut.byColour(ball), area, true);
  assert.equal(more[at], 255);
  assert.equal(more[80 * W + 120], 255); // the ball chosen before is still there
  const less = Cut.join(ball, more, area, false);
  assert.equal(less[at], 0);
  assert.equal(less[80 * W + 120], 255);
  assert.equal(Cut.tap(ball, none, 120, 80, false)[80 * W + 120], 0); // taking away never brings back
  assert.equal(Cut.tap(ball, none, 120, 80, true)[80 * W + 120], 255);
  const mask = more.slice(); Cut.stroke(ball, mask, 120, 80, true).dab(120, 80, 6);
  assert.equal(mask[80 * W + 120], 255);
});

test('two views of the same thing agree, of different things they do not', () => {
  const disc = (w, h, cx, cy, r) => ({ w, h, data: Float32Array.from({ length: w * h }, (_, i) => +(Math.hypot((i % w + .5) / w - cx, (Math.floor(i / w) + .5) / h - cy) < r)) });
  assert.ok(Cut.agree(disc(64, 64, .5, .5, .3), disc(200, 200, .5, .5, .3)) > .93);
  assert.ok(Cut.agree(disc(64, 64, .5, .5, .4), disc(200, 200, .5, .5, .2), [.25, .25, .5, .5]) > .93); // seen from nearer
  assert.ok(Cut.agree(disc(64, 64, .3, .3, .2), disc(64, 64, .7, .7, .2)) < .05);
  assert.equal(Cut.agree(disc(9, 9, 5, 5, 0), disc(9, 9, 5, 5, 0)), 0);
});

test('the brush starts taking away or giving back by where it begins', () => {
  const mask = Cut.byColour(ball), a = Cut.stroke(ball, mask, 100, 80);
  assert.equal(a.back, false);
  a.dab(100, 80, 12); a.dab(101, 80, 12);
  assert.equal(mask[80 * W + 100], 0);
  assert.equal(mask[80 * W + 130], 255);
  const rim = mask[80 * W + 111];
  a.dab(101, 80, 12); // again over the same place
  assert.equal(mask[80 * W + 111], rim);
  const b = Cut.stroke(ball, mask, 100, 80);
  assert.equal(b.back, true);
  b.dab(100, 80, 20);
  assert.equal(mask[80 * W + 100], 255);
  assert.deepEqual(b.dab(-3, -3, 6), [0, 0, 4, 4]); // over the edge of the photo
  assert.equal(Cut.stroke(ball, mask, -5, 10).back, false);
});

test('a person seen small gets the edges of the photo', () => {
  const sw = 32, sh = 32, seen = Float32Array.from({ length: sw * sh }, (_, i) => (inDisc((i % sw + .5) * W / sw, (Math.floor(i / sw) + .5) * H / sh, 100, 80, 45) ? 1 : 0));
  const mask = Cut.fromPerson(ball, { data: seen, w: sw, h: sh });
  assert.ok(share(mask, isBall) > .97, String(share(mask, isBall)));
  assert.equal(mask[5], 0);
});

test('a large photo is cut in good time', () => {
  const big = photo(1600, 1200, (x, y) => (inDisc(x, y, 800, 600, 400) ? [200, 30, 40] : (x * 7 + y * 13) % 97 === 0 ? [90, 90, 90] : [240, 240, 240]));
  const t = performance.now(), mask = Cut.byColour(big);
  Cut.finish(big, mask);
  assert.ok(performance.now() - t < 4000, `${Math.round(performance.now() - t)} ms`);
});

test('stickers are kept, replaced and thrown away; nothing else gets in or out', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'stiker-'));
  try {
    const png = n => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, n]), webp = Buffer.from('RIFF0000WEBPVP8 ');
    assert.deepEqual(await Stickers.list(path.join(dir, 'none')), []);
    const { id } = await Stickers.save(dir, null, { cut: png(1), photo: webp, mask: png(2) });
    assert.deepEqual((await Stickers.list(dir)).map(s => s.id), [id]);
    assert.deepEqual((await readdir(path.join(dir, id))).sort(), ['cut.png', 'mask.png', 'photo.webp']);
    await Stickers.save(dir, id, { cut: png(7), photo: webp, mask: png(2) });
    assert.equal((await readFile(path.join(dir, id, 'cut.png')))[8], 7);
    assert.deepEqual(await readdir(dir), [id]); // no leftovers
    await assert.rejects(Stickers.save(dir, id, { cut: Buffer.from('<html>'), photo: webp, mask: png(2) }), /not a picture/);
    assert.equal((await readFile(path.join(dir, id, 'cut.png')))[8], 7);
    for (const bad of ['..', '../x', '', 'a'.repeat(36), id + '/..']) { assert.throws(() => Stickers.remove(dir, bad)); await assert.rejects(Stickers.save(dir, bad, {})); }
    assert.equal(Stickers.fileOf(id + '/cut.png'), path.join(id, 'cut.png'));
    for (const bad of [id, id + '/x.png', id + '/cut.png/..', '../library.json', id + '/../cut.png']) assert.equal(Stickers.fileOf(bad), null, bad);
    await Stickers.remove(dir, id);
    assert.deepEqual(await Stickers.list(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
