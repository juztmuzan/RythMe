// Now-playing panel, player bar, artwork background, queue and video mode.
import { state, on, emit, isLiked, toggleLike, setSetting } from './state.js';
import { player, toggle, next, prev, seek, setVolume, effectiveRate, toggleShuffle, cycleRepeat, jump, removeAt, move, clipOf, wantVideo } from './player.js';
import { lyr, mountLyrics, moveLyrics, render as renderLyrics, syncLyrics, loadLyrics, lyricsOf, lyricOptions, reffs, hasReff, jumpToReff } from './lyrics.js';
import { chordsEnabled, chordBadge, chordStrip } from './chords.js';
import { el, $, icon, iconBtn, fmt, artColors, cover, proxied, toast, fill, restClass, playIcon, setPlayIcon } from './ui.js';
import { go, trackMenu } from './views.js';
import { glassPanel } from './liquid.js';
import { GLIDE, moves } from './motion.js';
import { fx } from './perf.mjs';
import { offline } from './net.js';
import { onBeat, wake as wakeBeat } from './beat.js';
import { qualityButton, pictureOn, pictureOff } from './video-picture.js';
import { videoLineOn, syncVideoLine, videoLineMenu } from './video-line.js';
import { findInLyrics } from './lyric-find.js';
import { openBig } from './big.js';
import { say, locale } from './i18n.js';

const api = window.api;
let tab = 'song';

export function mountNowPlaying() {
  mountLyrics($('#lyrics'));
  buildBar();
  setTab(state.settings.npTab);
  for (const id of ['#side', '#np', '#bar', '.top-search', '.top-streak']) glassPanel($(id));
  new ResizeObserver(() => { if (nextRoom() !== nextRows) drawNext(); }).observe($('#npNext'));
  $('#media').classList.add('empty');
  $('#media').append(qualityButton(change => { const before = $('#media').getBoundingClientRect(); change(); if (videoOn() && moves()) glideMedia(before); }));
  // Clicking the video toggles play/pause (and the guard blocks YouTube's own chrome underneath).
  $('#videoGuardPlay').append(icon('play', { size: 34 }));
  $('#videoGuard').addEventListener('click', () => toggle());
  $('#videoGuard').addEventListener('dblclick', () => setVideoFull(!videoFull()));
  on('playing', v => {
    document.body.classList.toggle('paused-video', !v);
    document.body.classList.toggle('is-playing', v);
  });
  $('#npArtist').addEventListener('click', () => { const t = player.current(); if (t?.artist) import('./song.js').then(m => m.openPageOf(t, 'artist')); });
  glassPointer();
  trackCoverClicks();
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (curTitle) marquee($('#npTitle'), curTitle); }, 200); });
  requestAnimationFrame(frame);
}

// Interactive specular highlight that follows the cursor across each glass panel
function glassPointer() {
  for (const gp of document.querySelectorAll('.glass')) {
    gp.addEventListener('pointermove', e => {
      const r = gp.getBoundingClientRect();
      gp.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
      gp.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
      gp.style.setProperty('--mo', '1');
    });
    gp.addEventListener('pointerleave', () => gp.style.setProperty('--mo', '0'));
  }
}

// ---- Track change -------------------------------------------------------------------
on('track', async t => {
  const media = $('#media');
  media.classList.remove('empty');
  media.classList.toggle('local', player.isLocal());
  // The cover art stands in front of the video; the video itself only shows in video mode.
  const art = t.thumb || 'icon.png';
  $('#art .art-main').src = art;
  marquee($('#npTitle'), t.title);
  $('#npFrom').textContent = t.album || player.source || 'RythMe';
  drawNext();
  $('#barTitle').textContent = t.title;
  $('#npArtist').textContent = $('#barArtist').textContent = t.artist;
  $('#barCover').replaceChildren(el('span.disc', {}, t.thumb ? el('img', { src: t.thumb, alt: '' }) : icon('disc')));
  morphArt();
  turned = 0;
  document.title = `${t.title} · ${t.artist} — RythMe`;
  document.body.classList.add('has-track'); // lights the player bar's flowing art-colour glow
  updateLike();
  loadLyrics(lyricsOf());
  setBackground(t.thumb);
  if (tab === 'queue') renderQueue();
  const colors = await artColors(t.thumb);
  if (player.current() !== t) return;
  const R = document.documentElement.style;
  // No picture, no colours: rather plain than those of the song before.
  if (!colors) { for (const k of ['--accent', '--art-tint', '--art-glow', '--art-base']) R.removeProperty(k); state.colors = null; } else {
    R.setProperty('--accent', colors.accent);
    // Drive the liquid-glass tint + glow from the artwork.
    R.setProperty('--art-tint', `color-mix(in srgb, ${colors.avg} 30%, #0d0f12)`);
    R.setProperty('--art-glow', colors.accent);
    R.setProperty('--art-base', colors.avg); // the now-playing panel is filled with the cover's own colour
    state.colors = colors;
    if (state.settings.playerBackdrop === 'plain') setBackground(t.thumb);
  }
});

