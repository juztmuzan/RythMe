import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as YT from '../lib/youtube.mjs';

test('a playlist whose next pages stay empty comes to an end', async () => {
  let pages = 0;
  const page = { items: [], has_continuation: true, header: { title: 'P' }, getContinuation: async () => { if (++pages > 50) throw new Error('endless'); return page; } };
  const first = { ...page, items: [{ item_type: 'song', id: 'abcdefghijk', title: 'S' }] };
  YT.useLibrary(async () => ({ Innertube: { create: async () => ({ music: { getPlaylist: async () => first } }) }, Parser: { setParserErrorHandler() {} } }));
  assert.equal((await YT.playlist('PLx')).tracks.length, 1);
  assert.ok(pages <= 3, `${pages}`);
});
