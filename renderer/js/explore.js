// What the search page offers before anything is typed: tiles made of covers, and the pages behind them (charts, new releases, moods, genres).
import { state, on } from './state.js';
import { playList, playable, shuffled } from './player.js';
import { offline } from './net.js';
import { el, icon, cover, large, proxied, fill, segmented } from './ui.js';
import { registerPage, section, go, row, card, hero, trackList, playButtons } from './views.js';
import { songsOf } from './groups.js';
import { MOODS, GENRES, moodRows, artOfNow } from './home.js';
import { moves } from './motion.js';
import { say, lang, locale } from './i18n.js';
import { chartCountries } from './countries.mjs';

const api = window.api;
const songCount = n => say`${n.toLocaleString(locale)} lagu`;

// ---- Tiles ------------------------------------------------------------------------------------
const smaller = (url, px) => url.replace(/=w\d+-h\d+/, `=w${px}-h${px}`); // dozens of them stand on one page
const HOUR = 3600e3, drawn = new Map(); // tile → its covers, and when they came

/** The tiles of one page. `add` makes one: { key, label, line, run, own }, where `own` are covers from this PC to begin with. */
function tiles() {
  const taken = new Set(); // no cover twice on a page, as long as there are others
  const add = ({ key, label, line, run, own = [], many = 3 }) => {
    const box = el('span.shelf-covers'), tile = el('button.shelf-tile.art-tile' + (many > 3 ? '.big' : ''), { on: { click: run } }, box, el('b', { textContent: label }), line ? el('small', { textContent: line }) : null);
    const show = async all => {
      const every = [...new Set(all)].filter(Boolean), fresh = every.filter(u => !taken.has(u)), covers = [...fresh, ...every.filter(u => taken.has(u))].slice(0, many);
      covers.forEach(u => taken.add(u));
      const ready = (await Promise.all(covers.map(u => picture(smaller(u, many > 3 ? 400 : 300))))).filter(Boolean);
      if (!ready.length) return;
      // The first is the large one: a nearly black cover there would look like an empty tile.
      const [first] = ready.splice(Math.max(0, ready.findIndex(img => light(img) > 80)), 1);
      fill(box, ...[first, ...ready].map(img => el('div.cover', {}, img)));
      if (moves()) box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease' });
    };
    if (own.length >= many || offline() || !key) show(own);
    else if (Date.now() - drawn.get(key)?.at < HOUR) show([...own, ...drawn.get(key).all]);
    else whenNear(tile, () => api.yt.tileArt(key).catch(() => []).then(all => { if (all.length) drawn.set(key, { all, at: Date.now() }); if (tile.isConnected) show([...own, ...all]); }));
    return tile;
  };
  return add;
}
/** A cover, loaded and unpacked before it is shown. Null when it can't be had. */
async function picture(url) {
  const img = el('img', { alt: '', crossOrigin: 'anonymous', decoding: 'async', src: url });
  // Not every address lets its pictures be read; those come through the app's own.
  try { await img.decode().catch(() => { img.src = proxied(url); return img.decode(); }); return img; } catch { return null; }
}
let paper;
/** How light the upper part of a cover is (0 to 255), which the tile leaves uncovered. */
function light(img) {
  paper ??= Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true });
  paper.clearRect(0, 0, 8, 8);
  paper.drawImage(img, 0, 0, 8, 8);
  const { data } = paper.getImageData(0, 1, 8, 4);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11;
  return sum / 32;
}
/** Runs once `node` comes near the window: a tile far below asks for nothing. */
function whenNear(node, run) {
  near.set(node, run);
  eye ??= new IntersectionObserver(seen => {
    for (const { target, isIntersecting } of seen) if (isIntersecting) { eye.unobserve(target); near.get(target)?.(); near.delete(target); }
  }, { root: document.querySelector('#view'), rootMargin: '300px 0px' });
  eye.observe(node);
}
const near = new WeakMap();
let eye; // one for all of them: it reports from the top down, so the tiles in sight are asked for first

/** Everything to browse. Without internet only what is on this PC. */
export function browse() {
  const add = tiles(), net = !offline();
  const heard = [...new Set(songsOf('history').map(t => t.thumb).filter(Boolean))].slice(0, 6);
  const mood = ([label, q, key]) => add({ key, label, run: () => go('mood', { label, q }) });
  return [
    net || heard.length ? section(say('Jelajahi')) : null,
    el('div.art-tiles.two', {},
      net ? add({ key: 'charts', label: say('Tangga lagu'), line: say('Yang paling banyak diputar'), many: 6, run: () => go('charts') }) : null,
      net ? add({ key: 'releases', label: say('Rilis baru'), line: say('Album dan single yang baru keluar'), many: 6, run: () => go('releases') }) : null,
      heard.length ? add({ label: say('Yang sudah kamu dengar'), line: songCount(songsOf('history').length), many: 6, own: heard, run: () => go('history') }) : null,
      net ? add({ key: 'podcasts', label: say('Podcast##many'), line: say('Yang kamu simpan, dan yang bisa dicoba'), many: 6, own: state.podcasts.map(p => p.thumb), run: () => go('podcasts') }) : null),
    ...net ? [section(say('Suasana')), el('div.art-tiles', {}, ...MOODS.map(mood)), section(say('Genre')), el('div.art-tiles', {}, ...GENRES.map(mood))] : [],
  ];
}

