// Karaoke: everything around the model that can be worked out without it. Pure, for the worker, the page and the tests.
// The model (UVR-MDX-NET Inst HQ_4) is given the spectrum of a piece of a song and returns the spectrum of its music without the voice.
export const RATE = 44100;
const N = 5120, HOP = 1024, EMPTY = 3; // as the model was trained; its three lowest bins (below 26 Hz) always stay empty
export const FRAMES = 256, BINS = 2560;
export const READ = HOP * (FRAMES - 1); // samples the model looks at
export const PAD = N / 2;               // of those, at either end, only there for context
export const GAIN = 1.019;              // the model answers a little too quietly (UVR's own factor)

/** What a song is put together from: 64,000 samples, 1.45 seconds. */
export const UNIT = (READ - 2 * PAD) / 4;
/** The file holds 16 bits a sample; music may go above full scale, so everything in it is half as loud. */
export const LEVEL = .5;

// ---- Spectrum -------------------------------------------------------------------------------
const P = 5, M = 1024, BITS = 10, TAU = 2 * Math.PI; // 5120 = 5 x 1024: five ordinary transforms, put together
const win = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(TAU * i / N));
const C = Float64Array.from({ length: N }, (_, i) => Math.cos(TAU * i / N)), S = Float64Array.from({ length: N }, (_, i) => -Math.sin(TAU * i / N));
const turned = Uint16Array.from({ length: M }, (_, i) => { let r = 0; for (let b = 0; b < BITS; b++) r |= ((i >> b) & 1) << (BITS - 1 - b); return r; });
const R = Array.from({ length: P }, () => new Float64Array(M)), I = Array.from({ length: P }, () => new Float64Array(M));
function fft(re, im) {
  for (let p = 0; p < P; p++) {
    const a = R[p], b = I[p];
    for (let i = 0; i < M; i++) { const j = turned[i] * P + p; a[i] = re[j]; b[i] = im[j]; }
    for (let s = 1; s < M; s *= 2) {
      const step = N / (2 * s);
      for (let k = 0; k < M; k += 2 * s) for (let j = 0, w = 0; j < s; j++, w += step) {
        const u = k + j, v = u + s, x = a[v] * C[w] - b[v] * S[w], y = a[v] * S[w] + b[v] * C[w];
        a[v] = a[u] - x; b[v] = b[u] - y; a[u] += x; b[u] += y;
      }
    }
  }
  for (let k = 0; k < N; k++) {
    const m = k % M;
    let x = 0, y = 0;
    for (let p = 0, w = 0; p < P; p++, w = (w + k) % N) { x += R[p][m] * C[w] - I[p][m] * S[w]; y += R[p][m] * S[w] + I[p][m] * C[w]; }
    re[k] = x; im[k] = y;
  }
}

const re = new Float64Array(N), im = new Float64Array(N);
/** READ samples left and then right → [left real, left imaginary, right real, right imaginary] x BINS x FRAMES. */
export function stft(sound) {
  const out = new Float32Array(4 * BINS * FRAMES);
  for (let t = 0; t < FRAMES; t++) {
    for (let i = 0; i < N; i++) { // both channels at once: one as the real, one as the imaginary part
      let at = t * HOP - PAD + i;
      at = at < 0 ? -at : at >= READ ? 2 * (READ - 1) - at : at;
      re[i] = sound[at] * win[i]; im[i] = sound[READ + at] * win[i];
    }
    fft(re, im);
    for (let f = EMPTY; f < BINS; f++) {
      const g = N - f, a = re[f], b = im[f], c = re[g], d = im[g];
      out[f * FRAMES + t] = (a + c) / 2; out[(BINS + f) * FRAMES + t] = (b - d) / 2;
      out[(2 * BINS + f) * FRAMES + t] = (b + d) / 2; out[(3 * BINS + f) * FRAMES + t] = (c - a) / 2;
    }
  }
  return out;
}
const LONG = (FRAMES - 1) * HOP + N;
let cover = null; // how much of the window lies on each sample
export function istft(spec) {
  if (!cover) { cover = new Float64Array(LONG); for (let t = 0; t < FRAMES; t++) for (let i = 0; i < N; i++) cover[t * HOP + i] += win[i] ** 2; }
  const left = new Float64Array(LONG), right = new Float64Array(LONG), out = new Float32Array(2 * READ);
  for (let t = 0; t < FRAMES; t++) {
    re.fill(0); im.fill(0);
    re[0] = spec[t]; im[0] = -spec[2 * BINS * FRAMES + t];
    for (let f = 1; f < BINS; f++) {
      const a = spec[f * FRAMES + t], b = spec[(BINS + f) * FRAMES + t], c = spec[(2 * BINS + f) * FRAMES + t], d = spec[(3 * BINS + f) * FRAMES + t];
      re[f] = a - d; im[f] = -(b + c); re[N - f] = a + d; im[N - f] = b - c;
    }
    fft(re, im);
    for (let i = 0; i < N; i++) { left[t * HOP + i] += re[i] / N * win[i]; right[t * HOP + i] -= im[i] / N * win[i]; }
  }
  for (let i = 0; i < READ; i++) { const w = cover[PAD + i]; out[i] = left[PAD + i] / w; out[READ + i] = right[PAD + i] / w; }
  return out;
}