let bgFlip = 0, bgOf = null;
function setBackground(url) {
  bgOf = url;
  const layers = document.querySelectorAll('.bg-art');
  if (!url) { layers.forEach(l => l.classList.remove('show')); return; }
  const show = (picture, plain) => {
    const next = layers[bgFlip ^ 1];
    next.classList.toggle('plain', plain);
    next.style.backgroundImage = picture;
    next.classList.add('show'); layers[bgFlip].classList.remove('show'); bgFlip ^= 1;
  };
  // "Warna polos": one colour from the cover instead of the blurred image.
  if (state.settings.playerBackdrop === 'plain') {
    const c = state.colors?.avg || 'var(--art-tint)';
    show(`linear-gradient(160deg, ${c}, #0b0d10)`, true);
    return;
  }
  const img = new Image();
  img.onload = () => {
    if (bgOf !== url) return; // skipped: the picture of the next song may have been faster
    show(`url("${proxied(url)}")`, false);
  };
  img.onerror = () => { if (bgOf === url) layers.forEach(l => l.classList.remove('show')); };
  img.src = proxied(url);
}
// Re-apply when the user switches player backdrop.
on('settings', k => { if (k === 'playerBackdrop') setBackground(player.current()?.thumb); });

// A long now-playing title scrolls only when it overflows; the span + CSS vars drive the keyframes.
let curTitle = '';
function marquee(elm, text) {
  curTitle = text;
  elm.classList.remove('marquee');
  elm.textContent = '';
  const span = document.createElement('span');
  span.className = 'mq';
  span.textContent = text;
  elm.appendChild(span);
  requestAnimationFrame(() => {
    const over = span.scrollWidth - elm.clientWidth;
    if (over > 6) {
      elm.style.setProperty('--mq', (-over - 12) + 'px');
      elm.style.setProperty('--mq-dur', Math.min(20, Math.max(8, (over * 2 + elm.clientWidth) / 45)) + 's');
      elm.classList.add('marquee');
    } else {
      elm.style.removeProperty('--mq');
    }
  });
}

// The last cover thumbnail the user pressed, so a track change can fly it into the now-playing art.
let lastCoverClick = null;
function trackCoverClicks() {
  document.addEventListener('pointerdown', e => {
    const img = e.target.closest?.('.trow, .srow, .card, .qrow, #barCover')?.querySelector('img');
    if (!img || !img.src) return;
    const r = img.getBoundingClientRect();
    if (r.width) lastCoverClick = { rect: r, src: img.currentSrc || img.src, time: performance.now() };
  }, true);
}

// Hero flight: the pressed cover flies + grows into the now-playing art.
// Returns true when a flight starts, so the plain pop is skipped. With the song panel away it lands on the record in the player bar.
function heroFlight(main) {
  const c = lastCoverClick;
  lastCoverClick = null;
  if (!main || !c || performance.now() - c.time > 700) return false;
  if (!main.offsetWidth) main = $('#barCover .disc img');
  if (!main) return false;
  const d = main.getBoundingClientRect(), round = main.closest('.disc') ? '50%' : '22px';
  if (!d.width || !d.height) return false;
  const clone = document.createElement('img');
  clone.src = c.src;
  Object.assign(clone.style, {
    position: 'fixed', left: c.rect.left + 'px', top: c.rect.top + 'px', width: c.rect.width + 'px', height: c.rect.height + 'px',
    objectFit: 'cover', zIndex: '200', margin: '0', pointerEvents: 'none', boxShadow: '0 24px 60px rgba(0,0,0,.55)',
  });
  document.body.appendChild(clone);
  main.style.opacity = '0';
  const a = clone.animate([
    { left: c.rect.left + 'px', top: c.rect.top + 'px', width: c.rect.width + 'px', height: c.rect.height + 'px', borderRadius: '12px' },
    { left: d.left + 'px', top: d.top + 'px', width: d.width + 'px', height: d.height + 'px', borderRadius: round },
  ], { duration: 460, easing: 'cubic-bezier(.4,0,.2,1)' });
  const done = () => { clone.remove(); main.style.opacity = ''; };
  a.onfinish = done; a.oncancel = done;
  return true;
}

