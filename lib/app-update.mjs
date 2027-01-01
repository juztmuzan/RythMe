// RythMe renewing itself. Once a day the newest release on GitHub is looked up. Its installer is fetched, kept only with the SHA-256 that
// GitHub lists for it, and run without a window once RythMe is closed: the library, the language and the shortcuts stay as they are.
// Somebody who doesn't want that is only told, and fetches and installs it with the buttons of the page (renderer/js/update-card.js).
// The releases are made by .github/workflows/renew.yml, which tries every one out first.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { daily, later } from './daily.mjs';
import { lang } from './i18n.mjs';
import { fetch, toFile } from './net.mjs';

const LATEST = 'https://api.github.com/repos/juztmuzan/RythMe/releases/latest', SETUP = 'RythMe-Setup.exe', LARGEST = 600e6;
/** Windows may refuse to run the installer, every time again. After so many closings it is left to the buttons. */
const TRIES = 3;

let dir = '', current = '0', installed = false, wanted = () => true, tell = () => {};
let found = null, loading = null, part = 0; // the newer release that was seen; the promise of its download; how much of it is there, 0 to 1
/** `version`: of the RythMe that runs; `installed`: it was put there by the installer; `wanted()`: whether it may be renewed unasked; `onChange(state())`. */
export function setup(options) {
  ({ installed, wanted, onChange: tell = () => {} } = options);
  current = options.version; dir = path.join(options.userData, 'update'); found = loading = null;
  if (installed) tidy();
}
export const version = () => current;
const versionIn = name => /^RythMe-(\d+\.\d+\.\d+)\.exe$/.exec(name)?.[1];
const setupOf = v => path.join(dir, `RythMe-${v}.exe`), triesOf = v => path.join(dir, `tries-${v}`), newsOf = v => path.join(dir, `news-${v}.json`);
const files = () => { try { return readdirSync(dir); } catch { return []; } }; // nothing was ever fetched
const read = (file, otherwise) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return otherwise; } };
/** The version that is fetched and waits for RythMe to be closed, or null. */
export function next() {
  return files().map(versionIn).filter(v => v && later(v, current)).reduce((a, b) => (a && later(a, b) ? a : b), null);
}
/** What the page shows: { version, news, part } of a newer RythMe, or null. `part`: null = not fetched, below 1 = on its way, 1 = it waits. */
export function state() {
  const ready = next();
  if (found && (!ready || later(found.version, ready))) return { version: found.version, news: found.news, bytes: found.bytes, part: loading ? Math.min(part, .99) : null };
  return ready && { version: ready, news: read(newsOf(ready), []), part: 1 };
}

/** The points of the release notes, without their marks. What is under the heading "Bahasa Indonesia" is for who uses RythMe in that language. */
const inLang = body => { const [en, id] = String(body ?? '').split(/^#+ *Bahasa Indonesia.*$/im); return lang === 'id' && id ? id : en; };
const points = body => inLang(body).split(/\r?\n/).map(l => /^\s*[-*]\s+(.+)/.exec(l)?.[1]).filter(Boolean).slice(0, 4)
  .map(l => l.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').trim().slice(0, 200));
async function latest() {
  const r = await fetch(LATEST), release = r.ok ? await r.json() : null, v = /^v(\d+\.\d+\.\d+)$/.exec(release?.tag_name)?.[1];
  if (!v) throw new Error(`GitHub ${r.status}`);
  const file = release.assets?.find(a => a.name === SETUP);
  return { version: v, news: points(release.body), url: file?.browser_download_url, bytes: file?.size, sha256: /^sha256:([0-9a-f]{64})$/.exec(file?.digest)?.[1] };
}
/** The newest release there is. */
export const newest = async () => (await latest()).version;

/** Only the installer that waits stays: 230 MB each. */
async function tidy() {
  const ready = next(), keep = ready ? [setupOf(ready), triesOf(ready), newsOf(ready)].map(f => path.basename(f)) : [];
  if (!loading) for (const n of files()) if (!keep.includes(n)) await rm(path.join(dir, n), { force: true }).catch(() => {});
}

/** Brings in the release that was found; one at a time. Throws when that fails. */
export function download() {
  const it = found;
  if (!it || !installed) return Promise.reject(new Error('nothing to fetch'));
  return loading ??= (async () => {
    if (!it.sha256 || !(it.bytes < LARGEST) || !/^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/releases\/download\//.test(it.url)) throw new Error(`${it.version} has no installer`);
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, 'setup.part'), signal = AbortSignal.timeout(2 * 3600e3);
    let told = 0;
    part = 0; tell(state());
    await toFile(await fetch(it.url, { signal }), file, { ...it, signal, onBytes: got => { part = got / it.bytes; if (Date.now() - told > 250) { told = Date.now(); tell(state()); } } });
    writeFileSync(newsOf(it.version), JSON.stringify(it.news));
    await rename(file, setupOf(it.version));
  })().finally(() => { loading = null; tell(state()); });
}

/** Looks for a newer release, tells the page, and fetches it when RythMe may renew itself. `wait`: until it is there. */
export async function update({ wait = true } = {}) {
  if (!installed) return 'runs without having been installed: not renewed';
  await tidy();
  const it = await latest(), ready = next();
  if (!later(it.version, current)) return `${current} is up to date`;
  if (ready && !later(it.version, ready)) { tell(state()); return `${ready} waits for RythMe to be closed`; }
  if (!loading) found = it;
  if (!wanted()) { tell(state()); return `${it.version} is out`; }
  const there = download();
  if (wait) await there; else there.catch(e => console.warn('RythMe not fetched:', e.message));
  return `${it.version} waits for RythMe to be closed`;
}
export const { ifDue: updateIfDue, checkNow, keep: keepUpdated } = daily('appLastCheck', 'RythMe', update);

/** Runs the installer that waits; for the very last moment, as it replaces the files of this program. `restart`: asked for, and RythMe opens again. */
export function install({ restart = false, run = spawn } = {}) {
  const v = installed ? next() : null;
  if (!v || (!restart && !wanted())) return false;
  const tries = Number(read(triesOf(v), 0)) || 0;
  if (!restart && tries >= TRIES) return false;
  try { writeFileSync(triesOf(v), String(tries + 1)); } catch { return false; } // without the count it might go on for ever
  run(setupOf(v), ['--updated', '/S', ...(restart ? ['--force-run'] : [])], { detached: true, stdio: 'ignore' }).on('error', e => console.error('RythMe not renewed:', e.message)).unref();
  return true;
}
/** Whether this program was put in place by the installer: then its uninstaller lies beside it. */
export const isInstalled = exe => existsSync(path.join(path.dirname(exe), `Uninstall ${path.basename(exe)}`));