// ---- Parts and units ------------------------------------------------------------------------------
// Part k is heard over the units 3k-1 to 3k+2. Units 3k and 3k+1 are its own; over 3k+2 it gives way to part k+1.
export const unitsOf = frames => Math.ceil(frames / UNIT);
export const partsOf = frames => Math.ceil(unitsOf(frames) / 3);
export const startOf = k => (3 * k - 1) * UNIT;
/** The parts in the order they are worked on, without those in `done`: first the beginning, which Chromium reads before it plays from
 *  anywhere else, then from the place that is playing. */
export function orderOf(parts, unit, done = new Set()) {
  const from = Math.min(parts - 1, Math.max(0, Math.floor(unit / 3)));
  return [...new Set([0, ...Array.from({ length: parts }, (_, i) => (from + i) % parts)])].filter(k => !done.has(k));
}
/** Puts the parts together. add(k, sound), with 4 UNIT samples left and then right, returns the units that are finished with it:
 *  [{ unit, music }], left and then right, the last one of the song as long as it is. */
export function createJoiner(frames) {
  const units = unitsOf(frames), parts = partsOf(frames), heads = new Map(), tails = new Map();
  const take = (sound, unit, piece) => {
    const n = Math.min(UNIT, frames - unit * UNIT), out = new Float32Array(2 * n);
    out.set(sound.subarray(piece * UNIT, piece * UNIT + n)); out.set(sound.subarray((4 + piece) * UNIT, (4 + piece) * UNIT + n), n);
    return out;
  };
  const join = k => { // over unit 3k+2
    const tail = tails.get(k), head = heads.get(k + 1);
    if (!tail || !head) return [];
    tails.delete(k); heads.delete(k + 1);
    const n = tail.length / 2;
    for (let i = 0; i < n; i++) { const w = (i + .5) / UNIT; for (const c of [i, n + i]) tail[c] = tail[c] * (1 - w) + head[c] * w; }
    return [{ unit: 3 * k + 2, music: tail }];
  };
  return {
    add(k, sound) {
      const out = [3 * k, 3 * k + 1].filter(u => u < units).map((unit, i) => ({ unit, music: take(sound, unit, 1 + i) }));
      if (k) heads.set(k, take(sound, 3 * k - 1, 0));
      if (3 * k + 2 < units) {
        const tail = take(sound, 3 * k + 2, 3);
        if (k === parts - 1) out.push({ unit: 3 * k + 2, music: tail }); else tails.set(k, tail);
      }
      return [...out, ...(k ? join(k - 1) : []), ...join(k)];
    },
  };
}

// ---- Changing over --------------------------------------------------------------------------------
/** The first unit from `unit` on that is not ready. */
export function readyTo(ready, unit, units) { while (unit < units && ready(unit)) unit++; return unit; }
const AHEAD = 3; // units that have to be ready at least: it must not catch up while the player fills its buffer
/** Whether the song can go on without its voice from `unit`, when everything before `to` is ready and work runs at `speed` times the song. */
export function mayStart({ to, unit, units, speed }) {
  if (to >= units) return true;
  const ahead = to - unit, left = units - to; // what is left takes left / speed, and there is ahead + left to play until the end
  return ahead > AHEAD && left / speed * 1.3 <= ahead - AHEAD + left;
}
