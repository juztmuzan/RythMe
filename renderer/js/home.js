// The Beranda page, from top to bottom: a greeting with the songs for this hour, the day's picks (picks.js), one shelf at a time
// (shelves.js), and the way to the downloads. The personal shelves are worked out here from this PC's play history.
import { state, newPlaylist, whileShown } from './state.js';
import { player, playList, addToQueue, shuffled, playable } from './player.js';
import { offline, checkNet } from './net.js';
import { el, icon, iconBtn, cover, large, menu, toast } from './ui.js';
import { registerPage, head, section, go, row, trackList, playToggle } from './views.js';
import { songsOf } from './groups.js';
import { usablePlaylists } from './library.js';
import { topPicks, pickedSongs, asked } from './picks.js';
import { shelfDeck, shelfTiles, shelfPage } from './shelves.js';
import { offlineCard } from './downloads.js';
import { moves } from './motion.js';
import { say, locale, lang } from './i18n.js';
import { blend, chance, dayOf, listsFor, partOfDay, tasteOf } from './mixes.mjs';

const api = window.api;
const songCount = n => say`${n.toLocaleString(locale)} lagu`;

export const MOODS = [[say('Mengisi energi'), say('lagu semangat energik'), 'energize'], [say('Senang'), say('lagu senang ceria'), 'happy'], [say('Bersantai'), say('lagu santai akustik'), 'chill'], [say('Sedih'), say('lagu sedih galau'), 'sad'],
  [say('Fokus'), say('musik fokus belajar'), 'focus'], [say('Romantis'), say('lagu romantis'), 'romance'], [say('Perjalanan'), say('lagu perjalanan road trip'), 'commute'], [say('Tidur'), say('musik tidur tenang'), 'sleep']];
// Genres are searched for by their name when YouTube Music has changed. [name, words to search, key in lib/youtube.mjs]
const genre = (name, key) => [name, name, key];
export const GENRES = [genre(say('Pop Indonesia'), 'idpop'), genre('Dangdut', 'dangdut'), genre('Pop', 'pop'), genre(say('Indie dan alternatif'), 'indie'),
  genre('K-Pop', 'kpop'), genre(say('R&B dan soul'), 'rnb'), genre('Hip-hop', 'hiphop'), genre(say('Rock Indonesia'), 'idrock'),
  genre('Rock', 'rock'), genre(say('Dance dan elektronik'), 'dance'), genre(say('Folk dan akustik'), 'folk'), genre('Jazz', 'jazz'),
  genre('J-Pop', 'jpop'), genre(say('Musik klasik'), 'classical'), genre('Metal', 'metal'), genre('Reggae', 'reggae')];

/** Every song the app can still play, by id; plays only keep a title and artist. */
function songIndex() {
  const m = new Map(playable(state.history).map(t => [t.id, t]));
  for (const t of songsOf('all')) m.set(t.id, t);
  return m;
}

