// The page of an artist, and the two behind it: every song, and the whole of any other row. YouTube Music's page itself holds only a
// few of each; the rest is asked for when it is wanted.
import { state } from './state.js';
import { playList, startRadio, playable } from './player.js';
import { fx } from './perf.mjs';
import { el, icon, cover, fill, fmt, loadBitmap } from './ui.js';
import { moves } from './motion.js';
import { registerPage, hero, head, section, seeAll, go, route, card, row, openItem, trackList, trackMenu, playButtons } from './views.js';
import { libraryGroup, lengthOf } from './groups.js';
import { restOf, newestOf, withYou, plainSides } from './artist-songs.mjs';
import { say, locale } from './i18n.js';

const api = window.api;
const short = n => new Intl.NumberFormat(locale, { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 }).format(n); // 2,3 miliar
const count = n => n.toLocaleString(locale);

/** The headings YouTube Music gives, in the language of the app; one it does not know stays as it came. */
const PARTS = {
  'Top songs': say('Lagu populer'), Songs: say('Lagu'), Albums: say('Album##many'), 'Singles & EPs': say('Singel & EP'), Videos: say('Video##many'), 'Live performances': say('Penampilan langsung'),
  'Featured on': say('Muncul di'), 'Fans might also like': say('Penggemar juga suka'), Podcasts: say('Podcast##many'), 'Latest episodes': say('Episode terbaru'),
};
const partName = title => { const [, who] = /^Playlists by (.+)$/.exec(title) ?? []; return who ? say`Playlist dari ${who}` : PARTS[title] ?? title; };
const FORMS = { album: 'Album', single: say('Singel'), ep: 'EP' };
const formOf = i => FORMS[(i.form || 'album').toLowerCase()] ?? i.form;
/** The line below a card. */
const about = i => (i.type === 'album' ? [formOf(i), i.year].filter(Boolean).join(' · ') : i.type === 'artist' ? (i.listeners ? say`${short(i.listeners)} pendengar` : say('Artis')) : i.artist);
const isVideo = t => t.type === 'track' && t.kind === 'video';

/** Answers of the last while, so going back is at once. One that failed is asked again. */
const kept = new Map();
function keep(key, ask) {
  const had = kept.get(key);
  if (had && Date.now() - had.at < 1800e3) return had.answer;
  const answer = ask();
  kept.delete(key); kept.set(key, { at: Date.now(), answer });
  if (kept.size > 40) kept.delete(kept.keys().next().value);
  answer.catch(() => kept.delete(key));
  return answer;
}
const pageOf = id => keep(id, () => api.yt.artist(id));
/** The whole of a row; without a way to it, what the page has. */
const wholeOf = part => (part?.more ? keep(part.more.id + part.more.params, () => api.yt.artistList(part.more)).then(l => (l.length > part.items.length ? l : part.items)) : Promise.resolve(part?.items ?? []));
const partOf = (a, title) => a.sections.find(s => s.title === title);
const songsPart = a => partOf(a, 'Top songs') ?? a.sections.find(s => s.items[0].type === 'track' && !isVideo(s.items[0]));

/** Below a song's title: who else sings, and how often it was played. The artist's own name on every row would say nothing. */
const lineOf = name => t => [t.artist && t.artist !== name ? t.artist : '', t.plays ? say`${short(t.plays)} kali diputar` : ''].filter(Boolean).join(' · ');

/** The artist's own wide photo, sharp, melting into the page. */
function photoOf(a, thumb) {
  const box = el('div.hero-art'), url = (fx.pictures && a.banner) || a.thumb || thumb;
  if (url) loadBitmap(url).then(pic => {
    const eye = canvas(96, 54), look = eye.getContext('2d', { willReadFrequently: true });
    look.drawImage(pic, 0, 0, 96, 54);
    const cut = Math.round(pic.width * plainSides(look.getImageData(0, 0, 96, 54).data, 96, 54)), show = canvas(pic.width - 2 * cut, pic.height);
    show.getContext('2d').drawImage(pic, -cut, 0);
    pic.close();
    box.classList.toggle('narrow', show.width < show.height * 1.4);
    box.append(show);
    if (moves()) show.animate({ opacity: [0, 1] }, { duration: 600, easing: 'ease' });
  }).catch(() => {}); // no photo: the page's own background
  return box;
}
const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

