// YouTube Music catalog access: search, browse pages, radio and fallbacks.
// Playback itself happens in the official embedded player (renderer).
import { fetch } from './net.mjs';
import { originals, plays, heard } from './originals.mjs';
import { artistPage, allRows, USUAL, listPart } from './artist-page.mjs';
import { videoOf } from './song-tags.mjs';
import { SHIPPED } from './yt-module.mjs';

// The library is large: the window doesn't wait for it.
let library, load = () => import(SHIPPED);
/** Another place to load it from (yt-module.mjs keeps a newer copy); before the first use. */
export function useLibrary(from) { load = from; }
const Innertube = () => (library ??= load().then(({ Innertube, Parser }) => {
  // It skips what it doesn't know in YouTube's answers and reports it with a link from its package.json. The
  // installer is built without that link, and looking it up broke whole searches: a line of our own instead.
  Parser.setParserErrorHandler(({ error_type, classname, error }) => console.warn('YouTube answer:', error_type, classname, error?.message ?? ''));
  return Innertube;
}));
const create = async options => (await Innertube()).create({ generate_session_locally: true, fetch, ...options });
export const warmUp = () => Innertube().catch(e => { library = undefined; console.error('YouTube library', e); });

// Another way to the same answers (yt-backup.mjs), for when YouTube has changed and the library fails or finds nothing.
let backup = null;
export function useBackup(other) { backup = other; }
const answered = new Set(); // what the library has had an answer to: after that, nothing found is the answer
const unreachable = e => [e?.message, e?.cause?.message].includes('fetch failed'); // no internet: no way around that
function backed(name, ask, filled) {
  return async (...args) => {
    const what = `${name} ${args[1] ?? ''}`;
    let answer, failure = null;
    try {
      answer = await ask(...args);
      if (filled(answer)) { answered.add(what); return answer; }
    } catch (e) { failure = e; }
    if (backup && !(failure ? unreachable(failure) : answered.has(what))) {
      console.warn(`YouTube ${name}: the backup is asked,`, failure?.message ?? 'nothing was found');
      const other = await backup[name](...args).catch(e => { console.warn('backup:', e.message); return null; });
      if (other && (filled(other) || (failure && Array.isArray(other)))) return other; // an empty list is an answer, an empty page isn't
    }
    if (failure) throw failure;
    return answer;
  };
}
const some = list => list?.length > 0;

let ytPromise;
const yt = () => (ytPromise ??= create({ retrieve_player: false })
  .catch(e => { ytPromise = undefined; throw e; }));

// YouTube tells about a single song only when asked with the number of its current player script. The library reads
// that whole script for it, which takes some 240 MB for a while; the number is all we need, as we never open streams.
export const stampIn = script => Number(/\bsignatureTimestamp:(\d{5})\b/.exec(script)?.[1]) || null;
async function findPlayer() {
  const get = async path => { const r = await fetch('https://www.youtube.com' + path); if (!r.ok) throw new Error(`YouTube ${r.status}`); return r.text(); };
  try {
    const id = /player\\?\/([0-9a-f]{8})\b/.exec(await get('/iframe_api'))[1];
    const stamp = stampIn(await get(`/s/player/${id}/player_es6.vflset/en_US/base.js`));
    if (stamp) return { signature_timestamp: stamp };
  } catch { /* the script looks different now */ }
  return (await create()).session.player; // the library's own, thorough way
}
let playerPromise;
async function songInfo(videoId) {
  const client = await yt();
  client.session.player ??= await (playerPromise ??= findPlayer().catch(e => { playerPromise = undefined; throw e; }));
  return client.getInfo(videoId);
}
// The catalog client picks a light Player (only the signatureTimestamp) so it starts fast; a
// stream URL still has to be deciphered, which needs the full Player. The download service
// gets its own client that keeps one.
let downloadYtPromise;
const downloadYt = () => (downloadYtPromise ??= create().catch(e => { downloadYtPromise = undefined; throw e; }));
/** A getInfo whose Player can decipher stream URLs. The IOS client's audio formats come with a
 *  plain `url` (no po_token needed), which the WEB client stopped giving in late 2026. */
