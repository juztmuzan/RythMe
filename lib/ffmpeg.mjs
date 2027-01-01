// Where ffmpeg is, and keeping it up to date without a new RythMe: it opens files that come from anywhere, so its repairs matter.
// Once a day the builder of the shipped one (gyan.dev) is asked for a newer release. It has to pass all of this before it is used:
//   - a week old, so a broken or tampered release has had time to be noticed and withdrawn
//   - with the SHA-256 that GitHub lists for it
//   - a trial: it knows every format RythMe opens, and really writes and reads the common ones
// It is then kept in <userData>/ffmpeg and used at once. The shipped one stays to fall back on.
import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { daily, later } from './daily.mjs';
import { fetch, toFile } from './net.mjs';

const EXE = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg', WEEK = 7 * 24 * 3600e3, LARGEST = 200e6;
const NEWEST = 'https://www.gyan.dev/ffmpeg/builds/release-version', RELEASE = 'https://api.github.com/repos/GyanD/codexffmpeg/releases/tags/';
const FILES = 'https://github.com/GyanD/codexffmpeg/releases/download/';

let dir = '', exe;
export function setUserData(userData) { dir = path.join(userData, 'ffmpeg'); exe = undefined; }
const nameOf = v => `ffmpeg-${v}.exe`, versionIn = name => /^ffmpeg-(\d+(?:\.\d+)*)\.exe$/.exec(name)?.[1];
/** The newest copy of our own: { version, file }, or null. */
function own() {
  let names = [];
  try { names = dir ? readdirSync(dir) : []; } catch { /* nothing was ever fetched */ }
  const version = names.map(versionIn).filter(Boolean).reduce((a, b) => (!a || later(b, a) ? b : a), null);
  return version && { version, file: path.join(dir, nameOf(version)) };
}
/** The copy shipped with the app, else one installed on this PC. */
const shipped = () => [process.resourcesPath, ...(process.env.PATH ?? '').split(path.delimiter)].filter(Boolean).map(d => path.join(d, EXE)).find(p => existsSync(p));
/** The ffmpeg to run. Looked up again when it is gone: our own copy lies where a virus scanner or a cleaner may take it. */
export const ffmpegPath = () => (exe && existsSync(exe) ? exe : (exe = own()?.file ?? shipped()));

const exec = (file, args, options = {}) => new Promise((resolve, reject) => {
  execFile(file, args, { windowsHide: true, timeout: 60e3, maxBuffer: 64e6, ...options }, (err, stdout, stderr) => (err ? reject(Object.assign(err, { stderr })) : resolve({ stdout, stderr })));
});
/** The version of a copy; '' when it doesn't say (a build from between two releases), or doesn't run. */
const versionOf = file => exec(file, ['-version']).then(r => /^ffmpeg version (\d+(?:\.\d+)*)/.exec(r.stdout)?.[1] ?? '', () => '');
/** The version in use; '' without one. */
export const version = async () => (ffmpegPath() ? versionOf(ffmpegPath()) : '');
/** The newest release there is. */
export async function newest() {
  const r = await fetch(NEWEST), v = (await r.text()).trim();
  if (!r.ok || !/^\d+(\.\d+){1,3}$/.test(v)) throw new Error(`gyan.dev ${r.status}`);
  return v;
}

/** What has to be in it, for local.mjs, decode.mjs, inspect.mjs and song-tags.mjs. */
export const NEEDS = {
  decoders: `mp1 mp2 mp3 aac alac flac vorbis opus pcm_s16le pcm_s24be adpcm_ms wmav1 wmav2 wmapro wmalossless wmavoice ape wavpack tta tak shorten mpc7 mpc8
    dsd_lsbf dsd_msbf dsd_lsbf_planar dsd_msbf_planar ac3 eac3 dca truehd mlp amrnb amrwb atrac1 atrac3 atrac3plus qoa mjpeg png`.split(/\s+/),
  encoders: ['flac', 'pcm_s16le', 'pcm_s32le', 'pcm_f32le', 'mjpeg'],
  muxers: ['flac', 'f32le', 's32le', 'null', 'ffmetadata', 'mjpeg', 'opus', 'ipod'],
  filters: ['aformat', 'silencedetect', 'ebur128', 'crop'],
};
const SAMPLES = [['flac', 'flac'], ['alac', 'm4a'], ['aac', 'm4a'], ['wmav2', 'wma'], ['eac3', 'eac3'], ['wavpack', 'wv'], ['pcm_s24be', 'aiff']];

