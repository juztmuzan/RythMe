// Karaoke: the arithmetic around the model, the order of work, and when the song may change over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { READ, UNIT, FRAMES, BINS, PAD, LEVEL, stft, istft, unitsOf, partsOf, startOf, orderOf, createJoiner, mayStart, readyTo } from '../renderer/js/kara-dsp.mjs';

const loud = a => a.reduce((s, v) => s + v * v, 0);
const db = (want, got) => 10 * Math.log10(loud(want) / (loud(want.map((v, i) => v - got[i])) || 1e-30));
/** Two channels of tones, all above the three lowest bins, which the model never sees. */
const tones = () => Float32Array.from({ length: 2 * READ }, (_, i) => { const n = i % READ, r = i >= READ; return .4 * Math.sin(n * (r ? .031 : .05)) + .2 * Math.sin(n * (r ? .9 : 1.3)); });

test('a sound that goes through the spectrum and back is the same sound', () => {
  const sound = tones(), spec = stft(sound);
  assert.equal(spec.length, 4 * BINS * FRAMES);
  const inner = a => a.filter((_, i) => i % READ >= PAD && i % READ < READ - PAD); // the ends are only there for context
  assert.ok(db(inner(sound), inner(istft(spec))) > 75);
});

test('a part covers four units, and the whole song is covered', () => {
  assert.equal(READ, 4 * UNIT + 2 * PAD);
  assert.equal(startOf(0), -UNIT);
  assert.equal(startOf(1), 2 * UNIT);
  for (const frames of [1, UNIT, UNIT + 1, 3 * UNIT, 3 * UNIT + 1, 181 * UNIT - 7]) {
    const last = unitsOf(frames) - 1, k = partsOf(frames) - 1;
    assert.ok(last <= 3 * k + 2 && last > 3 * (k - 1) + 2, `${frames} samples`);
  }
});

test('work begins with the first part, goes on from where the song is to the end, and then takes what came before', () => {
  assert.deepEqual(orderOf(5, 0), [0, 1, 2, 3, 4]);
  assert.deepEqual(orderOf(5, 9), [0, 3, 4, 1, 2]);
  assert.deepEqual(orderOf(5, 11), [0, 3, 4, 1, 2]); // the join after part 3
  assert.deepEqual(orderOf(5, 99), [0, 4, 1, 2, 3]);
  assert.deepEqual(orderOf(5, 9, new Set([3, 0])), [4, 1, 2]); // what is there already
});

/** Runs a song through the joiner with a "model" that gives back exactly what it was given. */
function through(song, order) {
  const frames = song.length / 2, got = new Float32Array(2 * frames), seen = new Map(), joiner = createJoiner(frames);
  for (const k of order) {
    const from = startOf(k), part = new Float32Array(8 * UNIT);
    for (let i = 0; i < 4 * UNIT; i++) { const at = from + i; if (at >= 0 && at < frames) { part[i] = song[2 * at]; part[4 * UNIT + i] = song[2 * at + 1]; } }
    for (const { unit, music } of joiner.add(k, part)) {
      seen.set(unit, (seen.get(unit) ?? 0) + 1);
      const n = music.length / 2;
      for (let i = 0; i < n; i++) { got[2 * (unit * UNIT + i)] = music[i]; got[2 * (unit * UNIT + i) + 1] = music[n + i]; }
    }
  }
  return { got, seen };
}

test('the parts make up the song again, each unit once, in any order', () => {
  const frames = 10 * UNIT + 1234, song = Float32Array.from({ length: 2 * frames }, (_, i) => Math.sin(i * .01));
  for (const at of [0, 4, 8]) {
    const { got, seen } = through(song, orderOf(partsOf(frames), at));
    assert.equal(seen.size, unitsOf(frames));
    assert.ok([...seen.values()].every(n => n === 1));
    assert.ok(db(song, got) > 100);
  }
});

test('the change waits until enough is ready for the speed of this PC', () => {
  const all = 200, until = n => i => i >= 10 && i < n;
  assert.equal(readyTo(until(14), 10, all), 14);
  assert.equal(mayStart({ to: 11, unit: 10, units: all, speed: 5 }), false, 'too close');
  assert.equal(mayStart({ to: 15, unit: 10, units: all, speed: 5 }), true);
  assert.equal(mayStart({ to: 15, unit: 10, units: all, speed: 1.2 }), false, 'a slow PC would be overtaken');
  assert.equal(mayStart({ to: 180, unit: 10, units: all, speed: 1.2 }), true);
  assert.equal(mayStart({ to: all, unit: 199, units: all, speed: .1 }), true, 'everything to the end is there');
});

test('peaks above full scale survive in the file', () => assert.ok(1.9 * LEVEL < 1));