export async function getInfo(videoId) {
  return (await downloadYt()).getInfo(videoId, { client: 'IOS' });
}

const text = v => (v == null ? '' : typeof v === 'string' ? v : v.toString?.() ?? String(v.text ?? ''));
export const bestThumb = t => {
  const list = t?.contents ?? t?.thumbnails ?? t ?? [];
  if (!Array.isArray(list) || !list.length) return '';
  const url = [...list].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0].url ?? '';
  // Ask Google's image CDN for a larger square cover where the URL allows it.
  return url.replace(/=w\d+-h\d+/, '=w544-h544');
};
const names = arr => (arr ?? []).map(a => a?.name ?? text(a)).filter(Boolean).join(', ');
const secs = d => (typeof d === 'number' ? d : d?.seconds ?? 0);

/** Normalize any list/card node into one of our plain item shapes. */
export function normalize(n, fallback = {}) {
  if (!n) return null;
  const kind = n.item_type ?? (n.video_id ? 'song' : undefined);
  const id = n.id ?? n.video_id ?? n.endpoint?.payload?.browseId ?? n.endpoint?.payload?.videoId;
  const title = text(n.title ?? n.name);
  const thumb = bestThumb(n.thumbnail ?? n.thumbnails) || fallback.thumb || '';
  if (!id || !title) return null;
  switch (kind) {
    case 'song': case 'video': case 'episode': case 'non_music_track':
      return {
        type: 'track', kind: kind === 'episode' ? 'episode' : kind === 'video' ? 'video' : 'song',
        id, title,
        artist: names(n.artists) || names(n.authors) || text(n.author?.name ?? n.author) || fallback.artist || text(n.subtitle).split(' • ')[0],
        artistId: n.artists?.[0]?.channel_id ?? n.authors?.[0]?.channel_id ?? '',
        album: n.album?.name ?? fallback.album ?? '',
        albumId: n.album?.id ?? fallback.albumId ?? '',
        duration: secs(n.duration),
        thumb,
      };
    case 'album':
      return { type: 'album', id, title, artist: names(n.artists) || text(n.author?.name) || text(n.subtitle), year: n.year ?? '', thumb };
    case 'artist':
    case 'library_artist':
      return { type: 'artist', id, title, subtitle: text(n.subtitle ?? n.subscribers), thumb };
    case 'playlist':
    case 'podcast':
    case 'podcast_show':
      return { type: kind === 'playlist' ? 'playlist' : 'podcast', id, title, artist: text(n.author?.name ?? n.author) || text(n.subtitle) || names(n.authors), thumb };
    default:
      return null;
  }
}
const list = (arr, fb) => (arr ?? []).map(n => normalize(n, fb)).filter(Boolean);

