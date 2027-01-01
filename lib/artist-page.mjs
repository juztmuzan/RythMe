// What YouTube Music says about an artist, read out of its own answers: the page, and the whole lists behind it
// (all songs, singles, videos …), which come in several answers. Nothing here asks the internet itself.
import { plays } from './originals.mjs';

const said = v => (v?.runs ?? []).map(x => x.text).join('').trim();
/** Every `key` in an answer, in order: YouTube moves things about, their names stay. */
function all(data, key) {
  const found = [];
  JSON.stringify(data, (k, v) => { if (k === key && v) found.push(v); return v; });
  return found;
}
const PIECES = /\b(?:plays?|views?)\b/i;
const picture = node => (all(node, 'thumbnails')[0] ?? []).reduce((a, b) => ((b.width ?? 0) > (a?.width ?? 0) ? b : a), null)?.url ?? '';
/** The picture as a square cover; `bestThumb` in youtube.mjs asks for the same size. */
const square = url => url.replace(/=w\d+-h\d+/, '=w544-h544');
const place = run => run?.navigationEndpoint?.browseEndpoint?.browseId ?? '';
const seconds = words => (/^\d+(?::\d\d)+$/.test(words) ? words.split(':').reduce((s, n) => s * 60 + Number(n), 0) : 0);

/** A song in a list. One that YouTube Music shows but does not play has no number, and is left out. */
function songOf(x) {
  const cols = (x.flexColumns ?? []).map(c => c.musicResponsiveListItemFlexColumnRenderer?.text), watch = all(x, 'watchEndpoint')[0], id = x.playlistItemData?.videoId ?? watch?.videoId;
  if (!id || !said(cols[0])) return null;
  const runs = cols.slice(1).flatMap(c => c?.runs ?? []), album = runs.find(r => /^MPRE/.test(place(r))), by = runs.filter(r => /^UC/.test(place(r)));
  const count = cols.slice(1).map(said).find(w => PIECES.test(w)), type = all(x, 'musicVideoType')[0];
  return {
    type: 'track', kind: type && type !== 'MUSIC_VIDEO_TYPE_ATV' ? 'video' : 'song', id, title: said(cols[0]), artist: by.map(r => r.text).join(', ') || said(cols[1]).split(' • ')[0], artistId: place(by[0]),
    album: album?.text ?? '', albumId: place(album), duration: seconds((x.fixedColumns ?? []).map(c => said(c.musicResponsiveListItemFixedColumnRenderer?.text))[0] ?? ''), thumb: square(picture(x.thumbnail)), plays: plays(count),
  };
}
/** A card: an album, a video, a playlist or another artist. */
function cardOf(x) {
  const id = place(x), title = said(x.title), about = said(x.subtitle).split(' • ').filter(Boolean), thumb = picture(x.thumbnailRenderer), watch = x.navigationEndpoint?.watchEndpoint;
  if (!title) return null;
  if (watch?.videoId) {
    const by = (x.subtitle?.runs ?? []).filter(r => /^UC/.test(place(r)));
    return { type: 'track', kind: 'video', id: watch.videoId, title, artist: by.map(r => r.text).join(', ') || about.find(w => !PIECES.test(w)) || '', artistId: place(by[0]), album: '', albumId: '', duration: 0, thumb, plays: plays(about.at(-1)) };
  }
  if (/^MPRE/.test(id)) { const year = about.find(w => /^\d{4}$/.test(w)) ?? ''; return { type: 'album', id, title, artist: '', year, form: about.find(w => /^(album|single|ep)$/i.test(w)) ?? '', thumb: square(thumb) }; }
  if (/^UC/.test(id)) return { type: 'artist', id, title, subtitle: about.join(' • '), listeners: listeners(about.at(-1)), thumb: square(thumb) };
  if (/^VL/.test(id)) return { type: 'playlist', id, title, artist: about.filter(w => !/^playlist$/i.test(w) && !PIECES.test(w)).join(' • '), thumb: square(thumb) };
  return null;
}
const listeners = words => plays(String(words ?? '').replace(/\s+monthly (?:audience|listeners)/i, ' plays'));
const itemOf = x => (x.musicResponsiveListItemRenderer ? songOf(x.musicResponsiveListItemRenderer) : x.musicTwoRowItemRenderer ? cardOf(x.musicTwoRowItemRenderer) : null);

/** The page of an artist: { title, description, thumb, banner, listeners, views, sections: [{ title, items, more }] }; `more` leads to the whole list. */
export function artistPage(data) {
  const head = Object.values(data.header ?? {})[0] ?? {}, photo = picture(head.thumbnail ?? head.foregroundThumbnail), sections = [], about = all(data, 'musicDescriptionShelfRenderer')[0];
  for (const s of all(data, 'sectionListRenderer')[0]?.contents ?? []) {
    const songs = s.musicShelfRenderer, cards = s.musicCarouselShelfRenderer, bar = cards?.header?.musicCarouselShelfBasicHeaderRenderer;
    const items = ((songs ?? cards)?.contents ?? []).map(itemOf).filter(Boolean);
    const more = songs ? songs.bottomEndpoint ?? songs.title?.runs?.[0]?.navigationEndpoint : bar?.moreContentButton?.buttonRenderer?.navigationEndpoint, { browseId: id, params } = more?.browseEndpoint ?? {};
    if (items.length) sections.push({ title: said(songs?.title ?? bar?.title), items, more: id ? { id, params: params ?? '' } : null });
  }
  return {
    title: said(head.title), description: said(about?.description) || said(head.description), thumb: square(photo), banner: photo.replace(/=w\d+-h\d+(?:-p)?/, '=w1920-h1080'), // whole: with -p it is cut to a strip, through people's heads
    listeners: listeners(said(head.monthlyListenerCount)), views: plays(said(about?.subheader)), sections,
  };
}

/** The rows nearly every artist has. */
export const USUAL = ['Top songs', 'Albums', 'Singles & EPs', 'Videos', 'Fans might also like'];
/** The rows of two answers about the same artist, each once and where it stood. */
export function allRows(a, b) {
  const [most, other] = b.length > a.length ? [b, a] : [a, b], rows = [...most];
  other.forEach((s, i) => { if (!rows.some(r => r.title === s.title)) rows.splice(i, 0, s); });
  return rows;
}

/** One answer of a whole list: { items, next }, where `next` asks for the following one. */
export function listPart(data) {
  const items = [];
  JSON.stringify(data, (k, v) => { if (v?.musicResponsiveListItemRenderer || v?.musicTwoRowItemRenderer) { const i = itemOf(v); if (i) items.push(i); return undefined; } return v; });
  return { items, next: all(data, 'continuationCommand')[0]?.token ?? all(data, 'nextContinuationData')[0]?.continuation ?? null };
}
