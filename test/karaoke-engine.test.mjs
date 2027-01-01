import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { createEngine } from '../lib/kara-engine.mjs';

const soon = () => new Promise(r => setTimeout(r, 5));
function stage({ put = async () => false } = {}) {
  const opened = [], told = [];
  const open = fast => { const c = Object.assign(new EventEmitter(), { fast, got: [], connected: true, exitCode: null, send(m) { c.got.push(m); }, disconnect() { c.connected = false; c.exitCode = 0; c.emit('exit', 0); }, kill() {} }); opened.push(c); return c; };
  return { opened, told, engine: createEngine({ open, hello: async () => ({ origin: 'here' }), put, tell: m => told.push(m) }) };
}
const job = (id, key = 'a') => ({ id, key, frames: 9, order: [0] });

test('the program starts with the first work, is told where the app is before anything else, and stays for the next song', async () => {
  const { opened, engine } = stage();
  engine.work(null);
  assert.equal(opened.length, 0);
  engine.work(job(1)); engine.work(job(2, 'b'));
  await soon();
  assert.equal(opened.length, 1);
  assert.deepEqual(opened[0].got.map(m => m.origin ?? m.id), ['here', 1, 2]);
});
test('a finished unit is put away and the page hears of it, without the sound itself; units of a song given up are not', async () => {
  const kept = [], { opened, told, engine } = stage({ put: async (key, unit) => { kept.push(key + unit); return unit === 1; } });
  engine.work(job(1)); await soon();
  opened[0].emit('message', { id: 1, unit: 0, pcm: new ArrayBuffer(8) }); opened[0].emit('message', { id: 1, unit: 1, pcm: new ArrayBuffer(8) }); opened[0].emit('message', { id: 1, speed: 6 });
  engine.work(job(2, 'b')); opened[0].emit('message', { id: 1, unit: 2, pcm: new ArrayBuffer(8) });
  await soon();
  assert.deepEqual(kept, ['a0', 'a1']);
  assert.deepEqual(told.filter(m => m.unit != null), [{ id: 1, unit: 0, whole: false }, { id: 1, unit: 1, whole: true }]);
});
test('a fast card that cannot do it is followed by the other one, once', async () => {
  const { opened, told, engine } = stage();
  engine.work(job(1)); await soon();
  opened[0].emit('message', { id: 1, failed: 'no-gpu' }); await soon();
  assert.deepEqual(opened.map(c => c.fast), [true, false]);
  assert.equal(opened[1].got.at(-1).id, 1);
  assert.deepEqual(told, []);
  opened[1].emit('message', { id: 1, failed: 'no-gpu' });
  assert.deepEqual(told, [{ id: 1, failed: 'no-gpu' }]);
});
test('a program that dies is told to the page and started anew for the next work; one that was ended is not', async () => {
  const { opened, told, engine } = stage();
  engine.work(job(1)); await soon();
  opened[0].emit('exit', 1);
  assert.deepEqual(told, [{ id: 1, failed: 'ended' }]);
  engine.work(job(2)); await soon();
  engine.end();
  assert.equal(opened[1].connected, false);
  assert.equal(told.length, 1);
});
test('a full disk has a name of its own', async () => {
  const { opened, told, engine } = stage({ put: async () => { throw Object.assign(new Error('x'), { code: 'ENOSPC' }); } });
  engine.work(job(1)); await soon();
  opened[0].emit('message', { id: 1, unit: 0, pcm: new ArrayBuffer(8) }); await soon();
  assert.deepEqual(told, [{ id: 1, failed: 'full' }]);
});
test('the installed app can start the program: its first file leads there', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  assert.ok(pkg.build.files.includes(pkg.main));
  assert.match(readFileSync(new URL('../' + pkg.main, import.meta.url), 'utf8'), /--karaoke-work/);
});
test('the memory of the program is handed back as it reports it, and counts only while it is there', async () => {
  const c = Object.assign(new EventEmitter(), { connected: true, exitCode: null, send() {}, disconnect() { c.connected = false; c.exitCode = 0; } }), spared = [];
  const engine = createEngine({ open: () => c, hello: async () => ({}), put: async () => false, tell() {}, spare: pids => spared.push(pids) });
  assert.equal(engine.size(), 0);
  engine.work(job(1)); await soon();
  c.emit('message', { pids: [7, 8], size: 500 });
  assert.deepEqual(spared, [[7, 8]]);
  assert.equal(engine.size(), 500);
  engine.end();
  assert.equal(engine.size(), 0);
  c.emit('message', { pids: [7, 8], size: 500 });
  assert.equal(spared.length, 1, 'its last words are not listened to');
});