const KINDS = new Set(['song', 'video', 'episode', 'non_music_track']);
export const search = backed('search', async (query, type = 'song') => {
  if (type === 'podcast') {
    // Typed podcast search isn't exposed; the general search mixes shows and episodes in.
    const res = await (await yt()).music.search(query);
    return list((res.contents ?? []).flatMap(s => s.contents ?? []))
      .filter(i => i.type === 'podcast' || i.kind === 'episode');
  }
  if (type === 'featured') { // playlists YouTube Music makes itself; the library has no word for them
    const { data } = await (await yt()).actions.execute('/search', { query, params: 'EgeKAQQoADgBagwQDhAKEAMQBRAJEAQ%3D', client: 'YTMUSIC' }), found = [];
    JSON.stringify(data, (_, v) => {
      const x = v?.musicResponsiveListItemRenderer, id = x?.navigationEndpoint?.browseEndpoint?.browseId, title = x?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text;
      if (/^VL/.test(id) && title) found.push({ type: 'playlist', id, title: title.trim(), artist: 'YouTube Music', thumb: bestThumb(x.thumbnail?.musicThumbnailRenderer?.thumbnail) });
      return v;
    });
    return found;
  }
  const res = await (await yt()).music.search(query, { type });
  if (type === 'song' && res.songs?.contents?.length) return res.songs.contents.map(n => {
    const [, about, count] = (n.flex_columns ?? []).map(c => text(c.title)), song = normalize({ ...n, item_type: KINDS.has(n.item_type) ? n.item_type : 'song' }); // some come without a kind it knows
    if (!song) return null;
    song.artist ||= (about ?? '').split(' • ')[0]; // an artist without a page of their own
    heard.set(song, plays(count));
    return song;
  }).filter(Boolean);
  const shelf = { song: res.songs, video: res.videos, album: res.albums, artist: res.artists, playlist: res.playlists, podcast: res.podcasts, episode: res.episodes }[type];
  const items = (shelf?.contents ?? res.contents?.flatMap(s => s.contents ?? []) ?? []).map(n => {
    const item = normalize(n);
    if (item && type === 'video') heard.set(item, plays((n.flex_columns ?? []).map(c => text(c.title)).join(' • ').split(' • ').findLast(w => /\bviews?\b/i.test(w))));
    return item;
  }).filter(Boolean);
  // MusicResponsiveListItem from a typed search may lack item_type; trust the filter.
  if (!items.length && shelf?.contents?.length) {
    return shelf.contents.map(n => normalize({ ...n, item_type: type === 'podcast' ? 'podcast' : type }, {})).filter(Boolean);
  }
  return items;
}, some);

/** Songs by their ids, as a queue shows them: with length, album and every artist. */
async function byIds(ids) {
  const r = await (await yt()).actions.execute('/music/get_queue', { videoIds: ids, client: 'YTMUSIC' }), run = v => (v?.runs ?? []).map(x => x.text).join('');
  return (r.data.queueDatas ?? []).map(({ content: c }) => c?.playlistPanelVideoRenderer ?? c?.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer).filter(v => v?.videoId).map(v => {
    const about = v.longBylineText?.runs ?? [], page = kind => about.filter(x => x.navigationEndpoint?.browseEndpoint?.browseId?.startsWith(kind)), [artist] = page('UC'), [album] = page('MPRE');
    return {
      type: 'track', kind: 'song', id: v.videoId, title: run(v.title), artist: run(v.longBylineText).split(' • ')[0], artistId: artist?.navigationEndpoint.browseEndpoint.browseId ?? '',
      album: album?.text ?? '', albumId: album?.navigationEndpoint.browseEndpoint.browseId ?? '', duration: run(v.lengthText).split(':').reduce((sum, n) => sum * 60 + (Number(n) || 0), 0), thumb: bestThumb(v.thumbnail),
    };
  });
}

/** The general answer to a search: { top, more }, its best answer and the songs in it, as { track, plays }. */
async function general(query) {
  const res = await (await yt()).music.search(query), top = bestOf(res);
  const counts = new Map((res.contents ?? []).flatMap(s => s.contents ?? []).filter(n => n?.item_type === 'song' && n.id).map(n => [n.id, plays(text(n.flex_columns?.at(-1)?.title))]));
  const songs = counts.size ? await byIds([...counts.keys()]).catch(() => []) : [];
  return { top, more: songs.map(track => ({ track, plays: counts.get(track.id) ?? null })), res };
}

/** YouTube Music's best answer, if that is a song or a video: { track, plays }. */
function bestOf(res) {
  const top = (res.contents ?? []).find(s => s.type === 'MusicCardShelf');
  const watch = top?.title?.endpoint?.payload ?? top?.on_tap?.payload, about = text(top?.subtitle).split(' • ');
  if (!watch?.videoId) return null;
  const [kind, artist] = about, long = about.at(-1).split(':').map(Number);
  const track = {
    type: 'track', kind: /_ATV$/.test(watch.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType) ? 'song' : 'video',
    id: watch.videoId, title: text(top.title), artist: artist ?? '', artistId: top.subtitle?.runs?.map(r => r.endpoint?.payload?.browseId).find(id => id?.startsWith('UC')) ?? '',
    album: '', albumId: '', duration: long.length > 1 && long.every(Number.isFinite) ? long.reduce((sum, n) => sum * 60 + n, 0) : 0, thumb: bestThumb(top.thumbnail),
  };
  return kind && artist ? { track, plays: plays(text(top.subtitle)) } : null;
}

