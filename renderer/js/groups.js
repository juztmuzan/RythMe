// Song lists of the library (PC music, liked, history, all songs) with grouping by artist, album,
// genre, year or folder.
import { state, save, emit, onceATurn, clearHistory } from './state.js';
import { player, playable, playList, shuffled } from './player.js';
import { offline } from './net.js';
import { el, icon, iconBtn, blank, cover, fmt, fill, debounce, toast, segmented } from './ui.js';
import { registerPage, head, hero, go, rerender, undoToast, playButtons, playToggle, trackList } from './views.js';
import { artOfNow } from './home.js';
import { group, rowEl } from './rows.js';
import { songsIn, countIn } from './folders.js';
import { say, locale } from './i18n.js';

const api = window.api;

// ---- Sources ---------------------------------------------------------------------------------
const uniqueById = list => { const seen = new Set(); return list.filter(t => t?.id && !seen.has(t.id) && seen.add(t.id)); };
const SOURCES = {
  all: { title: say('Semua lagu'), list: () => {
    const saved = [...state.liked, ...state.playlists.flatMap(p => p.tracks)], byId = new Map(saved.map(t => [t.id, t]));
    return uniqueById([...state.localTracks.map(t => byId.get(t.id) ?? t), ...saved]);
  } },
  local: { title: say('Musik di PC'), list: () => state.localTracks },
  liked: { title: say('Lagu yang disukai'), list: () => state.liked },
  history: { title: say('Riwayat'), list: () => state.history },
};

/** The source's songs, without internet those on this PC; one saved elsewhere (liked, playlist) gets the tags of its file from the scan. */
export const songsOf = onceATurn(source => {
  const byId = new Map(state.localTracks.map(t => [t.id, t]));
  return playable(SOURCES[source].list()).map(t => {
    const full = byId.get(t.id);
    // A downloaded song is still the one from YouTube, with its pages there.
    return !full || full === t ? t : t.kind === 'local' ? full : { ...full, ...t, album: t.album || full.album, albumId: t.albumId || full.albumId, artistId: t.artistId || full.artistId };
  });
});

// ---- Grouping --------------------------------------------------------------------------------
const norm = s => (s || '').trim().toLowerCase();
const splitArtists = s => (s || '').split(/\s*,\s*|\s+(?:feat\.?|ft\.?|featuring)\s+/i).map(a => a.trim()).filter(Boolean);
const dirOf = p => (p || '').replace(/[\\/][^\\/]*$/, '');
const baseOf = p => p.split(/[\\/]/).pop() || p;
const byText = new Intl.Collator(locale, { sensitivity: 'base', numeric: true }).compare; // one for all: localeCompare looks its rules up at every pair

const albumKey = t => {
  if (t.albumId) return 'id:' + t.albumId;
  if (!t.album) return '';
  // Songs on the PC: one album per folder. Elsewhere: album name plus its artist.
  return norm(t.album) + '|' + (t.kind === 'local' ? norm(dirOf(t.path)) : norm(t.albumArtist || splitArtists(t.artist)[0]));
};

// Each kind: which groups a song belongs to (key + display name), and the name for songs with none.
const KINDS = {
  artist: { label: say('Artis##many'), none: say('Artis tidak diketahui'), round: true, count: n => say`${n} artis`,
    keys: t => splitArtists(t.artist).filter(a => a !== say('Tidak diketahui')).map(a => [norm(a), a]) },
  album: { label: say('Album##many'), none: say('Tanpa album'), count: n => say`${n} album`,
    keys: t => { const k = albumKey(t); return k ? [[k, t.album]] : []; } },
  genre: { label: say('Genre##many'), none: say('Tanpa genre'), count: n => say`${n} genre`, localOnly: true,
    keys: t => (t.genre ?? []).map(g => [norm(g), g]) },
  year: { label: say('Tahun##many'), none: say('Tanpa tahun'), count: n => say`${n} tahun`, localOnly: true,
    keys: t => (t.year ? [[String(t.year), String(t.year)]] : []) },
  folder: { label: say('Folder##many'), none: say('Tanpa folder'), count: n => say`${n} folder`, localOnly: true,
    keys: t => (t.path ? [[norm(dirOf(t.path)), baseOf(dirOf(t.path))]] : []) },
};

