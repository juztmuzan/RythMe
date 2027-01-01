// Settings > Modul: the parts RythMe is made of, with the version in use, where each comes from, and a look for newer ones.
import { el, icon, toast, toggle } from './ui.js';
import { group, item, rowEl, tileIcon } from './rows.js';
import { state, setSetting } from './state.js';
import { REPO } from './maker.mjs';
import { fetchUpdate, installUpdate, onUpdate, updateWords } from './update-card.js';
import { say, locale } from './i18n.js';

const api = window.api;
/** [id, name, icon, what it is for, its page]. The ids are those of lib/modules.mjs; a model has none there. */
const LISTS = () => [
  [say('Diperbarui sendiri setiap hari'), [
    ['youtubei.js', 'YouTube.js', 'search', say('Mencari dan memutar dari YouTube Music'), 'https://github.com/LuanRT/YouTube.js'],
    ['yt-dlp', 'yt-dlp', 'download', say('Mengunduh lagu, dan cadangan kalau YouTube.js gagal'), 'https://github.com/yt-dlp/yt-dlp'],
    ['ffmpeg', 'FFmpeg', 'wave', say('Membuka format lagu yang jarang, dan menyimpan karaoke'), 'https://www.gyan.dev/ffmpeg/builds/'],
  ]],
  [say('Ikut pembaruan RythMe'), [
    ['rythme', 'RythMe', 'music', say('Aplikasinya sendiri, dengan semua di bawah ini'), `${REPO}/releases`],
    ['electron', 'Electron', 'layers', say('Jendela dan mesin aplikasi'), 'https://github.com/electron/electron'],
    ['music-metadata', 'music-metadata', 'music', say('Membaca judul, artis, dan sampul dari file lagu'), 'https://github.com/Borewit/music-metadata'],
    ['mediabunny', 'Mediabunny', 'video', say('Menyimpan video dan foto bergerak'), 'https://github.com/Vanilagy/mediabunny'],
    ['@mediapipe/tasks-vision', 'MediaPipe', 'user', say('Menemukan orang di foto dan video'), 'https://github.com/google-ai-edge/mediapipe'],
    ['onnxruntime-web', 'ONNX Runtime', 'gauge', say('Menjalankan model karaoke dan pemotong foto'), 'https://github.com/microsoft/onnxruntime'],
    ['kuromoji', 'kuromoji', 'translate', say('Lirik Jepang dalam huruf Latin'), 'https://github.com/takuyaa/kuromoji.js'],
    ['pinyin-pro', 'pinyin-pro', 'translate', say('Lirik Mandarin dalam huruf Latin'), 'https://github.com/zh-lx/pinyin-pro'],
    ['any-ascii', 'any-ascii', 'text', say('Huruf lain dalam huruf Latin'), 'https://github.com/anyascii/anyascii'],
    ['qrcode', 'node-qrcode', 'qr', say('Kode QR untuk HP'), 'https://github.com/soldair/node-qrcode'],
  ]],
  [say('Model'), [
    [null, 'UVR-MDX-NET Inst HQ 4', 'mic', say('Memisahkan vokal untuk karaoke'), 'https://github.com/TRvlvr/model_repo'],
    [null, 'MODNet', 'crop', say('Memotong orang dari foto'), 'https://github.com/ZHKKKe/MODNet'],
    [null, 'Anime Segmentation', 'sticker', say('Memotong tokoh gambar dari foto'), 'https://github.com/SkyTNT/anime-segmentation'],
  ]],
];

const TRIED = new Set(['youtubei.js', 'ffmpeg']); // a new version is tried out before it is used
// Kept while the app runs: a check goes on, and its answers stay, when the page is left.
const versions = new Map(), answers = new Map(), painters = new Map(); // id → version; → 'busy', 'failed' or what check() found; → draws its row
let running = null, paintTop = () => {};
onUpdate(() => paintTop());

function stateOf(id) {
  const a = answers.get(id);
  if (!a) return ['', ''];
  if (a === 'busy') return ['', TRIED.has(id) ? say('Mengecek. Versi baru dicoba dulu, bisa beberapa menit.') : say('Mengecek…')];
  if (a === 'failed') return ['bad', say('Tidak bisa dicek. Coba lagi nanti.')];
  if (a.next && id === 'rythme') return ['new', say`${a.next} sudah siap dipasang`];
  if (a.next) return ['new', say`${a.next} sudah siap, dipakai setelah RythMe dibuka lagi`];
  if (a.newest) return ['new', TRIED.has(id) ? say`${a.newest} sudah terbit, dipakai setelah lolos uji` : say`${a.newest} sudah terbit`];
  return ['ok', a.renewed ? say`Baru diperbarui ke ${a.version}` : say('Versi terbaru')];
}