// On each track change the now-playing cover comes alive: it
// either flies in from the pressed thumbnail (hero) or springs in with a scale + blur→sharp pop.
function morphArt() {
  const main = $('#art .art-main');
  if (!main || videoOn() || heroFlight(main)) return;
  main.animate([
    { transform: 'scale(.9)', opacity: 0, filter: 'blur(8px)' },
    { transform: 'scale(1.02)', opacity: 1, filter: 'blur(0)', offset: .72 },
    { transform: 'scale(1)', opacity: 1, filter: 'blur(0)' },
  ], { duration: 560, easing: 'cubic-bezier(.22,1,.36,1)' });
}

function updateLike() {
  const t = player.current();
  const liked = !!t && isLiked(t.id);
  const make = () => iconBtn('heart', liked ? say('Hapus dari Disukai') : say('Suka'), () => t && toggleLike(t), { cls: liked ? 'liked' : '', fill: liked });
  $('#barLike').replaceChildren(make());
  $('#npActions').replaceChildren(make());
}
on('liked', updateLike);

// ---- Player bar ----------------------------------------------------------------------
/** Next song; held down, it jumps to the reff instead. */
export function nextBtn(size) {
  let timer = 0, held = false;
  const b = iconBtn('next', say('Berikutnya'), () => { if (!held) next(); }, { size });
  const label = () => { b.title = hasReff() ? say('Berikutnya (tahan: ke Reff)') : say('Berikutnya'); };
  b.addEventListener('pointerdown', e => {
    held = false;
    clearTimeout(timer);
    if (e.button === 0 && hasReff()) timer = setTimeout(() => { held = true; jumpToReff(); }, 450);
  });
  // The click comes right after the release: only that one belongs to the hold.
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => { clearTimeout(timer); setTimeout(() => { held = false; }); });
  b.addEventListener('pointerenter', label);
  b.addEventListener('focus', label);
  return b;
}

/** Wires a seek bar with its two times. The reff is a brighter stretch of the bar itself. */
export function seekBar(pos, cur, left) {
  let dragging = false, drawn = '', at = null, d = 0;
  // Runs four times a second. Writing even the same text again makes the whole window redraw, so only what changed is written.
  const put = (n, text) => { if (n.textContent !== text) n.textContent = text; };
  pos.addEventListener('input', () => { dragging = true; cur.textContent = fmt(pos.value); paintRange(pos); });
  pos.addEventListener('change', () => { dragging = false; at = null; seek(Number(pos.value)); });
  pos.addEventListener('pointermove', e => {
    const r = pos.getBoundingClientRect(), t = Math.min(1, Math.max(0, (e.clientX - r.left - 7.5) / (r.width - 15))) * d; // 7.5px: half the dot, where the scale starts
    pos.title = (state.settings.reffMarks && reffs().some(s => t >= s.start && t <= s.end) ? say('Reff') + ' · ' : '') + fmt(t);
  });
  return (t, duration) => {
    if (d !== duration) { at = null; pos.max = duration || 0; }
    d = duration;
    put(left, d ? '-' + fmt(d - t) : fmt(0));
    const share = s => (Math.min(1, s / d) * 100).toFixed(2) + '%';
    const spans = d && state.settings.reffMarks ? reffs().filter(s => s.start < d) : [];
    const reff = spans.length ? `linear-gradient(90deg, ${spans.map(s => `transparent ${share(s.start)}, var(--reff-ink) ${share(s.start)} ${share(s.end)}, transparent ${share(s.end)}`).join(', ')})` : 'none';
    if (reff !== drawn) pos.style.setProperty('--reff', drawn = reff);
    if (dragging) return;
    put(cur, fmt(t));
    if (t !== at) { pos.value = at = t; paintRange(pos); }
  };
}
// Landed on the reff: the bar lights up for a moment.
on('reff', () => { if (moves()) document.querySelectorAll('.pos').forEach(p => p.animate([{ filter: 'brightness(1.5) drop-shadow(0 0 6px var(--art-glow))' }, { filter: 'none' }], { duration: 700, easing: 'ease-out' })); });