/** A video's picture as large as it is shown (320 × 180, without the black bars of the other sizes), or the sharper one on a dense screen. */
const still = t => (devicePixelRatio > 1.5 ? t.thumb : t.thumb.replace(/^(https:\/\/i\.ytimg\.com\/vi\/[\w-]+\/).*$/, '$1mqdefault.jpg'));
/** A video as a wide picture. */
function clip(list, i, source) {
  const t = list[i];
  return el('button.card.clip', { on: { click: () => playList(list, i, source), contextmenu: e => { e.preventDefault(); trackMenu(e.currentTarget, t); } } },
    el('div.card-art', {}, cover(still(t)), t.duration ? el('span.clip-time', { textContent: fmt(t.duration) }) : null, el('span.card-play', { attrs: { 'aria-hidden': 'true' } }, icon('play', { size: 18 }))),
    el('div.t', { textContent: t.title }), el('div.s', { textContent: t.plays ? say`${short(t.plays)} kali ditonton` : t.artist }));
}
const nodesOf = (items, source) => (items[0]?.type === 'track' ? items.map((_, i) => clip(items, i, source)) : items.map(i => card({ ...i, about: about(i) })));

/** Beside the songs: what came out last, and what you have heard of them yourself. */
function beside(a, name) {
  const last = newestOf(partOf(a, 'Albums')?.items ?? [], partOf(a, 'Singles & EPs')?.items ?? []), you = withYou(state.plays, name), group = you && libraryGroup({ artist: name }, 'artist');
  const parts = [
    last ? el('button.artist-last.surface', { on: { click: () => openItem(last) } }, cover(last.thumb), el('span.lib-text', {}, el('small', { textContent: say('Rilis terbaru') }), el('strong', { textContent: last.title }), el('small', { textContent: about(last) }))) : null,
    you ? el(group ? 'button.artist-you.surface' : 'div.artist-you.surface', group ? { title: say('Lihat di Pustaka'), on: { click: () => go('group', group) } } : {},
      el('small', { textContent: say`Kamu & ${name}` }), el('b', { textContent: say`${count(you.plays)}×` }), el('span', { textContent: you.seconds < 60 ? say('diputar') : say`diputar, total ${lengthOf(you.seconds)}` }),
      el('span.artist-most', {}, cover(you.song.thumb), el('span.lib-text', {}, el('small', { textContent: say('Paling sering') }), el('strong', { textContent: you.song.title }))),
      el('small', { textContent: say`Pertama kali ${new Date(you.since).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}` })) : null,
  ].filter(Boolean);
  return parts.length ? el('div.artist-side', {}, ...parts) : null;
}

/** Who they are, closed to a few lines. */
function told(a) {
  const text = el('p', { textContent: a.description }), more = el('button.see-all', { textContent: say('Baca selengkapnya'), attrs: { 'aria-expanded': 'false' }, on: { click: () => {
    const open = box.classList.toggle('open');
    more.textContent = open ? say('Ringkas') : say('Baca selengkapnya');
    more.setAttribute('aria-expanded', String(open));
  } } });
  const box = el('div.artist-about.surface', {}, text, a.description.length > 320 ? more : null, a.views ? el('small', { textContent: say`Ditonton dan diputar ${short(a.views)} kali di YouTube` }) : null);
  return box;
}

registerPage('artist', async ({ item }) => {
  const a = await pageOf(item.id), name = a.title || item.title, top = songsPart(a), artist = { type: 'artist', id: item.id, title: name, thumb: a.thumb || item.thumb };
  const list = (part, extra) => go('artist-list', { item: artist, title: part.title, ...extra });
  // Putar, Acak and every row play all songs: the list starts with those of the page and grows once the rest is known.
  const songs = [...top?.items ?? []], rows = top ? trackList(songs, { source: name, to: 5, album: true, line: lineOf(name) }) : null;
  const all = top?.more ? seeAll(say`Lihat semua lagu ${name}`, () => go('artist-songs', { item: artist })) : null;
  if (all) wholeOf(top).then(whole => {
    songs.splice(0, songs.length, ...top.items.map(t => whole.find(w => w.id === t.id) ?? t), ...whole.filter(w => !top.items.some(t => t.id === w.id)));
    all.textContent = say`Semua ${count(songs.length)} lagu`;
    for (const r of rows.querySelectorAll('.trow')) { const t = songs.find(s => s.id === r.dataset.id); if (t?.duration) r.querySelector('.td').textContent = fmt(t.duration); }
  }).catch(() => {}); // those of the page still play
  const side = beside(a, name);
  return [
    hero({
      kind: say('Artis'), title: name, sub: a.listeners ? say`${short(a.listeners)} pendengar bulanan` : '', art: photoOf(a, item.thumb), cls: 'artist-top',
      actions: top ? playButtons(songs, name, [el('button.pill', { on: { click: () => startRadio(top.items[0]) } }, icon('radio', { size: 16 }), say('Radio artis'))]) : null,
    }),
    top || side ? el('div.artist-main' + (side && top ? '.two' : ''), {}, top ? el('div', {}, section(partName(top.title), null, all), rows) : null, side) : null,
    ...a.sections.filter(s => s !== top).flatMap(s => [
      section(partName(s.title), null, s.more ? seeAll(say`Lihat semua: ${partName(s.title)}`, () => list(s)) : null),
      s.items[0].type === 'track' ? el('div.row-scroll.clips', {}, ...nodesOf(s.items, `${name} · ${partName(s.title)}`)) : row(s.items.map(i => ({ ...i, about: about(i) }))),
    ]),
    a.description ? section(say('Tentang')) : null, a.description ? told(a) : null,
  ];
});

