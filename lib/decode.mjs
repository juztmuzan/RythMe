// Files Chromium can't play (Dolby, ALAC, WMA, APE, DSD, damaged headers, ...) are decoded by ffmpeg
// into a FLAC copy, which the player then streams and seeks like any other file.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, utimes } from 'node:fs/promises';
import path from 'node:path';
import { ffmpegPath } from './ffmpeg.mjs';
import { say } from './i18n.mjs';

const CACHE_LIMIT = 2e9; // bytes of decoded copies to keep, least recently played go first

export { ffmpegPath };

/** Run ffmpeg on one local file. Playlists inside a disguised file must not reach the network. */
function run(file, args, { before = [], signal } = {}) {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath()) { reject(new Error(say('ffmpeg tidak ditemukan'))); return; }
    execFile(ffmpegPath(), ['-nostdin', '-hide_banner', '-protocol_whitelist', 'file,pipe', ...before, '-i', file, ...args],
      { windowsHide: true, maxBuffer: 64e6, signal }, (err, stdout, stderr) => (err ? reject(err) : resolve({ stdout, stderr })));
  });
}

const seconds = (text, re) => { const m = [...text.matchAll(re)].at(-1); return m ? m[1] * 3600 + m[2] * 60 + Number(m[3]) : 0; };

/** Length, codec and tags of a file the tag reader doesn't understand. */
export async function probe(file) {
  const { stdout, stderr } = await run(file, ['-t', '0', '-f', 'ffmetadata', '-']).catch(() => ({ stdout: '', stderr: '' }));
  const input = stderr.split('Output #0')[0];
  const audio = /Audio: (\w+)[^\n]*?(\d+) Hz, ([\w.]+)/.exec(input);
  const tags = {};
  for (const [, k, v] of stdout.matchAll(/^(\w+)=(.*)$/gm)) tags[k.toLowerCase()] ??= v.replace(/\\(.)/g, '$1');
  return {
    duration: seconds(input, /Duration: (\d+):(\d+):([\d.]+)/g), tags,
    codec: audio?.[1] ?? '', sampleRate: Number(audio?.[2]) || 0,
    channels: { mono: 1, stereo: 2, '5.1': 6, '7.1': 8 }[audio?.[3]] ?? 0,
  };
}

/** How a file is stored, as ffmpeg sees it: { codec, rate, channels, bits, float, duration }. */
export async function header(file) {
  const { stderr } = await run(file, ['-t', '0', '-map', '0:a:0', '-f', 'null', '-']).catch(() => ({ stderr: '' }));
  const input = stderr.split('Output #0')[0], line = /Audio: ([^\n]+)/.exec(input)?.[1] ?? '';
  const layout = /\d+ Hz, ([^,]+)/.exec(line)?.[1] ?? '', format = /\d+ Hz, [^,]+, (\w+)/.exec(line)?.[1] ?? '';
  const [, front, low] = /^(\d+)\.(\d)/.exec(layout) ?? [];
  return {
    codec: /^\w+/.exec(line)?.[0] ?? '', rate: Number(/(\d+) Hz/.exec(line)?.[1]) || 0,
    channels: { mono: 1, stereo: 2, downmix: 2, quad: 4 }[layout] ?? (front ? Number(front) + Number(low) : parseInt(layout, 10) || 0),
    bits: Number(/\((\d+) bit\)/.exec(line)?.[1]) || { u8: 8, s16: 16, s32: 32 }[format.replace(/p$/, '')] || 0,
    float: /^(flt|dbl)/.test(format), duration: seconds(input, /Duration: (\d+):(\d+):([\d.]+)/g),
  };
}