function buildBar() {
  const shuffle = iconBtn('shuffle', say('Acak'), toggleShuffle);
  const repeat = iconBtn('repeat', say('Ulangi'), cycleRepeat);
  const play = iconBtn('play', say('Putar'), toggle, { cls: 'play' });
  const playIc = playIcon(player.playing, 36);
  play.replaceChildren(playIc);
  $('#controls').replaceChildren(shuffle, iconBtn('prev', say('Sebelumnya'), prev, { size: 28 }), play, nextBtn(28), repeat);
  const updateModes = () => {
    shuffle.classList.toggle('on', player.shuffle);
    repeat.classList.toggle('on', player.repeat !== 'off');
    repeat.replaceChildren(icon(player.repeat === 'one' ? 'repeat-one' : 'repeat'));
    repeat.title = { off: say('Ulangi: mati'), all: say('Ulangi semua'), one: say('Ulangi satu lagu') }[player.repeat];
    repeat.setAttribute('aria-label', repeat.title);
  };
  on('modes', updateModes);
  updateModes();
  on('playing', p => {
    setPlayIcon(playIc, p);
    play.title = p ? say('Jeda') : say('Putar');
    play.setAttribute('aria-label', play.title);
  });

  const drawSeek = seekBar($('#pos'), $('#cur'), $('#dur'));
  setInterval(() => {
    if (!player.current()) return;
    const d = player.duration(), t = player.time();
    drawSeek(t, d);
    broadcast(t, d);
  }, 250);

  const vol = el('input.vol', { type: 'range', min: 0, max: 1, step: 0.01, value: state.volume, attrs: { 'aria-label': 'Volume' }, on: { input: e => { setVolume(Number(e.target.value)); } } });
  const volNum = el('output.vol-num', { attrs: { 'aria-hidden': 'true' } });
  const drawVol = v => {
    vol.value = v; paintRange(vol);
    volNum.textContent = `${Math.round(v * 100)}%`;
    volNum.style.setProperty('--at', v);
    vol.setAttribute('aria-valuetext', volNum.textContent);
  };
  drawVol(state.volume);
  const volIcon = iconBtn(state.volume ? 'volume' : 'mute', say('Bisukan'), () => { const v = state.volume ? 0 : (lastVol || 0.8); if (state.volume) lastVol = state.volume; setVolume(v); });
  let lastVol = state.volume;
  // The window over the whole screen, like F11; in video mode only the video.
  let full = false;
  const fullBtn = iconBtn('expand', say('Layar penuh'), () => { if (videoOn()) setVideoFull(!videoFull()); else api.app.fullscreen(!full); });
  const drawFull = () => {
    const on = videoOn() ? videoFull() : full, label = on ? say('Keluar dari layar penuh') : videoOn() ? say('Video layar penuh') : say('Layar penuh');
    fullBtn.replaceChildren(icon(on ? 'shrink' : 'expand'));
    fullBtn.title = videoOn() ? label : `${label} (F11)`;
    fullBtn.setAttribute('aria-label', label);
    document.body.classList.toggle('full', full);
  };
  api.app.onFull(on => { full = on; drawFull(); });
  for (const ev of ['videoMode', 'videoFull']) on(ev, drawFull);
  drawFull();
  on('volume', v => { volIcon.replaceChildren(icon(v ? 'volume' : 'mute')); drawVol(v); }); // also from the phone and the control panel
  // Lit while the video is on; a song without one leaves it dim, and pressing it says why.
  const videoBtn = iconBtn('video', say('Mode video'), () => (videoOn() ? setVideoMode(false) : openVideo(videoBtn)), { cls: 'vm-open' });
  const drawVideo = () => {
    videoBtn.hidden = state.settings.videoFrom === 'off';
    videoBtn.classList.toggle('dim', !player.current() || player.current().kind === 'episode');
    videoBtn.classList.toggle('on', videoOn());
    videoBtn.title = videoOn() ? say('Tutup mode video') : say('Mode video');
    videoBtn.setAttribute('aria-label', videoBtn.title);
    videoBtn.setAttribute('aria-pressed', String(videoOn()));
  };
  for (const ev of ['track', 'videoMode']) on(ev, drawVideo);
  on('settings', k => { if (k === 'videoFrom') drawVideo(); });
  drawVideo();
  // One opens the song panel, and closes it again when it shows that already.
  $('#barRight').replaceChildren(
    iconBtn('lyrics', say('Lirik'), e => { const panel = () => showPanel('lyrics'); if (videoFull()) videoLineMenu(e.currentTarget, panel); else panel(); }, { cls: 'np-lyrics' }),
    iconBtn('queue', say('Antrean'), () => showPanel('queue'), { cls: 'np-queue' }),
    videoBtn,
    iconBtn('sliders', say('Panel kontrol'), e => { const b = e.currentTarget; import('./controls.js').then(m => m.controlPanel(b)); }, { cls: 'cp-open' }),
    iconBtn('ambient', say('Mode ambient dan panggung'), () => openBig()),
    fullBtn, el('div.vol-box', {}, volIcon, el('div.vol-line', {}, vol, volNum)));
  $('#barCover').title = say('Sampul dan lagu berikutnya');
  $('#barCover').addEventListener('click', () => showPanel('song'));
}

