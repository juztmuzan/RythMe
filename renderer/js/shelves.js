// The shelves of Beranda: one is seen at a time, chosen by its name. In it the covers stand side by side like records in a rack, and
// the one that is pointed at opens. "Semua rak" shows them all.
// A shelf: { key, name, line, songs, source } or { key, name, line, items }, with `all` for its own page and `choices` for songs in
// several kinds: [{ name, line, songs, source }].
import { playList, playable } from './player.js';
import { el, icon, cover, fill, segmented } from './ui.js';
import { head, playButtons, trackList, trackMenu, openItem, playItem, card, canPlay, seeAll, go } from './views.js';
import { GLIDE, moves } from './motion.js';
import { say, locale } from './i18n.js';

const MANY = 30; // covers in a rack
const openOf = s => (s.choices ? { ...s, ...s.choices[pickedIn(s)], name: s.name } : s);
const chosen = new Map(); // shelf → the kind chosen in it
let current = null; // key of the shelf that is seen
const pickedIn = s => { const i = chosen.get(s.key) ?? s.first ?? 0; return s.choices[i]?.songs.length ? i : s.choices.findIndex(c => c.songs.length); };
const countOf = s => { const o = openOf(s); return o.songs ? say`${o.songs.length.toLocaleString(locale)} lagu` : say`${o.items.length} pilihan`; };

/** What stands in a rack: { title, sub, thumb, run, play, menu }. */
function contents(shelf) {
  const s = openOf(shelf);
  if (s.songs) return s.songs.slice(0, MANY).map((t, i) => ({ title: t.title, sub: t.artist, thumb: t.thumb, run: () => playList(s.songs, i, s.source), menu: at => trackMenu(at, t) }));
  return s.items.slice(0, MANY).map(x => ({ title: x.title, sub: x.artist || x.subtitle || '', thumb: x.thumb, run: () => openItem(x), play: canPlay(x) ? () => playItem(x) : null }));
}

/** The covers side by side. One is always open. All the others are equally narrow: so nothing slides away under the pointer when it opens another. */
function rack(list) {
  const nodes = list.map(x => el('button.slat', {
    attrs: { 'aria-label': [x.title, x.sub].filter(Boolean).join(', ') },
    on: {
      click: e => { if (cur === e.currentTarget) x.run(); else open(e.currentTarget); }, // a finger opens it first
      ...x.menu && { contextmenu: e => { e.preventDefault(); x.menu(e.currentTarget); } },
    },
  }, cover(x.thumb), el('span.slat-name', { textContent: x.title }),
  el('span.slat-foot', {}, el('b', { textContent: x.title }), x.sub ? el('small', { textContent: x.sub }) : null),
  x.menu || x.play ? el('span.card-play', { ...x.play && { on: { click: e => { if (cur !== e.currentTarget.parentNode) return; e.stopPropagation(); x.play(); } } } }, icon('play', { size: 18 })) : null));
  let cur = nodes[0];
  const open = n => { if (!n || n === cur) return; cur.classList.remove('on'); n.classList.add('on'); cur = n; };
  cur?.classList.add('on');
  const at = e => open(e.target.closest?.('.slat'));
  return el('div.slats.row-scroll', { on: { pointerover: e => { if (e.pointerType !== 'touch') at(e); }, focusin: at } }, ...nodes);
}

/** The names, and under them the chosen shelf. `now()`: the shelves there are; `more`: promises after which there may be others. */
export function shelfDeck(now, more = []) {
  let shelves = now(), waiting = more.length, drawn = '';
  const names = el('div.shelf-names.text-tabs', { attrs: { role: 'tablist', 'aria-label': say('Rak lagu') } }), body = el('div.shelf-body');
  const box = el('section.shelf-deck', {}, el('div.shelf-top', {}, names, el('button.pill', { textContent: say('Semua rak'), on: { click: () => go('shelves') } })), body);
  const shown = () => shelves.find(s => s.key === current) ?? shelves[0];
  const show = moved => {
    const s = shown();
    if (!s) { fill(body, waiting ? el('div.slats.wait', { attrs: { role: 'status', 'aria-label': say('Memuat') } }, ...Array.from({ length: 9 }, () => el('i'))) : null); return; }
    const o = openOf(s), print = JSON.stringify([s.key, o.line, s.note, (o.songs ?? o.items ?? []).slice(0, MANY).map(x => x.id)]);
    if (print === drawn) return; // the same as before: whoever is pointing at a cover is not disturbed
    drawn = print;
    fill(body, el('div.shelf-line', {}, el('span.muted', { textContent: o.line ?? '' }),
      s.choices ? segmented(s.choices.map((c, i) => [i, c.name]), pickedIn(s), i => { chosen.set(s.key, i); show(true); }) : null,
      s.note ? null : seeAll(say`Lihat semua: ${s.name}`, s.all ?? (() => go('shelf', { key: s.key })))),
    s.note ? el('p.muted.shelf-note', { textContent: s.note }) : rack(contents(s)));
    if (moved && moves()) body.lastChild.animate([{ opacity: 0, transform: 'translateX(18px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: GLIDE });
  };
  const mark = () => { const s = shown(); for (const b of names.children) { const on = b.dataset.key === s?.key; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); } };
  const draw = () => {
    box.hidden = !shelves.length && !waiting;
    fill(names, ...shelves.map(s => el('button', { textContent: s.name, dataset: { key: s.key }, attrs: { role: 'tab' }, on: { click: e => {
      if (shown().key === s.key) return;
      current = s.key; mark(); show(true);
      e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } } })));
    mark(); show(false);
  };
  draw();
  for (const p of more) p.finally(() => { waiting--; if (!box.isConnected) return; shelves = now(); draw(); }).catch(() => {});
  return box;
}

/** The page with every shelf: how many are in it, and its first covers. */
export const shelfTiles = shelves => el('div.shelf-tiles', {}, ...shelves.map(s => {
  const covers = [...new Set(contents(s).map(x => x.thumb).filter(Boolean))].slice(0, 4);
  return el('button.shelf-tile', { on: { click: () => (s.all ? s.all() : go('shelf', { key: s.key })) } },
    el('span.shelf-covers', {}, ...covers.map(c => cover(c))), el('b', { textContent: s.name }), el('small', { textContent: countOf(s) }));
}));

/** The page of one shelf that has no page of its own. */
export function shelfPage(shelf) {
  if (!shelf) return [head(say('Semua rak')), el('p.empty', { textContent: say('Rak ini sudah berganti. Yang baru ada di Beranda.') })];
  const s = openOf(shelf), kind = shelf.choices ? `${shelf.name} · ${shelf.choices[pickedIn(shelf)].name}` : shelf.name;
  return s.songs ? [head(kind, playButtons(playable(s.songs), s.source), s.line), trackList(s.songs, { source: s.source })]
    : [head(s.name, null, s.line), el('div.grid-cards', {}, ...s.items.map(card))];
}
