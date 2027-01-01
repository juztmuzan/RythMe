// The settings page.
import { state, on, save, saveNow, stopSaving, setSetting, DEFAULT_SETTINGS } from './state.js';
import { refit } from './liquid.js';
import { el, icon, segmented, toggle, slider, toast, sheet, fill } from './ui.js';
import { registerPage, head, go, rerender } from './views.js';
import { pushEngine } from './controls.js';
import { group, item, rowEl, linkRow } from './rows.js';
import { resetFolders } from './groups.js';
import { playbackRows, soundRows, timedRows } from './playback.js';
import { chartCountries } from './countries.mjs';
import { performanceRows } from './perf-page.js';
import { player, beforeClose } from './player.js';
import { moves } from './motion.js';
import { downloadSettings } from './downloads.js';
import { keptRow } from './kara-ui.js';
import { aboutPart } from './about.js';
import { modulePart } from './modules-page.js';
import { LANGS } from './i18n-core.mjs';
import { say, lang, locale, point } from './i18n.js';

const api = window.api;

export const APP_ICONS = [
  ['default', say('Bawaan')], ['malam', say('Malam')], ['kaca', say('Kaca')], ['emas', say('Emas')], ['hutan', say('Hutan')],
  ['samudra', say('Samudra')], ['senja', say('Senja')], ['permen', say('Permen')], ['neon', 'Neon'], ['gema', say('Gema')],
  ['bintang', say('Bintang')], ['aurora', 'Aurora'], ['mawar', say('Mawar')], ['langit', say('Langit')], ['kopi', say('Kopi')],
  ['lavender', 'Lavender'], ['mint', 'Mint'], ['bara', say('Bara')], ['mono', 'Mono'], ['pelangi', say('Pelangi')],
];
export function applyTheme() {
  const s = state.settings;
  // Over a full-screen video everything is dark glass, whatever the theme.
  const dark = document.body.classList.contains('video-full') || (s.theme === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : s.theme !== 'light');
  document.body.classList.toggle('theme-dark', dark);
  document.body.classList.toggle('theme-light', !dark);
  document.body.classList.toggle('glass-on', s.glass);
  refit();
  document.documentElement.style.setProperty('--zoom', s.zoom);
  api.app.theme(dark ? 'dark' : 'light', s.zoom);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => state.settings.theme === 'auto' && applyTheme());
on('videoFull', applyTheme);

