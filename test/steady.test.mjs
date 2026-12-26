import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { createSteady } from '../lib/steady.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
/** Helpers that never really start. */
function fakes() {
  const made = [];
  return { made, spawn: () => { const c = Object.assign(new EventEmitter(), { alive: true, kill() { this.alive = false; this.emit('exit'); } }); made.push(c); return c; } };
}

test('one helper runs while music plays, through short pauses, and is gone some time after the last sound', async () => {
  const f = fakes(), s = createSteady({ spawn: f.spawn, rest: 40, platform: 'win32' });
  s.set(false);
  assert.equal(f.made.length, 0);
  s.set(true); s.set(true);
  assert.equal(f.made.length, 1);
  s.set(false); await wait(10); s.set(true); await wait(60);
  assert.deepEqual(f.made.map(c => c.alive), [true]);
  s.set(false); s.set(false); await wait(70);
  assert.deepEqual(f.made.map(c => c.alive), [false]);
  s.set(true);
  assert.equal(f.made.length, 2);
  s.stop();
  assert.equal(f.made[1].alive, false);
});

test('a helper that Windows refuses is not tried over and over', () => {
  const f = fakes(), s = createSteady({ spawn: f.spawn, rest: 40, platform: 'win32' });
  for (let i = 0; i < 10; i++) { s.set(true); f.made.at(-1).emit('error', new Error('no')); f.made.at(-1).emit('exit'); }
  assert.ok(f.made.length <= 3, `${f.made.length} started`);
  s.stop();
});

test('other systems need no helper', () => {
  const f = fakes(), s = createSteady({ spawn: f.spawn, platform: 'linux' });
  s.set(true);
  assert.equal(f.made.length, 0);
});

test('the real helper gets the precision from Windows and ends with the app', { skip: process.platform !== 'win32' }, async () => {
  let child, said = '';
  const s = createSteady({ spawn: (cmd, args, o) => { child = spawn(cmd, args, { ...o, stdio: ['pipe', 'pipe', 'ignore'] }); child.stdout.on('data', d => { said += d; }); return child; } });
  s.set(true);
  for (let i = 0; i < 200 && !said.includes('\n'); i++) await wait(100);
  assert.match(said, /held True/);
  const gone = new Promise(r => child.on('exit', r));
  child.stdin.end(); // what happens to it when the app is gone, however it went
  await Promise.race([gone, wait(5000).then(() => assert.fail('still running'))]);
  s.stop();
});
