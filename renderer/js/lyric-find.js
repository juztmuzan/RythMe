// Finding a line in the lyrics: a field above them, and while it holds words the matching lines in their place. A press on one plays from there.
import { lyr, playLine } from './lyrics.js';
import { el, fmt, icon } from './ui.js';
import { say } from './i18n.js';
import { linesWith } from './verse.mjs';

/** Opens the field in `panel` (above the lyrics) and returns what closes it. */
export function findInLyrics(panel, onClose) {
  const list = el('div.lf-list', { hidden: true });
  const input = el('input', { type: 'search', placeholder: say('Cari di lirik'), autocomplete: 'off', attrs: { 'aria-label': say('Cari di lirik') } });
  const box = el('div.lf', {}, el('div.searchbox', {}, icon('search', { size: 17 }), input), list);
  const close = () => { box.remove(); panel.classList.remove('finding'); onClose(); };
  const open = ({ i, time }) => {
    close();
    if (time === undefined) panel.querySelectorAll('.plain > div')[i]?.scrollIntoView({ block: 'center' }); else playLine(lyr.data.synced[i]);
  };
  input.addEventListener('input', () => {
    const q = input.value.trim(), found = linesWith(q, lyr.data, lyr.romanized, lyr.translation);
    list.hidden = !q;
    panel.classList.toggle('finding', !!q);
    list.replaceChildren(...found.map(f => el('button', { on: { click: () => open(f) } }, el('span', { textContent: f.text }), f.time === undefined ? null : el('small', { textContent: fmt(f.time) }))),
      ...(found.length ? [] : [el('p.lyr-empty', { textContent: say('Tidak ada baris dengan kata itu.') })]));
  });
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'Enter' && e.target === input) list.querySelector('button')?.click();
  });
  panel.prepend(box);
  input.focus();
  return close;
}
