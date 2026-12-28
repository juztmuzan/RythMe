// What RythMe recommends on Beranda: the day's mixes with albums and playlists between them, songs for one tap,
// what is new in the library, and songs you don't have yet. The mixes are made on this PC (mixes.mjs); once a day
// YouTube Music is asked what goes with songs you play.
import { state, save, newPlaylist, onceATurn } from './state.js';
import { playList, playable } from './player.js';
import { offline, checkNet } from './net.js';
import { el, icon, iconBtn, cover, fmt, fill, toast, loadBitmap, large } from './ui.js';
import { registerPage, head, hero, section, seeAll, go, openItem, playItem, playButtons, trackList, trackMenu } from './views.js';
import { songsOf, albumsOf } from './groups.js';
import { downloadAll, canDownload } from './download-ui.js';
import { buildMixes, quickPlay, albumsOfDay, chance, dayOf, once, seedsOf, blend, ENOUGH } from './mixes.mjs';
import { paintMix } from './mix-art.js';
import { fx } from './perf.mjs';
import { say } from './i18n.js';

const api = window.api;
const GENRES = { hiphop: 'Hip-Hop', rnb: 'R&B', pop: 'Pop', kpop: 'K-Pop', jpop: 'J-Pop', rock: 'Rock', metal: 'Metal', punk: 'Punk', indie: say('Indie & Alternatif'), electronic: say('Elektronik'), chill: 'Chill & Lo-Fi', jazz: 'Jazz', blues: 'Blues',
  classical: say('Klasik##genre'), soundtrack: 'Soundtrack', country: 'Country', folk: say('Folk & Akustik'), latin: 'Latin', reggae: 'Reggae', afro: 'Afrobeats', gospel: say('Gospel & Rohani'), dangdut: 'Dangdut' };
const ASK = { indie: 'Indie', electronic: 'Electronic', classical: 'Classical', folk: 'Acoustic folk', gospel: 'Worship' }; // what YouTube Music is asked, where our own word would find little
const NAMES = {
  favorites: () => say('Mix Favorit'), fresh: () => say('Mix Tambahan Baru'), again: () => say('Mix Temukan Lagi'), discover: () => say('Mix Temukan'), hidden: () => say('Mix Lagu Tersembunyi'),
  genre: m => say`Mix ${GENRES[m.key]}`, decade: m => say`Mix ${m.label}-an`, radio: m => say`Radio ${m.label}`, artist: m => say`Mix ${m.label}`, year: m => say`Mix ${m.label}`,
};
const nameOf = m => NAMES[m.kind](m);
const namesOf = list => (list.length > 2 ? say`${list[0]}, ${list[1]}, dan lainnya` : list.join(say(' dan ')));

// ---- The day's mixes ------------------------------------------------------------------------------
/** Everything of yours that can play now, by id. A file's date says when it came. */
const library = onceATurn(() => {
  const dates = new Map(state.localTracks.map(t => [t.id, Number(t.stamp?.split(':')[2]) || 0])), all = new Map(playable(state.history).map(t => [t.id, t]));
  for (const t of songsOf('all')) all.set(t.id, dates.has(t.id) ? { ...t, added: dates.get(t.id) } : t);
  return all;
});
let memo = {};
/** Made once a day, and again when the library changes. */
function mixes() {
  const at = Date.now(), now = [dayOf(at), state.localTracks, offline()];
  if (!memo.now?.every((v, i) => v === now[i])) memo = { now, list: buildMixes({ songs: [...library().values()], plays: state.plays, liked: state.liked.map(t => t.id), at }) };
  return memo.list;
}
const songsIn = (m, all = library()) => m.ids.map(id => all.get(id)).filter(Boolean);