const withPlays = list => list.map(track => ({ track, plays: heard.get(track) ?? null }));

/** Songs for the words someone typed: { songs, versions }, with covers, karaoke and the like apart (originals.mjs). */
export async function searchSongs(query) {
  const all = general(query).catch(() => null), found = await search(query, 'song');
  let late; // the songs don't wait long for it
  const more = await Promise.race([all, new Promise(done => { late = setTimeout(done, 1500, null); })]);
  clearTimeout(late);
  return originals(query, withPlays(found), more?.top, more?.more);
}

const PAGES = { MUSIC_PAGE_TYPE_ARTIST: 'artist', MUSIC_PAGE_TYPE_ALBUM: 'album', MUSIC_PAGE_TYPE_PLAYLIST: 'playlist', MUSIC_PAGE_TYPE_PODCAST_SHOW_DETAIL_PAGE: 'podcast' };
/** The page YouTube Music puts first in an answer (an artist, an album …), or null when that is a song. */
function pageOf(res) {
  const top = (res.contents ?? []).find(s => s.type === 'MusicCardShelf'), to = top?.title?.endpoint?.payload ?? top?.on_tap?.payload;
  const type = PAGES[to?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType];
  if (!type || !to.browseId) return null;
  const about = text(top.subtitle).split(' • ').slice(1).join(' • ');
  return { type, id: to.browseId, title: text(top.title), thumb: bestThumb(top.thumbnail), ...type === 'artist' ? { subtitle: about } : { artist: about } };
}
/** Everything for the words someone typed, out of the same two answers: { page, songs, versions, artists, albums, playlists, videos, podcasts }. */
export async function searchAll(query) {
  const all = general(query), [found, whole] = await Promise.all([search(query, 'song').catch(e => e), all.catch(() => null)]);
  if (found instanceof Error && !whole) throw found;
  const { songs, versions } = originals(query, withPlays(found instanceof Error ? [] : found), whole?.top, whole?.more);
  const items = list((whole?.res.contents ?? []).filter(s => s.type !== 'MusicCardShelf').flatMap(s => s.contents ?? [])), page = whole && pageOf(whole.res);
  const of = type => [...new Map(items.filter(i => i.type === type && i.id !== page?.id).map(i => [i.id, i])).values()];
  return { page, songs, versions, artists: of('artist'), albums: of('album'), playlists: of('playlist'), podcasts: of('podcast'), videos: items.filter(i => i.kind === 'video') };
}

