// "Sutradara": the stage directs itself. It reads the song's lyrics and choruses and plans a show: a title card for the intro, calm styles
// for the verses, a loud one for every chorus, and the covers in a long break and after the last word. Pure logic, so the same song always gets the same show.
const CALM = ['beam', 'glass', 'tunnel', 'ring'], LOUD = ['wheel', 'stack', 'block'], LAST = 'beat';
const BREAK = 9;       // seconds without a word that make a scene of their own
const LONG = 32;       // a verse longer than this gets a second style, between two lines
const SHORT = 7;       // no scene is shorter
const CARD = 3;        // the shortest intro worth a title card

/** A number from a text, always the same one. */
const seedOf = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };

/** lines: [{ time, end, text }] in order; reffs: [{ start, end }]; id: the song. Returns scenes one after the other, from the start of the song
 *  to its end: [{ start, kind: 'title' | 'verse' | 'reff' | 'break', style }]. */
export function plan(lines, reffs = [], id = '') {
  if (!lines.length) return [];
  const seed = seedOf(id), inReff = t => reffs.findIndex(r => t >= r.start - .05 && t < r.end - .05), scenes = [];
  // What is sung, cut where a chorus begins or ends, where nobody sings for long, and in the middle of a long verse
  lines.forEach((l, i) => {
    const reff = inReff(l.time), before = lines[i - 1], gap = before ? l.time - before.end : 0;
    if (before && gap >= BREAK) scenes.push({ start: before.end + 1, kind: 'break' });
    const kind = reff < 0 ? 'verse' : 'reff', on = scenes.at(-1);
    if (!on || on.kind !== kind || on.reff !== reff) scenes.push({ start: l.time, kind, reff });
    else if (kind === 'verse' && l.time - on.start >= LONG && (nextCut(lines, reffs, i) - l.time) >= LONG / 2) scenes.push({ start: l.time, kind, reff });
  });
  // A scene that is over in a moment belongs to the one before it. A chorus stays, and takes a short piece in front of it.
  const end = lines.at(-1).end, out = [];
  scenes.forEach((s, i) => {
    const long = (scenes[i + 1]?.start ?? end) - s.start, on = out.at(-1);
    if (on && s.kind === 'verse' && long < SHORT) { if (on.kind !== 'break') return; }
    if (on && on.kind === s.kind && on.reff === s.reff && s.kind === 'break') return;
    out.push(s);
  });
  // The styles: neighbours differ, each chorus is louder than the last, and the final one is the loudest.
  const loud = out.filter(s => s.kind === 'reff').length;
  let calm = 0, nth = 0;
  const show = out.map(s => {
    if (s.kind === 'break') return { start: s.start, kind: 'break', style: null };
    if (s.kind === 'verse') return { start: s.start, kind: 'verse', style: CALM[(seed + calm++) % CALM.length] };
    nth++;
    return { start: s.start, kind: 'reff', style: loud > 2 && nth === loud ? LAST : LOUD[(seed + nth) % LOUD.length] };
  });
  show.push({ start: end + 2.5, kind: 'break', style: null }); // what comes next
  return lines[0].time >= CARD ? [{ start: 0, kind: 'title', style: null }, ...show] : [{ ...show[0], start: 0 }, ...show.slice(1)];
}
/** When the verse that line `i` stands in is over. */
function nextCut(lines, reffs, i) {
  const reff = reffs.find(r => r.start > lines[i].time)?.start ?? Infinity;
  for (let k = i; k + 1 < lines.length; k++) if (lines[k + 1].time - lines[k].end >= BREAK) return Math.min(reff, lines[k].end);
  return Math.min(reff, lines.at(-1).end);
}

/** The scene at `t`, changing a moment before its first word. */
export const sceneAt = (show, t, lead = .35) => { let i = 0; while (i + 1 < show.length && show[i + 1].start - (show[i + 1].kind === 'break' ? 0 : lead) <= t) i++; return show[i] ?? null; };