// Order inside a group: album songs by disc and track number; other groups by artist, then album.
const inAlbumOrder = (a, b) => (a.discNo || 0) - (b.discNo || 0) || (a.trackNo || 0) - (b.trackNo || 0) || byText(a.path || a.title, b.path || b.title);
const groupOrder = kind => kind === 'album' ? inAlbumOrder
  : (a, b) => byText(a.album || '', b.album || '') || inAlbumOrder(a, b);

function groupSongs(songs, kind) {
  const spec = KINDS[kind];
  const groups = new Map();
  for (const t of songs) {
    const keys = spec.keys(t);
    for (const [key, name] of keys.length ? keys : [['', spec.none]]) {
      let g = groups.get(key);
      if (!g) groups.set(key, g = { key, name, tracks: [] });
      g.tracks.push(t);
    }
  }
  const out = [...groups.values()];
  for (const g of out) {
    g.tracks.sort(groupOrder(kind));
    g.thumb = g.tracks.find(t => t.thumb)?.thumb ?? '';
    const artists = new Set(g.tracks.map(t => norm(t.albumArtist || splitArtists(t.artist)[0])));
    g.artist = kind !== 'album' ? '' : artists.size > 2 ? say('Berbagai artis') : (g.tracks[0].albumArtist || splitArtists(g.tracks[0].artist)[0] || '');
    if (kind === 'folder' && g.key) g.where = dirOf(g.tracks[0].path);
  }
  // Groups without a name go last; years newest first.
  return out.sort((a, b) => (!a.key) - (!b.key) || (kind === 'year' ? Number(b.key) - Number(a.key) : byText(a.name, b.name)));
}

/** The albums, artists and so on of a source. */
export const groupsOf = onceATurn((source, kind) => groupSongs(songsOf(source), kind));
export const albumsOf = () => groupsOf('all', 'album');

export const groupCard = (g, source, kind) => el('button.card' + (KINDS[kind].round ? '.round' : ''), { on: { click: () => go('group', { source, kind, key: g.key, name: g.name }) } },
  el('div.card-art', {}, cover(g.thumb), el('span.card-play', { title: say`Putar ${g.name}`, on: { click: e => { e.stopPropagation(); playList(g.tracks, 0, g.name); } } }, icon('play', { size: 18 }))),
  el('div.t', { textContent: g.name }), el('div.s', { textContent: [g.artist, say`${g.tracks.length} lagu`].filter(Boolean).join(' · ') }));

export const matches = (t, q) => [t.title, t.artist, t.album, ...(t.genre ?? [])].some(s => (s || '').toLowerCase().includes(q));

/** The library's page for a song's (first) artist or its album, if it has one. */
export function libraryGroup(t, kind) {
  const { keys } = KINDS[kind], [first] = keys(t);
  return first && songsOf('all').some(s => keys(s).some(([k]) => k === first[0])) ? { source: 'all', kind, key: first[0], name: first[1] } : null;
}

// ---- PC music scan -----------------------------------------------------------------------------
/** Liked songs, playlists and the rest keep a copy of a song: a scan can give its cover another file. */
function followCovers() {
  const thumbs = new Map(state.localTracks.map(t => [t.id, t.thumb]));
  const follow = list => { let n = 0; for (const t of list ?? []) if (t.kind === 'local' && thumbs.get(t.id) && t.thumb !== thumbs.get(t.id)) { t.thumb = thumbs.get(t.id); n++; } return n; };
  for (const key of ['liked', 'history', 'plays']) if (follow(state[key])) save(key);
  if (state.playlists.filter(p => follow(p.tracks)).length) { save('playlists'); emit('playlists'); }
  if (follow(player.queue)) emit('queue'); // it also writes the saved queue
}

let scanning = null, again = false;
/** Asked for during a scan, it looks once more: a file may have come in behind it. */
export function rescanLocal(onStatus = () => {}, { quiet = false } = {}) {
  if (scanning) { again = true; return scanning; }
  onStatus(say('Memindai…'));
  const off = api.local.onProgress(n => onStatus(say`Memindai… ${n} lagu`));
  const run = async () => {
    let asked, tracks;
    do { again = false; asked = [...state.localFolders]; tracks = await api.local.scan(asked); } while (again || state.localFolders.some(f => !asked.includes(f))); // added meanwhile
    state.localTracks = songsIn(tracks, state.localFolders); // and removed meanwhile
    save('localTracks');
    followCovers();
    if (state.localFolders.length && !quiet) toast(say`${state.localTracks.length} lagu ditemukan.`);
  };
  scanning = run()
    .catch(e => toast(say('Gagal memindai: ') + e.message))
    .finally(() => { off(); scanning = null; onStatus(''); rerender(); });
  return scanning;
}

