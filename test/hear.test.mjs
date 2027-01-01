import test from 'node:test';
import assert from 'node:assert/strict';
import { BANDS, TICK, ears, excite } from '../renderer/js/hear.mjs';

const RATE = 48000, LUFS = -6.2, tone = (hz, level = .5) => Float32Array.from({ length: 1600 }, (_, i) => level * Math.sin(2 * Math.PI * hz * i / RATE));
/** A song as passages of [seconds, fullness in dB]; returns how lively each one was in its middle and at its end. */
const play = (parts, lufs = LUFS) => { const next = excite(lufs); return parts.map(([s, db]) => { const all = Array.from({ length: Math.round(s / TICK) }, () => next(db)); return { mid: all[all.length >> 1], end: all.at(-1) }; }); };

test('each tone is heard in its own band', () => {
  for (const [hz, band] of [[60, 0], [170, 1], [400, 2], [1000, 3], [2500, 4], [9000, 5]]) {
    const hear = ears(RATE), quiet = new Float32Array(1600);
    for (let i = 0; i < 40; i++) hear(quiet);
    const out = hear(tone(hz)).slice(5);
    assert.equal(out.length, BANDS);
    assert.equal(out[band], 1, `${hz} Hz`);
  }
});
test('nothing is heard in silence', () => {
  const hear = ears(RATE), out = hear(new Float32Array(1600));
  assert.deepEqual([...out.slice(0, 4), ...out.slice(5)], new Array(10).fill(0));
  assert.ok(play([[20, out[4]]])[0].end < .01);
});
test('the hall is lively where the song is full, and calm where it is not', () => {
  const [intro, verse, chorus, bridge, last] = play([[12, -34], [30, -21], [25, -17], [15, -27], [25, -16.5]]);
  assert.ok(intro.end < .1); assert.ok(bridge.end < .1);
  assert.ok(chorus.mid > .75 && last.mid > .75);
  assert.ok(verse.end < chorus.mid - .2);
});
test('a quiet song has its lively passages as well', () => {
  const [, , chorus, verse] = play([[40, -31], [40, -31], [25, -26], [20, -31]], -16);
  assert.ok(chorus.mid > .6); assert.ok(verse.end < .4);
});
test('it answers to a drop within half a second', () => {
  const next = excite(LUFS);
  for (let i = 0; i < 900; i++) next(-30);
  let n = 0; while (next(-16) < .6) n++;
  assert.ok(n * TICK < .55, `${n * TICK} s`);
});