export function paintRange(r) {
  const max = Number(r.max) || 1;
  r.style.setProperty('--v', `${((Number(r.value) - Number(r.min || 0)) / (max - Number(r.min || 0))) * 100}%`);
}

// ---- The song panel: cover, lyrics or queue --------------------------------------------------
// It floats over the page at the right. The buttons of the player bar open it, and the cover there opens the large one.
const NAMES = { song: say('Sedang diputar'), lyrics: say('Lirik'), queue: say('Antrean') };
const OPENS = { song: '#barCover', lyrics: '.np-lyrics', queue: '.np-queue' };
const npOpen = () => !document.body.classList.contains('np-hidden');
function openNp(on) {
  document.body.classList.toggle('np-hidden', !on);
  if (on) { lyr.active = -1; marquee($('#npTitle'), curTitle); } // neither could be measured while it was away
  markOpen();
}
/** The button of what the panel shows is lit. */
function markOpen() {
  for (const [k, q] of Object.entries(OPENS)) {
    const on = npOpen() && tab === k;
    $(q).classList.toggle('on', on);
    $(q).setAttribute('aria-expanded', String(on));
  }
}
function showPanel(k) {
  if (videoFull()) { setVideoFull(false); setTab(k === 'song' ? tab : k); openNp(true); return; } // the panel stands beside the video, not over it
  if (k === 'song' && videoOn()) { fromCover = true; wasAway = false; openNp(true); setVideoMode(false); return; } // the cover is the video now
  if (npOpen() && tab === k) { openNp(false); return; }
  setTab(k);
  openNp(true);
}
function setTab(k) {
  const media = $('#media'), before = media.getBoundingClientRect(), moved = k !== tab;
  tab = k;
  if (state.settings.npTab !== k && !videoOn()) setSetting('npTab', k);
  document.body.classList.toggle('np-song', k === 'song');
  $('#npName').textContent = NAMES[k];
  $('#lyrics').hidden = k !== 'lyrics';
  $('#queueView').hidden = k !== 'queue';
  closeFind?.();
  renderTools();
  markOpen();
  if (k === 'queue') renderQueue();
  if (k === 'lyrics') lyr.active = -1; // hidden lyrics could not scroll: find the current line again
  if (!moved || !moves() || videoOn() || !npOpen()) return;
  glideMedia(before);
  for (const n of k === 'song' ? [$('#npLine'), $('#npNext')] : [$('#npPanel')]) {
    n.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: GLIDE });
  }
}

