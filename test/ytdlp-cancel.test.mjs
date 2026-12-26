import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const shipped = path.join(import.meta.dirname, '..', 'build', 'ytdlp', 'yt-dlp.exe');

// yt-dlp.exe unpacks itself and starts a second process that does the work.
test('a cancelled download ends at once, with everything yt-dlp started', { skip: process.platform !== 'win32' || !existsSync(shipped), timeout: 40000 }, async t => {
  const calls = new Set(), silent = net.createServer(s => { calls.add(s); s.on('error', () => {}); }); // takes every call and never answers
  await new Promise(r => silent.listen(0, '127.0.0.1', r));
  process.env.HTTPS_PROXY = process.env.HTTP_PROXY = `http://127.0.0.1:${silent.address().port}`;
  const work = await mkdtemp(path.join(tmpdir(), 'rythme-yt-'));
  t.after(async () => { for (const s of calls) s.destroy(); silent.close(); await rm(work, { recursive: true, force: true, maxRetries: 5 }).catch(() => {}); });
  const { download } = await import('../lib/ytdlp.mjs');
  const ab = new AbortController(), done = download('abcdefghijk', work, { signal: ab.signal }).then(() => 'done', e => e.name);
  while (!calls.size) await new Promise(r => setTimeout(r, 50));
  const t0 = Date.now();
  ab.abort();
  assert.equal(await Promise.race([done, new Promise(r => setTimeout(r, 6000, 'still running'))]), 'AbortError');
  assert.ok(Date.now() - t0 < 6000);
  const left = execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "Name='yt-dlp.exe'" | Where-Object { $_.CommandLine -like '*${path.basename(work)}*' }).Count`], { encoding: 'utf8' }).trim();
  assert.equal(left, '0');
  assert.deepEqual(await readdir(work), []);
});
