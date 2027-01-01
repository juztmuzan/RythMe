// The parts RythMe is made of, for Settings > Modul: which version is in use, and whether there is a newer one.
// YouTube.js, yt-dlp, ffmpeg and RythMe itself renew themselves (daily.mjs), and a check does that at once. The others come with RythMe: for them it only looks.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as AppUpdate from './app-update.mjs';
import { later } from './daily.mjs';
import * as Ffmpeg from './ffmpeg.mjs';
import { fetch } from './net.mjs';
import * as YtModule from './yt-module.mjs';
import * as Ytdlp from './ytdlp.mjs';

/** Copied into renderer/vendor, where nothing else says which version they are. test/modules.test.mjs compares them with the files. */
export const COPIED = { mediabunny: '1.66.7', '@mediapipe/tasks-vision': '1.4.0', 'onnxruntime-web': '1.31.1' };

const ask = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`); return r; };
const onNpm = async name => (await (await ask(`https://registry.npmjs.org/${name}/latest`)).json()).version;
const installed = name => JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'node_modules', name, 'package.json'), 'utf8')).version;

const PARTS = {
  rythme: { version: () => AppUpdate.version(), next: () => AppUpdate.next(), newest: () => AppUpdate.newest(), renew: store => AppUpdate.checkNow(store, { wait: false }) },
  'youtubei.js': { version: () => YtModule.versions().used, next: () => YtModule.versions().next, newest: () => onNpm('youtubei.js'), renew: store => YtModule.checkNow(store) },
  'yt-dlp': { version: () => Ytdlp.version(), renew: store => Ytdlp.checkNow(store) },
  electron: { version: () => process.versions.electron, newest: () => onNpm('electron') },
  ffmpeg: { version: () => Ffmpeg.version(), newest: () => Ffmpeg.newest(), renew: store => Ffmpeg.checkNow(store) },
  ...Object.fromEntries(['music-metadata', 'kuromoji', 'pinyin-pro', 'any-ascii', 'qrcode'].map(n => [n, { version: () => installed(n), newest: () => onNpm(n) }])),
  ...Object.fromEntries(Object.entries(COPIED).map(([n, v]) => [n, { version: () => v, newest: () => onNpm(n) }])),
};
const partOf = id => { if (!Object.hasOwn(PARTS, id)) throw new Error('unknown module'); return PARTS[id]; };

/** The version in use; '' when that can't be told. */
export const version = async id => await partOf(id).version() ?? '';

/**
 * Looks for a newer version, and takes it where RythMe may: { version, renewed, next, newest }. `renewed`: it has just been
 * replaced; `next`: waits for the next start; `newest`: there is one, which is not in use.
 */
export async function check(id, store) {
  const part = partOf(id), before = await version(id);
  await part.renew?.(store);
  const now = part.renew ? await version(id) : before, next = part.next?.() ?? null, newest = await part.newest?.();
  return { version: now, renewed: now !== before, next, newest: newest && later(newest, next ?? now) ? newest : null };
}
/** When the parts that renew themselves were last looked at, the one longest ago; 0 = never. */
export const lastCheck = store => Math.min(...['ytdlpLastCheck', 'ytModuleLastCheck', 'ffmpegLastCheck', 'appLastCheck'].map(k => store.get(k) ?? 0));