function partRow([id, name, ic, what, url]) {
  const version = el('span.set-value'), status = el('small.mod-state', { attrs: { role: 'status' } }), from = url.replace(/^https:\/\/(www\.)?|\/$/g, '');
  const row = el('button.set-item.set-link.mod-row', { title: say`Buka ${from}`, on: { click: () => api.openExternal(url) } }, tileIcon(ic),
    el('span.setting-row', {}, el('span', {}, el('strong', { textContent: name }), el('small', { textContent: what }), status),
      el('span.set-end', {}, el('span.mod-from', {}, version, el('small', { textContent: from })), icon('open', { size: 17 }))));
  if (!id) { version.remove(); return row; }
  const paint = () => {
    const [kind, text] = stateOf(id);
    version.textContent = versions.get(id) ?? '…';
    status.textContent = text; status.dataset.kind = kind;
  };
  painters.set(id, paint);
  paint();
  if (!versions.has(id)) api.modules.version(id).then(v => v, () => '').then(v => { if (!answers.get(id)?.version) versions.set(id, v || say('Tidak terpasang')); painters.get(id)(); });
  return row;
}

async function look(id) {
  answers.set(id, 'busy'); painters.get(id)();
  const a = await api.modules.check(id).catch(e => { console.warn('module', id, e.message); return 'failed'; });
  answers.set(id, a);
  if (a.version) versions.set(id, a.version);
  painters.get(id)();
}
function checkAll() {
  running ??= Promise.all([...painters.keys()].map(look)).then(() => {
    running = null;
    const all = [...answers.values()], failed = all.filter(a => a === 'failed').length, newer = all.filter(a => a.next || a.newest).length;
    toast(failed === all.length ? say('Tidak bisa mengecek. Periksa sambungan internet.') : failed ? say`${failed} modul tidak bisa dicek` : newer ? say`${newer} modul punya versi lebih baru` : say('Semua modul sudah terbaru'));
    paintTop();
  });
  paintTop();
}

export function modulePart() {
  const button = el('button.pill.primary', { on: { click: checkAll } }), top = rowEl('refresh', say('Pembaruan modul'), ' ', button), hint = top.querySelector('small');
  // A new RythMe that waits stands on top of everything.
  const wait = rowEl('download', ' ', ' ', el('button.pill'));
  wait.classList.add('mod-wait');
  wait.hidden = true;
  const own = item('refresh', toggle(say('Perbarui RythMe sendiri'), state.settings.autoUpdate, v => { setSetting('autoUpdate', v); paintTop(); }, say('Versi baru diunduh, lalu dipasang saat RythMe ditutup. Kalau mati, kamu hanya diberi tahu.')));
  paintTop = async () => {
    button.disabled = !!running;
    button.textContent = running ? say('Mengecek…') : say('Cek pembaruan');
    const at = await api.modules.last();
    const news = await api.update.state(), act = wait.querySelector('button');
    wait.hidden = !news;
    if (news) {
      const words = updateWords(news);
      wait.querySelector('strong').textContent = words.title; wait.querySelector('small').textContent = words.hint;
      act.textContent = words.button; act.disabled = words.busy; act.onclick = news.part === 1 ? installUpdate : fetchUpdate;
    }
    hint.textContent = at ? say`Terakhir dicek ${new Date(at).toLocaleString(locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : say('Belum pernah dicek');
  };
  paintTop();
  const karaoke = [], lists = LISTS().flatMap(([caption, parts]) => group(caption, ...parts.map(p => { const row = partRow(p); if (p[2] === 'mic') karaoke.push(row); return row; })));
  api.karaoke.info().then(({ model, bytes }) => { karaoke[0].querySelector('.mod-state').textContent = model ? say`Sudah diunduh, ${Math.round(bytes / 1e6)} MB` : say('Belum diunduh. RythMe bertanya dulu saat karaoke pertama kali dinyalakan.'); });
  return [...group(null, wait, top, own), ...lists];
}
