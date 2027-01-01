// Library storage: one JSON file in the user's app-data folder, written atomically.
import { readFile, writeFile, rename, mkdir, copyFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { say } from './i18n.mjs';

// What each saved value must be. A backup file or a page bug can't store anything else.
// Every key in PERSIST (renderer/js/state.js) needs an entry here, or saving it is refused.
const SHAPES = {
  liked: 'array', history: 'array', plays: 'array', playlists: 'array', podcasts: 'array', localFolders: 'array',
  localTracks: 'array', searches: 'array', streakSaves: 'array', downloads: 'array', downloadDir: 'string',
  settings: 'object', chords: 'object', chordOffset: 'object', lyricChoice: 'object', lyricOffset: 'object', lyricCustom: 'object', positions: 'object', profile: 'object',
  alarm: 'object?', volume: 'number',
  wakes: 'array', routines: 'array', sounds: 'array', session: 'object?', playAt: 'number', picks: 'object?',
  ytdlpLastCheck: 'number', ytModuleLastCheck: 'number', ffmpegLastCheck: 'number', appLastCheck: 'number',
};
export const KEYS = new Set(Object.keys(SHAPES));
const fits = (key, v) => {
  const want = SHAPES[key];
  if (want === 'array') return Array.isArray(v);
  if (want === 'string') return typeof v === 'string';
  if (want === 'number') return typeof v === 'number' && Number.isFinite(v);
  if (want === 'object?' && v === null) return true;
  return v !== null && typeof v === 'object' && !Array.isArray(v);
};

// What the things in a list must be for the pages to show them. Each gives the thing back, put right where that is possible, or null.
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => (v == null || typeof v === 'object' ? '' : String(v));
const isText = v => (typeof v === 'string' ? v : null);
const song = t => (!isObj(t) || typeof t.id !== 'string' || !t.id ? null
  : typeof t.title === 'string' && typeof t.artist === 'string' ? t : { ...t, title: text(t.title), artist: text(t.artist) });
const atTime = x => Number.isInteger(x.hour) && x.hour >= 0 && x.hour < 24 && Number.isInteger(x.minute) && x.minute >= 0 && x.minute < 60;
const weekdays = v => (Array.isArray(v) ? v.filter(d => Number.isInteger(d) && d >= 1 && d <= 7) : []);
const ITEMS = {
  liked: song, history: song, localTracks: song,
  plays: p => (isObj(p) && Number.isFinite(p.ts) && p.sec >= 0 && Number.isFinite(p.sec) ? p : null),
  playlists: p => (isObj(p) && typeof p.id === 'string' ? { ...p, title: text(p.title), tracks: Array.isArray(p.tracks) ? sift(p.tracks, song) : [] } : null),
  downloads: d => (isObj(d) && typeof d.id === 'string' && typeof d.path === 'string' ? d : null),
  podcasts: p => (isObj(p) && typeof p.id === 'string' ? { ...p, title: text(p.title) } : null),
  sounds: s => (isObj(s) && Array.isArray(s.tone) && s.tone.every(Number.isFinite) ? { ...s, name: text(s.name) } : null),
  wakes: w => (isObj(w) && atTime(w) ? { ...w, days: weekdays(w.days) } : null),
  routines: r => (isObj(r) && isObj(r.actions) && (r.trigger === 'time' ? atTime(r) : ['headset', 'charging'].includes(r.trigger)) ? { ...r, days: weekdays(r.days) } : null),
 
  searches: isText, streakSaves: isText, localFolders: isText,
};
const sift = (list, fix) => list.map(fix).filter(v => v !== null);

/** Splits a library that was read into what can be used and the names of the parts that were damaged.
 *  A part of the wrong kind is left out as a whole, from a list only the things that can't be used. */
function sort(raw) {
  const good = {}, wrong = [], thinned = [];
  for (const key of KEYS) {
    if (!Object.hasOwn(raw, key)) continue;
    const v = raw[key];
    if (!fits(key, v)) { wrong.push(key); continue; }
    good[key] = v;
    if (!ITEMS[key]) continue;
    good[key] = sift(v, ITEMS[key]);
    if (key === 'playlists' ? v.some(p => !ITEMS[key](p) || !Array.isArray(p.tracks) || p.tracks.some(t => !song(t))) : good[key].length < v.length) thinned.push(key);
  }
  return { good, wrong, thinned };
}

const HELD = new Set(['EPERM', 'EBUSY', 'EACCES']); // a virus scanner or a sync program has the file open for a moment
async function patiently(fn) {
  for (const wait of [50, 100, 200, 400, 800]) {
    try { return await fn(); } catch (e) { if (!HELD.has(e.code)) throw e; }
    await new Promise(r => setTimeout(r, wait));
  }
  return fn();
}

/** The same text as JSON.stringify(data). Part by part, because the engine starts over in a slow way when it meets the settings
 *  after the long lists: 90 ms instead of 30 for 10,000 songs, and nothing else runs meanwhile. */
const asText = data => `{${Object.keys(data).filter(k => data[k] !== undefined).map(k => `${JSON.stringify(k)}:${JSON.stringify(data[k])}`).join()}}`;

// These change while music plays or a slider moves, by themselves. They go to a small file of their own: with 10,000 songs the library is
// 8 MB, and it was written again every minute just for the place in the song. The next write of the library takes them along.
const PLACE = ['playAt', 'positions', 'volume'];
const placeIn = data => Object.fromEntries(PLACE.filter(k => Object.hasOwn(data, k)).map(k => [k, data[k]]));

const TOGETHER = 150; // ms. What a new song changes arrives in pieces a few milliseconds apart: they wait for each other and are written once

export function createStore(dir) {
  const file = path.join(dir, 'library.json');
  const backupFile = path.join(dir, 'library.bak.json'); // the library as it was at the last good start
  const placeFile = path.join(dir, 'library.place.json'); // only there while it is newer than the library
  let data = {};
  let chain = Promise.resolve();
  let unsaved = false; // the last write failed, so the file is behind

  const writeAtomic = async (content, to = file) => {
    await mkdir(dir, { recursive: true });
    await patiently(() => writeFile(to + '.tmp', content, { flush: true })); // on the disk before it takes the old one's place, for a power cut
    await patiently(() => rename(to + '.tmp', to));
  };
  let whole = false; // the library is on the disk, so the small file has something to belong to
  let placed = false; // the small file is there
  let waiting = null; // a write that has not begun yet takes every change until then along: a new song changes several keys at once
  const save = () => {
    if (waiting) return waiting;
    const done = waiting = chain.then(async () => { unsaved = true; await new Promise(r => setTimeout(r, TOGETHER)); waiting = null; await writeAtomic(asText(data)); whole = true;
      if (placed) { await patiently(() => rm(placeFile, { force: true })); placed = false; } // what it holds is old now
      unsaved = false; });
    chain = done.catch(e => console.error('save failed', e)); // one failed write must not block the next
    return done;
  };
  let placing = null;
  const savePlace = () => {
    if (waiting || !whole) return save();
    if (placing) return placing;
    const done = placing = chain.then(async () => { placing = null; unsaved = true; placed = true; await writeAtomic(JSON.stringify(placeIn(data)), placeFile); unsaved = false; });
    chain = done.catch(e => console.error('save failed', e));
    return done;
  };
  /** Rejects with the `code` of the file system when the file can't be reached, without one when what is in it can't be used. */
  const readLibrary = async from => {
    const v = JSON.parse((await patiently(() => readFile(from, 'utf8'))).replace(/^\ufeff/, ''));
    if (!isObj(v)) throw new Error('not a library file');
    return v;
  };
  /** Returns null normally. Otherwise the library was damaged: { kept, restored, missing, parts }. `kept`: where the damaged file
   *  is now (it is never overwritten), `restored`: whether the backup could be used, `missing`: there was no file at all,
   *  `parts`: only these parts of it were damaged. Rejects when the file is there but can't be opened. */
  const loadLibrary = async () => {
    const backup = () => readLibrary(backupFile).then(v => sort(v).good, () => null);
    const kept = path.join(dir, `library.rusak-${Date.now()}.json`);
    let raw;
    try {
      raw = await readLibrary(file);
    } catch (e) {
      if (e.code && e.code !== 'ENOENT') throw e;
      const missing = e.code === 'ENOENT', old = await backup();
      data = old ?? {};
      if (missing && !old) return null; // first run
      if (!missing) await rename(file, kept);
      await save();
      return { kept: missing ? null : kept, restored: !!old, missing };
    }
    const { good, wrong, thinned } = sort(raw);
    data = good;
    whole = true;
    const written = f => stat(f).then(s => s.mtimeMs, () => 0), placeAt = await written(placeFile);
    placed = placeAt > 0;
    // Older than the library, it was left behind: by a power cut right after the library was written, or by an older RythMe that doesn't know it.
    if (placed && placeAt >= await written(file)) Object.assign(data, sort(placeIn(await readLibrary(placeFile).catch(() => ({})))).good);
    if (wrong.length || thinned.length) {
      await copyFile(file, kept);
      const old = wrong.length ? await backup() ?? {} : {};
      for (const key of wrong) if (Object.hasOwn(old, key)) data[key] = old[key];
      await save();
      return { kept, restored: wrong.every(key => key in old), missing: false, parts: [...wrong, ...thinned] };
    }
    await copyFile(file, backupFile).catch(e => console.error('backup failed', e));
    return null;
  };

  return {
    load: loadLibrary,
    get: key => (KEYS.has(key) ? data[key] : undefined),
    set(key, value) {
      if (!KEYS.has(key)) throw new Error(`unknown key ${key}`);
      if (!fits(key, value)) throw new Error(`bad value for ${key}`);
      data[key] = value;
      return PLACE.includes(key) ? savePlace() : save();
    },
    all: () => data,
    text: () => asText(data),
    async replaceAll(next) {
      const { good, wrong } = sort(isObj(next) ? next : {});
      if (wrong.length) throw new Error(say`File cadangan rusak (${wrong.join(', ')})`);
      if (!Object.keys(good).length) throw new Error(say('Berkas cadangan itu kosong.'));
      const before = data;
      data = good;
      try { await save(); } catch (e) { data = before; throw e; }
    },
    async flush() {
      await chain;
      if (unsaved) await save().catch(() => {}); // logged
    },
  };
}
