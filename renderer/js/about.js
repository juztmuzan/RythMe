// Settings > Tentang: the logo that moves with the music, what is new, who makes RythMe, help, and thanks.
import { state, whileShown } from './state.js';
import { el, icon, sheet, toast } from './ui.js';
import { group, linkRow, rowEl } from './rows.js';
import { go } from './views.js';
import { player } from './player.js';
import { hearing } from './loud.js';
import { onBeat, wake } from './beat.js';
import { bigOpen, openBig } from './big.js';
import { fx } from './perf.mjs';
import { GLIDE, moves } from './motion.js';
import { loadFont } from './studio.js';
import { LINE, MAKER, REPO } from './maker.mjs';
import { say, lang, locale } from './i18n.js';

const api = window.api, web = url => () => api.openExternal(url);
const doc = name => `${REPO}/blob/main/docs/${name}${lang === 'id' ? '.id' : ''}.md`;
const copy = async (text, done) => { await navigator.clipboard.writeText(text); toast(done); };

// ---- The logo as three bars: bass left, voices in the middle, high tones right ------------------
const TOP = 123, REST = [234, 148, 234], RISE = [58, 46, 58]; // where the bars begin, how long they are, how far they rise
const LOGO = `<svg viewBox="66 44 348 334" aria-hidden="true"><defs>
  <linearGradient id="aboutEdge" gradientUnits="userSpaceOnUse" x1="0" y1="70" x2="0" y2="372"><stop offset="0"/><stop offset="1"/></linearGradient>
  <mask id="aboutBehind" maskUnits="userSpaceOnUse" x="0" y="0" width="480" height="480"><path fill="#fff" d="M0 0h480v480H0z"/><rect x="169" y="108" width="142" height="178" rx="71"/></mask></defs>
  <g mask="url(#aboutBehind)"><rect x="87" y="123" width="112" height="234" rx="56"/><rect x="281" y="123" width="112" height="234" rx="56"/></g>
  <rect x="184" y="123" width="112" height="148" rx="56"/></svg>`;

// Moves on the clock of the player bar's light (beat.js), so both share one redraw of the window. One mover for every time the page is built.
let dance = null, leave = null;
onBeat(() => dance?.());

