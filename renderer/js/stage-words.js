// The lyrics on the stage. The large styles are drawn letter by letter on a canvas (stage-type.js); the quiet ones, with whole lines to
// read, are text on the page: this places those lines, colours their words and shows the small line below.
import { state } from './state.js';
import { el } from './ui.js';
import { say } from './i18n.js';
import { lyr, sungEnd, sweep } from './lyrics.js';
import { dots, light } from './lyric-stage.js';
import { rowAt, timed } from './verse.mjs';
import { TYPED, stageType } from './stage-type.js';
import { glassLines } from './stage-glass.js';
import { loadFont } from './studio.js';
import { GLIDE, moves } from './motion.js';

const LEAD = .08; // a word is there just before it is heard
/** before, after: how many lines stand around the sung one. size: the letters, as a share of the box's height. wide: of its width. rows:
 *  at most. step: from line to line. one: only what is sung now, and nothing in a break. read: the whole line stands small below. */
const LOOKS = {
  beam: { before: 2, after: 2, size: .094, wide: .86, rows: 2, step: .16 },
  glass: { before: 0, after: 0, size: .29, wide: .88, rows: 2, one: true },
  side: { before: 1, after: 3, size: 0, wide: 1, rows: 9, gap: 1.6 },
  ...Object.fromEntries(TYPED.map(k => [k, { one: true, read: k === 'beat' || k === 'tunnel' }])),
};
export const STAGE_STYLES = [['ring', say('Cincin')], ['tunnel', say('Lorong')], ['wheel', say('Roda')], ['beam', say('Sorot')], ['block', say('Blok')], ['glass', say('Kaca')], ['drops', say('Tetes')], ['beat', say('Hentak')], ['stack', say('Tumpuk')]];

const same = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();

