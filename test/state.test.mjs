// The page's side of the library: what it accepts when it opens, and what it may still write.
import test from 'node:test';
import assert from 'node:assert/strict';

const saved = {}, writes = [];
globalThis.screen = { width: 1920 };
globalThis.window = { api: { store: { get: async k => saved[k], set: async (k, v) => { writes.push(k); saved[k] = structuredClone(v); } } } };
const S = await import('../renderer/js/state.js');

test('settings of the wrong kind go back to how they start; the others stay', async () => {
  saved.settings = { pitch: 'high', night: 7, tone: 'x', lyricSize: null, theme: 'light', volumeUnknown: 1, lang: 'id', ambientClock: 'small', headphones: [], lyricMutedSources: {}, ambientTextSize: 100, perfCustom: { blur: true } };
  await S.loadState();
  const s = S.state.settings, d = S.DEFAULT_SETTINGS;
  assert.deepEqual([s.pitch, s.night, s.tone, s.lyricSize, s.headphones, s.lyricMutedSources], [0, d.night, d.tone, 26, {}, []]);
  assert.deepEqual([s.theme, s.lang, s.ambientClock, s.ambientClockSize, s.perfCustom], ['light', 'id', true, 'small', { blur: true }]);
});

test('half a night schedule and a tone with a wrong number are made whole', async () => {
  saved.settings = { night: { on: true, morning: 'x' }, tone: [1, 2] };
  await S.loadState();
  const { night, tone } = S.DEFAULT_SETTINGS;
  assert.deepEqual([S.state.settings.night, S.state.settings.tone], [{ ...night, on: true }, tone]);
});

test('a broken old alarm or profile does not keep the app from opening', async () => {
  Object.assign(saved, { alarm: { on: true }, profile: { name: 5, bio: null } });
  await S.loadState();
  assert.deepEqual(S.state.profile, { name: '', bio: '', photo: '' });
  assert.equal(S.state.alarm, null);
});

test('a library from before 1.3 opens: old equalizer, single alarm, no new keys', async () => {
  for (const k of Object.keys(saved)) delete saved[k];
  Object.assign(saved, {
    settings: { eq: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], theme: 'dark', lyricSize: 30 }, liked: [{ id: 'a', title: 'A', artist: 'B' }],
    alarm: { on: true, time: '06:30', days: [0, 1], source: 'liked' },
  });
  S.state.wakes = [];
  await S.loadState();
  assert.equal(S.state.settings.tone.length, 10);
  assert.ok(S.state.settings.tone.every(Number.isFinite));
  assert.equal(S.state.settings.eq, undefined);
  assert.deepEqual([S.state.wakes.length, S.state.wakes[0].hour, S.state.wakes[0].minute, S.state.wakes[0].days], [1, 6, 30, [1, 7]]);
});

const written = () => new Promise(ok => setTimeout(ok, 700)); // saving waits a moment

test('a deleted playlist can be brought back, whole and in its old place', async () => {
  const [a, b, c] = ['a', 'b', 'c'].map(id => ({ id, title: id, tracks: [{ id: id + '1' }, { id: id + '2' }] }));
  S.state.playlists = [a, b, c];
  const undo = S.deletePlaylist(b);
  await written();
  assert.deepEqual(saved.playlists.map(p => p.id), ['a', 'c']);
  undo();
  await written();
  assert.deepEqual(saved.playlists, [a, b, c]);
  undo(); // a second time changes nothing
  assert.equal(S.state.playlists.length, 3);
});

test('two playlists deleted one after the other both come back, next to one made meanwhile', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(id => ({ id, title: id, tracks: [] }));
  S.state.playlists = [a, b, c];
  const first = S.deletePlaylist(c), second = S.deletePlaylist(a);
  S.state.playlists.unshift(d);
  first(); second();
  assert.deepEqual(S.state.playlists.map(p => p.id).sort(), ['a', 'b', 'c', 'd']);
});

test('a cleared history can be brought back, behind what was played since', async () => {
  const songs = Array.from({ length: 200 }, (_, i) => ({ id: 's' + i }));
  S.state.history = songs;
  const undo = S.clearHistory();
  await written();
  assert.deepEqual(saved.history, []);
  S.state.history = [{ id: 'new' }, { id: 's3' }];
  undo();
  assert.equal(S.state.history.length, 200);
  assert.deepEqual(S.state.history.slice(0, 4).map(s => s.id), ['new', 's3', 's0', 's1']);
  assert.equal(S.state.history.filter(s => s.id === 's3').length, 1);
  await written();
  assert.equal(saved.history.length, 200);
});

test('after a backup was put back, the page writes nothing more over it', async () => {
  S.save('liked', 0);
  S.stopSaving();
  S.save('plays', 0);
  writes.length = 0;
  await new Promise(r => setTimeout(r, 30));
  await S.saveNow();
  assert.deepEqual(writes, []);
});

test('the longest streak counts days that were recovered', () => {
  const at = back => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - back); return d; };
  S.state.plays = [1, 2, 3, 5, 6].map(b => ({ id: 'a', ts: +at(b), sec: 3600 }));
  S.state.streakSaves = [at(4).toDateString()];
  const s = S.streak();
  assert.deepEqual([s.days, s.best], [6, 6]);
});

test('a clock that was set back leaves plays in the future: the streak still counts the days until today', () => {
  const at = back => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - back); return d; };
  S.state.plays = [-400, -2, 0, 1, 2].map(b => ({ id: 'a', ts: +at(b), sec: 3600 }));
  S.state.streakSaves = [];
  const s = S.streak();
  assert.deepEqual([s.days, s.today], [3, true]);
});

test('what several parts of a page ask for in one turn is worked out once, and again after a change', async () => {
  const { onceATurn, save, stopSaving } = await import('../renderer/js/state.js');
  let n = 0; const make = onceATurn(k => [k, ++n]);
  assert.equal(make('a'), make('a')); assert.notEqual(make('a'), make('b')); assert.equal(n, 2);
  save('liked', 1e6); assert.equal(make('a')[1], 3);
  await null; await null; assert.equal(make('a')[1], 4);
  stopSaving();
});