/** Every album, single, video … of one row. */
registerPage('artist-list', async ({ item, title }) => {
  const a = await pageOf(item.id), part = partOf(a, title), items = await wholeOf(part), source = `${item.title} · ${partName(title)}`, of = items[0]?.type, tracks = of === 'track';
  return [
    hero({ kind: item.title, title: partName(title), sub: tracks ? say`${count(items.length)} video` : of === 'album' ? say`${count(items.length)} rilis` : say`${count(items.length)} pilihan`, art: photoOf(a, item.thumb), cls: 'artist-top', actions: tracks ? playButtons(playable(items), source) : null }),
    el('div.grid-cards.many' + (tracks ? '.clips' : ''), {}, ...nodesOf(items, source)),
  ];
});

const others = new Map(); // artist → songs that are only on their albums and singles
/** Goes through all albums and singles for the songs the list of popular ones leaves out, four at a time. `seen(done, of)` tells how far it is;
 *  stops when `go()` says no. */
async function lookThrough(a, id, have, seen, goOn) {
  if (others.has(id)) return others.get(id);
  const lists = await Promise.all(['Albums', 'Singles & EPs'].map(t => wholeOf(partOf(a, t)))), todo = lists.flat().filter(i => i.type === 'album'), found = todo.map(() => []);
  let next = 0, done = 0, failed = 0;
  seen(0, todo.length);
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < todo.length && goOn()) {
      const i = next++, from = todo[i];
      try { found[i] = (await api.yt.album(from.id)).tracks.map(t => ({ ...t, artist: t.artist || a.title, album: t.album || from.title, albumId: t.albumId || from.id })); } catch { failed++; }
      seen(++done, todo.length);
    }
  }));
  if (!goOn()) return null;
  const rest = restOf(have, found.flat());
  if (!failed) { others.set(id, rest); if (others.size > 12) others.delete(others.keys().next().value); }
  return Object.assign(rest, { failed });
}

registerPage('artist-songs', async ({ item }) => {
  const here = route(), a = await pageOf(item.id), name = item.title, songs = [...await wholeOf(songsPart(a))], line = lineOf(name), n = songs.length;
  const sub = el('span', { textContent: say`${count(n)} lagu` }), state = el('p.muted.artist-state', { attrs: { role: 'status' } }), rest = el('div');
  const ready = lookThrough(a, item.id, songs, (done, of) => { state.textContent = say`Mencari lagu lain di ${count(of)} album dan singel… ${count(done)}`; }, () => route() === here).then(more => {
    if (!more) return;
    state.textContent = more.failed ? say`${count(more.failed)} album atau singel tidak bisa dibuka, jadi mungkin masih ada lagu yang belum tampil.` : more.length ? '' : say('Semua lagu di album dan singelnya sudah ada di daftar ini.');
    if (!more.length) return;
    songs.push(...more);
    sub.textContent = say`${count(songs.length)} lagu`;
    fill(rest, section(say('Hanya ada di album dan singel')), trackList(songs, { source: name, from: n, album: true, line }));
  }).catch(() => { state.textContent = ''; });
  void ready;
  const top = hero({ kind: name, title: say('Semua lagu'), sub: ' ', art: photoOf(a, item.thumb), cls: 'artist-top', actions: playButtons(songs, name) });
  top.querySelector('.hero-sub').replaceChildren(sub);
  return [top, trackList(songs.slice(), { source: name, album: true, line }), state, rest];
});
