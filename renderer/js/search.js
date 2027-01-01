// The Cari page: the words stand as large as a title, over the cover of the song that plays. Under them what to look for, then your past
// searches or, while typing, what others look for. Below: the results, or everything there is to browse (explore.js).
import { state, save } from './state.js';
import { playList } from './player.js';
import { el, icon, iconBtn, cover, large, debounce, fill, segmented } from './ui.js';
import { registerPage, go, section, seeAll, card, row, trackList, openItem, canPlay, playItem } from './views.js';
import { songsOf, matches } from './groups.js';
import { artOfNow } from './home.js';
import { browse } from './explore.js';
import './artist.js'; // registers the page of an artist
import { offline, checkNet } from './net.js';
import { moves, GLIDE } from './motion.js';
import { say, lang } from './i18n.js';

const api = window.api;
const KINDS = [['all', say('Semua')], ['song', say('Lagu')], ['album', say('Album##many')], ['artist', say('Artis##many')], ['playlist', say('Playlist##many')], ['video', say('Video##many')], ['podcast', say('Podcast##many')]];
let last = { q: '', type: 'all', results: null }; // results: { items, versions } of one kind, or everything of YT.searchAll. versions: covers, karaoke and the like

/** Opens the page with an answer to `q`. */
export function searchFor(q) { last = { q, type: 'all', results: null }; go('search'); }

/** "354M monthly audience" or "22.1K subscribers", as YouTube Music writes it in English. */
const audience = about => {
  const [, n, unit, what] = /^([\d.]+)([KMB]?) (monthly audience|subscribers?)$/.exec(about ?? '') ?? [];
  if (!n) return about;
  const count = lang === 'id' ? n.replace('.', ',') + { '': '', K: ' rb', M: ' jt', B: ' M' }[unit] : n + unit;
  return what === 'monthly audience' ? say`${count} pendengar per bulan` : say`${count} subscriber`;
};

