// Karaoke, the part with files: fetches the model once, gets a song's samples ready for the worker (renderer/js/kara-worker.js),
// takes in the finished units, and serves the song while it is still being made. A song that is done is kept as FLAC with four
// channels: music left and right, voice left and right.
import { createReadStream } from 'node:fs';
import { mkdir, open, readdir, rename, rm, stat, utimes } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import * as Decode from './decode.mjs';
import { say } from './i18n.mjs';
import { toFile } from './net.mjs';
import { RATE, UNIT, unitsOf } from '../renderer/js/kara-dsp.mjs';

/** UVR-MDX-NET Inst HQ_4, as the makers of Ultimate Vocal Remover publish it. */
export const MODEL = {
  url: 'https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR-MDX-NET-Inst_HQ_4.onnx',
  bytes: 59074342, sha256: '3c4b5b9b05090fdf238f38ba5046813982d50e2a652e9cb3324ea79720c3c9c8',
};
export const LONGEST = 20 * 60; // seconds of a song
const KEEP = 2e9; // bytes of finished songs
const FRAME = 8, HEAD = 68; // bytes of a sample in all four channels, and of the header

/** The beginning of a WAV file with four channels of 16 bits. */
export function wavHead(frames) {
  const b = Buffer.alloc(HEAD), data = frames * FRAME;
  b.write('RIFF', 0); b.writeUInt32LE(HEAD - 8 + data, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(40, 16);
  b.writeUInt16LE(0xfffe, 20); b.writeUInt16LE(4, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * FRAME, 28); b.writeUInt16LE(FRAME, 32); b.writeUInt16LE(16, 34);
  b.writeUInt16LE(22, 36); b.writeUInt16LE(16, 38); b.writeUInt32LE(0x33, 40); // front and back, left and right
  Buffer.from('0100000000001000800000aa00389b71', 'hex').copy(b, 44); // plain samples
  b.write('data', 60); b.writeUInt32LE(data, 64);
  return b;
}
/** What a Range header asks of `size` bytes: [first, last], or null when it can't be had. */
export function rangeOf(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return [0, size - 1];
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return from > to || from >= size ? null : [from, to];
}

export function createKaraoke({ dir, fileOf, yt, fetch, onChange, decode = Decode, model = MODEL, keep = KEEP }) {
  const work = path.join(dir, 'work'), modelFile = path.join(dir, 'model.onnx');
  const jobs = new Map(); // key -> { key, frames, source, file, out, ready: Set, waiting, abort }
  let made = 0;           // jobs so far: a song asked for again must not share files with its old job, which is still being cleared away
  let loading = null;     // { got, abort, promise } while the model comes in
  const done = key => path.join(dir, `${key}.flac`);
  const there = p => stat(p).then(s => s.isFile() && s.size, () => 0);

  /** Whatever is in the work folder is from a song the app was closed in the middle of. */
  const init = async () => { await rm(work, { recursive: true, force: true }); };

  // ---- The model ------------------------------------------------------------------------------
  const info = async () => ({ model: await there(modelFile) === model.bytes, loading: loading ? loading.got / model.bytes : null, bytes: model.bytes });
  function getModel() {
    loading ??= (() => {
      const now = { got: 0, abort: new AbortController() };
      now.promise = load(now).finally(() => { loading = null; });
      return now;
    })();
    return loading.promise;
  }
  async function load(now) {
    if (await there(modelFile) === model.bytes) return;
    const part = path.join(work, 'model.part'), { signal } = now.abort;
    await mkdir(work, { recursive: true });
    try {
      let told = 0;
      const onBytes = got => { now.got = got; if (Date.now() - told > 200) { told = Date.now(); onChange?.({ loading: got / model.bytes }); } };
      await toFile(await fetch(model.url, { signal }), part, { ...model, signal, onBytes });
      await rename(part, modelFile);
    } catch (e) {
      if (signal.aborted) throw new Error('aborted');
      console.error('karaoke model', e.message);
      throw new Error(e.code === 'ENOSPC' ? say('Penyimpanan penuh') : e.message === 'checksum' || e.message === 'too long' ? 'checksum' : say('Koneksi terputus'));
    }
  }
  const stopModel = () => loading?.abort.abort();

  // ---- Songs -----------------------------------------------------------------------------------------
  /** A name for a song's files; a file that was changed is another song. */
  async function keyOf(id) {
    const file = fileOf(id), own = String(id).replace(/[^\w-]/g, '_');
    if (!file || /^[\w-]{11}$/.test(id)) return own; // a download of a YouTube song is the same song
    const s = await stat(file);
    return `${own}-${s.size.toString(36)}-${Math.round(s.mtimeMs).toString(36)}`;
  }
  /** Gets a song ready to be worked on: { key, frames, whole }. `whole`: it has been done before. */
  async function begin(id) {
    if (!fileOf(id) && !/^[\w-]{11}$/.test(id)) throw new Error('no such song');
    const key = await keyOf(id);
    if (await there(done(key))) { await utimes(done(key), new Date(), new Date()).catch(() => {}); return { key, whole: true }; }
    const had = jobs.get(key);
    if (had) return had.opened.then(r => ({ ...r, ready: [...had.ready] }));
    const job = { key, id, ready: new Set(), waiting: new Set(), abort: new AbortController(), source: path.join(work, `${key}.${++made}.f32`), file: path.join(work, `${key}.${made}.pcm`) };
    jobs.set(key, job);
    job.opened = prepare(job, id);
    job.opened.catch(() => close(key));
    return job.opened;
  }
  async function prepare(job, id) {
    const { signal } = job.abort;
    await mkdir(work, { recursive: true });
    let file = fileOf(id), fetched = '';
    try {
      if (!file) file = fetched = (await yt.download(id, work, { signal })).path;
      await decode.toSamples(file, job.source, { seconds: LONGEST + 1, signal });
    } finally { if (fetched) await rm(fetched, { force: true }).catch(() => {}); }
    signal.throwIfAborted();
    job.frames = Math.floor(await there(job.source) / 8); // two channels of 32 bits
    if (!job.frames) throw new Error('no sound in it');
    if (job.frames > LONGEST * RATE) throw new Error('too long');
    job.out = await open(job.file, 'w+');
    return { key: job.key, frames: job.frames, whole: false };
  }
  /** Takes in one finished unit. Returns whether the song is complete with it. */
  async function put(key, unit, bytes) {
    const job = jobs.get(key);
    if (!job?.out) return false; // given up meanwhile
    const units = unitsOf(job.frames), n = Math.min(UNIT, job.frames - unit * UNIT) * FRAME;
    if (!Number.isInteger(unit) || unit < 0 || unit >= units || bytes.byteLength !== n) throw new Error('wrong unit');
    await job.out.write(new Uint8Array(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, n), 0, n, unit * UNIT * FRAME);
    job.ready.add(unit);
    for (const wake of job.waiting) wake();
    if (job.ready.size < units) return false;
    job.packing ??= pack(job);
    return true;
  }
  async function pack(job) {
    const part = `${job.file}.part`;
    try {
      await decode.packFour(job.file, part, { signal: job.abort.signal });
      await rename(part, done(job.key));
      await decode.prune(dir, done(job.key), keep);
    } catch (e) {
      await rm(part, { force: true }).catch(() => {});
      if (!job.abort.signal.aborted) console.error('karaoke song not kept', e.message); // it still plays from the work folder
    }
  }
  /** The song is no longer needed, named by its key or the id it was asked for with. What was finished stays. */
  async function close(name) {
    const job = jobs.get(name) ?? [...jobs.values()].find(j => j.id === name);
    if (!job) return;
    jobs.delete(job.key);
    if (!job.packing) job.abort.abort();
    for (const wake of job.waiting) wake();
    await job.opened.catch(() => {});
    await job.packing;
    await job.out?.close().catch(() => {});
    for (const f of [job.source, job.file]) await rm(f, { force: true }).catch(() => {});
  }

  // ---- For the page and its worker ---------------------------------------------------------------------
  /** /karaoke/model, /karaoke/source/<key> and /karaoke/song/<key> */
  async function serve(what, req, res) {
    const [kind, key = ''] = what.split('/'), job = jobs.get(key);
    if (!/^[\w-]*$/.test(key)) return void res.writeHead(404).end();
    if (kind === 'model') return sendFile(modelFile, 'application/octet-stream', req, res);
    if (kind === 'source' && job) return sendFile(job.source, 'application/octet-stream', req, res);
    if (kind !== 'song') return void res.writeHead(404).end();
    if (job?.out) return sendGrowing(job, req, res);
    return sendFile(done(key), 'audio/flac', req, res);
  }
  function answer(req, res, type, size) {
    const range = rangeOf(req.headers.range, size), head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
    if (!range) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return null; }
    const [from, to] = range;
    res.writeHead(req.headers.range ? 206 : 200, { ...head, 'Content-Length': to - from + 1, ...(req.headers.range ? { 'Content-Range': `bytes ${from}-${to}/${size}` } : {}) });
    if (req.method === 'HEAD') { res.end(); return null; }
    return range;
  }
  async function sendFile(file, type, req, res) {
    const size = await there(file);
    if (!size) return void res.writeHead(404).end();
    const range = answer(req, res, type, size);
    if (range) await pipeline(createReadStream(file, { start: range[0], end: range[1] }), res).catch(() => res.destroy());
  }
  /** The WAV of a song that is still being made. Where it isn't ready yet, the answer waits. */
  async function sendGrowing(job, req, res) {
    const range = answer(req, res, 'audio/wav', HEAD + job.frames * FRAME);
    if (!range) return;
    let [at, last] = range, gone = false;
    let wake = () => {};
    const stir = () => wake();
    res.on('close', () => { gone = true; stir(); }); res.on('drain', stir); res.on('error', stir);
    job.waiting.add(stir);
    try {
      if (at < HEAD) { const part = wavHead(job.frames).subarray(at, last + 1); res.write(part); at += part.length; }
      while (at <= last && !gone) {
        const unit = Math.floor((at - HEAD) / (UNIT * FRAME));
        if (jobs.get(job.key) !== job) throw new Error('given up');
        if (!job.ready.has(unit)) { await new Promise(r => { wake = r; }); continue; }
        const n = Math.min(65536, last + 1 - at, HEAD + (unit + 1) * UNIT * FRAME - at), b = Buffer.allocUnsafe(n);
        const { bytesRead } = await job.out.read(b, 0, n, at - HEAD);
        if (!bytesRead) throw new Error('cut short');
        at += bytesRead;
        if (!res.write(b.subarray(0, bytesRead)) && !gone) await new Promise(r => { wake = r; });
      }
      if (!gone) res.end();
    } catch { res.destroy(); } finally { job.waiting.delete(stir); }
  }

  // ---- What is kept ------------------------------------------------------------------------------------------
  const kept = async () => (await readdir(dir).catch(() => [])).filter(n => n.endsWith('.flac'));
  const size = async () => { const names = await kept(); return { songs: names.length, bytes: (await Promise.all(names.map(n => there(path.join(dir, n))))).reduce((a, b) => a + b, 0) }; };
  const clear = async () => { for (const n of await kept()) await rm(path.join(dir, n), { force: true }).catch(e => console.error('karaoke song not deleted', e.message)); return size(); };
  const stop = () => { stopModel(); return Promise.all([...jobs.keys()].map(close)); };

  return { init, info, getModel, stopModel, begin, put, close, serve, size, clear, stop };
}