/** Songs played within an hour of the current time of day, most played first. */
function songsAround(hour, index) {
  const n = new Map();
  for (const p of state.plays) {
    const gap = Math.abs(new Date(p.ts).getHours() - hour);
    if (Math.min(gap, 24 - gap) <= 1 && index.has(p.id)) n.set(p.id, (n.get(p.id) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([id]) => index.get(id));
}

/** The same shuffle all day, a new one tomorrow. */
const dayRanks = () => {
  const more = (h, text) => { for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }, day = new Date().toDateString(), start = more(day.length, day);
  return id => more(start, id);
};

/** Akrab: songs you play often. Baru: songs of yours you haven't played, artists you know first. Campur: both in turn. */
function stations(index) {
  const n = new Map(), artists = new Set(), dayRank = dayRanks();
  for (const p of state.plays) { n.set(p.id, (n.get(p.id) ?? 0) + 1); artists.add(p.artist); }
  const known = [...n].filter(([id]) => index.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([id]) => index.get(id));
  const fresh = songsOf('all').filter(t => !n.has(t.id)).map(t => [artists.has(t.artist) ? 0 : 1, dayRank(t.id), t])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 25).map(x => x[2]);
  const blend = [];
  for (let i = 0; i < Math.max(known.length, fresh.length); i++) blend.push(...[known[i], fresh[i]].filter(Boolean));
  return [[say('Akrab'), say('Lagu yang sering kamu putar'), known], [say('Campur'), say('Akrab dan baru, bergantian'), blend.slice(0, 30)], [say('Baru'), say('Lagu yang belum kamu putar'), fresh]];
}

// ---- The top: a greeting, and the songs for this hour ---------------------------------------------
const GREETINGS = { morning: say('Selamat pagi'), noon: say('Selamat siang'), afternoon: say('Selamat sore'), night: say('Selamat malam') };
const namesOf = songs => { const n = [...new Set(songs.map(t => t.artist).filter(Boolean))]; return n.length > 2 ? say`${n[0]}, ${n[1]}, dan lainnya` : n.join(say(' dan ')); };

function shuffleMenu(anchor, songs, source) {
  const run = (list, from) => (list.length ? playList(shuffled(list), 0, from) : toast(say('Belum ada lagu untuk diacak di sini.')));
  menu(anchor, [
    songs.length ? { icon: 'clock', label: source, run: () => run(songs, source) } : null,
    { icon: 'library', label: say('Semua lagu kamu'), run: () => run(songsOf('all'), say('Lagu kamu')) },
    { icon: 'heart', label: say('Lagu yang kamu sukai'), run: () => run(songsOf('liked'), say('Favorit kamu')) },
  ].filter(Boolean));
}

/** The cover of the song that plays, melting from one into the next; `first` until something is played. */
export function artOfNow(first) {
  const box = el('div.hero-art'), of = () => (player.current() ?? first)?.thumb ?? '';
  let shown = '', top = null;
  // What lay below goes once the new picture has covered it; with nothing new it fades away itself.
  const swap = next => {
    const old = [...box.children].filter(n => n !== next), clear = () => old.forEach(n => n.remove());
    if (!moves() || !old.length) clear();
    else if (next) next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease' }).finished.then(clear, clear);
    else Promise.allSettled(old.map(n => n.animate({ opacity: 0 }, { duration: 500, fill: 'forwards' }).finished)).then(clear);
  };
  const draw = () => {
    if (of() === shown) return;
    shown = of();
    if (top && !top.classList.contains('ready')) top.remove(); // skipped before it was loaded
    if (!shown) { top = null; swap(null); return; }
    const mine = top = cover(large(shown), '', { full: true }), img = mine.querySelector('img');
    img.loading = 'eager';
    img.addEventListener('load', () => { if (top !== mine) return; mine.classList.add('ready'); swap(mine); });
    img.addEventListener('error', () => { if (top === mine && !img.isConnected) { mine.remove(); swap(null); } }); // no picture at all: rather none than another song's
    box.append(mine);
  };
  whileShown(box, ['track'], draw);
  draw();
  return box;
}

function welcome(index, mixed) {
  const now = new Date(), around = songsAround(now.getHours(), index), here = around.length > 1, songs = here ? around : mixed, source = here ? say('Lagu jam segini') : say('Selera kamu');
  const today = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const round = (ic, label, run) => iconBtn(ic, label, run, { cls: 'round' });
  return el('section.hero.now-art.welcome', {}, artOfNow(songs.find(t => t.thumb)),
    el('div.hero-text', {}, el('div.eyebrow', {}, songs.length ? el('b', { textContent: source }) : null, today), el('h1', { textContent: GREETINGS[partOfDay(now.getHours())] }),
      el('p.hero-sub', { textContent: songs.length ? [namesOf(songs), songCount(songs.length)].filter(Boolean).join(' · ') : say('Cari lagu, atau tambahkan musik dari PC ini.') }),
      songs.length ? el('div.play-pair', {}, playToggle(songs, source), round('shuffle', say('Acak'), e => shuffleMenu(e.currentTarget, songs, source)),
        round('queue', say('Tambah ke antrean'), () => addToQueue(songs)), round('plus', say('Simpan sebagai playlist'), () => { newPlaylist(source, songs, songs[0].thumb); toast(say`Disimpan ke Pustaka: ${source}`); }))
        : el('div.play-pair', {}, el('button.pill.primary', { textContent: say('Cari lagu'), on: { click: () => go('search') } }), el('button.pill', { textContent: say('Musik di PC'), on: { click: () => go('local') } }))));
}

// ---- YouTube recommendations ------------------------------------------------------------------
let feed = null;
const moodCache = new Map();
/** { lists, songs } for a mood: playlists YouTube Music keeps for it, by the genres you play, and one list out of the first of them. */
export async function moodRows(label, q) {
  const at = Date.now(), id = `${dayOf(at)}|${label}`;
  if (!moodCache.has(id)) moodCache.set(id, await fromMood([...MOODS, ...GENRES].find(m => m[0] === label)[2], id, at).catch(async () => { // YouTube Music has changed: what a search finds
    const [lists, songs] = await Promise.all([api.yt.search(q, 'playlist'), api.yt.search(q, 'song')]);
    return { lists: lists.slice(0, 12), songs };
  }));
  return moodCache.get(id);
}
async function fromMood(key, day, at) {
  const { local, lists } = await api.yt.mood(key), songs = playable(songsOf('all')), known = new Set(songs.map(t => t.artist));
  const mine = tasteOf({ songs, plays: state.plays }), taste = Object.keys(mine).length ? mine : { pop: 3, indie: 2, rnb: 2, rock: 1, hiphop: 1 }; // songs from YouTube name no genre
  const near = lang === 'id' ? local : [], picked = listsFor(lists, { taste, day }, 12);
  const open = [...near, ...picked.map(l => l.id)].slice(0, 4), pages = (await Promise.all(open.map(x => api.yt.playlist(x, 100).catch(() => null)))).filter(p => p?.tracks.length);
  if (!pages.length) throw new Error('no songs');
  const roll = chance(`${day}|songs`), own = pages.filter(p => near.includes(p.id)).map(({ id, title, thumb }) => ({ type: 'playlist', id, title, thumb, artist: 'YouTube Music' }));
  return { lists: [...own, ...picked].slice(0, 12), songs: blend(pages.map(p => p.tracks), { weigh: t => (.4 + roll()) * (known.has(t.artist) ? 1.6 : 1) * (t.kind === 'video' ? .5 : 1), count: 40 }) };
}

let feedFailed = false, feedAsked = null;
/** YouTube Music's own rows, once while the app runs. */
const askFeed = () => (feed ? Promise.resolve(feed) : (feedAsked ??= api.yt.home().then(f => { feed = f; feedFailed = false; }, () => { feedFailed = true; checkNet(); }).finally(() => { feedAsked = null; })));

// ---- The shelves (shelves.js) ---------------------------------------------------------------------
function ownShelves(kinds) {
  const { quick, fresh } = pickedSongs(), recent = playable(state.history).slice(0, 30), lists = usablePlaylists();
  const rack = (key, name, line, songs, more) => ({ key, name, line, songs, source: name, ...more });
  return [
    kinds.some(k => k[2].length) && { key: 'taste', name: say('Selera kamu'), first: 1, choices: kinds.map(([name, line, songs]) => ({ name, line, songs, source: say`Selera kamu · ${name}` })) },
    rack('quick', say('Putar cepat'), say('Yang sering kamu putar dan pilihan hari ini'), quick),
    rack('recent', say('Terakhir diputar'), say('Riwayat'), recent, { all: () => go('history') }),
    { key: 'lists', name: say('Milik kamu'), line: say('Playlist buatanmu'), all: () => go('library'), items: lists.map(p => ({ type: 'local-playlist', id: p.id, title: p.title, thumb: p.thumb || p.tracks[0]?.thumb, artist: say`${playable(p.tracks).length} lagu` })) },
    rack('fresh', say('Baru ditambahkan'), say('Musik di PC'), fresh),
  ].filter(s => s && (s.choices ?? s.songs ?? s.items).length);
}
/** With what came from the internet: songs you don't have in the second place, YouTube Music's own rows at the end. */
function withNet(own) {
  if (offline()) return own;
  const found = state.picks?.songs ?? [], out = [...own];
  if (found.length) out.splice(Math.min(1, out.length), 0, { key: 'found', name: say('Rekomendasi untukmu'), line: say('Belum ada di koleksimu'), songs: found, source: say('Rekomendasi untukmu'), all: () => go('recommended') });
  if (feed) out.push(...feed.filter(s => s.items.length).map(s => ({ key: 'yt ' + s.title, name: s.title, line: say('Dari YouTube Music'), ...(s.items.every(x => x.type === 'track') ? { songs: s.items, source: s.title } : { items: s.items }) })));
  else if (feedFailed) out.push({ key: 'yt', name: say('Rekomendasi YouTube'), line: say('Dari YouTube Music'), items: [], note: say('Rekomendasi tidak bisa dimuat. Periksa koneksi internet.') });
  return out;
}
const fromNet = () => (offline() ? [] : [asked(), askFeed()]);
async function allShelves() {
  await Promise.allSettled(fromNet());
  return withNet(ownShelves(stations(songIndex())));
}

// ---- Pages --------------------------------------------------------------------------------------
registerPage('home', () => {
  const index = songIndex(), kinds = stations(index), own = ownShelves(kinds);
  return [welcome(index, kinds[1][2]), topPicks(), shelfDeck(() => withNet(own), fromNet()), offlineCard()];
});
registerPage('shelves', async () => {
  const shelves = (await allShelves()).filter(s => !s.note);
  return [head(say('Semua rak'), null, say('Beranda')), shelves.length ? shelfTiles(shelves) : el('p.empty', { textContent: say('Belum ada') })];
});
registerPage('shelf', async ({ key }) => shelfPage((await allShelves()).find(s => s.key === key)));