/** Loudness (LUFS), highest peak (dB) and where the sound starts and stops (seconds) in one file. */
export async function measure(file) {
  const { stderr } = await run(file, ['-map', '0:a:0', '-af', 'silencedetect=noise=-50dB:d=0.15,ebur128=peak=true:framelog=quiet', '-f', 'null', '-']);
  const num = re => { const m = [...stderr.matchAll(re)].at(-1); return m ? Number(m[1]) : NaN; };
  const lufs = num(/\bI:\s+(-?[\d.]+) LUFS/g), peak = num(/Peak:\s+(-?[\d.]+) dBFS/g);
  const length = seconds(stderr, /time=(\d+):(\d+):([\d.]+)/g);
  const quiet = [...stderr.matchAll(/silence_start: (-?[\d.]+)(?:[\s\S]*?silence_end: ([\d.]+))?/g)].map(m => [Number(m[1]), Number(m[2] ?? Infinity)]);
  const first = quiet[0], last = quiet.at(-1);
  if (!(lufs > -60)) return null; // silent, or nothing readable
  return {
    lufs, peak: Number.isFinite(peak) ? peak : 0,
    head: first && first[0] <= 0.05 && first[1] < length ? first[1] : 0,
    ...(last && last[0] > 0.05 && last[1] >= length - 0.2 ? { tail: last[0] } : {}),
  };
}

/** The sound of a file as bare 32-bit samples, two channels at 44.1 kHz, and back from four channels of 16 bits to FLAC: for karaoke. */
export const toSamples = (file, out, { seconds, signal }) => run(file, ['-map', '0:a:0', '-t', String(seconds), '-ac', '2', '-ar', '44100', '-f', 'f32le', '-y', out], { signal });
export const packFour = (file, out, { signal } = {}) => run(file, ['-c:a', 'flac', '-compression_level', '5', '-f', 'flac', '-y', out],
  { before: ['-f', 's16le', '-ar', '44100', '-ac', '4', '-channel_layout', 'quad'], signal });

const running = new Map(); // output path -> promise, so the same song is never decoded twice at once

/** Path of a FLAC copy of `file`, made on first use. Rejects when the file holds no readable sound. */
export async function toFlac(file, name, dir) {
  const { size, mtimeMs } = await stat(file);
  const out = path.join(dir, `${name}-${size.toString(36)}-${Math.round(mtimeMs).toString(36)}.flac`);
  if (!running.has(out)) running.set(out, make(file, out, dir).finally(() => running.delete(out)));
  return running.get(out);
}

async function make(file, out, dir) {
  if (existsSync(out)) { await utimes(out, new Date(), new Date()); return out; }
  await mkdir(dir, { recursive: true });
  const part = `${out}.part`;
  try {
    const { stderr } = await run(file, ['-map', '0:a:0', '-map_metadata', '-1',
      '-af', 'aformat=sample_fmts=s16|s32:sample_rates=44100|48000|88200|96000|176400|192000:channel_layouts=mono|stereo',
      '-c:a', 'flac', '-compression_level', '0', '-f', 'flac', '-y', part]);
    // A damaged or locked file can "succeed" with next to nothing decoded.
    const whole = seconds(stderr, /Duration: (\d+):(\d+):([\d.]+)/g), got = seconds(stderr, /time=(\d+):(\d+):([\d.]+)/g);
    if (!got || got < whole / 2) throw new Error(say('isi suaranya tidak terbaca'));
    await rename(part, out);
  } catch (e) {
    await rm(part, { force: true });
    throw e;
  }
  await prune(dir, out, CACHE_LIMIT);
  return out;
}

/** Keeps the FLAC files of a folder under `limit` bytes; those not played for longest go first. */
export async function prune(dir, keep, limit) {
  for (const n of await readdir(dir)) { // halves the app was closed on
    if (n.endsWith('.part') && !running.has(path.join(dir, n.slice(0, -5)))) await rm(path.join(dir, n), { force: true }).catch(() => {});
  }
  const list = await Promise.all((await readdir(dir)).filter(n => n.endsWith('.flac')).map(async n => {
    const p = path.join(dir, n), s = await stat(p);
    return { p, size: s.size, at: s.mtimeMs };
  }));
  let total = list.reduce((s, f) => s + f.size, 0);
  for (const f of list.sort((a, b) => a.at - b.at)) {
    if (total <= limit) break;
    if (f.p === keep) continue;
    await rm(f.p, { force: true }).then(() => { total -= f.size; }, () => {}); // one still being played stays
  }
}
