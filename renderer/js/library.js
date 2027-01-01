// The Pustaka page. At the top its name over the cover of the song that plays, what to look at and a search of all of it. Below: the songs you
// like as one large card, and around it the places songs come from and your playlists, all by their covers; then your albums and artists.
import { state, newPlaylist } from './state.js';
import { playList, playable } from './player.js';
import { offline } from './net.js';
import { el, icon, iconBtn, cover, large, fill, debounce, menu, segmented } from './ui.js';
import { registerPage, section, seeAll, go, rerender, card, trackList, prompt2, playlistMenu } from './views.js';
import { songsOf, groupsOf, groupCard, matches } from './groups.js';
import { artOfNow } from './home.js';
import { searchFor } from './search.js';
import { say, locale } from './i18n.js';

const songCount = n => say`${n.toLocaleString(locale)} lagu`;
const byName = new Intl.Collator(locale, { sensitivity: 'base', numeric: true }).compare;
const TABS = [['all', say('Semua')], ['playlist', say('Playlist##many')], ['album', say('Album##many')], ['artist', say('Artis##many')]];
const IN_ROW = 14; // albums and artists on the first tab
let tab = 'all';
const order = { list: 'new', group: 'name' }; // of the playlists, and of albums and artists

/** Four covers of different albums in one square, from the `skip`th on; a single one when there aren't four. */
export function mosaic(tracks, skip = 0) {
  const byAlbum = new Map();
  for (const t of tracks) {
    if (t.thumb && !byAlbum.has(t.album || t.thumb)) byAlbum.set(t.album || t.thumb, t.thumb);
    if (byAlbum.size === skip + 4) break;
  }
  const all = [...byAlbum.values()], list = all.length < skip + 4 ? all.slice(0, 4) : all.slice(skip);
  return list.length < 4 ? cover(list[0]) : el('div.cover.mosaic', {}, list.map(t => cover(t)));
}

/** Your playlists; without internet those with a song on this PC. */
export const usablePlaylists = () => state.playlists.filter(p => !offline() || playable(p.tracks).length);
const usablePodcasts = () => (offline() ? [] : state.podcasts);
const playlists = () => (order.list === 'name' ? usablePlaylists().sort((a, b) => byName(a.title, b.title)) : usablePlaylists());

/** Albums or artists by name, or the ones heard last first. */
function groups(kind, by) {
  const all = groupsOf('all', kind).filter(g => g.key);
  if (by === 'name') return all;
  const heard = new Map([...state.history].reverse().map((t, i) => [t.id, i])), last = new Map(all.map(g => [g, Math.max(-1, ...g.tracks.map(t => heard.get(t.id) ?? -1))]));
  return all.sort((a, b) => last.get(b) - last.get(a));
}

// ---- Cards ------------------------------------------------------------------------------------
function likedCard(liked) {
  const title = say('Lagu yang disukai'), thumb = liked.find(t => t.thumb)?.thumb;
  return el('div.lib-liked', {},
    el('button.lib-into', { on: { click: () => go('liked') } }, thumb ? cover(large(thumb), '', { full: true }) : icon('heart', { size: 96, fill: true }),
      el('strong', { textContent: title }), el('small', { textContent: songCount(liked.length) })),
    liked.length ? el('button.lib-play', { title: say('Putar'), attrs: { 'aria-label': say`Putar ${title}` }, on: { click: () => playList(liked, 0, title) } }, icon('play', { size: 24 })) : null);
}
/** A place songs come from: its covers with its sign on them, or the sign alone. */
const place = (ic, title, sub, art, page) => el('button.card', { on: { click: () => go(page) } },
  el('div.card-art', {}, ...art ? [art, el('span.lib-sign', {}, icon(ic, { size: 17 }))] : [el('div.cover.lib-blank', {}, icon(ic, { size: 44 }))]), el('div.t', { textContent: title }), el('div.s', { textContent: sub }));

function playlistCard(p) {
  const songs = playable(p.tracks), item = card({ type: 'local-playlist', id: p.id, title: p.title, thumb: p.thumb, artist: songCount(songs.length) });
  if (!p.thumb) item.querySelector('.cover').replaceWith(mosaic(p.tracks));
  return el('div.lib-item', {}, item, iconBtn('more', say`Pilihan untuk ${p.title}`, e => playlistMenu(e.currentTarget, p, rerender)));
}
const grid = cards => el('div.grid-cards.lib-grid' + (cards.length > 100 ? '.many' : ''), {}, cards);
const askPlaylist = async () => { const n = await prompt2(say('Nama playlist baru')); if (n) { newPlaylist(n); rerender(); } };