// ---- Settings --------------------------------------------------------------------------------
/** The settings of each part; the list beside them opens one, and its field searches across all of them. */
function parts() {
  const s = state.settings;
  const glassy = rowEl('drop', say('Kejernihan kaca'), say('Bening menampakkan yang di baliknya, Buram membuat tulisan lebih mudah dibaca'), segmented([['clear', say('Bening')], ['normal', say('Sedang')], ['frosted', say('Buram')]], s.glassBlur, v => { setSetting('glassBlur', v); refit(); }));
  glassy.hidden = !s.glass;
  return {
    tampilan: [say('Tampilan'), () => [...group(say('Warna dan kaca'),
      rowEl('sun', say('Tema'), null, segmented([['dark', say('Gelap')], ['light', say('Terang')], ['auto', say('Ikuti Windows')]], s.theme, v => { setSetting('theme', v); applyTheme(); })),
      rowEl('sparkles', say('Gaya'), say('Kaca memakai efek tembus pandang Liquid Glass'), segmented([['glass', say('Kaca')], ['flat', say('Datar')]], s.glass ? 'glass' : 'flat', v => { setSetting('glass', v === 'glass'); glassy.hidden = !s.glass; applyTheme(); })),
      glassy,
      rowEl('image', say('Latar pemutar'), say('Kabut: sampul yang diburamkan. Polos: satu warna dari sampul.'), segmented([['smoke', say('Kabut sampul')], ['plain', say('Warna polos')]], s.playerBackdrop, v => setSetting('playerBackdrop', v)))),
    ...group(say('Ukuran dan halaman'),
      rowEl('text', say('Ukuran tampilan'), say('Semua tulisan, tombol, dan sampul ikut berubah'), segmented([[.9, '90%'], [1, '100%'], [1.1, '110%'], [1.25, '125%']], s.zoom, v => { setSetting('zoom', v); applyTheme(); })),
      rowEl('home', say('Halaman pembuka'), say('Yang tampil saat RythMe dibuka'), segmented([['home', say('Beranda')], ['search', say('Cari')], ['library', say('Pustaka')]], s.startPage, v => setSetting('startPage', v))),
      rowEl('trend-up', say('Tangga lagu dari'), say('Untuk Tangga lagu di halaman Cari'), el('select.input', { style: 'width:200px', attrs: { 'aria-label': say('Tangga lagu dari') }, on: { change: e => { setSetting('chartCountry', e.target.value); saveNow(); } } },
        ...[['', say('Ikuti bahasa menu')], ...chartCountries(locale, say('Seluruh dunia'))].map(([v, l]) => el('option', { value: v, textContent: l, selected: s.chartCountry === v }))))),
    ...group(say('Layar penuh'),
      linkRow('ambient', say('Mode ambient'), say('Sampul, lirik, latar, dan jam di layar penuh'), async () => { const { ambientOptions } = await import('./ambient.js'); sheet(say('Mode ambient'), el('div.stack', {}, ...ambientOptions())); }),
      linkRow('sparkles', say('Mode panggung'), say('Video, cahaya, dan lirik besar di layar penuh. Tekan P.'), async () => { const { stageOptions } = await import('./stage-mode.js'); sheet(say('Mode panggung'), el('div.stack', {}, ...stageOptions())); }),
      rowEl('clock', say('Layar santai'), say('Mode ambient atau panggung terbuka sendiri saat musik jalan dan PC tidak disentuh. Sentuh apa saja untuk kembali.'), segmented([[0, say('Mati')], ...[2, 5, 10].map(n => [n, say`${n} menit`])], s.idleScreen, v => setSetting('idleScreen', v)))),
    ...group(say('Bahasa dan ikon'),
      rowEl('translate', say('Bahasa menu'), say('RythMe dimuat ulang sebentar saat bahasanya diganti.'), segmented(LANGS, lang, changeLang)),
      el('div.setting-row.set-wide', {},
        el('span', {}, el('strong', { textContent: say('Ikon aplikasi') }), el('small', { textContent: say('Mengganti ikon di taskbar, tray, dan pintasan Desktop/Start.') })),
        iconGrid()))]],
    lirik: [say('Lirik'), () => [...group(say('Tampilan lirik'),
      linkRow('lyrics', say('Gaya, font, dan cahaya'), say('Baris, Chat, Dinamis, atau Mesin tik'), async () => (await import('./lyrics.js')).lyricSetup('tampilan')),
      item('more', toggle(say('Titik saat jeda'), s.lyricDots, v => setSetting('lyricDots', v), say('Titik berdenyut muncul di bagian musik tanpa vokal.')))),
    ...group(say('Waktu dan bahasa'),
      item('gauge', slider(say('Jeda audio'), { min: 0, max: 0.6, step: 0.05, value: s.lyricLatency, format: v => say`${v.toFixed(2).replace('.', point)} dtk`, onInput: v => setSetting('lyricLatency', v) })),
      rowEl('translate', say('Terjemahkan ke'), null, el('select.input', { style: 'width:180px', on: { change: e => setSetting('translateTo', e.target.value) } },
        ...[['id', say('Indonesia')], ['en', say('Inggris')], ['jv', say('Jawa')], ['su', say('Sunda')], ['ms', say('Melayu')], ['ja', say('Jepang')], ['ko', say('Korea')], ['zh', say('Mandarin')], ['ar', say('Arab')], ['es', say('Spanyol')]]
          .map(([v, l]) => el('option', { value: v, textContent: l, selected: s.translateTo === v })))),
      item('lock', toggle(say('Lirik di layar kunci'), s.lockLyrics, v => setSetting('lockLyrics', v), say('Baris lirik menggantikan nama artis di kontrol media Windows, widget media, dan layar kunci.'))))]],
    pemutaran: [say('Pemutaran'), playbackRows],
    suara: [say('Suara'), soundRows],
    jadwal: [say('Jadwal dan timer'), timedRows],
    performa: [say('Performa'), performanceRows],
    unduhan: [say('Musik dan unduhan'), () => [...downloadSettings(),
    ...group(say('Musik di PC'),
      linkRow('folder', say('Folder musik'), say('Lagu dari folder di PC ini ikut masuk pustaka'), () => go('local'), state.localFolders.length ? say`${state.localFolders.length} folder` : say('Belum ada')),
      rowEl('folder', say('Reset folder lagu'), say('Keluarkan semua folder musik kecuali folder unduhan. File lagunya tidak dihapus.'), el('button.pill', { textContent: say('Reset folder'), on: { click: resetFolders } }))),
    ...group(say('Karaoke'), keptRow()),
    ...group(say('Dari aplikasi lain'),
      linkRow('link', say('Impor playlist'), say('Dari tautan YouTube, Spotify, atau Apple Music'), () => import('./imports.js').then(m => m.importSheet())))]],
    remote: [say('Kontrol dari HP'), () => group(null, remoteBlock())],
    privasi: [say('Riwayat dan privasi'), () => group(null,
      item('clock', toggle(say('Simpan riwayat dengar'), s.keepHistory, v => setSetting('keepHistory', v), say('Kalau dimatikan, lagu yang diputar tidak dicatat: riwayat, statistik, rangkaian hari, dan saran berhenti bertambah.'))),
      item('search', toggle(say('Simpan pencarian'), s.keepSearches, v => setSetting('keepSearches', v), say('Kata yang sudah tersimpan bisa dihapus di halaman Cari.'))),
      rowEl('trash', say('Hapus riwayat dengar'), say('Riwayat, statistik, dan recap dimulai dari awal.'), el('button.pill', { textContent: say('Hapus'), on: { click: clearHistory } })))],
    data: [say('Cadangan dan reset'), () => group(null,
      rowEl('save', say('Cadangkan'), say('Simpan semua pustaka, playlist, dan pengaturan ke satu berkas.'), el('button.pill', { textContent: say('Simpan cadangan'), on: { click: async () => { if (await api.backup.export()) toast(say('Cadangan disimpan.')); } } })),
      rowEl('upload', say('Pulihkan'), say('Ganti data sekarang dengan isi berkas cadangan.'), el('button.pill', { textContent: say('Pulihkan…'), on: { click: restore } })),
      rowEl('repeat', say('Atur ulang preferensi'), say('Kembalikan tampilan, lirik, suara, dan ikon ke bawaan.'), el('button.pill', { textContent: say('Atur ulang…'), on: { click: resetPrefs } })))],
    modul: [say('Modul'), modulePart],
    tentang: [say('Tentang'), () => aboutPart(showKeys)],
  };
}