// ---- The pages behind them ---------------------------------------------------------------------
const top = (title, sub, actions, first) => hero({ kind: say('Jelajahi'), title, sub, actions, art: artOfNow(first), cls: 'now-art' });
/** Answers that hold for an hour, so going back to a page is at once, while an app that stays open for days keeps up. */
const hourly = ask => {
  const kept = new Map();
  return async key => {
    const had = kept.get(key);
    if (had && Date.now() - had.at < HOUR) return had.got;
    const got = await ask(key);
    kept.set(key, { got, at: Date.now() });
    return got;
  };
};
const charts = hourly(() => api.yt.charts()), chartSongs = hourly(async id => (await api.yt.playlist(id)).tracks), releases = hourly(() => api.yt.releases());
/** Whose charts are shown: the country picked in the settings, else the one that goes with the language. */
export const chartCountry = () => state.settings.chartCountry || (lang === 'id' ? 'ID' : 'ZZ');
on('settings', k => { if (k === 'chartCountry') drawn.delete('charts'); });

const isLive = l => /live performances/i.test(l.title); // only some countries have one
const chartName = title => (isLive({ title }) ? say('Penampilan live') : /trending/i.test(title) ? say('Sedang ramai') : /daily/i.test(title) ? say('Teratas hari ini') : /top 100|weekly/i.test(title) ? say('100 teratas') : title);
registerPage('charts', async () => {
  const lists = (await charts(chartCountry())).toSorted((a, b) => isLive(a) - isLive(b)), source = l => `${say('Tangga lagu')} · ${chartName(l.title)}`;
  const body = el('div'), actions = el('div');
  let now = lists[0];
  const draw = (l, list) => {
    fill(actions, playButtons(playable(list), source(l)));
    fill(body, el('div.chart-top', {}, ...list.slice(0, 3).map((t, i) => el('button.top-song', { on: { click: () => playList(list, i, source(l)) } },
      cover(large(t.thumb)), el('i', { textContent: String(i + 1) }), el('b', { textContent: t.title }), el('small', { textContent: t.artist }), el('span.card-play', {}, icon('play', { size: 18 }))))),
    trackList(list, { source: source(l), from: 3 }));
  };
  const pick = async l => {
    now = l;
    try { const list = await chartSongs(l.id); if (now === l) draw(l, list); } catch (e) { if (now === l) fill(body, el('p.empty', { textContent: say('Gagal memuat: ') + e.message })); }
  };
  const first = await chartSongs(now.id);
  draw(now, first);
  return [top(say('Tangga lagu'), `${say('Yang paling banyak diputar di YouTube Music')} · ${chartCountries(locale, say('Seluruh dunia')).find(([c]) => c === chartCountry())?.[1] ?? chartCountry()}`, actions, first[0]),
    lists.length > 1 ? segmented(lists.map(l => [l.id, chartName(l.title)]), now.id, id => pick(lists.find(l => l.id === id)), { cls: 'bright' }) : null, body];
});

const artistsIn = names => (names ?? '').split(/, | & | feat\. /).map(n => n.trim().toLowerCase()).filter(Boolean);
registerPage('releases', async () => {
  const all = await releases(), known = new Set(state.plays.flatMap(p => artistsIn(p.artist)));
  const mine = all.filter(a => artistsIn(a.artist).some(n => known.has(n))), rest = all.filter(a => !mine.includes(a));
  const forms = [...new Set(rest.map(a => a.form))].filter(Boolean), grid = el('div.grid-cards');
  const draw = form => fill(grid, ...rest.filter(a => !form || a.form === form).map(card));
  draw('');
  return [top(say('Rilis baru'), say('Album dan single yang baru keluar'), null, all[0]),
    mine.length ? section(say('Dari artis yang kamu dengar')) : null, mine.length ? row(mine) : null,
    section(mine.length ? say('Rilis lainnya') : say('Semua rilis'), null, forms.length > 1 ? segmented([['', say('Semua')], ...forms.map(f => [f, f])], '', draw, { cls: 'bright' }) : null), grid];
});

registerPage('mood', async ({ label, q }) => {
  const m = await moodRows(label, q);
  return [top(label, songCount(m.songs.length), playButtons(m.songs, label), m.songs[0]), section(say('Playlist##many')), row(m.lists), section(say('Lagu')), trackList(m.songs, { source: label })];
});

const shows = hourly(() => api.yt.search(say('podcast indonesia'), 'podcast'));
registerPage('podcasts', async () => {
  const kept = state.podcasts, others = (await shows().catch(() => [])).filter(p => p.type === 'podcast' && !kept.some(k => k.id === p.id));
  return [top(say('Podcast##many'), kept.length ? say('Yang kamu simpan, dan yang bisa dicoba') : say('Simpan yang kamu suka supaya selalu ada di sini'), null, kept[0] ?? others[0]),
    kept.length ? section(say('Yang kamu simpan')) : null, kept.length ? el('div.grid-cards', {}, ...kept.map(card)) : null,
    others.length ? section(say('Bisa dicoba')) : null, el('div.grid-cards', {}, ...others.map(card)),
    !kept.length && !others.length ? el('p.empty', { textContent: say('Cari podcast di halaman Cari, lalu simpan di sini.') }) : null];
});
