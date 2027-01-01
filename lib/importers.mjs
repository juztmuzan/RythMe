// Bring playlists in from YouTube, Spotify, Apple Music, CSV and M3U files.
// Each importer returns { title, thumb, items: [{ title, artist, duration, path? }] };
// matching items to playable songs happens in matchAll(). Only YouTube's are songs already: { title, thumb, tracks }.
import path from 'node:path';
import { album, match, playlist } from './youtube.mjs';
import { nameParts } from './local.mjs';
import { say } from './i18n.mjs';
import { fetch } from './net.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36';
const get = async url => {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en' } });
  if (!r.ok) throw new Error(say`Halaman tidak bisa dibuka (${r.status}).`);
  return r.text();
};

// ---- YouTube and YouTube Music (public and unlisted playlists, albums) ---------
const YOUTUBE = /^(?:(?:www|m|music)\.)?youtube\.com$|^youtu\.be$/;
const address = link => { const l = String(link).trim(); try { return new URL(/^https?:\/\//i.test(l) ? l : `https://${l}`); } catch { return null; } };
export const isYouTube = link => YOUTUBE.test(address(link)?.hostname ?? '');
/** What a YouTube link leads to: { type: 'playlist' | 'album', id }. Throws, in words for the user, when that can't be brought in. */
export function youtubeTarget(link) {
  const url = address(link), browse = /^\/browse\/(VL)?([\w-]+)/.exec(url.pathname);
  if (browse?.[2].startsWith('MPRE')) return { type: 'album', id: browse[2] };
  const id = (url.searchParams.get('list') ?? (browse?.[1] && browse[2]) ?? '').replace(/^VL/, '');
  if (/^(LM|LL|WL)$/.test(id)) throw new Error(say('Daftar itu hanya bisa dibuka oleh akunmu. Di YouTube Music, masukkan lagunya ke playlist baru yang tidak publik, lalu tempel tautannya.'));
  if (/^RD(?!CLAK)/.test(id)) throw new Error(say('Mix YouTube selalu berubah, jadi tidak bisa diimpor. Tempel tautan playlist atau album.')); // RDCLAK: the playlists YouTube Music makes itself
  if (/^[\w-]{10,}$/.test(id)) return { type: 'playlist', id };
  if (url.searchParams.has('v') || url.hostname === 'youtu.be' || /^\/shorts\//.test(url.pathname)) throw new Error(say('Itu tautan satu lagu. Tempel tautan playlist atau album.'));
  throw new Error(say('Tautan YouTube itu bukan playlist atau album.'));
}
export async function youtubeLink(link) {
  const { type, id } = youtubeTarget(link);
  const list = type === 'album' ? await album(id) : await playlist(id, 5000); // 5000: as long as YouTube lets one become
  if (!list.tracks.length) throw new Error(say('Tidak ada lagu di sana. Pastikan playlist-nya publik atau tidak publik (unlisted), bukan pribadi.'));
  // The link that YouTube Music shares for an album (OLAK…) leads to its songs alone, without name or cover.
  const [first] = list.tracks, name = list.title.replace(/^Album - /, '') || (id.startsWith('OLAK') && first.album) || 'YouTube';
  return { title: name, thumb: list.thumb || first.thumb, tracks: list.tracks, missing: Array(list.gone ?? 0).fill('') };
}

// ---- Spotify (public links, via the embed page) -----------------------------
export async function spotifyLink(link) {
  const m = String(link).match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album|track)\/([A-Za-z0-9]+)/);
  if (!m) throw new Error(say('Tautan Spotify tidak dikenali. Gunakan tautan playlist, album, atau lagu.'));
  const html = await get(`https://open.spotify.com/embed/${m[1]}/${m[2]}`);
  const data = html.match(/<script id="__NEXT_DATA__" type="application\/json">(.+?)<\/script>/s);
  if (!data) throw new Error(say('Spotify tidak mengirim daftar lagu. Pastikan playlist-nya publik.'));
  let e;
  try { e = JSON.parse(data[1]).props.pageProps.state.data.entity; } catch { /* the page is made differently now */ }
  if (!e) throw new Error(say('Spotify tidak mengirim daftar lagu. Pastikan playlist-nya publik.'));
  const thumb = e.coverArt?.sources?.at(-1)?.url ?? e.visualIdentity?.image?.at(-1)?.url ?? '';
  const list = e.trackList ?? [{ title: e.name, subtitle: e.artists?.map(a => a.name).join(', '), duration: e.duration }];
  return {
    title: e.name ?? 'Spotify',
    thumb,
    items: list.map(t => ({ title: t.title, artist: t.subtitle ?? '', duration: Math.round((t.duration ?? 0) / 1000) })),
  };
}

// ---- Apple Music (public album/playlist pages) -------------------------------
export async function appleLink(link) {
  if (!/^https:\/\/([\w-]+\.)?music\.apple\.com\//.test(link)) throw new Error(say('Tautan Apple Music tidak dikenali.'));
  const html = await get(link);
  const ld = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.+?)<\/script>/gs)]
    .map(x => { try { return JSON.parse(x[1]); } catch { return null; } }).filter(Boolean);
  const page = ld.find(d => /MusicAlbum|MusicPlaylist/.test(d['@type'])) ?? {};
  const pageArtist = [page.byArtist].flat().filter(Boolean).map(a => a.name).join(', ');
  const ser = html.match(/id="serialized-server-data">(.+?)<\/script>/s);
  const items = [];
  if (ser) {
    const walk = n => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (n.title && n.contentDescriptor?.kind === 'song' && typeof n.duration === 'number') {
        const artist = n.artistName ?? n.subtitleLinks?.map(l => l.title).join(', ') ?? pageArtist;
        items.push({ title: n.title, artist: artist || pageArtist, duration: Math.round(n.duration / 1000) });
        return;
      }
      Object.values(n).forEach(walk);
    };
    try { walk(JSON.parse(ser[1])); } catch { /* the page is made differently now */ }
  }
  if (!items.length) {
    for (const t of [page.track ?? page.tracks ?? []].flat()) items.push({ title: t.name, artist: pageArtist, duration: 0 });
  }
  if (!items.length) throw new Error(say('Tidak menemukan lagu di halaman Apple Music itu.'));
  const thumb = String(page.image ?? '').replace(/\d+x\d+bb/, '600x600bb');
  return { title: page.name ?? 'Apple Music', thumb, items };
}

