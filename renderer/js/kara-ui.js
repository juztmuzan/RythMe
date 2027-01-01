// Karaoke in the control panel (the switch, the voice slider and what is going on) and its row in Settings.
import { state, whileShown } from './state.js';
import { el, sheet, slider, toast, toggle } from './ui.js';
import { rowEl } from './rows.js';
import { askRemove, mb } from './download-ui.js';
import { again, clearSongs, fetchModel, hasGpu, karaokeState, modelInfo, setKaraoke, setKaraokeVoice, songsKept, stopFetch } from './karaoke.js';
import { say } from './i18n.js';

/** Asks before the model is fetched: it is large, and comes from someone else. */
function ask(bytes) {
  const s = sheet(say('Mode karaoke'), el('div.stack', {},
    el('p', { textContent: say`Vokal dipisahkan dari musiknya di PC ini, lagunya tidak dikirim ke mana pun. Untuk itu RythMe perlu mengunduh model AI buatan Ultimate Vocal Remover dari GitHub, sekali saja (${mb(bytes)}).` }),
    el('p.muted', { textContent: say('Kartu grafis bekerja selama sebuah lagu disiapkan. Hasilnya disimpan, paling banyak 2 GB.') }),
    el('div.row-center', {},
      el('button.pill', { textContent: say('Batal'), on: { click: () => s.close() } }),
      el('button.pill.primary', { textContent: say('Unduh'), on: { click: () => { s.close(); get(); } } }))));
}
async function get() {
  toast(say('Mengunduh karaoke. Lagunya tetap berjalan.'));
  try { await fetchModel(); setKaraoke(true); toast(say('Karaoke siap.')); }
  catch (e) { if (!/abort/i.test(e.message)) toast(say('Karaoke gagal diunduh. Periksa internet, lalu coba lagi.')); }
}
async function turn(on, back, close) {
  if (!on) { setKaraoke(false); return; }
  try {
    if (!await hasGpu()) { back(); toast(say('Kartu grafis PC ini tidak didukung.')); return; }
    const info = await modelInfo();
    if (info.model) { setKaraoke(true); return; }
    back(); // on once the model is there
    close(); // the panel would lie over the question
    ask(info.bytes);
  } catch (e) { back(); toast(e.message); }
}

/** `close` takes away the panel these rows are in. */
export function karaokeRows(close) {
  const s = state.settings, text = el('span'), act = el('button.link'), note = el('p.muted.cp-note.kara-note', { attrs: { role: 'status' } }, text, act);
  const row = toggle(say('Karaoke'), s.karaoke, on => turn(on, draw, close)), input = row.querySelector('input');
  const voice = slider(say('Vokal'), { min: 0, max: 1, step: .05, value: s.karaokeVoice, format: v => (v === 0 ? say('Hilang') : v === 1 ? say('Asli') : `${Math.round(v * 100)}%`), onInput: setKaraokeVoice });
  function draw() {
    const now = karaokeState();
    input.checked = s.karaoke;
    voice.hidden = !s.karaoke;
    note.hidden = !now.text;
    text.textContent = now.text;
    act.hidden = !now.again && !now.loading;
    act.textContent = now.loading ? say('Batal') : say('Coba lagi');
    act.onclick = now.loading ? stopFetch : again;
  }
  whileShown(row, ['karaoke', 'settings', 'track', 'version'], draw);
  draw();
  return [row, voice, note];
}

/** Settings > Musik dan unduhan: the songs kept without their voice. */
export function keptRow() {
  const btn = el('button.pill', { textContent: say('Hapus'), disabled: true }), row = rowEl('music', say('Lagu karaoke tersimpan'), say('Belum ada'), btn), hint = row.querySelector('small');
  const show = ({ songs, bytes }) => { btn.disabled = !songs; hint.textContent = songs ? say`${songs} lagu, ${mb(bytes)}. Yang paling lama tidak diputar terhapus sendiri di atas 2 GB.` : say('Belum ada'); };
  btn.onclick = () => askRemove(say('Hapus lagu karaoke?'), say('Lagu aslinya tidak ikut terhapus. Saat diputar dengan karaoke lagi, lagunya disiapkan dari awal.'), () => clearSongs().then(show).catch(e => toast(e.message)));
  songsKept().then(show).catch(() => {});
  return row;
}
