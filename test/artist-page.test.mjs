import test from 'node:test';
import assert from 'node:assert/strict';
import { artistPage, allRows, listPart } from '../lib/artist-page.mjs';
import * as YT from '../lib/youtube.mjs';
import { restOf, newestOf, withYou, plainSides } from '../renderer/js/artist-songs.mjs';

const client = {}; // what stands in for YouTube; each test says what it answers
// The shapes YouTube Music answered with on 2026-12-31.
const run = (text, to) => ({ text, ...to ? { navigationEndpoint: { browseEndpoint: { browseId: to } } } : {} }), runs = (...r) => ({ runs: r.map(x => (typeof x === 'string' ? run(x) : x)) });
const photo = url => ({ musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: url + '=w60-h60-l90-rj', width: 60 }, { url: url + '=w120-h120-l90-rj', width: 120 }] } } });
const row = (id, title, about, { type = 'ATV', time } = {}) => ({ musicResponsiveListItemRenderer: {
  thumbnail: photo('https://x/' + title), playlistItemData: id ? { videoId: id } : undefined, overlay: { watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_' + type } },
  flexColumns: [runs(title), ...about].map(text => ({ musicResponsiveListItemFlexColumnRenderer: { text } })), fixedColumns: time ? [{ musicResponsiveListItemFixedColumnRenderer: { text: runs(time) } }] : undefined } });
const tile = (to, title, ...about) => ({ musicTwoRowItemRenderer: { title: runs(title), subtitle: runs(...about), thumbnailRenderer: photo('https://x/' + title), navigationEndpoint: to.length === 1 ? { watchEndpoint: { videoId: to } } : { browseEndpoint: { browseId: to } } } });
const shelf = (title, contents, more) => ({ musicCarouselShelfRenderer: { contents, header: { musicCarouselShelfBasicHeaderRenderer: { title: runs(title), ...more ? { moreContentButton: { buttonRenderer: { navigationEndpoint: { browseEndpoint: more } } } } : {} } } } });
const page = { header: { musicImmersiveHeaderRenderer: { title: runs('Billie Eilish'), monthlyListenerCount: runs('354M monthly audience'), thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://x/b=w540-h225-p-l90-rj', width: 540 }, { url: 'https://x/b=w2880-h1200-p-l90-rj', width: 2880 }] } } } } },
  contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [
    { musicShelfRenderer: { title: runs('Top songs'), bottomEndpoint: { browseEndpoint: { browseId: 'VLall' } }, contents: [
      row('a', 'lovely', [runs(run('Billie Eilish', 'UCb'), ' & ', run('Khalid', 'UCk')), runs('4.5B plays'), runs(run('lovely', 'MPREl'))]), row('', 'Gone', [runs('Billie Eilish')])] } },
    shelf('Singles & EPs', [tile('MPREs', 'Guess', 'Single', ' • ', '2024')], { browseId: 'MPADb', params: 'p' }),
    shelf('Videos', [tile('v', 'CHIHIRO', run('Billie Eilish', 'UCb'), ' • ', '259M views')]),
    shelf('Featured on', [tile('VLf', 'Sad', 'Playlist', ' • ', 'YouTube Music')]), shelf('Fans might also like', [tile('UCl', 'Lana', '288M monthly audience')]), shelf('Merch', []),
    { musicDescriptionShelfRenderer: { header: runs('About'), subheader: runs('24,077,569,213 views'), description: runs('A singer.') } },
  ] } } } }] } } };

test('an artist: songs with album and plays, every row with the way to all of it', () => {
  const a = artistPage(page), [songs, singles, videos, lists, others] = a.sections;
  assert.deepEqual([a.title, a.listeners, a.views, a.description, a.thumb, a.banner], ['Billie Eilish', 354e6, 24077569213, 'A singer.', 'https://x/b=w544-h544-p-l90-rj', 'https://x/b=w1920-h1080-l90-rj']);
  assert.deepEqual(a.sections.map(s => s.title), ['Top songs', 'Singles & EPs', 'Videos', 'Featured on', 'Fans might also like'], 'an empty row is left out');
  assert.equal(songs.items.length, 1, 'a song that cannot be played is left out');
  const { id, kind, artist, artistId, album, albumId, plays, thumb } = songs.items[0];
  assert.deepEqual([id, kind, artist, artistId, album, albumId, plays, thumb], ['a', 'song', 'Billie Eilish, Khalid', 'UCb', 'lovely', 'MPREl', 4.5e9, 'https://x/lovely=w544-h544-l90-rj']);
  assert.deepEqual([songs.more, singles.more, videos.more], [{ id: 'VLall', params: '' }, { id: 'MPADb', params: 'p' }, null]);
  assert.deepEqual([singles.items[0].year, singles.items[0].form], ['2024', 'Single']);
  assert.deepEqual([videos.items[0].type, videos.items[0].kind, videos.items[0].artist, videos.items[0].plays], ['track', 'video', 'Billie Eilish', 259e6]);
  assert.deepEqual([lists.items[0].artist, others.items[0].listeners], ['YouTube Music', 288e6]);
});

