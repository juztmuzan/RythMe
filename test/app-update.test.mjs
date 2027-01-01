import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setLang } from '../lib/i18n.mjs';
import { download, install, next, setup, state, update } from '../lib/app-update.mjs';

setLang('en');
const FILE = Buffer.from('an installer');
async function start(t, { offer = '1.9.1', installed = true, wanted = true, digest, url, status = 200 } = {}) {
  const userData = await mkdtemp(path.join(tmpdir(), 'rythme-up-')), dir = path.join(userData, 'update'), asked = [], ran = [];
  t.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const has = { offer, wanted };
  const told = [];
  setup({ userData, version: '1.9.0', installed, wanted: () => has.wanted, onChange: news => told.push(news) });
  t.mock.method(globalThis, 'fetch', async u => {
    asked.push(u);
    if (!u.startsWith('https://api.github.com/')) return new Response(FILE);
    return Response.json({ tag_name: `v${has.offer}`, body: 'Words.\n\n- **Faster** [search](https://x.y)\n* `Two`\n\n## Bahasa Indonesia\n\n- Lebih cepat\n', assets: [{ name: 'RythMe-Setup.exe', size: FILE.length, digest: digest ?? 'sha256:' + createHash('sha256').update(FILE).digest('hex'),
      browser_download_url: url ?? `https://github.com/juztmuzan/RythMe/releases/download/v${has.offer}/RythMe-Setup.exe` }] }, { status });
  });
  const run = (file, args, options) => { ran.push([path.basename(file), ...args]); assert.ok(options.detached); return { on() { return this; }, unref() {} }; };
  return { dir, has, ran, told, close: options => install({ run, ...options }), downloads: () => asked.filter(u => u.startsWith('https://github.com/')).length, files: () => readdirSync(dir).sort() };
}

test('a newer release is fetched once, and installed without questions when RythMe is closed', async t => {
  const a = await start(t);
  assert.equal(next(), null);
  assert.equal(a.close(), false);
  assert.match(await update(), /^1\.9\.1 waits/);
  assert.equal(next(), '1.9.1');
  assert.deepEqual(readFileSync(path.join(a.dir, 'RythMe-1.9.1.exe')), FILE);
  assert.match(await update(), /^1\.9\.1 waits/);
  assert.equal(a.downloads(), 1);
  assert.equal(a.close(), true);
  assert.deepEqual(a.ran, [['RythMe-1.9.1.exe', '--updated', '/S']]);
  a.close({ restart: true });
  assert.deepEqual(a.ran[1], ['RythMe-1.9.1.exe', '--updated', '/S', '--force-run']);
});

test('an installer that never gets through is not run at every closing for ever, and a newer one gets its chance', async t => {
  const a = await start(t);
  await update();
  assert.deepEqual([1, 2, 3, 4, 5].map(() => a.close()), [true, true, true, false, false]);
  assert.equal(a.close({ restart: true }), true);
  a.has.offer = '1.9.10';
  await update();
  assert.equal(next(), '1.9.10');
  assert.equal(a.close(), true);
  await update();
  assert.deepEqual(a.files(), ['RythMe-1.9.10.exe', 'news-1.9.10.json', 'tries-1.9.10']);
});

test('what is done is cleared away', async t => {
  const a = await start(t, { offer: '1.9.0' });
  mkdirSync(a.dir);
  for (const n of ['RythMe-1.9.0.exe', 'tries-1.9.0', 'setup.part']) writeFileSync(path.join(a.dir, n), '1');
  assert.equal(next(), null);
  assert.match(await update(), /up to date/);
  assert.deepEqual(a.files(), []);
});

test('the installer that did its work goes at the next start', async t => {
  const a = await start(t);
  await update();
  a.close();
  setup({ userData: path.dirname(a.dir), version: '1.9.1', installed: true, wanted: () => true });
  for (let i = 0; i < 50 && a.files().length; i++) await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(a.files(), []);
});

test('a file that is not the published one is never kept', async t => {
  for (const [options, why] of [[{ digest: 'sha256:' + '0'.repeat(64) }, /checksum/], [{ digest: '' }, /no installer/], [{ url: 'https://example.com/RythMe-Setup.exe' }, /no installer/], [{ status: 403 }, /GitHub 403/]]) {
    const a = await start(t, options);
    await assert.rejects(update(), why);
    assert.equal(next(), null);
    assert.equal(a.close(), false);
    t.mock.restoreAll();
  }
});

test('switched off it only tells; the button fetches it, and shows how far it is', async t => {
  const a = await start(t, { wanted: false });
  assert.match(await update(), /^1\.9\.1 is out/);
  assert.equal(a.downloads(), 0);
  assert.deepEqual(a.told, [{ version: '1.9.1', news: ['Faster search', 'Two'], bytes: FILE.length, part: null }]);
  await Promise.all([download(), download()]);
  assert.equal(a.downloads(), 1);
  assert.equal(a.told[1].part, 0);
  assert.deepEqual(a.told.at(-1), { version: '1.9.1', news: ['Faster search', 'Two'], part: 1 });
  assert.equal(a.close(), false);
  assert.equal(a.close({ restart: true }), true);
});

test('the notes come in the language of the app', async t => {
  await start(t, { wanted: false });
  setLang('id'); t.after(() => setLang('en'));
  await update();
  assert.deepEqual(state().news, ['Lebih cepat']);
});

test('a look by hand does not wait for the download, and one that fails can be tried again', async t => {
  const a = await start(t, { digest: 'sha256:' + '0'.repeat(64) });
  t.mock.method(console, 'warn', () => {});
  await update({ wait: false });
  assert.equal(next(), null);
  await assert.rejects(download(), /checksum/);
  assert.equal(state().part, null);
  await assert.rejects(download(), /checksum/);
  assert.equal(a.downloads(), 2);
});

test('a run from source is left alone', async t => {
  const a = await start(t, { installed: false });
  await update();
  await assert.rejects(download());
  assert.equal(a.downloads(), 0);
  assert.equal(state(), null);
  assert.equal(a.close({ restart: true }), false);
});