function dancingLogo(glows) {
  const box = el('div.about-logo');
  box.innerHTML = LOGO;
  const [hole, left, right, middle] = box.querySelectorAll('rect'), bars = [left, middle, right], now = [0, 0, 0];
  let heard = [0, 0, 0], stop = null, light = -1;
  const long = (bar, i, extra = 0) => { const up = now[i] * RISE[i]; bar.setAttribute('y', (TOP - up - extra).toFixed(1)); bar.setAttribute('height', (REST[i] + up + extra * 2).toFixed(1)); };
  const inSight = node => { const r = node.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  const mine = () => {
    if (!box.isConnected) { rest(); return; }
    if (document.body.classList.contains('away') || bigOpen()) return false;
    const on = player.playing && moves() && fx.moving, seen = inSight(box), lit = glows.filter(inSight);
    let far = 0;
    for (let i = 0; i < 3; i++) { const by = (on ? heard[i] : 0) - now[i]; now[i] += by * (by > 0 ? .6 : .22); far = Math.max(far, Math.abs(by)); }
    if (far > .004 && seen) { bars.forEach((b, i) => long(b, i)); long(hole, 1, 15); }
    const next = Math.round((.25 + now[0] * .75) * 20) / 20;
    if (next !== light) { light = next; glows.forEach(g => { g.style.opacity = next; }); }
    if (!on && far <= .004) { rest(); return; }
    return seen || lit.length > 0;
  };
  const rest = () => { if (dance === mine) dance = leave = null; stop?.(); stop = null; };
  const start = () => { if (stop || !box.isConnected || !player.playing || !moves() || !fx.moving) return; leave?.(); stop = hearing(v => { heard = v; }); dance = mine; leave = rest; wake(); };
  whileShown(box, ['playing', 'perf'], start);
  requestAnimationFrame(start);
  return box;
}

function hero(glows) {
  const name = document.querySelector('.brand .wordmark').cloneNode(true), version = el('span.about-version');
  name.querySelector('defs').remove(); // the one in the window's corner has the colours
  api.app.version().then(v => { version.textContent = say`Versi ${v}`; });
  const first = state.plays[0]?.ts;
  return el('section.surface.about-top', {}, el('div.about-words', {}, name,
    el('p.about-line', { textContent: LINE, attrs: { lang: 'en' } }),
    el('div.about-facts', {}, version, ...[say('Gratis'), say('Tanpa akun'), say('Tanpa pelacak')].map(t => el('span', { textContent: t }))),
    first ? el('p.muted', { textContent: say`Menemanimu sejak ${new Date(first).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}` }) : null,
    el('div.about-do', {}, el('button.pill.primary', { on: { click: () => copy(`${REPO}/releases/latest`, say('Tautan disalin. Kirim ke temanmu.')) } }, icon('share', { size: 17 }), say('Bagikan RythMe')),
      el('button.pill', { textContent: say('Semua perubahan'), on: { click: web(`${REPO}/blob/main/CHANGELOG.md`) } }))), dancingLogo(glows));
}

/** The best of the version, to try at once. Goes along with every release (docs/RELEASE_CHECKLIST.md). */
const news = () => [
  ['stage', say('Mode panggung'), say('Lirik terbang di konser yang mengikuti musiknya'), () => openBig('stage')],
  ['video', say('Lagu dan videonya satu'), say('Pindah ke video resminya tanpa mengulang lagu'), () => document.querySelector('#bar .vm-open')?.click()],
  ['picks', say('Tangga lagu'), say('Yang sedang ramai, dari 68 negara'), () => go('charts')],
  ['drop', say('Kaca sesukamu'), say('Bening atau buram, dengan ukuran tampilan yang pas'), () => go('settings', { part: 'tampilan' })],
];

/** `fire` and `eye` brighten with the bass, see dancingLogo(). */
function makerCard(fire, eye) {
  // Three depths like a film poster: the picture, the name, and before it whoever stands in front. They glide apart after the pointer.
  const [back, front] = MAKER.banner, name = el('h3', { textContent: MAKER.name });
  loadFont('Bebas Neue');
  const card = el('section.about-maker.theme-dark', { on: {
    pointermove: e => { if (!moves()) return; const r = card.getBoundingClientRect(); card.style.setProperty('--px', ((e.clientX - r.left) / r.width * 2 - 1).toFixed(3)); card.style.setProperty('--py', ((e.clientY - r.top) / r.height * 2 - 1).toFixed(3)); },
    pointerleave: () => { card.style.removeProperty('--px'); card.style.removeProperty('--py'); },
  } }, el('div.mk-far', {}, el('img', { src: back, alt: '' }), fire), name, el('div.mk-near', {}, el('img', { src: front, alt: '' }), eye), el('div.mk-words', {}, el('p', { textContent: MAKER.words, attrs: { lang: 'en' } }),
    el('div.about-links', {}, ...MAKER.links.map(([ic, label, url]) => el('button.pill', { on: { click: web(url) } }, icon(ic, { size: 17 }), label)),
      MAKER.qris ? el('button.pill.about-treat', { on: { click: showTreat } }, icon('heart', { size: 17 }), say('Traktir')) : null)));
  // The name comes up from behind the first time the banner is seen.
  const seen = new IntersectionObserver(([x]) => { if (!x.isIntersecting) return; seen.disconnect(); if (moves()) name.animate([{ transform: 'translateY(46%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 950, easing: GLIDE }); }, { threshold: .45 });
  seen.observe(card);
  return card;
}

/** The maker's own QRIS, for whoever wants to give something. */
const showTreat = () => sheet(say('Traktir Muzan'), el('div.stack.treat', {},
  el('p', { textContent: say('RythMe gratis dan akan tetap begitu. Kalau kamu suka, traktir seikhlasnya.') }),
  el('figure', {}, el('b', { textContent: 'QRIS' }), el('img', { src: MAKER.qris.code, alt: say('Kode QRIS untuk Muzan') }), el('figcaption', {}, el('strong', { textContent: MAKER.qris.name }), el('small', { textContent: `NMID ${MAKER.qris.nmid}` }))),
  el('ol', {}, ...[say('Buka m-banking atau dompet digital di HP, lalu pilih bayar dengan QRIS.'), say('Pindai kode ini dari layar.'), say('Pastikan namanya sama seperti di atas, lalu isi nominal sesukamu.')].map(t => el('li', {}, el('span', { textContent: t }))))));

function pcRow() {
  const button = el('button.pill', { textContent: say('Salin'), attrs: { disabled: '' } }), row = rowEl('gauge', say('Info PC'), ' ', button);
  Promise.all([api.app.specs(), api.app.version()]).then(([pc, v]) => {
    const ram = say`RAM ${Math.max(1, Math.round(pc.ram / 1024))} GB`;
    row.querySelector('small').textContent = [pc.os, ram, `${pc.hz} Hz`].join(' · ');
    button.disabled = false;
    button.onclick = () => copy([`RythMe ${v}`, `${pc.os} (${pc.build})`, pc.cpu, [ram, `${pc.cores} thread`, `${pc.hz} Hz`].join(', '),
      `GPU: ${pc.software ? 'off' : 'on'}`, `${say('Skala')}: ${Math.round(devicePixelRatio / state.settings.zoom * 100)}% × ${Math.round(state.settings.zoom * 100)}%`].join('\n'), say('Info PC disalin.'));
  }, () => row.remove());
  return row;
}

const LYRICS = 'LRCLIB, BetterLyrics, Zarz-LRC, LyricsPlus, BiniLyrics, lrc.red, KuGou, Unison, Paxsenix, YouTube Music';
const THANKS = () => [
  [say('Lirik'), LYRICS],
  [say('Musik dan data'), say('YouTube Music, Deezer untuk data lagu unduhan, dan AutoEq untuk koreksi headphone')],
  [say('Mesin'), 'Electron, FFmpeg, yt-dlp, YouTube.js, music-metadata, Mediabunny'],
  ['Karaoke', say('Model UVR-MDX-NET Inst HQ 4 dari Ultimate Vocal Remover, dan ONNX Runtime')],
  [say('Tulisan'), 'Plus Jakarta Sans, kuromoji, pinyin-pro, any-ascii'],
  [say('Foto dan poster'), 'MODNet, Anime Segmentation, MediaPipe, ONNX Runtime, node-qrcode'],
  [say('Kaca'), 'AndroidLiquidGlass, Glasmio'],
];
const showThanks = () => sheet(say('Terima kasih'), el('div.stack', {}, el('p', { textContent: say('RythMe berdiri di atas karya terbuka dari banyak orang.') }),
  el('dl.thanks', {}, ...THANKS().map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v })))),
  el('div.row-center', {}, el('button.pill', { textContent: say('Semua lisensi'), on: { click: web(`${REPO}/blob/main/THIRD-PARTY.md`) } }))));

export function aboutPart(showKeys) {
  const fire = el('i.mk-fire'), eye = el('i.mk-eye');
  return [
    hero([fire, eye]),
    el('p.set-caption', { textContent: say('Yang baru') }),
    el('div.about-news', {}, ...news().map(([ic, title, text, run]) => el('button.surface', { on: { click: run } }, icon(ic, { size: 24 }), el('b', { textContent: title }), el('small', { textContent: text })))),
    el('p.set-caption', { textContent: say('Pembuat') }),
    makerCard(fire, eye),
    ...group(say('Bantuan'),
      linkRow('text', say('Panduan'), say('Cara memakai semuanya, dan kalau ada yang tidak berfungsi'), web(doc('GUIDE'))),
      linkRow('grid', say('Pintasan keyboard'), say('Tombol untuk memutar, mencari, dan membuka mode panggung'), showKeys),
      linkRow('edit', say('Lapor masalah atau kirim ide'), say('Di GitHub, dalam bahasa Indonesia atau Inggris'), web(`${REPO}/issues`)),
      pcRow()),
    ...group(say('Di balik RythMe'),
      linkRow('heart', say('Terima kasih'), say('Sumber lirik dan karya terbuka yang dipakai'), showThanks),
      linkRow('lock', say('Privasi'), say('Yang disimpan di PC-mu, dan yang dikirim'), web(doc('PRIVACY'))),
      linkRow('layers', say('Kode sumber'), say('Terbuka untuk siapa saja, lisensi MIT'), web(REPO))),
  ];
}
