// Takes the voice out of a song, in a program of its own (lib/kara-process.mjs says why). Reads the song piece by piece and hands back each finished unit as it goes into the file:
// music left and right, voice left and right, 16 bits each. Where nobody sings, that is the song itself.
import * as ort from '../vendor/cutter/ort.webgpu.min.mjs';
import { READ, UNIT, PAD, FRAMES, BINS, GAIN, LEVEL, stft, istft, startOf, createJoiner } from './kara-dsp.mjs';

ort.env.wasm.wasmPaths = new URL('../vendor/cutter/', import.meta.url).href; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
const CALM = 1.5; // times the speed of the song: on a card that also draws the screen there is no need to go faster
let opening = null;
/** `shared`: the card also draws the screen. It then gets the steps of the model one by one, and can draw between them. */
const session = shared => opening ??= (async () => {
  if (!await navigator.gpu?.requestAdapter().catch(() => null)) throw new Error('no-gpu');
  return ort.InferenceSession.create('/karaoke/model', { executionProviders: [{ name: 'webgpu', storageBufferCacheMode: 'lazyRelease' }], graphOptimizationLevel: 'all', freeDimensionOverrides: { batch_size: 1 },
    ...(shared ? { extra: { ep: { webgpuexecutionprovider: { maxNumPendingDispatches: '1' } } } } : {}) });
})();

/** `n` samples of the song from `at` on, left and then right; silence where there is no song. */
async function read(url, frames, at, n) {
  const from = Math.max(0, at), to = Math.min(frames, at + n), out = new Float32Array(2 * n);
  if (to <= from) return out;
  const res = await fetch(url, { headers: { Range: `bytes=${from * 8}-${to * 8 - 1}` } });
  if (!res.ok) throw new Error(`source ${res.status}`);
  const got = new Float32Array(await res.arrayBuffer());
  if (got.length !== 2 * (to - from)) throw new Error('source cut short');
  for (let i = 0, o = from - at; i < got.length; i += 2, o++) { out[o] = got[i]; out[n + o] = got[i + 1]; }
  return out;
}

const short = v => Math.max(-32768, Math.min(32767, Math.round(v * LEVEL * 32767)));
let now = 0; // the job that is wanted
async function work({ id, key, frames, order, shared }) {
  const run = await session(shared), joiner = createJoiner(frames), songs = new Map();
  for (const [n, k] of order.entries()) {
    if (now !== id) return;
    const t0 = performance.now(), sound = await read(`/karaoke/source/${key}`, frames, startOf(k) - PAD, READ);
    const input = new ort.Tensor('float32', stft(sound), [1, 4, BINS, FRAMES]), { output } = await run.run({ input });
    const all = istft(await output.getData()), part = new Float32Array(8 * UNIT);
    input.dispose(); output.dispose();
    for (let i = 0; i < 4 * UNIT; i++) { part[i] = all[PAD + i] * GAIN; part[4 * UNIT + i] = all[READ + PAD + i] * GAIN; }
    for (let p = 0; p < 4; p++) { // the song itself, for the voice: what the music leaves of it
      const own = new Float32Array(2 * UNIT);
      own.set(sound.subarray(PAD + p * UNIT, PAD + (p + 1) * UNIT)); own.set(sound.subarray(READ + PAD + p * UNIT, READ + PAD + (p + 1) * UNIT), UNIT);
      songs.set(3 * k - 1 + p, own);
    }
    for (const { unit, music } of joiner.add(k, part)) {
      const n = music.length / 2, song = songs.get(unit), pcm = new Int16Array(4 * n);
      for (let i = 0; i < n; i++) {
        const l = music[i], r = music[n + i];
        pcm[4 * i] = short(l); pcm[4 * i + 1] = short(r); pcm[4 * i + 2] = short(song[i] - l); pcm[4 * i + 3] = short(song[UNIT + i] - r);
      }
      songs.delete(unit);
      postMessage({ id, unit, pcm: pcm.buffer }, [pcm.buffer]);
    }
    const long = 3 * UNIT / 44100 * 1000, took = performance.now() - t0, rest = shared && n > 1 ? long / CALM - took : 0; // the first parts are waited for
    if (rest > 0) await new Promise(r => setTimeout(r, rest));
    postMessage({ id, part: k, speed: long / (performance.now() - t0) });
  }
  if (now === id) postMessage({ id, done: true });
}

let turn = Promise.resolve();
onmessage = ({ data }) => {
  now = data.id ?? 0;
  if (data.id) turn = turn.then(() => now === data.id && work(data)).catch(e => postMessage({ id: data.id, failed: String(e?.message ?? e) }));
};