// ---- From YouTube Music, once a day ----------------------------------------------------------------
const bare = s => String(s ?? '').toLowerCase().replace(/\(.*?\)|\[.*?\]|[^\p{L}\p{N}]+/gu, '');
const songKey = t => bare(t.title) + '|' + bare(String(t.artist).split(/[,&]/)[0]);
let asking = null, failed = 0;
const fresh = day => state.picks?.day === day && !!state.picks.past; // without `past` it was made by an older version
/** { day, songs, albums, lists, past }: what goes with five songs you play, without what you have. Without an answer, what the last day found. */
function outside() {
  const at = Date.now(), day = dayOf(at);
  if (fresh(day) || offline() || at - failed < 6e5) return Promise.resolve(state.picks);
  return (asking ??= (async () => {
    const all = library(), roll = chance(day + '|outside'), liked = state.liked.map(t => t.id), pool = [...all.values(), ...state.liked].filter(t => t.kind !== 'video');
    let seeds = seedsOf({ songs: pool, plays: state.plays, liked, at });
    if (!seeds.length) seeds = quickPlay({ songs: pool, plays: [], at }, 3); // nothing was played yet
    const found = [];
    for (const t of seeds) {
      try {
        const id = t.kind === 'local' ? (await api.yt.match(t.title, t.artist, t.duration))?.id : t.id;
        if (id) found.push(await api.yt.radio(id));
      } catch { /* the other songs may still find something */ }
    }
    // An artist's name can be written in another script, so the same title with the same length is the same song too.
    const mine = new Set([...all.values()].map(songKey)), lengths = new Map([...all.values()].map(t => [bare(t.title), t.duration])), albums = [], lists = [];
    // What was shown these days steps back, so there is something new every day.
    const past = new Set([...(state.picks?.songs ?? []).slice(0, 20).map(t => t.id), ...(state.picks?.past ?? [])].slice(0, 60)), artists = new Set([...all.values()].map(t => bare(t.artist)));
    const songs = blend(found, { without: t => mine.has(songKey(t)) || Math.abs(lengths.get(bare(t.title)) - t.duration) < 3, weigh: t => (past.has(t.id) ? .35 : 1) * (artists.has(bare(t.artist)) ? 1.2 : 1) });
    for (const t of songs) {
      if (t.albumId && bare(t.album) !== bare(t.title) && !albums.some(a => a.id === t.albumId || a.artist === t.artist)) albums.push({ type: 'album', id: t.albumId, title: t.album, artist: t.artist, thumb: t.thumb });
    }
    for (const m of mixes().filter(x => x.kind === 'genre').slice(0, 2)) {
      const hits = (await api.yt.search(ASK[m.key] ?? GENRES[m.key], 'featured').catch(() => [])).filter(p => p.title.length <= 40 && !/\b(top \d+|charts?|playlist|of all time)\b/i.test(p.title)).slice(0, 8);
      for (let i = 0; i < 2 && hits.length; i++) lists.push(hits.splice(Math.floor(roll() * hits.length), 1)[0]);
    }
    if (!songs.length) throw new Error('nothing found');
    state.picks = { day, songs, albums: albums.slice(0, 4), lists, past: [...past] };
    save('picks');
    return state.picks;
  })().catch(() => { failed = Date.now(); checkNet(); return state.picks; }).finally(() => { asking = null; }));
}

