// Stage mode: the song as a show on the whole screen. Behind it the music video, a photo of the artist or the cover's colours; around it a
// light that moves with the music; in front the lyrics in nine styles, or the covers of the queue side by side.
import { DEFAULT_SETTINGS, state, on, isLiked, toggleLike, setSetting } from './state.js';
import { clipOf, loudnessHeard, player, toggle as playPause, prev, jump, setVolume, toggleShuffle, cycleRepeat } from './player.js';
import { heardTime, lyr, lyricTime, playLine, sungEnd, undoable } from './lyrics.js';
import { nextBtn, paintRange, setVideoFull, setVideoMode } from './nowplaying.js';
import { backdrop } from './backdrop.js';
import { edgeLight } from './edge-light.js';
import { STAGE_STYLES, stageWords } from './stage-words.js';
import { stageSeek } from './stage-seek.js';
import { TYPED } from './stage-type.js';
import { plan, sceneAt } from './director.mjs';
import { reffSpans } from './reff.mjs';
import { browse, otherFace } from './big.js';
import { glassClock } from './glass-clock.js';
import { stageCamera } from './stage-camera.js';
import { stageWeather } from './stage-weather.js';
import { stageLive } from './stage-live.js';
import { karaokeRows } from './kara-ui.js';
import { hearing } from './loud.js';
import { weatherAt, weathers } from './imagery.mjs';
import { moves } from './motion.js';
import { offline } from './net.js';
import { el, fmt, icon, iconBtn, artColors, filled, cover, loadImage, popover, proxied, restClass, segmented, slider, toast, toggle, playIcon, setPlayIcon } from './ui.js';
import { say, locale } from './i18n.js';

const api = window.api;
const LOOK = Object.keys(DEFAULT_SETTINGS).filter(k => k.startsWith('stage'));
const SHARP = ['glass']; // leaves the picture behind it clear
if (state.settings.stageStyle !== 'auto' && !STAGE_STYLES.some(([k]) => k === state.settings.stageStyle)) setSetting('stageStyle', 'auto'); // a style there once was
let leave = null;

/** The choices for the stage: shown over it, and in the settings. */
export function stageOptions() {
  const s = state.settings, set = setSetting, box = el('div.stack'), own = el('small.sg-own', { textContent: say('Gaya Tetes memakai latarnya sendiri.') });
  const row = (label, control) => el('div.amb-opt', {}, el('span', { textContent: label }), control);
  const pick = (label, key, list) => row(label, segmented(list, s[key], v => { set(key, v); draw(); }));
  const part = (label, key) => slider(label, { min: 0, max: 100, step: 5, value: s[key], format: v => `${v}%`, onInput: v => set(key, v) });
  const styles = () => {
    const mark = () => all.forEach((b, i) => { const now = (STAGE_STYLES[i]?.[0] ?? 'auto') === s.stageStyle; b.classList.toggle('on', now); b.setAttribute('aria-checked', String(now)); own.hidden = s.stageStyle !== 'drops'; });
    const all = STAGE_STYLES.map(([key, label]) => el('button', { dataset: { look: key }, attrs: { role: 'radio' }, on: { click: () => { set('stageStyle', key); mark(); } } }, el('b', { textContent: label })));
    const auto = el('button.sg-auto', { attrs: { role: 'radio' }, on: { click: () => { set('stageStyle', 'auto'); mark(); } } }, icon('sparkles'), el('span', {}, el('strong', { textContent: say('Sutradara') }), el('small', { textContent: say('Panggung mengatur sendiri: tenang di bait, meriah di reff') })));
    all.push(auto); mark();
    return el('div.sg-styles', { attrs: { role: 'radiogroup', 'aria-label': say('Gaya lirik') } }, auto, ...all.slice(0, -1));
  };
  const draw = () => box.replaceChildren(...[
    pick(say('Tampilan'), 'stageView', [['words', say('Lirik')], ['covers', say('Sampul')]]),
    lyricTime(),
    ...s.stageView === 'words' ? [row(say('Gaya lirik'), styles())] : [
      pick(say('Jam##layar'), 'stageClock', [['off', say('Mati')], ['glass', say('Kaca')], ['line', say('Garis')]]),
      pick(say('Sampul'), 'stageCover', [['mirror', say('Cermin')], ['card', say('Kartu kaca')]]),
      toggle(say('Antrean di kiri'), s.stageQueue, v => set('stageQueue', v)),
      toggle(say('Lirik di kanan'), s.stageSide, v => set('stageSide', v)),
    ],
    pick(say('Latar'), 'stageBack', [['auto', say('Otomatis')], ['video', say('Video')], ['artist', say('Foto artis')], ['cover', say('Sampul')]]),
    s.stageView === 'words' ? own : null,
    part(say('Buramkan latar'), 'stageBlur'),
    part(say('Gelapkan latar'), 'stageDim'),
    pick(say('Cahaya tepi'), 'stageEdge', [['off', say('Mati')], ['fire', say('Bara##cahaya')], ['aurora', 'Aurora'], ['line', say('Garis')]]),
    s.stageEdge === 'off' ? null : part(say('Terang cahaya'), 'stageEdgeForce'),
    toggle(say('Suasana konser'), s.stageLive, v => set('stageLive', v), say('Lampu dan penonton yang bergerak mengikuti ketukan lagunya, dan ramai saat musiknya ramai.')),
    toggle(say('Lirik hidup'), s.stageAlive, v => set('stageAlive', v), say('Hujan turun saat kata hujan dinyanyikan. Juga api, salju, bintang, bunga, laut, dan cahaya.')),
    toggle(say('Ikuti kursor'), s.stageTilt, v => set('stageTilt', v), say('Panggung bergeser mengikuti kursor, yang dekat bergeser lebih jauh.')),
  ].filter(Boolean));
  draw();
  return [box, el('button.link.reset-look', { textContent: say('Kembalikan semua tampilan ini ke awal'), on: { click: () => undoable(LOOK, draw) } })];
}

