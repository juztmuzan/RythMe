import test from 'node:test';
import assert from 'node:assert/strict';
import * as YT from '../lib/youtube.mjs';

// The shapes YouTube Music answered with on 2026-12-26.
const says = (text, runs = []) => ({ runs, toString: () => text });
const song = (id, title, about, count) => ({ item_type: 'song', id, title, artists: [], duration: { seconds: 220 }, flex_columns: [title, about, count].map(t => ({ title: says(t) })) });
const top = { type: 'MusicCardShelf', subtitle: says('Video • kasidid2 • 149M views • 3:40', [{ endpoint: { payload: { browseId: 'UCx' } } }]),
  title: Object.assign(says('【東方】Bad Apple!! PV'), { endpoint: { payload: { videoId: 'FtutLA63Cp8', watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_UGC' } } } } }) };

let whole = { contents: [{ type: 'ItemSection' }, top] }; // the general answer
test('a typed search: the best answer first, copies apart, every artist named', async () => {
  let broken = false;
  YT.useLibrary(async () => ({ Parser: { setParserErrorHandler() {} }, Innertube: { create: async () => ({ music: { search: async (q, o) => {
    if (o) return { songs: { contents: [song('a', 'Bad Apple!!', 'Team Shanghai Alice • Album • 3:16', '399K plays'), song('b', 'Bad Apple!!', 'LOUIS • Bad Apple!! • 3:14', '351 plays')] } };
    if (broken) throw new Error('refused');
    return whole;
  } } }) } }));
  const { songs, versions } = await YT.searchSongs('bad apple');
  assert.deepEqual(songs.map(t => t.artist), ['kasidid2', 'Team Shanghai Alice']);
  assert.deepEqual([songs[0].id, songs[0].kind, songs[0].duration, songs[0].artistId], ['FtutLA63Cp8', 'video', 220, 'UCx']);
  assert.deepEqual(versions.map(t => t.artist), ['LOUIS']);
  broken = true;
  assert.equal((await YT.searchSongs('bad apple')).songs[0].artist, 'Team Shanghai Alice', 'the songs do not depend on it');
  broken = false;
});

test('a search for everything: the page that fits best, and each kind apart', async () => {
  assert.equal((await YT.searchAll('bad apple')).page, null, 'refused, or a song comes first: no page');
  const item = (item_type, id, title) => ({ type: 'ItemSection', contents: [{ item_type, id, title }] });
  whole = { contents: [
    { type: 'MusicCardShelf', subtitle: says('Artist • 354M monthly audience'), contents: [],
      title: Object.assign(says('Billie Eilish'), { endpoint: { payload: { browseId: 'UCb', browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ARTIST' } } } } }) },
    item('artist', 'UCb', 'Billie Eilish'), item('artist', 'UCf', 'FINNEAS'), item('album', 'MPRE1', 'HIT ME'), item('album', 'MPRE1', 'HIT ME'), item('playlist', 'VL1', 'Best of'), item('video', 'v', 'Live'), item('unknown', 'x', 'X'),
  ] };
  const all = await YT.searchAll('bad apple');
  assert.deepEqual([all.page.type, all.page.id, all.page.title, all.page.subtitle], ['artist', 'UCb', 'Billie Eilish', '354M monthly audience']);
  assert.deepEqual([all.artists, all.albums, all.playlists, all.videos, all.podcasts].map(l => l.map(i => i.id)), [['UCf'], ['MPRE1'], ['VL1'], ['v'], []], 'the page itself is not repeated');
  assert.ok(all.songs.length);
});
