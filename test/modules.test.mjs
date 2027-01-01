import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { daily, later } from '../lib/daily.mjs';
import { check, COPIED, lastCheck, version } from '../lib/modules.mjs';
import { setUserData, versions } from '../lib/yt-module.mjs';

const text = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const npm = (t, answers) => t.mock.method(globalThis, 'fetch', async url => {
  const name = url.replace('https://registry.npmjs.org/', '').replace('/latest', '');
  return name in answers ? Response.json({ version: answers[name] }) : new Response('', { status: 503 });
});

test('the versions said of the copied parts are those of the files', () => {
  for (const [name, file] of [['mediabunny', 'mediabunny.min.mjs'], ['@mediapipe/tasks-vision', 'mediapipe/vision_bundle.mjs'], ['onnxruntime-web', 'cutter/ort.webgpu.min.mjs']])
    assert.ok(text(`renderer/vendor/${file}`).includes(`"${COPIED[name]}"`), name);
});

test('every row of the page has a version behind it, and a page to open', async () => {
  const rows = [...text('renderer/js/modules-page.js').matchAll(/^    \[(null|'([^']+)'), .*, '(https:[^']+)'\],$/gm)];
  assert.equal(rows.length, 15); // and RythMe itself
  for (const [, , id] of rows) if (id && !['yt-dlp', 'ffmpeg', 'electron'].includes(id)) assert.match(await version(id), /^\d+\.\d+\.\d+$/, id);
});

test('versions are compared by number', () => {
  assert.deepEqual([later('9.10', '9.9'), later('9.1', '9.1.0'), later('18.3.0', '18.3.1'), later('2026.12.12', '2026.11.23'), later('10', '9.9.9')], [true, false, false, true, true]);
});

test('a part that comes with RythMe is only looked up', async t => {
  npm(t, { qrcode: '99.0.0', kuromoji: '0.1.2' });
  assert.equal(await version('qrcode'), JSON.parse(text('node_modules/qrcode/package.json')).version);
  assert.deepEqual(await check('qrcode'), { version: await version('qrcode'), renewed: false, next: null, newest: '99.0.0' });
  assert.equal((await check('kuromoji')).newest, null, 'the newest is in use');
  await assert.rejects(check('pinyin-pro'), /503/, 'no answer is not "up to date"');
  for (const id of ['constructor', 'nothing', '']) await assert.rejects(check(id), /unknown/);
});

test('YouTube.js: a check runs its own renewal, and says what is not in use yet', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'rythme-mod-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  setUserData(root);
  const used = versions().used, store = new Map([['ytModuleLastCheck', Date.now()]]);
  npm(t, { 'youtubei.js': '999.0.0' });
  assert.deepEqual(await check('youtubei.js', store), { version: used, renewed: false, next: null, newest: '999.0.0' });
});

test('a check by hand joins the one that runs, does not repeat a fresh one, and tells when it fails', async t => {
  t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  let runs = 0, fail = false, go;
  const store = { at: {}, get(k) { return this.at[k]; }, async set(k, v) { this.at[k] = v; } };
  const d = daily('k', 'part', () => { runs++; return new Promise((ok, no) => { go = () => (fail ? no(new Error('offline')) : ok('fine')); }); });
  const a = d.ifDue(store), b = d.checkNow(store); go(); await Promise.all([a, b]);
  assert.equal(runs, 1);
  await d.checkNow(store); assert.equal(runs, 1, 'minutes ago');
  store.at.k = Date.now() - 3600e3; fail = true;
  const c = d.checkNow(store); go(); await assert.rejects(c, /offline/);
  assert.ok(store.at.k < Date.now() - 3000e3, 'a failed one does not count');
});

test('the last check is that of all', () => {
  assert.equal(lastCheck(new Map([['ytdlpLastCheck', 5], ['ytModuleLastCheck', 9], ['ffmpegLastCheck', 7], ['appLastCheck', 6]])), 5);
  assert.equal(lastCheck(new Map([['ytdlpLastCheck', 5]])), 0);
});
