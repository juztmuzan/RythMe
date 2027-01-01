// What a song's menu opens: its details, its cover, and the pages of its album and artist.
import { offline } from './net.js';
import { isLiked, state } from './state.js';
import { el, cover, fmt, icon, iconBtn, original, proxied, savedToast, sheet, toast } from './ui.js';
import { findSpotifySong, unmatched } from './player.js';
import { go } from './views.js';
import { lengthOf, libraryGroup } from './groups.js';
import { mb } from './download-ui.js';
import { channelsLabel, codecName, kbps, kHz, ytCodec } from './quality.js';
import { say, locale } from './i18n.js';

const api = window.api;
const pathOf = t => (t.kind === 'local' ? t.path : state.downloads.get(t.id)?.path) ?? '';

// ---- Lihat info --------------------------------------------------------------------------
const names = v => String(v ?? '').replace(/;\s*/g, ', ');
const isrc = v => names(v).replace(/\b([A-Z]{2})-?([A-Z0-9]{3})-?(\d{2})-?(\d{5})\b/g, '$1-$2-$3-$4');
const long = { day: 'numeric', month: 'long', year: 'numeric' };
/** A whole date in words; a year, or whatever else a file says, as it is. */
const day = v => (/^\d{4}-\d\d-\d\d/.test(v) ? new Date(`${v.slice(0, 10)}T12:00`).toLocaleDateString(locale, long) : v);
const short = n => new Intl.NumberFormat(locale, { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 }).format(n); // 1,5 juta
const plain = s => String(s ?? '').trim().toLowerCase();

/** `f`: what is known about the song, `file`: where it lies, if it is on this PC. Each part: [name, rows]. */
function parts(t, f, file, plays) {
  const a = f.audio ?? {}, yt = f.youtube ?? {}, album = t.album || f.album, lists = state.playlists.filter(p => p.tracks.some(x => x.id === t.id)).map(p => p.name ?? p.title);
  return [
    [say('Rilis'), [
      [say('Album'), album], [say('Artis album'), plain(f.album_artist) !== plain(t.artist) && f.album_artist], [say('Tanggal rilis'), day(f.date)], [say('Genre'), names(f.genre)],
      [say('Trek #'), f.track], [say('Disk #'), f.disc], [say('Label'), names(f.label)], [say('Hak cipta'), String(f.copyright ?? '').replace(/^(.+?)\s+\1$/, '$1')], ['ISRC', isrc(f.isrc)],
    ]],
    [say('Pembuat'), [[say('Komposer'), names(f.composer)], [say('Penulis lirik'), names(f.lyricist)], [say('Produser'), names(f.producer)]]],
    [say('Suara'), [
      [say('Format'), [file ? file.split('.').pop().toUpperCase() : a.format, a.codec && codecName(a)].filter((v, i, all) => v && all.indexOf(v) === i).join(' · ')],
      [say('Bitrate'), a.bitrate && kbps(a.bitrate)], [say('Sample rate'), a.sampleRate && kHz(a.sampleRate)], [say('Bit depth'), a.bitsPerSample && `${a.bitsPerSample}-bit`], [say('Kanal##suara'), a.channels && channelsLabel(a.channels)],
    ]],
    ['YouTube', [[say('Ditonton'), yt.views && say`${yt.views.toLocaleString(locale)} kali`], [say('Diunggah'), day(yt.uploaded)], [say('Kanal'), yt.channel]]],
    [say('Kamu'), [
      [say('Pertama diputar'), plays.length && day(new Date(plays[0].ts).toLocaleDateString('sv'))], [say('Terakhir diputar##lagu'), plays.length && day(new Date(plays.at(-1).ts).toLocaleDateString('sv'))],
      [say('Lama didengar'), plays.length && lengthOf(plays.reduce((n, p) => n + (p.sec || 0), 0))], [say('Disukai'), isLiked(t.id) && say('Ya')], [say('Ada di playlist'), lists.join(', ')],
    ]],
    [say('File'), [[say('Ukuran file'), f.bytes && mb(f.bytes)], [say('Lokasi file'), file]]],
  ].map(([name, rows]) => [name, rows.filter(r => r[1])]).filter(([, rows]) => rows.length);
}