// The list at the left, and beside it the part that is open.
const LIST = [
  [['tampilan', 'palette'], ['lirik', 'lyrics']],
  [['pemutaran', 'play'], ['suara', 'volume'], ['jadwal', 'alarm'], ['performa', 'gauge']],
  [['unduhan', 'download'], ['remote', 'phone']],
  [['privasi', 'lock'], ['data', 'save'], ['modul', 'puzzle'], ['tentang', 'info']],
];

registerPage('settings', params => {
  const all = parts(), pane = el('div.set-pane'), tabs = {};
  if (!all[params.part]) params.part = 'tampilan'; // kept in the route, so coming back lands on the same part
  const list = el('nav.surface.set-list', { attrs: { 'aria-label': say('Pengaturan') } }, ...LIST.map(part => el('div', {}, ...part.map(([key, ic]) => tabs[key] = el('button.set-tab', { on: { click: () => open(key) } }, icon(ic, { size: 19 }), el('span', { textContent: all[key][0] }))))));
  const draw = () => {
    for (const [k, b] of Object.entries(tabs)) { const on = k === params.part && !input.value.trim(); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
    const q = input.value.trim().toLowerCase();
    if (!q) { const [title, build] = parts()[params.part]; fill(pane, head(title), ...build()); return; }
    // The matching settings themselves, usable right here, under the name of the part they live in.
    const hits = Object.values(parts()).flatMap(([title, build]) => {
      const rows = build().filter(Boolean).flatMap(n => (n.matches('.settings-group') ? [...n.children] : [])).filter(r => `${title} ${r.textContent}`.toLowerCase().includes(q));
      return rows.length ? group(title, ...rows) : [];
    });
    fill(pane, head(say('Hasil pencarian')), ...(hits.length ? hits : [el('p.empty', { textContent: say`Tidak ada yang cocok dengan “${input.value.trim()}”` })]));
  };
  const open = part => {
    params.part = part;
    input.value = '';
    draw();
    pane.closest('#view').scrollTop = 0;
    if (moves()) pane.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
  };
  const input = el('input', { type: 'search', placeholder: say('Cari di pengaturan'), autocomplete: 'off', attrs: { 'aria-label': say('Cari di pengaturan') } });
  input.addEventListener('input', () => { pane.closest('#view').scrollTop = 0; draw(); });
  draw();
  return el('div.set-page', {}, el('div.set-side', {}, el('h2', { textContent: say('Pengaturan') }), el('div.searchbox', {}, icon('search', { size: 17 }), input), list), pane);
});

const KEYS = [
  [[say('Spasi')], say('Putar atau jeda')], [['←', '→'], say('Mundur atau maju 5 detik')], [['Ctrl', '← →'], say('Lagu sebelumnya atau berikutnya')], [['Ctrl', 'F'], say('Cari')],
  [['Ctrl', 'L'], say('Sukai lagu, atau batalkan')], [['Ctrl', say('klik')], say('Pilih beberapa lagu di daftar')], [['Shift', say('klik')], say('Pilih semua lagu di antaranya')],
  [['P'], say('Buka atau tutup mode panggung')], [['F11'], say('RythMe memenuhi layar')], [['Alt', '←'], say('Halaman sebelumnya')], [['Esc'], say('Tutup menu, jendela, atau layar penuh')],
];
const showKeys = () => sheet(say('Pintasan keyboard'), el('dl.keys', {}, ...KEYS.map(([keys, what]) => el('div', {}, el('dt', {}, ...keys.map(k => el('kbd', { textContent: k }))), el('dd', { textContent: what })))));

function iconGrid() {
  const wrap = el('div.icon-grid');
  const draw = () => wrap.replaceChildren(...APP_ICONS.map(([k, label]) => el('button' + (state.settings.appIcon === k ? '.on' : ''), {
    on: { click: async () => { state.settings.appIcon = k; save('settings'); const n = await api.app.icon(k); toast(n ? say`Ikon diganti. ${n} pintasan diperbarui.` : say('Ikon diganti.')); draw(); } },
  }, el('img', { src: `/icons/${k}.png`, alt: '' }), el('span', { textContent: label }))));
  draw();
  return wrap;
}

let showPhones = () => {}; // set by the page that is open
api.remote.onPhones(n => showPhones(n));
function remoteBlock() {
  const box = el('div.remote');
  const turn = work => async e => { e.currentTarget.disabled = true; try { draw(await work()); } catch (err) { draw(null); toast(err.message); } };
  function draw(info) {
    showPhones = () => {};
    if (!info) {
      fill(box, rowEl('phone', say('Remote lewat kode QR'), say('Kendalikan RythMe dari HP di jaringan yang sama. Windows mungkin meminta izin firewall.'),
        el('button.pill.primary', { textContent: say('Tampilkan kode QR'), on: { click: turn(api.remote.start) } })));
      return;
    }
    const status = el('p.remote-status', { attrs: { role: 'status' } });
    showPhones = n => { status.classList.toggle('on', n > 0); status.textContent = n ? say`${n} HP tersambung` : say('Menunggu HP…'); };
    showPhones(info.phones);
    fill(box, el('div.qr-box', {},
      el('img', { src: info.qr, alt: say('Kode QR untuk kontrol dari HP') }),
      el('div.remote-how', {}, status,
        el('ol', {}, ...[say('Sambungkan HP ke Wi-Fi yang sama dengan PC ini.'), say('Pindai kode ini dengan kamera HP.'), say('Kalau Windows bertanya soal firewall, pilih Izinkan.')].map(t => el('li', {}, el('span', { textContent: t })))),
        el('p.muted', { textContent: say('Siapa pun di jaringan ini yang punya kodenya bisa mengendalikan RythMe. Kodenya baru setiap kali remote dinyalakan.') }),
        el('button.pill', { textContent: say('Matikan'), on: { click: turn(async () => { await api.remote.stop(); return null; }) } }))));
  }
  draw(null);
  api.remote.info().then(info => info && draw(info));
  return box;
}

/** Every text is made when a page is built, so the window starts over in the new language. The music goes on after. */
async function changeLang(to) {
  if (to === lang) return;
  if (state.settings.translateTo === lang) state.settings.translateTo = to;
  setSetting('lang', to);
  sessionStorage.setItem('langChange', JSON.stringify({ playing: player.playing, always: true }));
  beforeClose();
  await saveNow();
  await api.app.setLang(to);
  location.reload();
}

async function restore() {
  try {
    if (!(await api.backup.import())) return;
    stopSaving();
    toast(say('Cadangan dipulihkan. Memuat ulang…'));
    setTimeout(() => location.reload(), 900);
  } catch (e) { toast(e.message); }
}

function clearHistory() {
  const s = sheet(say('Hapus riwayat dengar?'), el('div.stack', {},
    el('p', { textContent: say('Riwayat, statistik, rangkaian hari, dan recap akan hilang. Lagu disukai dan playlist tetap aman. Tindakan ini tidak bisa dibatalkan.') }),
    el('div.row-center', {},
      el('button.pill', { textContent: say('Batal'), on: { click: () => s.close() } }),
      el('button.pill.primary', { textContent: say('Hapus riwayat'), on: { click: () => { state.plays = []; state.history = []; save('plays'); save('history'); s.close(); toast(say('Riwayat dihapus.')); rerender(); } } }))));
}

function resetPrefs() {
  const s = sheet(say('Atur ulang preferensi?'), el('div.stack', {},
    el('p', { textContent: say('Tema, gaya kaca, ikon aplikasi, pengaturan lirik dan pemutaran, bentuk suara, gaya suara, tempo dan nada kembali ke bawaan.') }),
    el('p.muted', { textContent: say('Lagu disukai, playlist, riwayat, musik di PC, musik pagi, rutinitas, suara tersimpan, profil, dan bahasa menu tetap aman.') }),
    el('div.row-center', {},
      el('button.pill', { textContent: say('Batal'), on: { click: () => s.close() } }),
      el('button.pill.primary', { textContent: say('Atur ulang'), on: { click: async () => {
        const { langStamp } = state.settings, fresh = { ...structuredClone(DEFAULT_SETTINGS), lang, langStamp }; // the menu language stays
        const iconChanged = state.settings.appIcon !== fresh.appIcon;
        try {
          state.settings = fresh; // a pending delayed save now writes the defaults too
          await api.store.set('settings', fresh);
          if (iconChanged) await api.app.icon(fresh.appIcon);
        } catch (e) { toast(say('Gagal mengatur ulang: ') + e.message); return; }
        s.close();
        toast(say('Preferensi dikembalikan ke bawaan. Memuat ulang…'));
        setTimeout(() => location.reload(), 700);
      } } }))));
}

export { pushEngine };
