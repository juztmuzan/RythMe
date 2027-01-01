// Karaoke: fetching the model, taking in a song piece by piece, and playing it while it is being made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import fs, { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as Decode from '../lib/decode.mjs';
import { createKaraoke, rangeOf, wavHead } from '../lib/karaoke.mjs';
import { UNIT } from '../renderer/js/kara-dsp.mjs';

const root = mkdtempSync(path.join(os.tmpdir(), 'rythme-karaoke-'));
test.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const body = Buffer.from('a small model'), model = { url: 'https://x/model', bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') };
const FRAMES = 2 * UNIT + 100;
let n = 0;
/** A karaoke folder of its own. The song `local:a` is FRAMES long; packing only copies. */
async function setup(o = {}) {
  const dir = path.join(root, String(++n)), song = path.join(root, 'song.mp3');
  writeFileSync(song, 'sound');
  const k = createKaraoke({
    dir, model, fileOf: id => (id === 'local:a' ? song : undefined), fetch: async () => new Response(body),
    yt: { download: async () => { throw new Error('no internet'); } },
    decode: { toSamples: async (f, out) => writeFileSync(out, Buffer.alloc(FRAMES * 8)), packFour: async (f, out) => copyFileSync(f, out), prune: async () => {} }, ...o,
  });
  const server = createServer((req, res) => k.serve(req.url.slice(1), req, res));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  test.after(() => { server.closeAllConnections(); server.close(); });
  return { k, dir, get: (what, range) => fetch(`http://127.0.0.1:${server.address().port}/${what}`, range ? { headers: { range } } : {}) };
}
const unit = (v, frames = UNIT) => new Int16Array(4 * frames).fill(v).buffer;

test('the model is fetched once, checked and then there', async () => {
  let asked = 0;
  const { k, get } = await setup({ fetch: async () => { asked++; return new Response(body); } });
  assert.equal((await k.info()).model, false);
  await Promise.all([k.getModel(), k.getModel()]);
  await k.getModel();
  assert.equal(asked, 1);
  assert.equal((await k.info()).model, true);
  assert.equal(await (await get('model')).text(), 'a small model');
});

test('a model that is damaged, too long or refused is not kept', async () => {
  for (const res of [() => new Response('b small model'), () => new Response('a small model and more'), () => new Response('', { status: 503 })]) {
    const { k, dir } = await setup({ fetch: async () => res() });
    await assert.rejects(k.getModel());
    assert.equal((await k.info()).model, false);
    assert.deepEqual(readdirSync(path.join(dir, 'work')), []);
  }
});

test('nothing is left of a model that is refused before its file was open', async t => {
  const open = fs.open;
  t.mock.method(fs, 'open', (file, ...rest) => (String(file).endsWith('model.part') ? setTimeout(() => open(file, ...rest), 60) : open(file, ...rest))); // a busy disk
  const { k, dir } = await setup({ fetch: async () => new Response('a small model and more') });
  await assert.rejects(k.getModel());
  await new Promise(r => setTimeout(r, 150));
  assert.deepEqual(readdirSync(path.join(dir, 'work')), []);
});

test('a fetch can be stopped and started again', async () => {
  let slow = true;
  const { k } = await setup({ fetch: async (u, { signal }) => (slow ? new Response(new ReadableStream({ start(c) { c.enqueue(body.subarray(0, 3)); signal.addEventListener('abort', () => c.error(signal.reason)); } })) : new Response(body)) });
  const first = assert.rejects(k.getModel(), /aborted/);
  setTimeout(k.stopModel, 30);
  await first;
  slow = false;
  await k.getModel();
  assert.equal((await k.info()).model, true);
});

test('a song plays while it is being made; what is not ready yet is waited for', async () => {
  const { k, get, dir } = await setup(), { key, frames, whole } = await k.begin('local:a');
  assert.equal(frames, FRAMES); assert.equal(whole, false);
  await k.put(key, 1, unit(7));
  const at = 68 + UNIT * 8, part = await get(`song/${key}`, `bytes=${at}-${at + 99}`);
  assert.equal(part.status, 206);
  assert.equal(new Int16Array(await part.arrayBuffer())[0], 7);
  let all = null;
  const asked = get(`song/${key}`).then(r => r.arrayBuffer()).then(b => { all = b; });
  await new Promise(r => setTimeout(r, 80));
  assert.equal(all, null);
  await k.put(key, 0, unit(5));
  assert.deepEqual((await k.begin('local:a')).ready.sort(), [0, 1]); // asked for again: what is there counts
  assert.equal(await k.put(key, 2, unit(9, 100)), true);
  await asked;
  assert.equal(all.byteLength, 68 + FRAMES * 8);
  const sound = new Int16Array(all.slice(68));
  assert.deepEqual([sound[0], sound[4 * UNIT], sound[8 * UNIT], sound.at(-1)], [5, 7, 9, 9]);
  await k.close(key);
  assert.deepEqual(readdirSync(path.join(dir, 'work')), []);
  assert.deepEqual(await k.begin('local:a'), { key, whole: true });
  assert.equal((await get(`song/${key}`)).headers.get('content-type'), 'audio/flac');
  assert.equal((await k.size()).songs, 1);
  assert.equal((await k.clear()).songs, 0);
});

test('a song that is given up leaves nothing behind and ends what waits for it', async () => {
  const { k, get, dir } = await setup(), { key } = await k.begin('local:a');
  const waiting = assert.rejects(get(`song/${key}`).then(r => r.arrayBuffer()));
  await new Promise(r => setTimeout(r, 50));
  await k.close(key);
  await waiting;
  assert.equal(await k.put(key, 0, unit(1)), false);
  assert.deepEqual(readdirSync(path.join(dir, 'work')), []);
  assert.equal(existsSync(path.join(dir, `${key}.flac`)), false);
});

test('a song asked for again at once gets files of its own', async () => {
  const { k } = await setup(), { key } = await k.begin('local:a');
  const closing = k.close(key), again = await k.begin('local:a');
  await closing;
  assert.equal(again.whole, false);
  await k.put(again.key, 0, unit(1));
  assert.equal(await k.put(again.key, 1, unit(1)), false);
});

test('songs that cannot be had, and units that do not fit, are refused', async () => {
  const { k } = await setup(), { key } = await k.begin('local:a');
  await assert.rejects(k.begin('local:gone'));
  await assert.rejects(k.begin('fHI8X4OXluQ'), /no internet/);
  await assert.rejects(k.put(key, 0, unit(1, 5)), /wrong unit/);
  await assert.rejects(k.put(key, 9, unit(1)), /wrong unit/);
});

test('no path outside the folder can be asked for', async () => {
  const { get } = await setup();
  for (const what of ['song/..%2f..%2fx', 'song/nothing', 'source/x', 'other']) assert.equal((await get(what)).status, 404, what);
});

test('ranges', () => {
  assert.deepEqual(rangeOf(undefined, 10), [0, 9]);
  assert.deepEqual(rangeOf('bytes=3-', 10), [3, 9]);
  assert.deepEqual(rangeOf('bytes=-4', 10), [6, 9]);
  assert.deepEqual(rangeOf('bytes=2-90', 10), [2, 9]);
  assert.equal(rangeOf('bytes=10-', 10), null);
});

test('ffmpeg reads the four channels as they were written', { skip: Decode.ffmpegPath() ? false : 'ffmpeg is not installed' }, async () => {
  const wav = path.join(root, 'four.wav'), raw = path.join(root, 'four.pcm'), out = path.join(root, 'four.flac'), pcm = Int16Array.from({ length: 4 * 44100 }, (_, i) => [100, 200, 300, 400][i % 4]);
  writeFileSync(raw, Buffer.from(pcm.buffer)); writeFileSync(wav, Buffer.concat([wavHead(44100), Buffer.from(pcm.buffer)]));
  assert.equal((await Decode.header(wav)).channels, 4);
  await Decode.packFour(raw, out);
  const h = await Decode.header(out);
  assert.equal(h.codec, 'flac'); assert.equal(h.channels, 4); assert.equal(h.rate, 44100);
  assert.ok(readFileSync(out).length < readFileSync(raw).length);
});