const found = new Map(); // what was looked up, while the app is open
export async function openInfo(t) {
  const file = pathOf(t), plays = state.plays.filter(p => p.id === t.id);
  const top = el('div.song-top'), facts = el('div.song-facts'), note = el('p.song-note', { attrs: { role: 'status' } });
  const folder = file && el('button.pill', { textContent: say('Tampilkan di folder'), on: { click: () => api.song.show(t.id).catch(e => toast(e.message)) } });
  let open = true, f = {};
  const about = el('small');
  const s = sheet(say('Detail'), el('div.song-info', {},
    el('div.song-card', {}, cover(t.thumb), el('div.lib-text', {}, el('strong', { textContent: t.title }), el('span', { textContent: t.artist }), about)),
    top, el('div.song-scroll', {}, facts, note), el('div.song-end', {}, folder, el('button.pill.primary', { textContent: say('Selesai'), on: { click: () => s.close() } }))),
  { cls: 'sheet-info', onClose: () => { open = false; } });
  // What the file says counts; the rest is filled in around it.
  const learn = more => {
    f = { ...more, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) };
    const length = f.duration || t.duration, a = f.audio;
    about.textContent = [t.album || f.album, /\d{4}/.exec(f.date)?.[0]].filter(Boolean).join(' · ');
    about.hidden = !about.textContent;
    top.replaceChildren(...[
      [length && fmt(length), say('Durasi')], [plays.length ? say`${plays.length} kali` : say('Belum pernah'), say('Kamu putar')],
      f.youtube?.views ? [short(f.youtube.views), say('Ditonton di YouTube')] : [a?.codec && [codecName(a), a.sampleRate && kHz(a.sampleRate)].filter(Boolean).join(' '), say('Suara')],
    ].filter(([v]) => v).map(([v, name]) => el('div', {}, el('b', { textContent: v }), el('small', { textContent: name }))));
    facts.replaceChildren(...parts(t, f, file, plays).map(([name, rows]) => el('section', {}, el('h3', { textContent: name }), el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: String(v) })])))));
  };
  learn({});
  let trouble = '';
  if (file) await api.song.info(t.id).then(learn, e => { trouble = note.textContent = e.message; folder.remove(); });
  // A song that is only a file on this PC is what its file says. One from YouTube can be looked up.
  if (!open || t.kind === 'local') return;
  if (offline()) { note.textContent = trouble || say('Data lainnya butuh internet.'); return; }
  note.textContent = say('Mencari data lagu…');
  const song = unmatched(t) ? await findSpotifySong(t).catch(() => null) ?? t : t;
  if (!found.has(song.id)) found.set(song.id, Promise.all([
    api.song.lookup(song),
    file || unmatched(song) ? null : api.yt.quality(song.id).then(q => q && { codec: ytCodec(q.codec), sampleRate: q.sampleRate, bitrate: q.bitrate, channels: q.channels, format: /audio\/(\w+)/.exec(q.codec)?.[1].replace('mp4', 'm4a').toUpperCase() }, () => null),
  ]));
  const [more, audio] = await found.get(song.id).catch(() => { found.delete(song.id); return []; });
  if (more) learn({ ...more, audio });
  note.textContent = trouble || (!more ? say('Data lagunya gagal dicari. Coba lagi sebentar.')
    : more.version && Math.abs(more.version.duration - (t.duration || more.duration)) > 3 ? say`Rilis dan pembuatnya dari versi lagunya (${fmt(more.version.duration)}).` : !f.date && !f.composer && !f.copyright ? say('Data rilis lagu ini tidak ditemukan.') : '');
}

// ---- Lihat sampul --------------------------------------------------------------------------
const EXT = { 'image/png': 'png', 'image/webp': 'webp' };
/** The cover alone on black, as large as the window and the picture allow. */
export function openCover(t) {
  const img = el('img', { alt: t.album || t.title, src: proxied(t.thumb), on: { load: () => img.style.setProperty('--ratio', img.naturalWidth / img.naturalHeight) } });
  let shown = '';
  // At first the picture the app already has; the original takes its place when it is here.
  const best = (async () => {
    for (const url of new Set([original(t.thumb), t.thumb])) {
      const r = await fetch(proxied(url)).catch(() => null);
      if (r?.ok) return r.blob();
    }
    throw new Error(say('Gambar tidak bisa dimuat.'));
  })();
  best.then(blob => {
    if (!open) return;
    const next = new Image();
    next.src = shown = URL.createObjectURL(blob);
    return next.decode().then(() => { img.src = shown; });
  }).catch(e => console.warn('cover', e.message));
  const save = el('button.pill.primary', { attrs: { 'aria-label': say('Simpan sampul') }, on: { click: async () => {
    save.disabled = true; // one window that asks where
    try {
      const blob = await best, ext = EXT[blob.type] ?? 'jpg', name = [t.artist, t.album || t.title].filter(Boolean).join(' - ').replace(/[\\/]/g, '_').slice(0, 100);
      savedToast(await api.file.save(`${name}.${ext}`, await blob.arrayBuffer(), [{ name: say('Gambar'), extensions: [ext] }]), say('Sampul disimpan.'));
    } catch (e) { toast(e.message); }
    save.disabled = false;
  } } }, icon('save', { size: 18 }), say('Simpan'));
  const about = el('div.cover-about', {}, el('span.cover-names', {}, el('strong', { textContent: t.title }), t.artist ? el('small', { textContent: t.artist }) : null), save);
  let open = true;
  const s = sheet(say('Sampul'), [img, iconBtn('x', say('Tutup'), () => s.close()), about], { bare: true, cls: 'cover-view', onClose: () => {
    open = false;
    setTimeout(() => URL.revokeObjectURL(shown), 400); // faded out by then
    api.app.theme(document.body.classList.contains('theme-dark') ? 'dark' : 'light');
  } });
  s.panel.addEventListener('click', e => { if (e.target === s.panel) s.close(); });
  api.app.theme('dark'); // the window's own buttons are light on black
}

// ---- Ke album, Ke artis ----------------------------------------------------------------------
/** `kind`: artist | album. The page on YouTube Music, or the songs in the library when the song is a file on this PC. */
export async function openPageOf(t, kind) {
  const key = `${kind}Id`;
  let from = t;
  // Some lists only keep a song's names (downloads, Spotify): look the song up.
  if (t.kind !== 'local' && !t[key] && !offline()) from = await (unmatched(t) ? findSpotifySong(t) : api.yt.match(t.title, t.artist, t.duration)).catch(() => null) ?? t;
  if (t.kind !== 'local' && from[key] && !offline()) { go(kind === 'artist' ? 'artist' : 'collection', { item: { type: kind, id: from[key], title: from[kind] } }); return; }
  const group = libraryGroup(state.localTracks.find(x => x.id === t.id) ?? t, kind);
  if (group) go('group', group);
  else toast(kind === 'artist' ? say('Halaman artisnya tidak ditemukan.') : say('Albumnya tidak ditemukan.'));
}