// ---- Cards -------------------------------------------------------------------------------------------
/** What the picture of a mix is made of (mix-art.js): covers of its songs, first those of the artists it names. */
function artOf(m, songs) {
  const heads = new Set(), first = songs.filter(t => t.thumb && !heads.has(t.artist) && heads.add(t.artist)), lead = first.findIndex(t => t.artist.toLowerCase().startsWith(m.artists[0].toLowerCase()));
  if (lead > 0) first.unshift(first.splice(lead, 1)[0]);
  return { kind: m.kind, key: m.key, thumbs: [...new Set([...first, ...songs].map(t => t.thumb).filter(Boolean))].slice(0, 9), digits: m.label.slice(2) };
}
const later = fn => (window.requestIdleCallback ?? setTimeout)(fn, { timeout: 400 });
/** An album or playlist: its cover, melting into its own colours below. */
async function paintCover(canvas, thumb) {
  const g = canvas.getContext('2d'), { width: w, height: h } = canvas, img = await loadBitmap(large(thumb)).catch(() => null);
  if (!img) return;
  const s = Math.min(img.width, img.height), sx = (img.width - s) / 2, sy = (img.height - s) / 2, top = new OffscreenCanvas(w, w), t = top.getContext('2d');
  g.filter = 'blur(30px) saturate(1.15)';
  g.drawImage(img, sx, sy + s * .55, s, s * .45, -40, w * .5, w + 80, h - w * .5 + 60);
  g.filter = 'none';
  t.drawImage(img, sx, sy, s, s, 0, 0, w, w);
  t.globalCompositeOperation = 'destination-in';
  const fade = t.createLinearGradient(0, w * .66, 0, w); fade.addColorStop(0, '#000'); fade.addColorStop(1, '#0000');
  t.fillStyle = fade; t.fillRect(0, 0, w, w);
  g.drawImage(top, 0, 0);
  const foot = g.createLinearGradient(0, h * .5, 0, h); foot.addColorStop(0, '#0000'); foot.addColorStop(1, 'rgba(0, 0, 0, .62)');
  g.fillStyle = foot; g.fillRect(0, 0, w, h);
  img.close();
  return true;
}
// Coming back to Beranda shows the same cards: their finished pictures are kept while one is away for a moment, not for ever.
const KEEP = 3 * 60e3;
let painted = new Map(), forget = 0;
function picture(c) {
  const key = JSON.stringify([c.art ?? c.thumb, fx.pictures]), had = painted.get(key);
  if (had && !had.isConnected) return had;
  const canvas = el('canvas', { width: 372, height: 496 });
  later(async () => { if (await (c.art ? paintMix(canvas, c.art) : paintCover(canvas, c.thumb))) painted.set(key, canvas); });
  clearTimeout(forget); forget = setTimeout(tidy, KEEP);
  return canvas;
}
/** Lets go of the pictures that are not on the page. */
function tidy() { for (const [key, canvas] of painted) if (!canvas.isConnected) painted.delete(key); if (painted.size) forget = setTimeout(tidy, KEEP); }

/** One large card. c: { art or thumb, kind, title, sub, open, play } */
function pick(c) {
  return el('button.pick' + (c.art ? '.mix' : ''), { attrs: { 'aria-label': [c.title, c.kind, c.sub].filter(Boolean).join(', ') }, on: { click: c.open } }, picture(c),
    el('span.pick-foot', {}, el('small', { textContent: c.kind }), el('b', { textContent: c.title }), c.sub ? el('span', { textContent: c.sub }) : null),
    el('span.card-play', { title: say`Putar ${c.title}`, on: { click: e => { e.stopPropagation(); c.play(); } } }, icon('play', { size: 18 })));
}

/** The shelf: mixes, and after each an album or a playlist in turn. */
function cards(more) {
  const all = library();
  const made = mixes().map(m => { const songs = songsIn(m, all); return { art: artOf(m, songs), kind: say('Dibuat untukmu'), title: nameOf(m), sub: namesOf(m.artists), open: () => go('mix', { kind: m.kind, key: m.key }), play: () => playList(songs, 0, nameOf(m)) }; });
  const own = albumsOfDay({ albums: albumsOf().filter(a => a.key && a.thumb && a.tracks.length >= 4), plays: state.plays, at: Date.now() }, 4)
    .map(a => ({ kind: say('Dari koleksimu'), title: a.name, sub: a.artist, thumb: a.thumb, open: () => go('group', { source: 'all', kind: 'album', key: a.key, name: a.name }), play: () => playList(a.tracks, 0, a.name) }));
  const net = offline() ? {} : more ?? {}, item = (x, kind) => ({ kind, title: x.title, sub: x.artist, thumb: x.thumb, open: () => openItem(x), play: () => playItem(x) });
  const albums = (net.albums ?? []).map(a => item(a, 'Album')), lists = (net.lists ?? []).map(p => item(p, 'Playlist'));
  const between = [];
  for (let i = 0; i < 4; i++) between.push(...[own[i], lists[i], albums[i]].filter(Boolean));
  const out = [];
  while (made.length || between.length) out.push(...[made.shift(), between.shift()].filter(Boolean));
  return out;
}

