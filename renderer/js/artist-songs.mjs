// What an artist's page works out from lists of songs and plays. No window needed, so it can be tested (artist-page.test.mjs).
const plain = s => String(s ?? '').normalize('NFKC').toLowerCase();
/** A title without who sings along and without signs: "lovely (with Khalid)" and "Lovely" are one song, "Lovely (Live)" is another. */
const nameOf = title => plain(title).replace(/\s*[([](?:feat|ft|with)\b[^)\]]*[)\]]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() || plain(title).trim(); // "!!!!!!!" is a title too

/** The songs in `more` that are not among `have`, each once. */
export function restOf(have, more) {
  const ids = new Set(have.map(t => t.id)), names = new Set(have.map(t => nameOf(t.title))), out = [];
  for (const t of more) {
    const name = nameOf(t.title);
    if (ids.has(t.id) || names.has(name)) continue;
    ids.add(t.id); names.add(name); out.push(t);
  }
  return out;
}

/** What came out last. Only the year is known: in the same year the album, as its singles come before it. */
export function newestOf(albums, singles) {
  const [a] = albums, [s] = singles, year = x => Number(x?.year) || 0;
  return year(s) > year(a) ? s : year(a) ? a : null;
}

/** You and an artist, out of the play log: { plays, seconds, since, song, songs }, or null when you never played them. */
export function withYou(log, artist) {
  const name = plain(artist).trim(), songs = new Map();
  let plays = 0, seconds = 0, since = Infinity;
  for (const p of log) {
    const by = plain(p.artist).trim();
    if (by !== name && !by.split(/\s*(?:,|&|\bfeat\.|\bft\.|\bx\b)\s*/).includes(name)) continue;
    plays++; seconds += p.sec || 0; since = Math.min(since, p.ts);
    const key = nameOf(p.title), had = songs.get(key) ?? { title: p.title, thumb: p.thumb, n: 0 };
    had.n++; songs.set(key, had);
  }
  return plays && name ? { plays, seconds, since, song: [...songs.values()].reduce((a, b) => (b.n > a.n ? b : a)), songs: songs.size } : null;
}

/** How much of a picture is plain at both its sides (0 to 1 of its width, the same at each): YouTube puts square photos on a white or
 *  black sheet to make them wide. `rgba`: its pixels, w × h. */
export function plainSides(rgba, w, h) {
  const plainFrom = (first, step) => {
    let n = 0;
    for (let x = first; n < w * .4; x += step, n++) for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) if (Math.abs(rgba[(y * w + x) * 4 + c] - rgba[first * 4 + c]) > 9) return n;
    return n;
  };
  if ([0, 1, 2].some(c => Math.abs(rgba[c] - rgba[(w - 1) * 4 + c]) > 9)) return 0; // one sheet has one colour
  const both = Math.min(plainFrom(0, 1), plainFrom(w - 1, -1));
  return both / w < .04 ? 0 : Math.min((both + 1) / w, .4); // one more column: the edge between them is a mixture
}