// The moods and genres of YouTube Music, by the names it gives them, with playlists of its own that are made for Indonesia.
const MOODS = {
  energize: ['Energize', 'nxzdB0EdFt4nltOjmc0c_KizCy52uNaIg', 'l6g6zPp6fIlpTEjp939GUypJXrharcTpY'], happy: ['Feel good', 'nxzdB0EdFt4nltOjmc0c_KizCy52uNaIg'],
  chill: ['Chill', 'lxKXYXPxvTdxaASjWrXLDmAfCRkYigD_0', 'k2oTCHBb_IcY6LB3m_8hxqyJTfB6RP9SQ'], sad: ['Sad', 'nQ7zJT5SkLuI4COHNLXeDYvjY8XQpz--U', 'nojW3TJbkI-lX_ZQvuxxTlJCanmWH7p8M'],
  focus: ['Focus'], romance: ['Romance'], commute: ['Commute', 'n06uhr4d3Yd6oP7PotybvwtB88_I8w95M'], sleep: ['Sleep'],
  idpop: ['Indonesian Pop'], dangdut: ['Dangdut'], idrock: ['Indonesian rock'], pop: ['Pop'], indie: ['Indie & alternative'], kpop: ['K-Pop'], rnb: ['R&B & soul'], hiphop: ['Hip-hop'],
  rock: ['Rock'], dance: ['Dance & electronic'], folk: ['Folk & acoustic'], jazz: ['Jazz'], jpop: ['J-Pop'], classical: ['Classical'], metal: ['Metal'], reggae: ['Reggae & caribbean'],
};
let shelves; // where each mood is found
/** The playlists YouTube Music itself keeps for a mood: { local: ids of Indonesian ones, lists: [{ id, title, shelf, … }] }. */
export async function mood(key) {
  if (!Object.hasOwn(MOODS, key)) throw new Error(`no mood ${key}`);
  const [name, ...local] = MOODS[key], { actions } = await yt();
  shelves ??= actions.execute('/browse', { browseId: 'FEmusic_moods_and_genres', client: 'YTMUSIC' }).then(({ data }) => {
    const found = new Map();
    JSON.stringify(data, (_, v) => { const b = v?.musicNavigationButtonRenderer; if (b) found.set(b.buttonText?.runs?.[0]?.text, b.clickCommand?.browseEndpoint); return v; });
    return found;
  }).catch(e => { shelves = undefined; throw e; });
  const place = (await shelves).get(name);
  if (!place) throw new Error(`no mood ${name}`);
  const { data } = await actions.execute('/browse', { browseId: place.browseId, params: place.params, client: 'YTMUSIC' }), lists = new Map();
  for (const s of data.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? []) {
    const { header, contents, items } = Object.values(s)[0] ?? {}, shelf = header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs?.[0]?.text ?? '';
    for (const { musicTwoRowItemRenderer: x } of contents ?? items ?? []) {
      const id = x?.navigationEndpoint?.browseEndpoint?.browseId, title = x?.title?.runs?.[0]?.text.trim();
      if (!/^VL/.test(id) || !title) continue;
      if (lists.has(id)) lists.get(id).shelf += ` ${shelf}`;
      else lists.set(id, { type: 'playlist', id, title, artist: 'YouTube Music', thumb: bestThumb(x.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail), shelf });
    }
  }
  if (!lists.size) throw new Error(`nothing for the mood ${name}`);
  return { local: local.map(id => `VLRDCLAK5uy_${id}`), lists: [...lists.values()] };
}
export const moodKeys = Object.keys(MOODS);
/** A few songs that stand for a mood. */
export async function moodSongs(key) {
  const { local, lists } = await mood(key);
  let failed; // the next one when a playlist is gone. From the back: two moods share the first of theirs
  for (const id of [...local.toReversed(), lists[0]?.id].filter(Boolean)) {
    try { const { tracks } = await playlist(id, 30); if (tracks.length) return tracks; } catch (e) { failed = e; }
  }
  throw failed ?? new Error('no songs');
}

const cards = data => { const found = []; JSON.stringify(data, (_, v) => { if (v?.musicTwoRowItemRenderer) found.push(v.musicTwoRowItemRenderer); return v; }); return found; };
const written = v => (v?.runs ?? []).map(x => x.text).join('').trim();
/** The charts of a country ('ZZ': of the whole world), as playlists. */
export async function charts(country) {
  const { data } = await (await yt()).actions.execute('/browse', { browseId: 'FEmusic_charts', formData: { selectedValues: [country] }, client: 'YTMUSIC' });
  const found = cards(data).map(x => ({ type: 'playlist', id: x.navigationEndpoint?.browseEndpoint?.browseId, title: written(x.title), artist: 'YouTube Music' })).filter(l => /^VL/.test(l.id) && l.title);
  if (!found.length) throw new Error('no charts');
  return found;
}
/** Albums and singles that have just come out. `form` says which of the two. */
export async function releases() {
  const { data } = await (await yt()).actions.execute('/browse', { browseId: 'FEmusic_new_releases_albums', client: 'YTMUSIC' });
  const found = cards(data).map(x => {
    const [form, ...by] = written(x.subtitle).split(' • ');
    return { type: 'album', id: x.navigationEndpoint?.browseEndpoint?.browseId, title: written(x.title), artist: by.join(' • '), form, thumb: bestThumb(x.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail) };
  }).filter(a => /^MPRE/.test(a.id) && a.title);
  if (!found.length) throw new Error('no new releases');
  return found;
}

