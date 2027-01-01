// The covers on the tiles of the search page. Each tile asks YouTube Music for them once in a while, not at every visit;
// what it got is kept in the user's app-data folder, so the page opens with its pictures.
import { readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const HOUR = 3600e3, MANY = 9, AT_ONCE = 3;

/** `sources`: name -> { hours, ask(), of() }, where ask returns things with a `thumb`, and `of` says what they belong to: once that changes, the covers kept are old. */
export function createTileArt(dir, sources, now = Date.now) {
  const file = path.join(dir, 'tile-art.json'), running = new Map(), line = [];
  let busy = 0, saved = Promise.resolve();
  const loaded = readFile(file, 'utf8').then(t => new Map(Object.entries(JSON.parse(t)))).catch(() => new Map());
  // A few at a time: a page of tiles must not look like a flood to YouTube.
  const inTurn = work => new Promise((done, fail) => {
    line.push(() => work().then(done, fail).finally(() => { busy--; next(); }));
    next();
  });
  const next = () => { while (busy < AT_ONCE && line.length) { busy++; line.shift()(); } };

  // One after the other and never half a file: several tiles get their covers at the same time.
  const save = known => saved = saved.then(async () => {
    await writeFile(file + '.tmp', JSON.stringify(Object.fromEntries(known)));
    await rename(file + '.tmp', file);
  }).catch(e => console.error('tile art', e.message));

  /** Covers for a tile, or the ones it had when no new ones can be had. Never rejects. */
  return async function covers(name) {
    const known = await loaded, had = known.get(name);
    if (!Object.hasOwn(sources, name)) return [];
    const { hours, ask, of } = sources[name], whose = of?.(), old = had && had.of === whose ? now() - had.at : Infinity;
    if (old >= 0 && old < hours * HOUR) return had.covers;
    if (!running.has(name)) {
      running.set(name, inTurn(ask).then(async found => {
        const covers = [...new Set(found.map(x => x?.thumb).filter(u => /^https:/.test(u)))].slice(0, MANY);
        if (!covers.length) throw new Error('no covers');
        known.set(name, { at: now(), covers, of: whose });
        await save(known);
        return covers;
      }).catch(e => { console.warn('tile art', name, e.message); return had?.covers ?? []; }).finally(() => running.delete(name)));
    }
    return running.get(name);
  };
}