/** A large photo of the artist, or null. Asked once for each artist; `byName`: also for songs that only know the artist's name. */
const photos = new Map();
const mainArtist = t => (t.artist ?? '').split(/\s*(?:,|&|;|\bfeat\b|\bft\b)\s*/i)[0].trim();
const plain = name => name.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
function artistPhoto(t, byName) {
  const name = mainArtist(t), key = t.artistId || byName && plain(name);
  if (!key || offline()) return Promise.resolve(null);
  const find = async () => {
    const id = t.artistId || (await api.yt.search(name, 'artist')).find(a => a.type === 'artist' && plain(a.title) === key)?.id;
    return id ? (await api.yt.artist(id))?.thumb || null : null;
  };
  if (!photos.has(key)) photos.set(key, find().catch(() => { photos.delete(key); return null; }));
  return photos.get(key);
}
/** The cover as large as there is one: videos often have a picture without black bars as well. */
async function largeCover(url) {
  const id = url.match(/ytimg\.com\/vi(?:_webp)?\/([\w-]{11})/)?.[1], large = id ? `https://i.ytimg.com/vi/${id}/maxresdefault.jpg` : url.replace(/=w\d+-h\d+[^?]*$/, '=w1200-h1200-l90-rj');
  if (large !== url && ((await loadImage(large).catch(() => null))?.naturalWidth ?? 0) > 400) return large;
  return await loadImage(url).then(() => url, () => null);
}
/** The picture as soft colour: made once, small, so it costs nothing to show. */
function blurred(pic, zoom) {
  const c = el('canvas', { width: 160, height: 90 }), g = c.getContext('2d'), k = Math.max(160 / pic.naturalWidth, 90 / pic.naturalHeight) * 1.1 * zoom, w = pic.naturalWidth * k, h = pic.naturalHeight * k;
  g.filter = 'blur(5px) saturate(1.35)';
  g.drawImage(pic, (160 - w) / 2, (90 - h) * .25, w, h);
  return c;
}
/** Some photos stand between plain borders: how much larger they have to be for those to fall outside. */
function trim(pic) {
  const W = 96, H = 24, c = el('canvas', { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(pic, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, plain = x => { for (let y = 0; y < H; y++) for (let k = 0; k < 3; k++) if (Math.abs(d[(y * W + x) * 4 + k] - d[k]) > 9) return false; return true; };
  let n = 0;
  while (n < W * .36 && plain(n) && plain(W - 1 - n)) n++;
  return n > 1 ? W / (W - 2 * n - 2) : 1;
}
const wideCover = url => url.replace(/=w\d+-h\d+[^?]*$/, '=w600-h600-l90-rj');
/** Video pictures are wide and often have black bars: only the middle square of them is the cover. */
const framed = pic => { const wide = pic.naturalWidth / pic.naturalHeight; pic.zoom = wide > 1.25 && wide < 1.42 ? 1.36 : 1; return pic; };
const wide = url => url.replace(/=w\d+-h\d+[^?]*$/, '=w1920-h1080-p-l90-rj');

/** `over`: the other face takes its place, so the screen stays full. */
export function stageMode(onOff, over = false) {
  if (leave) { leave(over); return; }
  if (!onOff) return;
  let cur = player.current();
  if (!cur) { toast(say('Putar lagu dulu untuk masuk mode panggung.')); return false; }
  const s = state.settings;
  setVideoFull(false);
  const hadVideo = document.body.classList.contains('video-mode');

  // ---- Behind: colours, a photo or the video itself (nowplaying.js keeps the player; the stage only lets it shine through)
  const colours = el('canvas.sg-colours'), photo = el('div.sg-photo'), edge = el('canvas.sg-edge'), sky = el('canvas.sg-sky', { hidden: true, attrs: { 'aria-hidden': 'true' } }), rig = el('canvas.sg-rig', { hidden: true, attrs: { 'aria-hidden': 'true' } }), bridge = el('canvas.sg-bridge', { hidden: true, attrs: { 'aria-hidden': 'true' } }), hall = el('canvas.sg-hall', { hidden: true, attrs: { 'aria-hidden': 'true' } });
  // ---- In front
  const date = el('span.sg-date'), clock = el('div.sg-clock', { attrs: { 'aria-hidden': 'true' } });
  const box = el('div.sg-words'), side = el('div.sg-words.sg-side'), row = el('div.sg-covers'), queue = el('div.sg-queue');
  const none = el('p.sg-none', { hidden: true }), card = el('div.sg-card'), flash = el('i.sg-flash', { attrs: { 'aria-hidden': 'true' } });
  const peek = el('span.sg-peek', { textContent: say('Klik sampul untuk memutar') }), covers = el('div.sg-show', {}, queue, row, peek, side);
  const type = el('canvas.sg-type', { hidden: true, attrs: { 'aria-hidden': 'true' } });
  const scene = el('div.sg-scene', {}, el('i.sg-beam', { attrs: { 'aria-hidden': 'true' } }), el('i.sg-beam.two', { attrs: { 'aria-hidden': 'true' } }), type, box, covers, card, none);
  // ---- Controls
  const title = el('strong.sg-title'), artist = el('span.sg-artist'), heart = el('span');
  const string = stageSeek();
  const playIc = playIcon(player.playing, 34), playBtn = iconBtn('play', say('Putar'), playPause, { cls: 'sg-play' });
  playBtn.replaceChildren(playIc);
  const shuffle = iconBtn('shuffle', say('Acak'), toggleShuffle), repeat = iconBtn('repeat', say('Ulangi'), cycleRepeat);
  const vol = el('input.vol', { type: 'range', min: 0, max: 1, step: 0.01, value: state.volume, attrs: { 'aria-label': 'Volume' }, on: { input: e => setVolume(Number(e.target.value)) } });
  let loudBefore = state.volume || .8;
  const mute = iconBtn('volume', say('Bisukan'), () => { if (state.volume) loudBefore = state.volume; setVolume(state.volume ? 0 : loudBefore); });
  const view = iconBtn('cards', say('Sampul'), () => setSetting('stageView', s.stageView === 'words' ? 'covers' : 'words'));
  /** On to the next style, without opening a menu. */
  const turnStyle = () => { const now = STAGE_STYLES.findIndex(([k]) => k === root.dataset.look); setSetting('stageStyle', STAGE_STYLES[(now + 1) % STAGE_STYLES.length][0]); setSetting('stageView', 'words'); };
  const letters = iconBtn('text', say('Gaya lirik'), turnStyle);
  const tune = iconBtn('sliders', say('Atur panggung'), () => popover(tune, say('Atur panggung'), stageOptions));
  const sing = iconBtn('mic', say('Karaoke'), () => popover(sing, say('Karaoke'), karaokeRows), { cls: 'sg-sing' });
  const drawSing = () => { sing.classList.toggle('on', s.karaoke); sing.title = s.karaoke ? say('Karaoke menyala') : say('Karaoke'); sing.setAttribute('aria-label', sing.title); };
  const root = el('div#stage', { attrs: { role: 'dialog', 'aria-label': say('Mode panggung') } }, colours, photo, el('div.sg-dim'), rig, bridge, edge, sky, flash, clock, scene, hall,
    date,
    el('footer.sg-foot', {},
      string.root,
      el('div.sg-now', {}, title, artist),
      el('div.sg-bar', {}, el('div.sg-vol', {}, mute, vol), el('div.sg-keys', {}, shuffle, iconBtn('prev', say('Sebelumnya'), prev, { size: 28 }), playBtn, nextBtn(28), repeat), el('div.sg-more', {}, heart, sing, view, letters, tune, otherFace('stage'), iconBtn('x', say('Keluar dari mode panggung'), () => stageMode(false))))));
  let raf = 0, wait = 0, drawnAt = 0;
  const face = glassClock(clock), drawClock = () => { if (clock.dataset.time && s.stageClock !== 'off' && root.dataset.view === 'covers') face.draw(clock.dataset.time, s.stageClock, innerHeight * .2); };
  const glow = backdrop(colours), flame = edgeLight(edge), words = stageWords(box, playLine, type), small = stageWords(side, playLine), weather = stageWeather(sky), live = stageLive(rig, bridge, hall);
  small.style('side');

  // ---- Seen through a camera that follows the pointer. The clock hangs further back, the line to read half as far.
  const camera = stageCamera(
    () => (root.dataset.view === 'covers' ? [[row, 1], [queue, 1], [side, 1], [clock, .62]] : root.dataset.view === 'title' ? [[card, 1]] : [[box, box.dataset.style && TYPED.includes(box.dataset.style) ? .5 : 1]]),
    (x, y) => { words.lean(x, y); weather.lean(x, y); if (wait) { clearTimeout(wait); wait = 0; raf = requestAnimationFrame(frame); } }); // the drawn letters follow, also while the song is paused

  // ---- Lirik hidup: the weather each word calls, read once for each song
  let called = [], readFrom = null;
  const calls = () => { if (readFrom !== lyr.data.synced) { readFrom = lyr.data.synced; called = weathers(readFrom.map((l, i) => ({ ...l, end: Math.max(l.time + .3, l.end ?? sungEnd(readFrom, i)) }))); } return called; };

  // ---- Suasana konser
  const greet = () => flash.animate([{ opacity: 0 }, { opacity: .55, offset: .16 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' });
  scene.addEventListener('click', e => { if (s.stageLive && !e.target.closest('button, .sg-line')) live.wave(e.clientX / innerWidth); });

  // ---- The covers of the queue, side by side
  const shown = new Map(), REACH = 4;
  const look = browse(() => { drawCovers(); names(); });
  const drawCovers = () => {
    const at = look.index, q = player.queue;
    for (const [t, node] of shown) { const i = q.indexOf(t); if (i < at - REACH || i > at + REACH || i < 0) { shown.delete(t); node.dataset.gone = ''; setTimeout(() => node.remove(), 600); } }
    for (let i = Math.max(0, at - REACH); i <= Math.min(q.length - 1, at + REACH); i++) {
      const t = q[i], d = i - at;
      let node = shown.get(t);
      if (!node) { node = el('button.sg-cover', { on: { click: () => { const n = player.queue.indexOf(t); if (n === player.index) { if (look.track) { look.reset(); drawCovers(); names(); } else playPause(); } else if (n >= 0) { look.reset(); jump(n); } } } }, el('i.sg-slab', { style: `background-image:url("${proxied(wideCover(t.thumb))}")` }), filled(t.thumb), el('strong', { textContent: t.title }), el('small', { textContent: t.artist })); shown.set(t, node); row.append(node); }
      node.setAttribute('aria-label', `${t.title}, ${t.artist}`);
      node.style.setProperty('--d', d); node.style.setProperty('--far', Math.abs(d)); node.style.setProperty('--way', Math.sign(d)); node.classList.toggle('front', !d); node.dataset.far = Math.abs(d);
      if (d) node.dataset.side = d < 0 ? 'left' : 'right'; else delete node.dataset.side;
      node.style.zIndex = 10 - Math.abs(d);
    }
    const next = q.slice(player.index + 1), length = next.reduce((sum, t) => sum + (t.duration || 0), 0) + Math.max(0, player.duration() - player.time());
    const till = next.length && next.every(t => t.duration) ? say`${next.length.toLocaleString(locale)} lagu lagi, selesai pukul ${new Date(Date.now() + length * 1000).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}` : next.length ? say`${next.length.toLocaleString(locale)} lagu lagi` : '';
    queue.replaceChildren(el('div.sg-on', {}, cover(cur.thumb), el('span.lib-text', {}, el('strong', { textContent: cur.title }), el('small', { textContent: cur.artist })), el('i.sg-eq', { attrs: { 'aria-hidden': 'true' } }, el('b'), el('b'), el('b'))), ...next.length ? [el('strong.sg-q-head', { textContent: say('Setelah ini') }), el('small', { textContent: till }),
      ...next.slice(0, 5).map((t, i) => el('button.sg-q', { on: { click: () => jump(player.index + 1 + i) } }, cover(t.thumb), el('span.lib-text', {}, el('strong', { textContent: t.title }), el('small', { textContent: t.artist })), el('time', { textContent: t.duration ? fmt(t.duration) : '' })))] : []);
  };

  /** The names under the stage are those of the cover in front. */
  const names = () => { const t = look.track ?? cur; title.textContent = t.title; artist.textContent = t.artist; covers.classList.toggle('peeking', !!look.track); };
  scene.addEventListener('wheel', e => { if (root.dataset.view === 'covers') look.wheel(e); }, { passive: false });

  // ---- What is behind
  let back = '', turn = 0;
  const showVideo = yes => {
    if (yes) { setVideoMode(true); document.body.classList.add('stage-video'); }
    else if (document.body.classList.contains('stage-video')) { document.body.classList.remove('stage-video'); setVideoMode(false); }
  };
  /** `asked`: the user has just chosen it, and is told when this song has no such picture. */
  const drawBack = async asked => {
    // Karaoke needs the song itself, and a video brings its own sound: something else takes its place, and it comes back after karaoke
    const mine = ++turn, sing = s.karaoke, want = sing && s.stageBack === 'video' ? 'auto' : s.stageBack, video = sing ? false : want === 'video' ? !player.isLocal() || !!await clipOf(cur).catch(() => null) : want === 'auto' && cur.kind === 'video' && !player.isLocal();
    if (mine !== turn || !root.isConnected) return;
    showVideo(video);
    if (sing) setVideoMode(false); // also one that was on before the stage
    if (asked && sing && s.stageBack === 'video') toast(say('Karaoke sedang menyala, jadi latarnya bukan video. Matikan karaoke untuk menampilkan videonya.'));
    let url = null, of = 'artist';
    if (!video && (want === 'artist' || want === 'auto')) {
      url = await artistPhoto(cur, want === 'artist');
      if (url) { url = wide(url); if (!await loadImage(url).catch(() => null)) url = null; }
      if (mine !== turn || !root.isConnected) return;
    }
    if (asked && !video && want === 'video') toast(say('Lagu ini tidak punya video musik. Sampulnya yang tampil.'));
    if (asked && !url && want === 'artist') toast(say('Foto artisnya tidak ditemukan. Sampulnya yang tampil.'));
    // Whoever chooses a picture sees that picture; "Otomatis" may turn it into soft colours behind the large letters
    if (!video && !url && want !== 'auto') {
      of = 'cover'; url = await largeCover(cur.thumb);
      if (mine !== turn || !root.isConnected) return;
    }
    back = video ? 'video' : url ? 'photo' : 'cover';
    root.dataset.back = back; root.dataset.picked = String(want !== 'auto');
    if (photo.dataset.url !== (url ?? '')) {
      const old = [...photo.children];
      photo.dataset.url = url ?? '';
      if (url) {
        const pic = await loadImage(url), sharp = el('img', { src: proxied(url), alt: '' }), zoom = trim(pic) * framed(pic).zoom, soft = blurred(pic, zoom);
        sharp.style.scale = zoom;
        if (mine !== turn || !root.isConnected) return;
        const both = el(`div.of-${of}`, {}, soft, sharp);
        photo.append(both); if (moves()) both.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' });
      }
      setTimeout(() => old.forEach(n => n.remove()), url ? 900 : 0);
    }
    run();
  };

  // ---- Sutradara: the scene of the moment decides what is on the stage
  let show = [], act = null, planned = null, sung = false;
  const direct = t => {
    if (planned !== lyr.data.synced) {
      planned = lyr.data.synced;
      show = plan(planned.map((l, i) => ({ ...l, end: Math.max(l.time + .3, l.end ?? sungEnd(planned, i)) })).filter(l => /[\p{L}\p{N}]/u.test(l.text || '')), reffSpans(planned), cur.id);
      act = null;
    }
    const now = sceneAt(show, t);
    if (now === act) return;
    const from = act;
    act = now;
    place();
    if (act?.kind === 'title') drawCard();
    if (!s.stageLive && from && act?.kind === 'reff' && moves()) greet();
  };
  /** The title as large as it fits, word after word. */
  const drawCard = () => {
    const name = el('strong', {}, ...cur.title.split(/\s+/).flatMap((w, i) => [el('span', { textContent: w, style: `--i:${i}` }), ' '])), by = el('span', { textContent: cur.artist });
    card.replaceChildren(name, by);
    let size = innerHeight * .2;
    for (name.style.fontSize = `${size}px`; size > 30 && (name.scrollWidth > card.clientWidth || name.offsetHeight > innerHeight * .42); name.style.fontSize = `${size}px`) size *= .92;
  };

  const place = () => {
    // Without lyrics in time there is nothing to put on: the covers take the stage.
    const known = lyr.data.synced.length > 0 || lyr.loading, auto = s.stageStyle === 'auto' && known && s.stageView === 'words', look = auto ? act?.style ?? 'beam' : s.stageStyle === 'auto' ? 'beam' : s.stageStyle;
    const now = s.stageView !== 'words' || !known ? 'covers' : auto && act?.kind === 'title' || sung ? 'title' : auto && act?.kind === 'break' ? 'covers' : 'words', lines = s.stageView === 'words' && known, label = lines ? say('Sampul') : say('Lirik');
    const opens = now === 'covers' && root.dataset.view !== now;
    Object.assign(root.dataset, { view: now, look, clock: s.stageClock, edge: s.stageEdge, cover: s.stageCover, clear: String(now !== 'words' || SHARP.includes(look)) });
    root.style.setProperty('--dim', s.stageDim / 100);
    // On the body, because the video is not inside the stage. The first steps are small: a little is often enough to read by.
    const soft = s.stageBlur / 100, on = document.body;
    on.classList.toggle('stage-soft', soft > 0); on.style.setProperty('--soft', `${(soft ** 1.5 * 3.4).toFixed(2)}vh`); on.style.setProperty('--grow', (1 + soft * .13).toFixed(3));
    root.classList.toggle('no-queue', !s.stageQueue); root.classList.toggle('no-side', !s.stageSide || !known);
    none.hidden = known || s.stageView !== 'words';
    none.textContent = say('Belum ada lirik yang tersinkron untuk lagu ini.');
    view.replaceChildren(icon(lines ? 'cards' : 'lyrics'));
    view.title = label; view.setAttribute('aria-label', label); view.disabled = !known;
    const name = STAGE_STYLES.find(([k]) => k === look)?.[1] ?? '';
    letters.title = `${say('Gaya lirik')}: ${name}`; letters.setAttribute('aria-label', letters.title); letters.disabled = !known;
    if (now === 'words') words.style(look); else if (now === 'covers') { drawClock(); if (opens) small.fit(); } // out of sight, the lines beside the covers had no height
    relight();
    const crowd = s.stageLive && !(now === 'words' && look === 'drops');
    live.on(crowd); weather.floor(crowd ? .115 : 0);
    flame.look(now === 'words' && look === 'drops' ? 'off' : s.stageEdge, s.stageEdgeForce / 100); // the wet window would cover it
    if (s.stageTilt) camera.place(); else camera.still();
  };
  /** The light around the edge goes along with the scenes of Sutradara; with the hall on, with the sound. */
  const relight = () => { const auto = s.stageStyle === 'auto' && s.stageView === 'words'; flame.lift(auto && act?.kind === 'reff' ? 1.4 : !auto ? 1 : act?.kind === 'verse' ? .62 : .9); };
  const fillLike = () => { const liked = isLiked(cur.id); heart.replaceChildren(iconBtn('heart', liked ? say('Hapus dari Disukai') : say('Suka'), () => toggleLike(cur), { cls: liked ? 'liked' : '', fill: liked })); };
  const fillTrack = async t => {
    cur = t; planned = null; act = null;
    look.reset(); names();
    string.song(t.id); live.song(loudnessHeard(), state.plays.filter(p => p.id === t.id).length);
    words.song({ title: `${t.title} · ${t.artist}`, cover: null });
    fillLike(); place(); drawCovers(); drawBack();
    const c = await artColors(t.thumb), tint = c?.accent ?? 'rgb(150, 160, 190)';
    if (cur !== t || !root.isConnected) return;
    root.style.setProperty('--of', tint);
    words.song({ tint: getComputedStyle(root).accentColor });
    loadImage(t.thumb.includes('ytimg.com/') ? t.thumb : wideCover(t.thumb)).then(pic => { if (cur === t) words.song({ cover: framed(pic) }); }).catch(() => {});
    flame.tint(tint); weather.tint(tint); live.tint(tint); string.tint(tint);
    glow.show(t.thumb, [tint, tint]);
  };
  const setPlay = p => { setPlayIcon(playIc, p); playBtn.title = p ? say('Jeda') : say('Putar'); playBtn.setAttribute('aria-label', playBtn.title); root.classList.toggle('paused', !p); run(); };
  /** What moves without end goes along with the music, and rests while the window is away. */
  const run = () => {
    const seen = !document.body.classList.contains('away'), p = player.playing && seen;
    glow.visible(seen && back === 'cover'); flame.visible(seen);
    for (const part of [glow, flame, weather, live, string]) part.playing(p);
  };
  const drawModes = () => {
    shuffle.classList.toggle('on', player.shuffle); repeat.classList.toggle('on', player.repeat !== 'off');
    repeat.replaceChildren(icon(player.repeat === 'one' ? 'repeat-one' : 'repeat'));
  };
  const drawVol = v => { vol.value = v; paintRange(vol); mute.replaceChildren(icon(v ? 'volume' : 'mute')); };
  const tick = () => {
    const n = new Date(), time = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`, day = n.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
    if (clock.dataset.time !== time) { clock.dataset.time = time; drawClock(); }
    const line = s.stageClock !== 'off' ? day : `${day}, ${time}`;
    if (date.textContent !== line) date.textContent = line;
    if (!document.body.classList.contains('away')) string.draw(player.time(), player.duration());
    // Nothing is sung any more: the title closes the show
    const last = lyr.data.synced.at(-1), ended = !!last && s.stageStyle !== 'auto' && player.time() > Math.max(last.time + 4, (last.end ?? 0) + 1.5);
    if (ended !== sung) { sung = ended; if (sung) drawCard(); place(); }
  };

  // ---- The clock of the lyrics: often while a word is being coloured, seldom otherwise
  const later = ms => { wait = setTimeout(() => { wait = 0; frame(performance.now()); }, ms); };
  const frame = now => {
    raf = 0;
    if (!root.isConnected) return;
    if (now - drawnAt < 1000 / 60 - 3) { raf = requestAnimationFrame(frame); return; }
    drawnAt = now;
    const t = heardTime();
    if (s.stageStyle === 'auto' && s.stageView === 'words') direct(t); else if (act) { act = null; place(); }
    const typed = root.dataset.view === 'words' && TYPED.includes(root.dataset.look);
    if (s.stageLive) flame.lift(.35 + .35 * live.heat()); // the lamps shine already
    weather.call(s.stageAlive && root.dataset.look !== 'drops' ? weatherAt(calls(), t) : null); // the wet window has a weather of its own
    if (root.dataset.view === 'words') words.sync(t, player.playing); else if (!root.classList.contains('no-side')) small.sync(t, player.playing);
    if (root.dataset.ground !== (typed && words.ground || '')) root.dataset.ground = typed && words.ground || '';
    if (document.body.classList.contains('away')) later(300);
    else if (typed && player.playing) raf = requestAnimationFrame(frame);
    else if (!player.playing) later(120);
    else if (now - lyr.sweptAt > 250) later(24);
    else raf = requestAnimationFrame(frame);
  };

  root.addEventListener('pointermove', e => { if (s.stageTilt) camera.point(e); });
  const unrest = restClass(root, 'idle', () => document.querySelector('body > .popover, .overlay') || root.querySelector('.sg-foot :focus-visible, .sg-foot:hover'));
  const esc = e => { if (e.key === 'Escape' && !document.querySelector('body > .popover:not([inert]), body > .menu, .overlay')) stageMode(false); };
  document.addEventListener('keydown', esc);
  const sized = new ResizeObserver(() => { words.fit(); small.fit(); weather.size(); live.size(); camera.place(); drawClock(); if (root.dataset.view === 'title') drawCard(); });
  const offs = [on('track', t => fillTrack(t)), on('liked', fillLike), on('playing', setPlay), on('away', run), on('modes', () => { drawModes(); look.reset(); drawCovers(); names(); }), on('queue', () => { look.reset(); drawCovers(); names(); }), on('volume', drawVol), on('lyrics', place),
    on('perf', () => { glow.playing(player.playing); flame.playing(player.playing); live.perf(); }),
    on('settings', k => { if (k === 'karaoke') { drawSing(); drawBack(); } if (!k?.startsWith?.('stage')) return; place(); if (k === 'stageBack') drawBack(true); })];
  offs.push(hearing(v => { flame.loud(v); live.loud(v); string.loud(v); }));
  const timer = setInterval(tick, 250);

  leave = keep => {
    leave = null;
    document.querySelector('body > .popover')?.shut();
    offs.forEach(off => off());
    clearInterval(timer); clearTimeout(wait); cancelAnimationFrame(raf); look.stop(); unrest(); sized.disconnect(); string.stop();
    document.removeEventListener('keydown', esc);
    turn++;
    const video = document.body.classList.contains('stage-video');
    document.body.classList.remove('stage-video', 'stage-soft');
    for (const k of ['--soft', '--grow']) document.body.style.removeProperty(k);
    if (!hadVideo && video) setVideoMode(false); else if (hadVideo && !s.karaoke && !player.isLocal()) setVideoMode(true);
    glow.stop(); flame.stop(); weather.stop(); live.stop(); camera.stop(); words.stop();
    root.remove();
    if (!keep) api.app.fullscreen(false);
  };

  if (moves()) { root.classList.add('opening'); setTimeout(() => root.classList.remove('opening'), 2000); }
  document.body.append(root);
  drawVol(state.volume); drawModes(); drawSing(); setPlay(player.playing); fillTrack(cur); tick();
  document.fonts.ready.then(() => sized.observe(root));
  frame(performance.now());
  api.app.fullscreen(true);
}