export const suggestions = backed('suggestions', async (query) => {
  const res = await (await yt()).music.getSearchSuggestions(query);
  return res.flatMap(section => section.contents ?? [])
    .map(s => text(s.suggestion ?? s.title)).filter(Boolean).slice(0, 8);
}, some);

/** Audio-stream quality for a YouTube song, read from YouTube's own adaptive formats
 *  (shown as "Menurut YouTube"): codec, bitrate, sample rate, channels.
 *  Returns the stream its player picks here: Opus whenever there is one, even if the AAC one has a few more
 *  bits per second; of those the best. Null if there is none. */
export const quality = backed('quality', async (videoId) => {
  const info = await songInfo(videoId);
  const opus = f => /opus/.test(f.mime_type), plain = f => !f.is_drc; // drc: a copy with levelled loudness
  let formats = info.streaming_data?.adaptive_formats ?? [];
  if (!formats.length) { // for some videos only YouTube's app is told
    const { data } = await (await yt()).actions.execute('/player', { videoId, client: 'ANDROID' });
    formats = (data.streamingData?.adaptiveFormats ?? []).map(f => ({ has_audio: /^audio/.test(f.mimeType), mime_type: f.mimeType, is_drc: f.isDrc, bitrate: f.bitrate, average_bitrate: f.averageBitrate, audio_sample_rate: Number(f.audioSampleRate), audio_channels: f.audioChannels }));
  }
  const audio = formats
    .filter(f => f.has_audio && f.audio_sample_rate)
    .sort((a, b) => opus(b) - opus(a) || plain(b) - plain(a) || (b.average_bitrate ?? b.bitrate ?? 0) - (a.average_bitrate ?? a.bitrate ?? 0))[0];
  if (!audio) return null;
  return {
    codec: audio.mime_type ?? '',                       // e.g. 'audio/webm; codecs="opus"'
    bitrate: audio.average_bitrate ?? audio.bitrate ?? 0, // bits per second
    sampleRate: audio.audio_sample_rate ?? 0,            // Hz
    channels: audio.audio_channels ?? 0,
    loudness: info.player_config?.audio_config?.loudness_db ?? null, // dB above the -14 LUFS YouTube plays at
  };
}, Boolean);

/** How loud YouTube's player plays this song, in LUFS: it turns loud songs down to -14 and leaves quiet ones. */
export async function loudness(videoId) {
  const db = (await songInfo(videoId)).player_config?.audio_config?.loudness_db;
  return Number.isFinite(db) ? { lufs: -14 + Math.min(0, db) } : null;
}

/** What YouTube says about a song or video: { description, views, seconds, uploaded, channel }. For official songs the
 *  words under it tell who made it and who owns it. */
export const about = backed('about', async videoId => {
  const { data } = await (await yt()).actions.execute('/player', { videoId, client: 'WEB' }), d = data.videoDetails;
  if (!d) throw new Error('no details');
  return {
    description: d.shortDescription ?? '', views: Number(d.viewCount) || 0, seconds: Number(d.lengthSeconds) || 0,
    uploaded: data.microformat?.playerMicroformatRenderer?.uploadDate?.slice(0, 10) ?? '', channel: (d.author ?? '').replace(/\s-\sTopic$/, ''),
  };
}, Boolean);