// ---- Music folders -------------------------------------------------------------------------------
/** Where RythMe puts downloads. It always belongs to the library: no reset or removal takes it out. */
const ownFolder = () => state.downloadsLive?.dir ?? '';
/** Is this folder in the library, itself or inside another one? */
export const hasFolder = (dir, folders = state.localFolders) => songsIn([{ path: `${dir}\\x` }], folders).length > 0;
const otherFolders = () => state.localFolders.filter(f => f !== ownFolder());

/** Keep only these folders and RythMe's own, with their songs. Files stay on the PC; likes, playlists and history stay too. */
function keepFolders(folders, message) {
  if (ownFolder() && !hasFolder(ownFolder(), folders)) folders = [...folders, ownFolder()];
  const before = [state.localFolders, state.localTracks];
  const set = (f, t) => { state.localFolders = f; state.localTracks = t; save('localFolders'); save('localTracks'); rerender(); };
  set(folders, songsIn(state.localTracks, folders));
  toast(message, { ms: 8000, action: { label: say('Urungkan'), run: () => set([...new Set([...before[0], ...state.localFolders])], uniqueById([...before[1], ...state.localTracks])) } });
}
export const resetFolders = () => otherFolders().length
  ? keepFolders([], say('Folder lagu direset. Folder unduhan dan semua file lagu tetap ada.')) : toast(say('Tidak ada folder lain untuk direset.'));

let folderScroll = 0; // stay in place while folders are removed one after another
function folderList() {
  const counts = countIn(state.localTracks, state.localFolders);
  const list = el('div.folder-list', {}, ...group(say('Folder lagu'), ...state.localFolders.map((f, i) => rowEl('folder', baseOf(f.replace(/[\\/]+$/, '')), [f === ownFolder() ? say('Folder unduhan') : '', f, say`${counts[i]} lagu`].filter(Boolean).join(' · '), f === ownFolder() ? null : el('button.pill', {
    textContent: say('Hapus'), attrs: { 'aria-label': say`Hapus folder ${f} dari daftar` },
    on: { click: () => keepFolders(state.localFolders.filter(x => x !== f), say('Folder dihapus dari daftar. File lagunya tetap ada di PC.')) },
  })))));
  const box = list.lastElementChild;
  requestAnimationFrame(() => { box.scrollTop = folderScroll; box.addEventListener('scroll', () => { folderScroll = box.scrollTop; }); });
  return list;
}

// ---- The grouped list -----------------------------------------------------------------------------
const SORTS = [['', say('Urutan asli')], ['title', say('Judul A–Z')], ['artist', say('Artis A–Z')], ['album', 'Album A–Z'], ['duration', say('Terpanjang')]];
const view = {}; // per source: { kind, sort, q }