/** Songs side by side. One tap plays from there on. */
const songCards = (list, source, away = false) => el('div.row-scroll', {}, ...list.map((t, i) => el('button.card', { on: { click: () => playList(list, i, source), contextmenu: e => { e.preventDefault(); trackMenu(e.currentTarget, t); } } },
  el('div.card-art', {}, cover(t.thumb), away ? el('span.away-mark', {}, icon('play', { size: 11 })) : null, el('span.card-play', {}, icon('play', { size: 18 }))), el('div.t', { textContent: t.title }), el('div.s', { textContent: t.artist }))));

/** Draws now what this PC knows and again when YouTube Music has answered. */
function shelf(draw) {
  const box = el('div'), show = more => fill(box, ...draw(more));
  show(state.picks);
  if (!offline() && !fresh(dayOf(Date.now()))) outside().then(p => { if (box.isConnected && p) show(p); });
  return box;
}

export const topPicks = () => shelf(more => {
  const list = cards(more);
  return list.length ? [section(say('Pilihan teratas untukmu'), say('Diperbarui setiap hari'), seeAll(say('Lihat semua pilihan'), () => go('picks'))), el('div.picks.row-scroll', {}, ...list.map(pick))] : [];
});

export function songShelves() {
  const all = library(), fresh = once(playable(state.localTracks).map(t => all.get(t.id)).filter(t => t?.added).sort((a, b) => b.added - a.added)).slice(0, 12);
  const quick = all.size >= ENOUGH ? quickPlay({ songs: [...all.values()], plays: state.plays, at: Date.now() }) : [];
  return [
    quick.length ? [section(say('Putar cepat'), say('Yang sering kamu putar dan pilihan hari ini')), songCards(quick, say('Putar cepat'))] : null,
    fresh.length ? [section(say('Baru ditambahkan'), say('Musik di PC')), songCards(fresh, say('Baru ditambahkan'))] : null,
    offline() ? null : shelf(more => (more?.songs?.length ? [section(say('Rekomendasi untukmu'), say('Belum ada di koleksimu'), seeAll(say('Lihat semua rekomendasi'), () => go('recommended'))), songCards(more.songs.slice(0, 12), say('Rekomendasi untukmu'), true)] : [])),
  ].flat();
}

// ---- Pages ---------------------------------------------------------------------------------------------
registerPage('picks', () => [head(say('Pilihan teratas untukmu'), null, say('Diperbarui setiap hari')), el('div.picks.all', {}, ...cards(state.picks).map(pick))]);
registerPage('recommended', async () => {
  const songs = (await outside())?.songs ?? [], title = say('Rekomendasi untukmu');
  return [head(title, songs.length ? playButtons(songs, title) : null), songs.length ? trackList(songs, { source: title }) : el('p.empty', { textContent: say('Putar beberapa lagu dulu. Rekomendasi muncul dari lagu yang kamu dengar.') })];
});
registerPage('mix', ({ kind, key }) => {
  const m = mixes().find(x => x.kind === kind && x.key === key), songs = m ? songsIn(m) : [];
  if (!songs.length) return [head('Mix'), el('p.empty', { textContent: say('Mix ini sudah berganti. Mix baru ada di Beranda.') })];
  const title = nameOf(m), art = el('canvas', { width: 1120, height: 640 });
  paintMix(art, artOf(m, songs));
  const top = hero({
    kind: say('Dibuat untukmu'), title, sub: [namesOf(m.artists), say`${songs.length} lagu`, fmt(songs.reduce((s, t) => s + (t.duration || 0), 0)), say('Diperbarui setiap hari')].join(' · '),
    actions: playButtons(songs, title, [iconBtn('plus', say('Simpan sebagai playlist'), () => { newPlaylist(title, songs, songs[0].thumb); toast(say`Disimpan ke Pustaka: ${title}`); }), songs.some(canDownload) ? downloadAll(() => songs, title) : null]),
  });
  top.querySelector('.hero-art .cover').replaceChildren(art);
  return [top, trackList(songs, { source: title })];
});