/** The artist's own video of a song, or null. */
export async function video(song) {
  // "official video" with one artist brings their own to the top. With all their names the uploads of fans fill the answer, now and then all of it.
  const by = song.artist.split(/,\s|\s&\s/);
  let found = null;
  for (const name of new Set([...by.slice(0, 2), song.artist])) if (!found) found = videoOf(song, await search(`${song.title} ${name} official video`, 'video'), v => heard.get(v));
  if (!found && song.artistId) { // or the artist's own list has it, if there is one
    const row = (await artist(song.artistId).catch(() => null))?.sections.find(s => s.title === 'Videos');
    found = videoOf(song, row?.items ?? []) ?? (row?.more ? videoOf(song, await artistList(row.more).catch(() => [])) : null);
  }
  return found && { ...found, duration: found.duration || (await about(found.id).catch(() => null))?.seconds || 0 }; // the artist's list tells no lengths
}

export const radio = backed('radio', async (videoId) => {
  const panel = await (await yt()).music.getUpNext(videoId, true);
  return (panel.contents ?? [])
    .filter(v => v.video_id && v.video_id !== videoId)
    .map(v => normalize({ ...v, item_type: 'song' })).filter(Boolean);
}, some);

/** Other uploads of the same song (music video, lyric video), for when embedding is blocked.
 *  Only uploads about as long as the song: a cover, a compilation or a long live set is not the song. */
export async function alternatives({ id, title, artist, duration }) {
  const close = v => !duration || !v.duration || Math.abs(v.duration - duration) <= Math.max(20, duration * 0.12);
  return (await uploads({ title, artist })).filter(close).map(v => v.id).filter(v => v && v !== id).slice(0, 5);
}
const uploads = backed('uploads', async ({ title, artist }) => {
  const res = await (await yt()).search(`${title} ${String(artist).split(',')[0]}`, { type: 'video' });
  return (res.videos ?? []).map(v => ({ id: v.video_id ?? v.id, duration: secs(v.duration) }));
}, some);

export const album = backed('album', async (id) => {
  const a = await (await yt()).music.getAlbum(id);
  const thumb = bestThumb(a.header?.thumbnail);
  const artist = names(a.header?.author ? [a.header.author] : a.header?.artists) || text(a.header?.strapline_text_one) || text(a.header?.subtitle);
  return {
    type: 'album', id, title: text(a.header?.title), artist, thumb,
    subtitle: text(a.header?.subtitle),
    tracks: list(a.contents, { thumb, artist, album: text(a.header?.title), albumId: id }).map(t => ({ ...t, thumb: t.thumb || thumb })),
  };
}, a => some(a.tracks));

/** How many songs the head of a playlist speaks of ("1.4M views • 1,044 tracks • 2 hours"), or 0. */
export const songsSaid = words => Number(/([\d.,]+) (?:tracks?|songs?|videos?)\b/i.exec(words)?.[1].replace(/\D/g, '') ?? 0);
async function wholePlaylist(id, max) {
  const client = await yt();
  let p = await client.music.getPlaylist(id);
  const header = p.header ?? {}; // only the first part has it
  const items = [...(p.items ?? p.contents ?? [])];
  while (items.length < max && p.has_continuation) {
    try {
      p = await p.getContinuation();
      const more = p.items ?? p.contents ?? [];
      if (!more.length) break; // it could go on like that forever
      items.push(...more);
    } catch { break; }
  }
  return { header, items: items.filter(n => text(n.title)) }; // the rest are marks between the parts
}
/** `gone`: how many of its songs are missing, mostly because they are no longer on YouTube. */
export const playlist = backed('playlist', async (id, max = 500) => {
  let { header, items } = await wholePlaylist(id, max);
  const said = Math.min(max, songsSaid(text(header.second_subtitle)));
  if (items.length < said) { // now and then YouTube leaves some out; asked again it has them
    const again = await wholePlaylist(id, max).catch(() => null);
    if (again?.items.length > items.length) ({ header, items } = again);
  }
  const tracks = items.map(n => normalize({ ...n, item_type: n.item_type ?? 'song' })).filter(t => t?.type === 'track');
  return {
    type: 'playlist', id,
    title: text(header.title), artist: text(header.author?.name ?? header.subtitle),
    thumb: bestThumb(header.thumbnail),
    tracks, gone: Math.max(said, items.length) - tracks.length,
  };
}, p => some(p.tracks));