/** root: the box; go(line): play from there; canvas: for the styles that are drawn. */
export function stageWords(root, go, canvas) {
  const under = el('p.sg-under'), read = el('p.sg-read'), foot = el('div.sg-small', {}, read, under), pause = dots(), type = canvas && stageType(canvas);
  let style = null, L = LOOKS.beam, lines = [], reading = null, glass = null, soon = null, items = new Map(), at = -2, of = null, latin = null, other = null, own = 0, last = 0;
  root.append(foot);

  const make = i => {
    const l = lines[i], node = el('div.sg-line', { on: { click: () => go(l) } }), spans = l.sung.map(w => el('span.w', { textContent: w.text }));
    spans.forEach((s, k) => node.append(s, ...l.sung[k].space && k < spans.length - 1 ? [' '] : []));
    return { node, spans, l };
  };
  /** The largest letters with which a line fits, on as few rows as that takes. */
  const fit = it => {
    const W = root.clientWidth * L.wide, most = root.clientHeight * L.size, s = it.node.style;
    if (!L.size) { s.fontSize = ''; it.h = it.node.offsetHeight; return; }
    s.whiteSpace = 'nowrap'; s.width = 'max-content'; s.fontSize = '100px';
    const long = it.node.offsetWidth / 100, widest = Math.max(...it.spans.map(x => x.offsetWidth)) / 100, rows = Math.min(L.rows, it.spans.length, Math.ceil(long * most / W));
    let size = Math.min(most, W / Math.max(widest, rows > 1 ? long / rows * 1.16 : long));
    s.fontSize = `${size.toFixed(1)}px`;
    if (rows > 1) { s.whiteSpace = 'normal'; s.width = `${Math.min(W, Math.max(widest, long / rows * 1.16) * size + 2).toFixed(0)}px`; }
    // Words that break in more rows than was reckoned with must not reach the clock, the translation or the seek line.
    const room = root.clientHeight - foot.offsetHeight * 2;
    for (let n = 0; L.one && n < 9 && it.node.offsetHeight > room; n++) s.fontSize = `${(size *= .93).toFixed(1)}px`;
    it.h = it.node.offsetHeight;
  };
  const place = () => {
    const set = (i, y) => {
      const { node } = items.get(i), d = i - at;
      node.style.setProperty('--d', d); node.style.setProperty('--y', `${y.toFixed(1)}px`);
      node.dataset.at = d < 0 ? 'past' : d ? 'next' : 'now';
      node.setAttribute('aria-hidden', String(d !== 0));
    };
    if (!items.has(at)) return;
    const size = parseFloat(getComputedStyle(items.get(at).node).fontSize) || 20, gap = (L.gap ?? 0) * size, step = (L.step ?? 0) * root.clientHeight;
    set(at, 0);
    for (const way of [1, -1]) for (let i = at + way, y = 0; items.has(i); i += way) { const both = (items.get(i - way).h + items.get(i).h) / 2; y += Math.max(step, both * (step ? .92 : 1) + gap); set(i, y * way); }
  };
  const part = it => { it.node.remove(); glass?.drop(it); };
  const clear = () => { items.forEach(part); if (soon) part(soon.it); soon = null; items.clear(); under.textContent = ''; read.replaceChildren(); reading = null; at = -2; };
  const show = i => {
    const jump = Math.abs(i - at) > 1 || at < 0;
    at = i;
    root.parentNode.style.setProperty('--sway', (Math.abs(i) * 37 % 11 - 5) / 5); // the lamps look for a new place
    const typed = TYPED.includes(style);
    for (const [k, it] of items) if (i < 0 || k < i - L.before || k > i + L.after) {
      items.delete(k);
      it.node.dataset.at = k < i || L.one ? 'gone' : 'far';
      if (!L.one) it.node.style.setProperty('--y', `${(parseFloat(it.node.style.getPropertyValue('--y')) || 0) - it.h * (k < i ? 1.3 : -1.3)}px`); // it leaves in the way the others move
      setTimeout(part, jump ? 0 : 520, it);
    }
    under.textContent = i >= 0 && lyr.showTranslation && other?.[lines[i].i] || '';
    if (i < 0) { read.replaceChildren(); reading = null; return; }
    if (!typed) {
      for (let k = Math.max(0, i - L.before); k <= Math.min(lines.length - 1, i + L.after); k++) {
        if (items.has(k)) continue;
        const cut = soon?.i === k ? soon.it : null, it = cut ?? make(k);
        if (cut) { soon = null; it.node.classList.remove('soon'); }
        items.set(k, it);
        it.node.classList.toggle('fresh', !jump || L.one); // comes in from further away
        if (!cut) { root.append(it.node); fit(it); }
      }
      place();
      if (style === 'glass') glaze(i);
    } else if (L.read) {
      reading = lines[i];
      reading.spans = reading.sung.map(w => el('span.w', { textContent: w.text }));
      read.replaceChildren(...reading.spans.flatMap((s, k) => (reading.sung[k].space ? [s, ' '] : [s])));
    }
  };
  /** Puts the glass on the line that is sung, and cuts the next one in time, out of sight. */
  const glaze = i => {
    const it = items.get(i);
    glass ??= glassLines();
    glass.wear(it);
    if (moves()) it.node.animate([{ transform: 'translate(-50%, -50%) translateY(6vh) scale(1.1)' }, { transform: 'translate(-50%, -50%)' }], { duration: 520, easing: 'cubic-bezier(.22, .9, .24, 1)' });
    setTimeout(() => {
      if (!glass || at !== i || soon?.i === i + 1 || !lines[i + 1] || style !== 'glass') return;
      if (soon) part(soon.it);
      soon = { i: i + 1, it: make(i + 1) };
      soon.it.node.classList.add('soon');
      root.append(soon.it.node); fit(soon.it); glass.cut(soon.it);
    }, 300);
  };
  const load = () => {
    of = lyr.data.synced; latin = state.settings.lyricRomaji ? lyr.romanized : null; other = lyr.translation;
    clear();
    lines = of.map((l, i) => {
      const line = { ...l, i, end: Math.max(l.time + .3, l.end ?? sungEnd(of, i)) }, read = latin?.[i];
      // Latin letters have no times of their own: every word gets its share of the line.
      if (read && same(read) !== same(l.text)) { const ws = read.trim().split(/\s+/), each = (line.end - l.time) / ws.length; line.sung = ws.map((text, k) => ({ text, time: l.time + k * each, end: l.time + (k + 1) * each, space: true })); }
      else line.sung = timed(line);
      return line;
    }).filter(l => /[\p{L}\p{N}]/u.test(l.text || ''));
    type?.lines(lines);
  };
  const fresh = () => { if (of !== lyr.data.synced || latin !== (state.settings.lyricRomaji ? lyr.romanized : null) || other !== lyr.translation) load(); };

  return {
    stop() { glass?.stop(); glass = null; },
    get empty() { return !lines.length; },
    get ground() { return type?.ground ?? null; },
    style(k) {
      if (k === style) return;
      style = k; L = LOOKS[k]; root.dataset.style = k; clear(); fresh();
      const typed = TYPED.includes(k);
      if (canvas) canvas.hidden = !typed;
      if (type) loadFont('Inter').then(() => { if (style !== k) return; if (typed) { type.size(); type.style(k); } else { type.style(''); type.clear(); } this.fit(); });
      if (moves() && k !== 'side') for (const n of [root, canvas]) n?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: GLIDE });
    },
    /** The song's cover, colour and names, for the styles that are drawn. */
    song({ title, cover, tint }) { if (title) canvas.dataset.title = title; if (cover !== undefined) type.hub(cover); if (tint) type.tint(tint); },
    lean(x, y) { type?.lean(x, y); },
    fit() { const i = at; clear(); type?.size(); if (i >= 0) show(i); },
    /** Draws the moment `t` of the song. Returns true when more has to be drawn although the song stands still. */
    sync(t, playing) {
      fresh();
      if (!lines.length) return;
      // The player tells the time in small steps; the letters need it even.
      const now = performance.now(), dt = Math.min(.1, (now - last) / 1000);
      last = now; own += playing ? dt : 0;
      own = !playing || Math.abs(t - own) > .22 ? t : own + (t - own) * .1;
      let i = -1;
      if (L.one) i = rowAt(lines, t + LEAD);
      else { while (i + 1 < lines.length && lines[i + 1].time <= t + LEAD) i++; i = Math.max(0, i); }
      if (i !== at) show(i);
      const it = items.get(at), part = w => (t - w.time) / Math.max(.12, w.end - w.time);
      if (reading) reading.sung.forEach((w, k) => sweep(reading.spans[k], part(w)));
      if (it) it.l.sung.forEach((w, k) => sweep(it.spans[k], part(w)));
      // The dots of a break, where nothing else is shown. Styles with lines around the sung one (Sorot) keep them all instead
      let n = 0;
      while (n < lines.length && lines[n].time <= t) n++;
      const from = n ? lines[n - 1].end : 0, to = lines[n]?.time, rest = L.one && style !== 'ring' && state.settings.lyricDots && to - from >= 5 && t > from + 1.4 && t < to - .35;
      if (rest) light(pause, t, from, to);
      if (rest !== pause.isConnected) { if (rest) root.append(pause); else pause.remove(); }
      root.classList.toggle('resting', !!rest);
      if (TYPED.includes(style)) type?.draw(own);
    },
  };
}