registerPage('search', () => {
  const input = el('input.find-input', { type: 'search', placeholder: say('Cari lagu, artis, atau lirik'), value: last.q, attrs: { 'aria-label': say('Cari') }, autocomplete: 'off', spellcheck: false });
  const clear = iconBtn('x', say('Hapus tulisan'), () => { input.value = ''; emptied(); input.focus(); }, { cls: 'round find-clear' });
  const words = el('div.find-words'), results = el('div.find-results');
  const tabs = segmented(KINDS, last.type, type => { last.type = type; last.results = null; if (input.value.trim()) run(); }, { cls: 'bright' });
  const kind = type => { tabs.show(type); last.type = type; run(); document.querySelector('#view').scrollTo({ top: 0, behavior: moves() ? 'smooth' : 'instant' }); };
  const source = () => say`Pencarian "${last.q}"`;
  const fit = () => { input.classList.toggle('long', input.value.length > 24); clear.hidden = !input.value; };

  let token = 0;
  const emptied = () => { token++; last.q = ''; last.results = null; fit(); past(); showBrowse(); };
  const run = async () => {
    const q = input.value.trim();
    if (!q) { emptied(); return; }
    fit();
    last.q = q;
    if (state.settings.keepSearches) { state.searches = [q, ...state.searches.filter(s => s !== q)].slice(0, 12); save('searches'); }
    const my = ++token, { type } = last;
    if (offline()) { last.results = null; show({ items: songsOf('all').filter(t => matches(t, q.toLowerCase())).slice(0, 100) }); return; } // the songs on this PC
    others(q);
    fill(results, el('div.skeleton', { attrs: { role: 'status', 'aria-label': say('Mencari') } }, ...Array.from({ length: 8 }, () => el('div.sk-row', {}, el('i'), el('span', {}, el('i'), el('i'))))));
    try {
      const found = type === 'all' ? await api.yt.all(q) : type === 'song' ? await api.yt.songs(q).then(r => ({ items: r.songs, versions: r.versions })) : { items: await api.yt.search(q, type) };
      if (my !== token) return;
      last.results = found;
      show(found);
    } catch {
      checkNet();
      if (my === token) fill(results, el('p.empty', { textContent: say('Pencarian gagal. Periksa koneksi internet lalu coba lagi.') }));
    }
  };

  // ---- Results ----
  const nothing = () => el('p.empty', { textContent: say`Tidak ada hasil untuk "${last.q}". Coba kata lain.` });
  const show = found => {
    head.classList.add('answered');
    fill(results, ...found.items ? ofOneKind(found) : ofEveryKind(found));
    if (moves()) results.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: GLIDE });
  };
  const ofOneKind = ({ items, versions = [] }) => {
    const tracks = items.filter(i => i.type === 'track'), cards = items.filter(i => i.type !== 'track');
    return [
      !items.length ? nothing() : null,
      cards.length ? el('div.grid-cards', {}, ...cards.map(card)) : null,
      tracks.length ? trackList(tracks, { source: source() }) : null,
      versions.length ? section(say('Cover, remix, dan judul yang sama')) : null,
      versions.length ? trackList(versions, { source: source() }) : null,
    ];
  };
  /** The best answer large, with songs beside it, and a row of each other kind. */
  const ofEveryKind = ({ page, songs: found, versions, ...more }) => {
    const songs = found.length < 6 ? [...found, ...versions] : found; // a song with one original: its covers fill the list
    const best = page ?? songs[0], part = (type, items, list) => (items.length ? [section(KINDS.find(k => k[0] === type)[1], null, seeAll(say`Lihat semua: ${KINDS.find(k => k[0] === type)[1]}`, () => kind(type))), list(items)] : []);
    if (!best && !Object.values(more).some(l => l?.length)) return [nothing()];
    const play = !page ? () => playList(songs, 0, source()) : canPlay(page) ? () => playItem(page) : songs.length ? () => playList(songs, 0, source()) : null;
    const names = { artist: say('Artis'), album: 'Album', playlist: 'Playlist', podcast: 'Podcast', track: say('Lagu##one') };
    return [
      best ? el('div.find-best', {}, el('div', {}, section(say('Hasil teratas')),
        el('div.top-song.best', {}, cover(large(best.thumb)), el('button.best-open', { attrs: { 'aria-label': best.title }, on: { click: () => (page ? openItem(page) : play()) } }),
          el('b', { textContent: best.title }), el('small', { textContent: [names[best.type], best.artist || audience(best.subtitle)].filter(Boolean).join(' · ') }),
          play ? el('button.card-play', { attrs: { 'aria-label': say`Putar ${best.title}` }, on: { click: play } }, icon('play', { size: 18 })) : null)),
        songs.length > (page ? 0 : 1) ? el('div', {}, section(say('Lagu'), null, seeAll(say('Lihat semua lagu'), () => kind('song'))), trackList(songs, { source: source(), from: page ? 0 : 1, to: page ? 5 : 6 })) : null) : null,
      ...part('artist', more.artists, row), ...part('album', more.albums, row), ...part('playlist', more.playlists, row),
      ...part('video', more.videos, l => trackList(l, { source: source(), to: 4 })), ...part('podcast', more.podcasts, row),
    ];
  };

  // ---- Words to press: your past searches, or what others look for ----
  const forget = (pill, s) => {
    state.searches = state.searches.filter(x => x !== s); save('searches');
    const done = () => { if (state.searches.length) pill.remove(); else past(); };
    if (!moves()) { done(); return; }
    pill.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.8)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.then(done);
  };
  const ask = s => { input.value = s; run(); };
  const past = () => {
    sel = -1;
    fill(words, ...state.searches.map(s => {
      const pill = el('span.past-pill', {}, el('button.past-q', { title: s, on: { click: () => ask(s) } }, icon('clock', { size: 16 }), el('span', { textContent: s })),
        iconBtn('x', say`Hapus pencarian ${s}`, () => forget(pill, s), { size: 14 }));
      return pill;
    }), state.searches.length ? el('button.link', { textContent: say('Hapus semua'), on: { click: () => { state.searches = []; save('searches'); past(); } } }) : null);
  };
  let sel = -1;
  const others = async q => {
    if (offline()) { fill(words); return; }
    const list = await api.yt.suggest(q).catch(() => []);
    if (input.value.trim() !== q || !input.isConnected) return;
    sel = -1;
    fill(words, ...list.filter(s => s.toLowerCase() !== q.toLowerCase()).slice(0, 8).map(s => el('button.past-q.word', { on: { click: () => ask(s) } }, icon('search', { size: 15 }), el('span', { textContent: s }))));
  };
  const typing = debounce(() => { const q = input.value.trim(); if (q && q !== last.q) others(q); }, 220);

  const showBrowse = () => { head.classList.remove('answered'); fill(results, ...browse()); };
  input.addEventListener('input', () => { fit(); if (!input.value.trim()) emptied(); else typing(); });
  input.addEventListener('keydown', e => {
    const list = [...words.querySelectorAll('.past-q')];
    if (e.key === 'Enter') { e.preventDefault(); if (sel >= 0 && list[sel]) input.value = list[sel].textContent; run(); return; }
    if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); input.value = ''; emptied(); return; }
    if (!list.length || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    sel = e.key === 'ArrowDown' ? (sel + 1) % list.length : (sel <= 0 ? list.length : sel) - 1;
    list.forEach((b, i) => b.classList.toggle('sel', i === sel));
    list[sel].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  const head = el('section.hero.now-art.find', {}, artOfNow(songsOf('history').find(t => t.thumb)),
    el('div.hero-text', {}, el('h1', { textContent: say('Cari') }), el('div.find-line', {}, input, clear), offline() ? null : tabs));
  fit();
  if (!last.q) { past(); showBrowse(); } else if (last.results && !offline()) { others(last.q); show(last.results); } else run();
  setTimeout(() => input.focus({ preventScroll: true }), 30);
  return [head, words, results];
});