test('the whole list comes in several answers, and stops when nothing new does', async () => {
  const part = (from, next) => ({ contents: [row(`s${from}`, `Song ${from}`, [runs('X')], { time: '1:02:03' }), row(`s${from + 1}`, `Song ${from + 1}`, [runs('X')], { type: 'OMV' })], ...next ? { continuationCommand: { token: next } } : {} });
  assert.deepEqual(listPart(part(0, 'n')).items.map(t => [t.id, t.kind, t.duration]), [['s0', 'song', 3723], ['s1', 'video', 0]]);
  const asked = [], answers = { VLall: part(0, 'one'), one: part(2, 'two'), two: part(2, 'two') };
  YT.useLibrary(async () => ({ Parser: { setParserErrorHandler() {} }, Innertube: { create: async () => ({ actions: client }) } }));
  client.execute = async (_, q) => { const key = q.continuation ?? q.browseId; asked.push(key); if (key === 'gone') throw new Error('refused'); return { data: answers[key] }; };
  assert.deepEqual((await YT.artistList({ id: 'VLall', params: '' })).map(t => t.id), ['s0', 's1', 's2', 's3']);
  assert.deepEqual(asked, ['VLall', 'one', 'two'], 'the same songs again: no fourth time');
  answers.one = part(2, 'gone');
  assert.equal((await YT.artistList({ id: 'VLall' })).length, 4, 'what came before a failure is kept');
  await assert.rejects(YT.artistList({ id: 'gone' }));
});

test('a row one answer leaves out is taken from a second one', async () => {
  const rows = (...t) => t.map(title => ({ title }));
  assert.deepEqual(allRows(rows('A', 'C', 'D'), rows('A', 'B', 'C')).map(r => r.title), ['A', 'B', 'C', 'D']);
  assert.deepEqual(allRows(rows('A'), rows('A', 'B')).map(r => r.title), ['A', 'B']);
  const list = p => p.contents.singleColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.sectionListRenderer.contents;
  const less = structuredClone(page), full = structuredClone(page); list(less).splice(1, 1); list(full).splice(1, 0, shelf('Albums', [tile('MPREa', 'HIT ME', '2024')]));
  const answers = [less, full]; let asked = 0;
  Object.assign(client, { execute: async () => { asked++; return { data: answers.shift() }; } });
  assert.deepEqual((await YT.artist('UCb')).sections.map(s => s.title), ['Top songs', 'Albums', 'Singles & EPs', 'Videos', 'Featured on', 'Fans might also like']);
  assert.equal(asked, 2);
  answers.push(full); await YT.artist('UCb'); assert.equal(asked, 3, 'nothing is missing: no second question');
});

test('songs that are only on albums, each once', () => {
  const t = (id, title) => ({ id, title });
  assert.deepEqual(restOf([t('1', 'lovely (with Khalid)'), t('2', 'bad guy')], [t('9', 'Lovely'), t('2', 'Other name'), t('3', '!!!!!!!'), t('4', 'bad guy (Live)'), t('5', 'Bad Guy (live)'), t('6', '夜に駆ける')]).map(x => x.id), ['3', '4', '6']);
});

test('what is new: by year, the album when both came in the same one', () => {
  const y = year => [{ year }];
  assert.deepEqual([newestOf(y('2024'), y('2026')), newestOf(y('2026'), y('2026')), newestOf([], y('')), newestOf([], [])].map(x => x?.year ?? null), ['2026', '2026', null, null]);
  const album = { year: '2026' }; assert.equal(newestOf([album], y('2026')), album);
});

test('you and an artist, also where they sing with others, never someone whose name only contains theirs', () => {
  const p = (title, artist, ts, sec = 100) => ({ title, artist, ts, sec });
  const you = withYou([p('blue', 'yung kai', 5), p('Blue', 'yung kai, MINNIE', 3), p('x', 'yung kai tribute', 1), p('wildflower', 'Yung Kai', 9)], 'yung kai');
  assert.deepEqual([you.plays, you.seconds, you.since, you.song.title, you.songs], [3, 300, 3, 'blue', 2]);
  assert.equal(withYou([], 'yung kai'), null);
  assert.equal(withYou([p('x', '', 1)], ''), null);
  assert.equal(withYou([p('x', 'Simon & Garfunkel', 1)], 'Simon & Garfunkel').plays, 1);
});

test('a photo on a plain sheet loses the sheet, any other photo nothing', () => {
  const draw = colour => { const d = new Uint8ClampedArray(100 * 10 * 4); for (let y = 0; y < 10; y++) for (let x = 0; x < 100; x++) d.set([...colour(x, y), 255], (y * 100 + x) * 4); return plainSides(d, 100, 10); };
  assert.equal(draw(x => (x < 22 || x >= 78 ? [255, 255, 255] : [x, 20, 90])), .23);
  assert.equal(draw((x, y) => [x * 2, y * 9, 40]), 0);
  assert.equal(draw(x => (x < 30 ? [0, 0, 0] : [x * 2, 9, 9])), 0, 'plain at one side only is part of the picture');
  assert.equal(draw(() => [9, 9, 9]), .4, 'something is always left');
});
