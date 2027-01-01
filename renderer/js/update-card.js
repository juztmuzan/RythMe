// A new RythMe (lib/app-update.mjs): a card says so, fetches it and puts it in place, all without a browser. Settings > Modul shows the same in a row.
import { state, setSetting, emit, on } from './state.js';
import { el, icon, iconBtn, toast } from './ui.js';
import { glassPanel } from './liquid.js';
import { GLIDE, moves } from './motion.js';
import { say } from './i18n.js';

const api = window.api;
/** Calls fn whenever something changed: a version was found, more of it is there, or it waits. */
export const onUpdate = fn => on('update', fn);
export const fetchUpdate = () => api.update.download().catch(e => { console.warn('update', e.message); toast(say('RythMe gagal diunduh. Periksa internet, lalu coba lagi.')); });
export const installUpdate = () => api.update.install();

let mine = ''; // the version that runs
/** The words for a version: { title, hint, button, busy }. `part`: see state() in lib/app-update.mjs. */
export function updateWords({ version, part, bytes }) {
  if (part === 1) return { title: say`RythMe ${version} siap`, hint: state.settings.autoUpdate ? say('Terpasang sendiri saat RythMe ditutup, sekitar satu menit') : say('RythMe tertutup sekitar satu menit, lalu terbuka lagi'), button: say('Pasang sekarang'), busy: false };
  if (part !== null) return { title: say`Mengunduh RythMe ${version}`, hint: say`${Math.floor(part * 100)}% dari ${Math.round(bytes / 1e6)} MB. Musikmu tetap berjalan.`, button: say('Pasang sekarang'), busy: true };
  return { title: say`RythMe ${version} sudah ada`, hint: say`Kamu memakai ${mine}. Unduh dan pasang langsung dari sini.`, button: say('Unduh'), busy: false };
}

let card = null, away = false;
function close() {
  const old = card.box;
  card = null;
  if (!moves()) { old.remove(); return; }
  old.animate([{ opacity: 1 }, { transform: 'translateX(40px)', opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' }).onfinish = () => old.remove();
}
function open(version) {
  const title = el('strong'), hint = el('small'), list = el('ul'), bar = el('i'), act = el('button.pill.primary');
  const later = () => { setSetting('updateTold', version); close(); };
  const box = el('aside.update-card.glass', { attrs: { role: 'status', 'aria-label': say('Versi baru RythMe') } },
    el('header', {}, el('span.set-ic', {}, icon('download', { size: 18 })), el('span', {}, title, hint), iconBtn('x', say('Tutup'), later)),
    list, el('div.progress', {}, bar), el('footer', {}, el('button.pill', { textContent: say('Nanti'), on: { click: later } }), act));
  document.body.append(box);
  glassPanel(box);
  if (moves()) box.animate([{ transform: 'translateX(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: GLIDE });
  return { version, box, title, hint, list, bar, act };
}
function draw(news) {
  if (card && card.version !== news?.version) close();
  if (!news) return;
  if (!card) {
    // While RythMe renews itself there is nothing to ask until the new version waits. Sent away once, a version doesn't come back.
    if (state.settings.updateTold === news.version || (state.settings.autoUpdate && news.part !== 1)) return;
    card = open(news.version);
    if (away) try { const n = new Notification(updateWords(news).title, { body: updateWords(news).hint, silent: true }); n.onclick = () => api.app.focusMain(); } catch { /* the card stays */ }
  }
  const words = updateWords(news), { title, hint, list, bar, act } = card;
  title.textContent = words.title; hint.textContent = words.hint;
  if (!list.childElementCount) list.append(...news.news.slice(0, 3).map(t => el('li', { textContent: t })));
  bar.parentElement.hidden = !words.busy;
  bar.style.width = `${Math.round((news.part ?? 0) * 100)}%`;
  act.textContent = words.button; act.disabled = words.busy; act.onclick = news.part === 1 ? installUpdate : fetchUpdate;
}

export async function startUpdates() {
  on('away', v => { away = v; });
  api.update.onChange(news => { draw(news); emit('update'); });
  mine = await api.app.version();
  draw(await api.update.state());
}