// ---- What each tab shows -----------------------------------------------------------------------
function everything(songs, show) {
  const liked = songsOf('liked'), heard = songsOf('history'), podcasts = usablePodcasts();
  const cards = [
    place('music', say('Semua lagu'), songCount(songs.length), songs.length ? mosaic(songs) : null, 'songs'),
    place('folder', say('Musik di PC'), songCount(state.localTracks.length), state.localTracks.length ? mosaic(state.localTracks, 4) : null, 'local'),
    place('clock', say('Riwayat'), songCount(heard.length), heard.length ? mosaic(heard) : null, 'history'),
    offline() ? null : place('podcast', say('Podcast##many'), say`${podcasts.length} disimpan`, podcasts.length ? cover(podcasts[0].thumb) : null, 'podcasts'),
    ...playlists().map(playlistCard), ...podcasts.map(card),
  ].filter(Boolean);
  const row = (kind, title) => {
    const list = groups(kind, 'heard');
    return list.length > 1 ? [section(title, null, seeAll(say`Lihat semua: ${title}`, () => show(kind))), el('div.row-scroll', {}, list.slice(0, IN_ROW).map(g => groupCard(g, 'all', kind)))] : [];
  };
  const all = grid([likedCard(liked), ...cards]);
  all.classList.toggle('few', cards.length < 7); // not enough to stand in two rows beside the large one
  return [all, ...row('album', say('Album##many')), ...row('artist', say('Artis##many'))];
}

function onlyPlaylists() {
  const list = playlists();
  return list.length ? [grid(list.map(playlistCard))] : [el('p.empty', { textContent: offline() ? say('Belum ada lagu di sini yang tersimpan di PC.') : say('Playlist yang kamu buat atau impor muncul di sini.') }),
    el('div.row-center', {}, el('button.pill.primary', { on: { click: askPlaylist } }, icon('plus', { size: 16 }), say('Playlist baru')))];
}
function onlyGroups(kind) {
  const list = groups(kind, order.group);
  return list.length ? [grid(list.map(g => groupCard(g, 'all', kind)))] : [el('p.empty', { textContent: kind === 'album' ? say('Album dari lagu-lagumu muncul di sini.') : say('Artis dari lagu-lagumu muncul di sini.') })];
}

function found(songs, q) {
  const has = s => (s || '').toLowerCase().includes(q), named = kind => groupsOf('all', kind).filter(g => g.key && has(g.name)).slice(0, IN_ROW);
  const lists = [...usablePlaylists().filter(p => has(p.title)).map(playlistCard), ...usablePodcasts().filter(p => has(p.title)).map(card)];
  const albums = named('album'), artists = named('artist'), tracks = songs.filter(t => matches(t, q));
  const part = (title, cards) => (cards.length ? [section(title), el('div.row-scroll', {}, cards)] : []);
  if (!lists.length && !tracks.length) return [el('p.empty', { textContent: say('Tidak ada hasil di pustakamu.') }),
    offline() ? null : el('div.row-center', {}, el('button.pill', { on: { click: () => searchFor(q) } }, icon('search', { size: 16 }), say('Cari di YouTube Music')))];
  return [
    ...part(say('Playlist##many'), lists), ...part(say('Artis##many'), artists.map(g => groupCard(g, 'all', 'artist'))), ...part(say('Album##many'), albums.map(g => groupCard(g, 'all', 'album'))),
    ...tracks.length ? [section(say('Lagu')), trackList(tracks.slice(0, 100), { source: say('Pustaka'), album: true })] : [],
    tracks.length > 100 ? el('p.muted', { textContent: say`100 dari ${songCount(tracks.length)}. Ketik lebih lengkap untuk mempersempit.` }) : null,
  ];
}

registerPage('library', () => {
  const songs = songsOf('all'), body = el('div.lib');
  const input = el('input', { type: 'search', placeholder: say('Cari di pustaka'), autocomplete: 'off', spellcheck: false, attrs: { 'aria-label': say('Cari di pustaka') } });
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    if (q && tab !== 'all') { tab = 'all'; tabs.show(tab); } // it looks in all of it
    fill(body, ...(q ? found(songs, q) : tab === 'all' ? everything(songs, show) : tab === 'playlist' ? onlyPlaylists() : onlyGroups(tab)));
  };
  const tabs = segmented(TABS, tab, v => { tab = v; input.value = ''; draw(); }, { cls: 'bright' });
  const show = kind => { tabs.show(kind); tab = kind; draw(); document.querySelector('#view').scrollTo({ top: 0 }); };
  const sort = e => {
    const what = tab === 'album' || tab === 'artist' ? 'group' : 'list', kinds = what === 'group' ? [['name', say('Nama A–Z')], ['heard', say('Terakhir didengar')]] : [['new', say('Terbaru')], ['name', say('Nama A–Z')]];
    menu(e.currentTarget, kinds.map(([k, label]) => ({ icon: order[what] === k ? 'check' : 'sort', label, run: () => { order[what] = k; draw(); } })));
  };
  input.addEventListener('input', debounce(draw, 120));
  draw();
  const counts = [songCount(songs.length), usablePlaylists().length ? say`${usablePlaylists().length} playlist` : '', songs.length ? say`${groupsOf('all', 'album').filter(g => g.key).length} album` : ''];
  const round = (ic, label, run) => iconBtn(ic, label, run, { cls: 'round' });
  return [
    el('section.hero.now-art.lib-top', {}, artOfNow(songsOf('history')[0] ?? songs[0]), el('div.hero-text', {}, el('h1', { textContent: say('Pustaka') }), el('p.hero-sub', { textContent: counts.filter(Boolean).join(' · ') }))),
    el('div.lib-bar', {}, tabs, el('div.searchbox', {}, icon('search', { size: 17 }), input), round('sort', say('Urutkan'), sort),
      round('upload', say('Impor playlist'), () => import('./imports.js').then(m => m.importSheet())), round('plus', say('Playlist baru'), askPlaylist)),
    body,
  ];
});