function groupedSongs(source) {
  const v = view[source] ??= { kind: 'song', sort: '', q: '' };
  const songs = songsOf(source);
  const hasLocal = songs.some(t => t.path);
  const kinds = [['song', say('Lagu')], ...Object.entries(KINDS).filter(([, k]) => !k.localOnly || hasLocal).map(([key, k]) => [key, k.label])];
  if (!kinds.some(([k]) => k === v.kind)) v.kind = 'song';

  const body = el('div');
  const tabs = segmented(kinds, v.kind, k => { v.kind = k; draw(); }, { cls: 'bright' });
  const sortSel = el('select.input.lib-sort', { attrs: { 'aria-label': say('Urutkan lagu') }, on: { change: e => { v.sort = e.target.value; draw(); } } },
    ...SORTS.map(([k, label]) => el('option', { value: k, textContent: label, selected: v.sort === k })));
  const search = el('input', { type: 'search', value: v.q, placeholder: say('Saring…'), attrs: { 'aria-label': say('Saring lagu') },
    on: { input: debounce(e => { v.q = e.target.value; draw(); }, 150) } });

  function draw() {
    sortSel.hidden = v.kind !== 'song';
    const q = v.q.trim().toLowerCase();
    const list = q ? songs.filter(t => matches(t, q)) : songs;
    if (!list.length) { fill(body, el('p.empty', { textContent: q ? say`Tidak ada lagu yang cocok dengan "${v.q.trim()}".` : offline() ? say('Belum ada lagu di sini yang tersimpan di PC.') : say('Belum ada lagu.') })); return; }
    if (v.kind === 'song') {
      const by = { title: (a, b) => byText(a.title, b.title), artist: (a, b) => byText(a.artist || '', b.artist || '') || byText(a.album || '', b.album || '') || inAlbumOrder(a, b),
        album: (a, b) => byText(a.album || '', b.album || '') || inAlbumOrder(a, b), duration: (a, b) => (b.duration || 0) - (a.duration || 0) }[v.sort];
      const sorted = by ? [...list].sort(by) : list;
      fill(body, trackList(sorted, { source: SOURCES[source].title, album: true }));
      return;
    }
    const spec = KINDS[v.kind];
    const groups = groupSongs(list, v.kind);
    const missing = spec.localOnly && v.kind !== 'folder' && !groups.some(g => g.key);
    fill(body,
      missing ? el('div.lib-note.surface', {}, el('span', { textContent: say`${spec.label} dibaca dari tag file lagu. Pindai ulang Musik di PC untuk membacanya.` }),
        state.localFolders.length ? el('button.pill', { textContent: say('Pindai ulang'), on: { click: e => { e.currentTarget.disabled = true; rescanLocal(); } } }) : null) : null,
      el('p.muted.lib-count', { textContent: `${spec.count(groups.length)} · ${say`${list.length} lagu`}` }),
      el('div.grid-cards' + (groups.length > 100 ? '.many' : ''), {}, groups.map(g => groupCard(g, source, v.kind))));
  }
  draw();
  return [el('div.lib-bar', {}, tabs, el('div.searchbox', {}, icon('search', { size: 17 }), search), sortSel), body];
}

// ---- Pages -------------------------------------------------------------------------------------------
const round = (ic, label, run, attrs) => { const b = iconBtn(ic, label, run, { cls: 'round' }); for (const [k, v] of Object.entries(attrs ?? {})) b.setAttribute(k, v); return b; };
export const lengthOf = sec => { const m = Math.round(sec / 60); return m < 60 ? say`${m} menit` : say`${Math.floor(m / 60).toLocaleString(locale)} jam ${m % 60} menit`; };

/** The top of a list: how many songs it has, as large as a title, over the cover of the song that plays. `line`: more about it, `more`: further buttons. */
function listTop(source, songs, line, ...more) {
  const { title } = SOURCES[source], seconds = songs.reduce((s, t) => s + (t.duration || 0), 0);
  return hero({
    kind: songs.length ? title : say('Pustaka'), title: songs.length ? say`${songs.length.toLocaleString(locale)} lagu` : title, sub: [seconds ? lengthOf(seconds) : '', line].filter(Boolean).join(' · '), art: artOfNow(songs.find(t => t.thumb)), cls: 'now-art.lib-list',
    actions: el('div.play-pair', {}, ...songs.length ? [playToggle(songs, title), round('shuffle', say('Acak'), () => playList(shuffled(songs), 0, title))] : [], ...more),
  });
}
const listOr = (source, songs, ic, hint) => (songs.length ? groupedSongs(source) : [blank(ic, hint)]);

registerPage('songs', () => {
  const songs = songsOf('all');
  return [listTop('all', songs, offline() ? say('Lagu di PC dan lagu yang sudah diunduh.') : say('Lagu di PC, lagu yang disukai, dan lagu di playlist kamu.')),
    ...listOr('all', songs, 'music', say('Belum ada lagu. Sukai lagu, buat playlist, atau tambahkan folder musik di PC.'))];
});

registerPage('liked', () => [listTop('liked', songsOf('liked')),
  ...(state.liked.length ? groupedSongs('liked') : [blank('heart', say('Ketuk ♡ di lagu mana pun untuk menyimpannya di sini.'))])]);