/** What is wrong with a copy of ffmpeg, or null. `work`: a folder for the files it writes. */
export async function trial(file, work) {
  const quiet = ['-nostdin', '-hide_banner'];
  for (const [kind, names] of Object.entries(NEEDS)) {
    const { stdout } = await exec(file, ['-hide_banner', `-${kind}`]), has = new Set([...stdout.matchAll(/^ (?:[A-Z.]{6}|[D .][E .][d .]|[T.][S.]) +(\S+)/gm)].flatMap(m => m[1].split(',')));
    const gone = names.filter(n => !has.has(n));
    if (gone.length) return `no ${kind}: ${gone.join(', ')}`;
  }
  for (const [codec, ext] of SAMPLES) {
    const at = path.join(work, `sample-${codec}.${ext}`);
    await exec(file, [...quiet, '-f', 'lavfi', '-i', 'sine=f=440:d=2', '-ac', '2', '-ar', '44100', '-c:a', codec, '-y', at]);
    const { stderr } = await exec(file, [...quiet, '-protocol_whitelist', 'file,pipe', '-i', at, '-map', '0:a:0', '-af', 'silencedetect=noise=-50dB:d=0.15,ebur128=peak=true:framelog=quiet', '-f', 'null', '-']);
    const loud = Number(/\bI:\s+(-?[\d.]+) LUFS/.exec(stderr)?.[1]), long = Number(/time=00:00:([\d.]+)/.exec(stderr)?.[1]);
    if (!(loud > -40 && loud < 0) || Math.abs(long - 2) > 0.3) return `${codec} does not come out right`;
  }
  return null;
}

/** Windows' own tar opens both kinds; before Windows 11 it can't do the 7z, which is a third of the size. */
const TAR = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
export async function fetched(version, files, work) {
  const small = /liblzma/.test((await exec(TAR, ['--version'])).stdout), name = `ffmpeg-${version}-essentials_build.${small ? '7z' : 'zip'}`;
  const file = files.find(a => a.name === name), sha256 = /^sha256:([0-9a-f]{64})$/.exec(file?.digest)?.[1];
  if (!sha256 || file.browser_download_url !== `${FILES}${version}/${name}` || !(file.size < LARGEST)) throw new Error(`${name} is not there`);
  const packed = path.join(work, name), signal = AbortSignal.timeout(3600e3);
  await toFile(await fetch(file.browser_download_url, { signal }), packed, { bytes: file.size, sha256, signal });
  return packed;
}

/** Only the newest copy stays, with the notes of what was refused. One that is still running goes the next time. */
async function sweep() {
  const keep = own();
  for (const n of await readdir(dir).catch(() => [])) {
    if (keep ? n !== path.basename(keep.file) && !later(/^refused-(.+)/.exec(n)?.[1] ?? '0', keep.version) : n === 'work') await rm(path.join(dir, n), { recursive: true, force: true }).catch(() => {});
  }
}

/** Takes files out of a package, without the first `strip` folders of their paths. */
export const unpack = (packed, to, names, strip = 2) => exec(TAR, ['-xf', packed, '-C', to, '--strip-components', String(strip), ...names], { timeout: 5 * 60e3 });

/** Looks for a newer release and takes it when it passes. Throws only when it can't be had: the next hour tries again. */
export async function update({ get = fetched, tryOut = trial, builtIn = shipped(), says = versionOf } = {}) {
  const mine = own(), before = builtIn ? await says(builtIn) : '0';
  // A new RythMe may have overtaken our copy, and one that no longer runs is of no use.
  if (mine && (!later(mine.version, before || '0') || await says(mine.file) !== mine.version)) { exe = undefined; await rm(mine.file, { force: true }).catch(() => {}); }
  await sweep();
  const now = own()?.version ?? before, next = await newest();
  if (!now) return 'of an unknown version stays';
  if (!later(next, now)) return `${now} is up to date`;
  const refused = path.join(dir, `refused-${next}`), since = Date.now() - await stat(refused).then(s => s.mtimeMs, () => -Infinity);
  // Windows may date a file a millisecond after Date.now(); a clock that was set back leaves it further ahead.
  if (Math.abs(since) < WEEK) return `${now} stays; ${next} failed a few days ago`;
  const r = await fetch(RELEASE + next), release = r.ok ? await r.json() : null;
  if (!release) throw new Error(`GitHub ${r.status}`);
  if (!(Date.now() - Date.parse(release.published_at) >= WEEK)) return `${now} stays; ${next} is not a week old`;

  const work = path.join(dir, 'work');
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  try {
    const packed = await get(next, release.assets ?? [], work), fresh = path.join(work, EXE);
    // From here on another try would fail alike, and fetch it all again every hour.
    const why = await (async () => {
      await unpack(packed, work, ['*/bin/ffmpeg.exe']);
      return await says(fresh) === next ? tryOut(fresh, work) : 'it does not run';
    })().catch(e => e.message.split('\n')[0]);
    if (why) { await writeFile(refused, why); return `${now} stays; ${next} failed: ${why}`; }
    await rename(fresh, path.join(dir, nameOf(next)));
    exe = undefined; // used from now on; whatever runs still ends with the old one
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
  await sweep();
  return `${next} is used from now on`;
}
export const { ifDue: updateIfDue, checkNow, keep: keepUpdated } = daily('ffmpegLastCheck', 'ffmpeg', update);