/** The cover, or the video, glides to its new place from where it was. */
function glideMedia(before) {
  const media = $('#media'), now = media.getBoundingClientRect();
  if (!now.width || !before.width || (now.width === before.width && now.height === before.height)) return;
  media.animate([{ transformOrigin: '0 0', transform: `translate(${before.left - now.left}px, ${before.top - now.top}px) scale(${before.width / now.width}, ${before.height / now.height})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 460, easing: GLIDE });
}

/** "Setelah ini": the songs that come next, under the cover, as many as there is room for. */
const NEXT_HEAD = 34, NEXT_ROW = 54;
let nextRows = -1;
const nextRoom = () => Math.max(0, Math.floor(($('#npNext').clientHeight - NEXT_HEAD) / NEXT_ROW));
function drawNext() {
  const box = $('#npNext'), left = player.queue.length - player.index - 1;
  nextRows = nextRoom();
  if (!player.current()) { box.replaceChildren(); return; }
  fill(box,
    el('button.np-next-head', { title: say('Buka antrean'), on: { click: () => setTab('queue') } }, el('strong', { textContent: say('Setelah ini') }), left > 0 ? el('small', { textContent: say`${left.toLocaleString(locale)} lagu` }) : null, icon('chevron-right', { size: 16 })),
    ...player.queue.slice(player.index + 1, player.index + 1 + nextRows).map((t, i) => el('button.np-next-row', { on: { click: () => jump(player.index + 1 + i) } },
      cover(t.thumb), el('span.lib-text', {}, el('strong', { textContent: t.title }), el('small', { textContent: t.artist })))),
    left <= 0 && nextRows && state.settings.autoRadio ? el('p.np-next-none', { textContent: say('Setelah ini, radio lagu serupa diputar otomatis.') }) : null);
}
for (const ev of ['queue', 'modes', 'track']) on(ev, drawNext);

// The line being sung, under the title ("Kata di sampul"). It keeps its place between two lines, and has none in a song without lyrics.
let line = '';
on('lyrics', () => { $('#npLine').hidden = !lyr.data.synced.length; });
function drawLine() {
  if (tab !== 'song' || lyr.currentText === line) return;
  line = lyr.currentText;
  const box = $('#npLine');
  box.textContent = line;
  if (moves()) box.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: GLIDE });
}

let badge = null, strip = null, closeFind = null;
function renderTools() {
  const tools = $('#npTools');
  // Chords on: the settings pill and the chord strip sit above the lyrics.
  $('#chordBar')?.remove();
  badge = strip = null;
  if (tab === 'lyrics' && chordsEnabled()) {
    badge = chordBadge();
    strip = chordStrip();
    $('#npPanel').before(el('div#chordBar.chord-bar', {}, badge.badge, strip.box));
  }
  fill(tools,
    tab === 'lyrics' ? iconBtn('search', say('Cari di lirik'), () => { if (closeFind) closeFind(); else closeFind = findInLyrics($('#npPanel'), () => { closeFind = null; }); }) : null,
    tab === 'lyrics' ? iconBtn('text', say('Opsi lirik'), lyricOptions) : null,
    tab === 'lyrics' ? iconBtn('share', say('Bagikan lirik'), () => import('./share.js').then(m => m.openShare())) : null, // beside a cover it would seem to share the song
    tab === 'queue' ? iconBtn('trash', say('Kosongkan antrean berikutnya'), () => { player.queue.splice(player.index + 1); emit('queue'); }) : null,
    iconBtn('more', say('Pilihan lain'), e => player.current() && trackMenu(e.currentTarget, player.current())),
    iconBtn('x', say('Tutup'), () => { openNp(false); $(OPENS[tab]).focus({ focusVisible: false }); }));
}
on('chordView', renderTools);
on('chord', () => badge?.update());
on('chords', () => badge?.update());
on('chordStatus', () => badge?.update());
on('settings', k => { if (k?.startsWith?.('chord')) badge?.update(); if (k === 'lyricMode' || k === 'lyricSize') renderLyrics(); });
on('queue', () => { if (tab === 'queue') renderQueue(); });
on('track', () => closeFind?.());

const AT_ONCE = 44, PER_FRAME = 16; // rows: enough for the tallest screen, then what fits in a frame beside the panel's movement
let queueDraw = 0;
function renderQueue() {
  const box = $('#queueView');
  const q = player.queue;
  const rowFor = (t, i) => {
    const r = el('div.qrow' + (i === player.index ? '.cur' : ''), {
      draggable: true,
      on: {
        dblclick: () => jump(i),
        dragstart: e => { e.dataTransfer.setData('text/plain', String(i)); },
        dragover: e => { e.preventDefault(); r.classList.add('drop'); },
        dragleave: () => r.classList.remove('drop'),
        drop: e => { e.preventDefault(); r.classList.remove('drop'); const from = e.dataTransfer.getData('text/plain'); if (/^\d+$/.test(from) && Number(from) !== i) move(Number(from), i); },
      },
    }, cover(t.thumb), el('div', { style: 'min-width:0;cursor:pointer', on: { click: () => jump(i) } }, el('div.tt', { textContent: t.title }), el('div.ta', { textContent: t.artist })),
    i === player.index ? icon('wave', { size: 16, cls: 'on' }) : iconBtn('x', say('Hapus dari antrean'), () => removeAt(i), { size: 16 }));
    return r;
  };
  const upcoming = q.slice(player.index + 1), rows = upcoming.slice(0, 200), first = box.scrollTop ? rows.length : AT_ONCE, next = (from, to) => rows.slice(from, to).map((t, k) => rowFor(t, start + from + k)), start = player.index + 1;
  fill(box, 
    q[player.index] ? rowFor(q[player.index], player.index) : el('p.lyr-empty', { textContent: say('Antrean kosong.') }),
    upcoming.length ? el('div.q-head', { textContent: say`Berikutnya · ${upcoming.length} lagu` }) : null,
    ...next(0, first),
    !upcoming.length && q.length && state.settings.autoRadio ? el('p.lyr-empty', { textContent: say('Setelah ini, radio lagu serupa diputar otomatis.') }) : null);
  const draw = ++queueDraw; // a newer list ends an older one
  const more = from => requestAnimationFrame(() => { if (draw !== queueDraw) return; box.append(...next(from, from + PER_FRAME)); if (from + PER_FRAME < rows.length) more(from + PER_FRAME); });
  if (first < rows.length) more(first);
}

// ---- Frame loop: lyrics sync -------------------------------------------------------------
// Every frame of the screen only while a word is being coloured. Between the words, with the lyrics out of sight, while paused or with the
// window away it looks less often: a request for a frame makes the whole page work, also when nothing changes.
let drawn = 0, away = false, resting = 0;
const lyricsSeen = () => !$('#lyrics').hidden && !videoFull() && !$('#stage') && (!document.body.classList.contains('np-hidden') || !!$('#ambient'));
const wake = () => { if (resting) { clearTimeout(resting); resting = 0; requestAnimationFrame(frame); } };
const lookIn = ms => { resting = setTimeout(() => { resting = 0; frame(performance.now()); }, ms); };
on('playing', wake);
on('track', wake);
api.app.onAway(v => { away = v; document.body.classList.toggle('away', v); emit('away', v); wake(); });
function frame(now) {
  lyr.seen = lyricsSeen();
  if (away) lookIn(250);
  else if (!player.playing) lookIn(80);
  else if (!lyr.seen && !videoLineOn()) lookIn(33);
  else if (now - lyr.sweptAt > 250) lookIn(16);
  else if (fx.highRefresh || now - drawn < 1000 / 60 - 3) requestAnimationFrame(frame);
  else resting = setTimeout(() => { resting = 0; requestAnimationFrame(frame); }, 9); // on a fast screen, every other frame will do
  if (!fx.highRefresh && now - drawn < 1000 / 60 - 3) return;
  drawn = now;
  syncLyrics();
  syncVideoLine();
  drawLine();
  strip?.update();
}

// ---- What moves without end while music plays: the light around the player bar, the record in it and the bars beside the song (beat.js) ----
const GLOW_TURN = 7500, BARS_TURN = 1600, DISC_TURN = 8000;
let turned = 0, beatAt = 0; // the record's angle: it stands where the music stopped and goes on from there
onBeat(now => {
  if (!player.playing || !moves() || !fx.moving) return;
  if (away) return false;
  const covered = !!$('#ambient, #stage'), body = document.body.classList, passed = Math.min(now - beatAt, 100);
  beatAt = now;
  if (!covered) {
    turned = (turned + passed / DISC_TURN * 360) % 360;
    const disc = $('#barCover .disc');
    if (disc) disc.style.transform = `rotate(${turned.toFixed(1)}deg)`;
  }
  if (!covered && body.contains('glass-on')) $('#barGlow').style.setProperty('--glow-ang', `${(now % GLOW_TURN / GLOW_TURN * 360).toFixed(1)}deg`);
  if (!covered) for (const bars of document.querySelectorAll('.trow.playing .eqb')) bars.style.setProperty('--beat', (now % BARS_TURN / BARS_TURN).toFixed(3));
  return !covered;
});
for (const ev of ['playing', 'perf']) on(ev, wakeBeat);

// ---- State broadcast (phone remote, Windows media controls) -------
let lastSent = 0;
function broadcast(t, d) {
  const now = performance.now();
  if (now - lastSent < 240) return;
  lastSent = now;
  const tr = player.current();
  api.sendState({
    track: tr ? { id: tr.id, title: tr.title, artist: tr.artist, album: tr.album, thumb: tr.thumb, kind: tr.kind } : null,
    playing: player.playing, time: t, duration: d, volume: state.volume, rate: effectiveRate(),
    synced: lyr.data.synced.length > 0,
    lyric: lyr.currentText, nextLyric: lyr.data.synced[lyr.active + 1]?.text ?? '',
    lockLyrics: state.settings.lockLyrics,
    accent: state.colors?.accent ?? null, base: state.colors?.avg ?? null,
    liked: !!tr && isLiked(tr.id),
  });
}

/** What comes next, for the phone: the first hundred songs and how many there are. */
const sendQueue = () => api.sendQueue({
  first: player.index + 1, total: Math.max(0, player.queue.length - player.index - 1),
  list: player.queue.slice(player.index + 1, player.index + 101).map(({ id, title, artist, thumb, duration }) => ({ id, title, artist, thumb, duration })),
});
for (const ev of ['queue', 'track', 'modes']) on(ev, sendQueue);

// ---- Video mode ------------------------------------------------------------------------
// "Video musik": Mati leaves videos out, Langsung opens one as soon as a video from the search starts.
on('track', (t, { restored } = {}) => {
  if (t.kind === 'video' && !restored && state.settings.videoFrom === 'auto' && !state.settings.karaoke) setVideoMode(true);
});
const videoOn = () => document.body.classList.contains('video-mode');
const videoFull = () => document.body.classList.contains('video-full');
let fromCover = false; // the panel showed the cover, which is the video now: it comes back afterwards
let wasAway = false; // the panel was closed before the video brought it along
let unrest = null; // what is on the picture leaves while nobody moves
/** The button: opens the song's video, once it is known that there is one. */
async function openVideo(btn) {
  const t = player.current();
  if (!t || btn.getAttribute('aria-busy') === 'true') return;
  if (offline()) { toast(say('Video butuh internet.')); return; }
  btn.setAttribute('aria-busy', 'true');
  const clip = await clipOf(t).catch(() => undefined);
  btn.removeAttribute('aria-busy');
  if (player.current() !== t || videoOn()) return;
  if (clip) setVideoMode(true); else toast(clip === null ? say('Lagu ini tidak punya video musik.') : say('Videonya gagal dicari. Coba lagi sebentar.'));
}
/** The video takes the place of the page, with the song panel (lyrics or queue) beside it. */
export function setVideoMode(on) {
  if (on && !player.current()) return;
  if (on === videoOn()) return;
  setVideoFull(false);
  const body = document.body.classList, before = $('#media').getBoundingClientRect();
  if (on) {
    body.add('video-mode');
    body.toggle('paused-video', !player.playing);
    fromCover = tab === 'song';
    if (fromCover) setTab('lyrics');
    wasAway = !npOpen();
    openNp(true);
    pictureOn();
    unrest = restClass(document.body, 'video-idle', () => !player.playing || document.querySelector('body > .popover, body > .menu, .overlay, #bar:hover, .vq:focus-visible, #bar :focus-visible'));
  } else {
    unrest?.();
    unrest = null;
    pictureOff();
    unsettle();
    if (fromCover && !wasAway) setTab('song'); // a panel that leaves keeps what it shows
    body.remove('video-mode');
    if (state.settings.npTab !== tab) setSetting('npTab', tab);
    if (wasAway) openNp(false);
  }
  wantVideo(on);
  emit('videoMode', on);
  if (!moves()) return;
  if (npOpen()) glideMedia(before);
  if (!on) for (const n of [$('#side'), $('#view')]) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 340, easing: 'ease-out' });
}

/** Only the video, on the whole screen; the player bar leaves while nobody moves. */
export function setVideoFull(on) {
  if (on === videoFull() || (on && !videoOn())) return;
  document.body.classList.toggle('video-full', on);
  emit('videoFull', on);
  api.app.fullscreen(on);
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !videoOn() || document.querySelector('body > .popover:not([inert]), body > .menu, .overlay, #ambient, #stage, .recap')) return;
  if (videoFull()) setVideoFull(false); else setVideoMode(false);
});
// Karaoke and the sound of a video exclude each other: what was chosen last counts. The stage sees to its own video.
on('settings', k => { if (k === 'karaoke' && state.settings.karaoke && !$('#stage')) setVideoMode(false); });
// A page was opened: it needs the place the video is in.
on('go', () => setVideoMode(false));
// A song that plays from the PC and has no video: leave video mode when one starts.
on('track', async t => { if (videoOn() && player.isLocal() && !await clipOf(t).catch(() => null) && player.current() === t && player.isLocal()) setVideoMode(false); });
// The cover, out of focus, stands in while a new video loads and YouTube still shows its own buttons over it.
let settling = 0;
function unsettle() { clearInterval(settling); document.body.classList.remove('video-settling'); }
on('version', () => $('#media').classList.toggle('local', player.isLocal()));
for (const ev of ['track', 'version']) on(ev, () => {
  if (!videoOn()) return;
  unsettle();
  document.body.classList.add('video-settling');
  pictureOn();
  const from = player.time(), t0 = performance.now();
  settling = setInterval(() => { if (player.time() > from + 2.8 || performance.now() - t0 > 12000) unsettle(); }, 200);
});

/** Ambient mode borrows the lyrics; this puts them back into the panel. */
export function lyricsHome() {
  moveLyrics($('#npPanel'));
  $('#npPanel').prepend($('#lyrics'));
  $('#lyrics').hidden = tab !== 'lyrics';
}