/** A playlist file as text. Old programs write .m3u in the Windows alphabet, not in UTF-8: "é" would be lost, and with it the file. */
export function decodeText(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'windows-1252').decode(bytes); }
}

// ---- Files --------------------------------------------------------------------
export function parseCsv(textIn, fileName) {
  // What separates the columns: whichever the first line, the one with the names, has most of.
  const first = textIn.split(/\r?\n/).find(r => r.trim()) ?? '';
  const sep = [',', ';', '\t'].map(c => [c, first.replace(/"[^"]*"/g, '').split(c).length]).sort((x, y) => y[1] - x[1])[0][0];
  const rows = [];
  let row = [], cur = '', q = false;
  const cell = () => { row.push(cur.replace(/\s+/g, ' ').trim()); cur = ''; };
  const end = () => { cell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < textIn.length; i++) { // a cell in quotes may hold separators and line ends
    const c = textIn[i];
    if (q) { if (c === '"' && textIn[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"' && !cur.trim()) q = true;
    else if (c === sep) cell();
    else if (c === '\n') end();
    else cur += c;
  }
  end();
  if (!rows.length) return { title: fileName, items: [] };
  const head = rows[0].map(h => h.toLowerCase());
  const col = names => head.findIndex(h => names.some(n => h.includes(n)));
  let ti = col(['track name', 'title', 'judul', 'name', 'song']);
  let ai = col(['artis', 'penyanyi']);
  const di = col(['duration', 'durasi']);
  const hasHeader = ti >= 0 || ai >= 0;
  if (!hasHeader) { ti = 0; ai = 1; }
  const items = rows.slice(hasHeader ? 1 : 0).map(r => {
    let d = di >= 0 ? Number(r[di]) || 0 : 0;
    if (d > 10000) d = Math.round(d / 1000); // milliseconds
    return { title: r[ti] ?? '', artist: ai >= 0 ? r[ai] ?? '' : '', duration: d };
  }).filter(i => i.title);
  return { title: fileName.replace(/\.[^.]+$/, ''), items };
}

export function parseM3u(textIn, fileName, baseDir) {
  const items = [];
  let pending = null;
  for (const raw of textIn.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const inf = line.match(/^#EXTINF:(-?\d+)[^,]*,(.*)$/);
    if (inf) {
      const [artist, title] = nameParts(inf[2]);
      pending = { title: title.trim(), artist: artist.trim(), duration: Math.max(0, Number(inf[1])) };
      continue;
    }
    if (line.startsWith('#')) continue;
    const isUrl = /^[a-z]+:\/\//i.test(line);
    const file = isUrl ? '' : path.resolve(baseDir, line);
    const base = path.basename(line).replace(/\.[^.]+$/, '');
    const guess = nameParts(base);
    items.push({ ...(pending ?? { title: guess[1].trim(), artist: guess[0].trim(), duration: 0 }), path: file });
    pending = null;
  }
  return { title: fileName.replace(/\.[^.]+$/, ''), items };
}

/** Match imported items to playable YouTube Music songs, a few at a time. */
export async function matchAll(items, onProgress) {
  const out = new Array(items.length).fill(null);
  let done = 0;
  const queue = items.map((it, i) => [it, i]);
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [it, i] = job;
      try { out[i] = await match(it.title, it.artist, it.duration); } catch { out[i] = null; }
      onProgress?.(++done, items.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return { tracks: out.filter(Boolean), missing: items.filter((_, i) => !out[i]).map(i => `${i.artist} - ${i.title}`) };
}