registerPage('history', () => [listTop('history', songsOf('history'), '', state.history.length ? round('trash', say('Hapus riwayat'), () => { const undo = clearHistory(); rerender(); undoToast(say('Riwayat dihapus.'), undo, ['history']); }) : null),
  ...(state.history.length ? groupedSongs('history') : [blank('clock', say('Lagu yang kamu putar akan muncul di sini.'))])]);

let foldersOpen = false; // stays while folders are taken out one after another
registerPage('local', () => {
  const songs = songsOf('local'), any = state.localFolders.length > 0, status = el('span.muted.lib-status', { attrs: { role: 'status' } }), told = s => { status.textContent = s; };
  const addFolder = async () => {
    const picked = await api.local.pickFolder();
    if (!picked.length) return;
    state.localFolders = [...new Set([...state.localFolders, ...picked])]; save('localFolders');
    rescanLocal(told);
  };
  const add = cls => el('button.pill' + cls, { on: { click: addFolder } }, icon('folder', { size: 16 }), say('Tambah folder'));
  const folders = any ? el('div.lib-folders', { hidden: !foldersOpen }, folderList(), el('div.row-center', {}, add(''),
    otherFolders().length ? el('button.pill', { on: { click: resetFolders } }, icon('trash', { size: 16 }), say('Reset folder')) : null)) : null;
  return [
    listTop('local', songs, any ? say`${state.localFolders.length} folder` : say('Belum ada folder musik.'), any ? null : add('.primary'),
      any ? round('refresh', say('Pindai ulang'), () => rescanLocal(told)) : null,
      any ? round('folder', say('Folder lagu'), e => { foldersOpen = !foldersOpen; folders.hidden = !foldersOpen; e.currentTarget.setAttribute('aria-expanded', String(foldersOpen)); }, { 'aria-expanded': String(foldersOpen) }) : null, status),
    folders,
    ...listOr('local', songs, 'folder', say('Tambahkan folder musikmu. Hampir semua format audio didukung, dari MP3 dan FLAC sampai ALAC, Dolby, WMA, APE, dan DSD. Lagu di PC bisa diputar tanpa internet.')),
  ];
});

// One artist, album, genre, year or folder from a source.
registerPage('group', ({ source, kind, key, name }) => {
  const spec = KINDS[kind];
  const g = groupSongs(songsOf(source), kind).find(x => x.key === key);
  if (!g) return [head(name), el('p.empty', { textContent: say('Tidak ada lagu lagi di sini.') })];
  const total = g.tracks.reduce((s, t) => s + (t.duration || 0), 0);
  const label = `${spec.label} · ${SOURCES[source].title}`;
  // An artist's page also lists that artist's albums from the same source.
  const albums = kind === 'artist' ? groupSongs(g.tracks, 'album').filter(a => a.key) : [];
  const yt = g.tracks.find(t => t.kind !== 'local' && (kind === 'artist' ? t.artistId : t.albumId));
  const online = !yt || offline() ? null : kind === 'artist'
    ? el('button.pill', { on: { click: () => go('artist', { item: { type: 'artist', id: yt.artistId, title: g.name } }) } }, icon('artist', { size: 16 }), say('Halaman artis'))
    : kind === 'album' ? el('button.pill', { on: { click: () => go('collection', { item: { type: 'album', id: yt.albumId, title: g.name } }) } }, icon('disc', { size: 16 }), say('Album lengkap')) : null;
  return [
    hero({
      kind: label, title: g.name, thumb: g.thumb, actions: playButtons(g.tracks, g.name, [online].filter(Boolean)),
      sub: [g.artist, g.where, say`${g.tracks.length} lagu`, total ? fmt(total) : ''].filter(Boolean).join(' · '),
    }),
    albums.length > 1 ? el('h2.section', { textContent: say('Album##many') }) : null,
    albums.length > 1 ? el('div.grid-cards', { style: 'margin-bottom:18px' }, albums.map(a => el('button.card', {
      on: { click: () => go('group', { source, kind: 'album', key: a.key, name: a.name }) } },
      cover(a.thumb), el('div.t', { textContent: a.name }), el('div.s', { textContent: say`${a.tracks.length} lagu` })))) : null,
    albums.length > 1 ? el('h2.section', { textContent: say('Lagu') }) : null,
    trackList(g.tracks, { source: g.name }),
  ];
});