// Some rows of an artist (live performances, their playlists) open their whole list only for a session YouTube itself has
// begun; for one made up here, which is quicker, those lists are empty.
let artistYtPromise;
const artistYt = () => (artistYtPromise ??= create({ retrieve_player: false, generate_session_locally: false }).catch(() => { artistYtPromise = undefined; return yt(); }));
export const artist = backed('artist', async (id) => {
  const { actions } = await artistYt(), ask = async () => artistPage((await actions.execute('/browse', { browseId: id, client: 'YTMUSIC' })).data);
  const page = await ask();
  // One answer in twenty lacks a row at random, all singles for example. A second one has it, unless the artist has none.
  if (USUAL.some(t => !page.sections.some(s => s.title === t))) page.sections = allRows(page.sections, (await ask().catch(() => page)).sections);
  return { type: 'artist', id, ...page };
}, a => some(a.sections));
/** Everything behind a row of an artist's page (its `more`): all songs, all singles, all videos … */
export async function artistList({ id, params }) {
  const { actions } = await artistYt(), found = new Map();
  let ask = { browseId: id, ...params ? { params } : {} };
  for (let part = 0; ask && part < 20; part++) {
    let answer;
    try { answer = listPart((await actions.execute('/browse', { ...ask, client: 'YTMUSIC' })).data); } catch (e) { if (part) break; throw e; } // what came before is still worth showing
    const before = found.size;
    for (const i of answer.items) if (!found.has(i.id)) found.set(i.id, i);
    if (found.size === before) break; // it could go on like that forever
    ask = answer.next && { continuation: answer.next };
  }
  return [...found.values()];
}

export const home = backed('home', async () => {
  const h = await (await yt()).music.getHomeFeed();
  return (h.sections ?? [])
    .map(s => ({ title: text(s.header?.title ?? s.title), items: list(s.contents) }))
    .filter(s => s.title && s.items.length);
}, some);

export async function lyricsYT(videoId) {
  try {
    const l = await (await yt()).music.getLyrics(videoId);
    return { plain: text(l?.description), source: text(l?.footer) || 'YouTube Music' };
  } catch {
    return null;
  }
}

/** Find the best YouTube Music song for a title/artist (used by importers). */
export async function match(title, artistName, duration = 0) {
  const query = `${title} ${artistName}`, { songs, versions } = originals(query, withPlays(await search(query, 'song'))), res = [...songs, ...versions]; // a karaoke of the same length is the last choice
  if (!res.length) return null;
  const norm = s => s.toLowerCase().replace(/\(.*?\)|\[.*?\]|feat\..*|[^\p{L}\p{N} ]/gu, '').trim();
  const t = norm(title);
  const firstArtist = String(artistName ?? '').split(',')[0].toLowerCase().trim();
  const live = s => /\blive\b/i.test(s);
  const scored = res.slice(0, 6).map(r => {
    const rt = norm(r.title);
    const titleOk = rt === t ? 3 : rt && (rt.includes(t) || t.includes(rt)) ? 2 : 0;
    const artistOk = firstArtist && r.artist.toLowerCase().includes(firstArtist);
    const lengthOk = duration && r.duration && Math.abs(r.duration - duration) < 6;
    // The title has to fit, plus the artist or the length (when we know them): no "closest" wrong song.
    const ok = titleOk && (artistOk || lengthOk || (!firstArtist && !duration));
    return { r, ok, score: titleOk + (artistOk ? 2 : 0) + (lengthOk ? 1 : 0) - (live(r.title) && !live(title) ? 2 : 0) }; // a concert only when asked for
  }).filter(x => x.ok).sort((a, b) => b.score - a.score);
  return scored[0]?.r ?? null;
}
