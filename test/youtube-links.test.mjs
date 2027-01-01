import test from 'node:test';
import assert from 'node:assert/strict';
import { isYouTube, youtubeTarget } from '../lib/importers.mjs';
import { songsSaid } from '../lib/youtube.mjs';
import { setLang } from '../lib/i18n.mjs';

setLang('en');
const PL = 'PL0Rz9jScasYa3qdrNgH6Rt9HWUXaXnGTo';

test('every shape of a YouTube link to a playlist or an album is read', () => {
  for (const [link, type, id] of [
    [`https://music.youtube.com/playlist?list=${PL}&si=abc`, 'playlist', PL],
    [`https://www.youtube.com/playlist?list=${PL}`, 'playlist', PL],
    [` youtube.com/playlist?list=${PL} `, 'playlist', PL],
    [`https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=${PL}&index=3`, 'playlist', PL],
    [`https://youtu.be/dQw4w9WgXcQ?list=${PL}`, 'playlist', PL],
    [`https://music.youtube.com/browse/VL${PL}`, 'playlist', PL],
    ['https://music.youtube.com/playlist?list=OLAK5uy_kbmZUV2Y6gwfWg8r5B9lZ5B8sNoWz3Nso', 'playlist', 'OLAK5uy_kbmZUV2Y6gwfWg8r5B9lZ5B8sNoWz3Nso'],
    ['https://music.youtube.com/playlist?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs', 'playlist', 'RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs'],
    ['https://music.youtube.com/browse/MPREb_7FNmIeIV9kf', 'album', 'MPREb_7FNmIeIV9kf'],
  ]) {
    assert.equal(isYouTube(link), true, link);
    assert.deepEqual(youtubeTarget(link), { type, id }, link);
  }
});

test('what cannot be brought in is refused with the reason', () => {
  for (const [link, why] of [
    ['https://music.youtube.com/playlist?list=LM', /Only your account/],
    ['https://www.youtube.com/playlist?list=WL', /Only your account/],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ&start_radio=1', /mix keeps changing/],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', /one song/],
    ['https://youtu.be/dQw4w9WgXcQ', /one song/],
    ['https://www.youtube.com/@tulus', /isn't a playlist/],
    ['https://music.youtube.com/browse/UCabcdefghijklmnop', /isn't a playlist/],
  ]) assert.throws(() => youtubeTarget(link), why, link);
});

test('other addresses are not taken for YouTube', () => {
  for (const link of ['https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', 'https://youtube.com.example.org/playlist?list=' + PL, 'https://example.org/?u=youtube.com/playlist', '', 'tulus'])
    assert.equal(isYouTube(link), false, link);
});

test('how long YouTube says a playlist is', () => {
  for (const [words, n] of [['1.4M views • 44 tracks • 2 hours, 32 minutes', 44], ['80K views • 1,044 tracks • 54 hours', 1044], ['1 song • 3 minutes', 1], ['12 songs', 12], ['2023', 0], ['', 0], [undefined, 0]])
    assert.equal(songsSaid(words), n, words);
});
