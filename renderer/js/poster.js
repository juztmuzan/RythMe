// Song poster ("Poster lagu"): glass player cards floating on a cover's colours or around you
// in your own photo or video. This file is the editor; posterparts.js holds the ingredients,
// postergl.js draws. Saves an image, a video with the song, or a short moving photo.
import { state } from './state.js';
import { player, playList, seek, play } from './player.js';
import { el, icon, iconBtn, segmented, slider, toggle, toast, sheet, clamp, cover, loadImage } from './ui.js';
import { PosterGL, corners, rim } from './postergl.js';
import { SHAPES, SHAPE_NAMES, LAYOUT_NAMES, GLASS, GLASS_NAMES, GRADES, GRADE_NAMES, LAMP_NAMES, CAST_NAMES, GROUND_NAMES, STYLES, BADGES, TEXT_STYLES, STICKERS,
  arrange, keepIn, castColor, lampColor, paintGround, paintPerson, paintFace, paintOver, photoRoom, photoPoint, itemCorners, stickerThumb, stickerColor } from './posterparts.js';
import { studio, history, group, tiles, swatches, shapePic, loadFont, loadArt, palette, newCanvas, savePng, copyPng, recordVideo, livePhoto, saveLive, sendLive, tone, hex } from './studio.js';
import { PERSON, cardKey, itemKey, place, relay, step as stepLayer, tidy } from './layers.mjs';
import { personIn, maskCanvas, standOut, warm } from './person.js';
import { bounds } from './cutout.mjs';
import { editSticker, choosePart, myStickers, stickerPic } from './sticker-edit.js';
import { askRemove } from './download-ui.js';
import { say, locale } from './i18n.js';

const MAX_CARDS = 8, MAX_STICKERS = 32;
const any = list => list[Math.floor(Math.random() * list.length)];

/** The brightest small spots of a photo, for glints: [x, y] from 0 to 1. */
function brightSpots(img) {
  const N = 36, F = 6, M = N * F; // found in a coarse copy, then placed in a finer one
  const light = n => { const g = newCanvas(n, n).getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data; return (x, y) => { const i = (y * n + x) * 4; return (d[i] + d[i + 1] + d[i + 2]) / 765; }; };
  const l = light(N), fine = light(M), out = [];
  for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) { const v = l(x, y), around = (l(x - 2, y) + l(x + 2, y) + l(x, y - 2) + l(x, y + 2)) / 4; if (v > .72 && v - around > .16) out.push([x, y, v - around]); }
  const middle = ([x, y, v]) => { // of the brightest part in and just around the square
    const px = []; for (let b = (y - .5) * F; b < (y + 1.5) * F; b++) for (let a = (x - .5) * F; a < (x + 1.5) * F; a++) px.push([a, b, fine(a, b)]);
    const top = Math.max(...px.map(p => p[2])) - .04, best = px.filter(p => p[2] >= top), mean = k => (best.reduce((s, p) => s + p[k], 0) / best.length + .5) / M;
    return [mean(0), mean(1), v];
  };
  return out.sort((a, b) => b[2] - a[2]).map(middle).filter((p, i, all) => all.slice(0, i).every(q => Math.hypot(p[0] - q[0], p[1] - q[1]) > .12)).slice(0, 5);
}

export async function openPoster() {
  // Where songs can come from. The same song can come from different uploads: list it once.
  const known = new Map(), songOf = id => known.get(id);
  const once = lists => {
    const seen = new Set(), out = [];
    for (const t of lists.flat()) {
      const key = t && `${t.title}|${t.artist}`.toLowerCase();
      if (!t?.thumb || seen.has(t.id) || seen.has(key)) continue;
      seen.add(t.id).add(key); if (!known.has(t.id)) known.set(t.id, t); out.push(t);
    }
    return out;
  };
  const oftenPlayed = () => { const n = new Map(); for (const p of state.plays) { const x = n.get(p.id) ?? { t: p, n: 0 }; x.n++; n.set(p.id, x); } return [...n.values()].sort((a, b) => b.n - a.n).map(x => known.get(x.t.id) ?? x.t); };
  const pool = once([player.current(), player.queue, state.history, state.liked]);
  const sources = [['semua', say('Semua lagu'), () => pool], ['sering', say('Paling sering diputar'), () => once([oftenPlayed()])], ['suka', say('Lagu disukai'), () => once([state.liked])], ['antrean', say('Antrean'), () => once([player.queue])],
    ...state.playlists.map(p => ['p' + p.id, p.title, () => once([p.tracks])])].filter(x => x[2]().length);
  let from = 'semua', find = '';
  if (!pool.length) { toast(say('Putar atau sukai beberapa lagu dulu.')); return; }

  // ---- What the poster is. `o` holds only plain values, so that every step can be undone.
  let o = { shape: 'story', style: 'konser', layout: '', glass: '', ground: '', base: null, light: {}, film: {}, cards: [], items: [], order: null, badge: 'logo', fresh: false, brand: true, seed: 1,
    photo: { x: 0, y: 0, zoom: 1, turn: 0, mirror: false, fit: false, dim: .3, blur: 0 }, cutout: true };
  const media = { kind: null, src: null, mask: null, maskCanvas: newCanvas(1, 1), spots: [] };
  const arts = new Map(), pals = new Map(), pictures = new Map(); // pictures: the user's own stickers, by id
  let sel = null, video = { seconds: 10, volume: 1, size: 1 }; // sel: { card } or { item }
  const size = () => SHAPES[o.shape];
  const accent = () => { const p = pals.get(o.cards[0]?.id)?.[0]; return p ? tone(p.h, clamp(p.c, 30, 70), 58) : [80, 140, 200]; }; // the colour in a sticker
  const seedColor = () => pals.get(o.cards[0]?.id)?.[0] ?? { h: 265, c: 7, t: 40, rgb: [92, 95, 104] };
  const loadSongs = ids => Promise.all(ids.filter(id => !arts.has(id)).map(async id => { const a = await loadArt(songOf(id)?.thumb); arts.set(id, a); pals.set(id, palette(a)); }));
  const layCards = () => { const [W, H] = size(), spots = arrange(o.layout, o.cards.length, W, H, { seed: o.seed, person: !!media.mask && o.cutout, photo: !!media.src }); o.cards = o.cards.map((c, i) => ({ id: c.id, at: c.at, ...spots[i] })); o.order = relay(order(), byHeight()); };
  // What lies on what: one order for cards, stickers, texts and the person (layers.mjs).
  const byHeight = () => [...o.cards].sort((a, b) => a.elev - b.elev).map(cardKey), order = () => tidy(o.order, byHeight(), o.items.map(itemKey));
  const hasPerson = () => !!(media.src && o.cutout && media.mask), layers = () => order().filter(k => k !== PERSON || hasPerson());
  const startAt = (id, i) => ((i * .618 + .3333) % 1) * (songOf(id).duration || 200);
  const wear = name => { const [, layout, glass, ground, light, film] = STYLES[name]; o = { ...o, style: name, layout, glass, ground, base: null, light: { ...light }, film: { ...film } }; layCards(); };
  /** Up to n songs of a list, first those with a cover of their own: an album would give the same card again and again. */
  const mixed = (list, n) => { const seen = new Set(), fresh = list.filter(t => !seen.has(t.thumb) && seen.add(t.thumb)); return [...fresh, ...list.filter(t => !fresh.includes(t))].slice(0, n); };
  const deal = list => list.map((t, i) => ({ id: t.id, at: startAt(t.id, i) }));
  o.cards = deal(mixed(pool, 5));
  wear('konser');

  // ---- Undo
  let clean = JSON.stringify(o);
  const steps = history(() => JSON.stringify(o), async text => {
    o = JSON.parse(text); if (sel?.card != null && !o.cards[sel.card]) sel = null; if (sel?.item != null && !o.items[sel.item]) sel = null; if (sel?.person && !hasPerson()) sel = null;
    await loadSongs(o.cards.map(c => c.id)); touch('ground', 'over', 'person'); s.refresh();
  }), { note, step } = steps;

  // ---- Drawing
  const canvas = el('canvas.ed-canvas', { tabIndex: 0, attrs: { role: 'img', 'aria-label': say('Pratinjau poster. Tombol panah menggeser yang dipilih.') } });
  let gl;
  try { gl = new PosterGL(canvas); } catch (e) { toast(say('Poster butuh kartu grafis yang mendukung WebGL.')); console.warn(e); return; }
  const buffers = { ground: newCanvas(1, 1), person: newCanvas(1, 1), overs: [], faces: new Map() };
  const version = { ground: 0, person: 0, over: 0 }, done = {};
  let frame = 0, moving = false, recording = false, stale = true, clockT = 0; // clockT: seconds into the motion, 0 for a still
  const touch = (...what) => { stale = true; for (const w of what) version[w]++; if (!frame && !recording) frame = requestAnimationFrame(() => { frame = 0; if (!recording) paint(); }); }; // one that comes late must not end up in the video, at the preview's size

  /** Everything the graphics card needs for one moment. */
  function sceneAt(time, scale, cache = buffers, mark = done) {
    const [W, H] = size(), L = o.light, F = o.film, live = media.kind === 'video', seed = seedColor(), pal = pals.get(o.cards[0]?.id) ?? [seed];
    const photo = media.src && { ...o.photo, src: media.src };
    const fresh = (name, extra = '') => { const v = `${version[name]}|${scale}|${extra}`; if (mark[name] === v) return false; mark[name] = v; return true; };
    if (fresh('ground', live ? time : '')) paintGround(cache.ground, { W, H, scale, kind: o.ground, base: o.base, pal, art: arts.get(o.cards[0]?.id), photo, spots: o.cards });
    const person = photo && o.cutout && media.mask;
    if (person && fresh('person', live ? time : '')) paintPerson(cache.person, { W, H, scale, photo, mask: media.mask });
    const map = person ? mapOf(cache, mark) : null;
    const ease = Math.min(1, time / 1.2); // the float begins gently from the still
    const cards = o.cards.map((c, i) => {
      const song = songOf(c.id), k = clamp(c.w / 480 * scale * 1.5, .3, 2.2), at = Math.min((c.at + time) % (song.duration || 1e9), song.duration || 1e9), key = c.id;
      const want = `${Math.floor(at)}|${k.toFixed(2)}|${o.badge}|${o.fresh}`;
      let face = cache.faces.get(key);
      if (!face) cache.faces.set(key, face = { canvas: newCanvas(1, 1), version: 0, want: '' });
      if (face.want !== want) { paintFace(face.canvas, { song, art: arts.get(c.id), seconds: at, kind: o.badge, fresh: o.fresh, pal: pals.get(c.id) ?? [seed], k }); face.want = want; face.version++; }
      const p = pals.get(c.id)?.[0] ?? seed, w = i * 1.7;
      return { ...c, key, face, tint: tone(p.h, Math.min(p.c * 1.2, 60), 48), shadow: castColor(L.cast, seed),
        y: c.y + (Math.sin(time * 1.15 + w) - Math.sin(w)) * 11 * ease, yaw: c.yaw + Math.sin(time * .8 + w * 1.3) * 3.2 * ease, roll: c.roll + Math.sin(time * .62 + w) * .9 * ease };
    });
    // Stickers and texts that lie together share one picture; the name at the bottom is on the last one.
    const stack = [], runs = [], keys = order();
    for (const k of keys) {
      const card = cards.find(c => cardKey(c) === k), it = !card && o.items.find(x => itemKey(x) === k);
      if (card) stack.push({ card }); else if (k === PERSON) { if (person) stack.push({ name: 'person', canvas: cache.person, version: mark.person, shadow: castColor(L.cast, seed) }); }
      else if (stack.at(-1)?.items) stack.at(-1).items.push(it); else { runs.push({ items: [it] }); stack.push(runs.at(-1)); }
    }
    if (o.brand && !stack.at(-1)?.items) { runs.push({ items: [] }); stack.push(runs.at(-1)); }
    runs.forEach((run, i) => {
      const brand = o.brand && run === stack.at(-1), color = accent(), items = run.items.map(withPic), name = 'over' + i, want = JSON.stringify([W, H, scale, brand, color, run.items, items.map(it => it.img?.src)]);
      const cv = cache.overs[i] ??= newCanvas(1, 1);
      if (mark[name] !== want) { paintOver(cv, { W, H, scale, items, brand, accent: color }); mark[name] = want; }
      Object.assign(run, { name, canvas: cv, version: want });
    });
    cache.overs.slice(runs.length).forEach((cv, i) => { cv.width = cv.height = 1; mark['over' + (runs.length + i)] = null; });
    // Glints sit on bright spots of the photo and on the corners nearest the lamp. Each is drawn with what it sits on, so whatever lies in front covers it.
    // They are chosen where things lie still, or they would come and go while the cards float, and only where they can be seen.
    const spots = [], many = Math.round(F.glints * 12), words = o.items.map(it => itemCorners({ ...it, img: pictures.get(it.pic) })), high = c => keys.indexOf(cardKey(c));
    const free = (x, y) => spots.every(s => Math.hypot(s.x - x, s.y - y) > 120) && !words.some(q => inside(q, x, y)) && x > 30 && y > 30 && x < W - 30 && y < H - 30;
    const covered = (x, y, from) => o.cards.some(c => high(c) > from && inside(corners(c), x, y)) || (!live && person && keys.indexOf(PERSON) > from && onShape(map, x, y));
    if (photo && !live) for (const [u, v] of media.spots) { const [x, y] = photoPoint(media.src, o.photo, W, H, u, v); if (free(x, y) && !covered(x, y, -1)) spots.push({ x, y }); }
    for (const c of [...o.cards].sort((a, b) => high(b) - high(a))) {
      const toLamp = p => p[0] * (L.x || .2) + p[1] * (L.y || -.6), rims = [0, 1, 2, 3].map(i => [i, ...rim(c, i)]).sort((a, b) => toLamp(b.slice(1)) - toLamp(a.slice(1)));
      for (const [i, x, y] of rims.slice(0, 2)) if (free(x, y) && !covered(x, y, high(c))) spots.push({ x, y, on: c.id, corner: i });
    }
    const glints = spots.slice(0, many).map((p, i) => { const [x, y] = p.on ? rim(cards.find(c => c.key === p.on), p.corner) : [p.x, p.y]; return { x, y, on: p.on, size: (1 + (i * .37 + .4) % 1) * 58, amount: (.55 + .45 * F.glints) * (1 - ease * .75 * (.5 + .5 * Math.sin(time * 2.1 + i * 2.4))) }; });
    const [contrast, lift, gain, sat, temp] = GRADES[F.grade];
    return { W, H, scale, seed: Math.floor(time * 12) % 97, ground: { canvas: cache.ground, version: mark.ground }, cards, layers: stack, glints,
      light: { ...L, lamp: lampColor(L.lamp, seed) }, glass: GLASS[o.glass], film: { ...F, contrast, lift, gain, sat, temp } };
  }
  /** Where the person is, small: for clicks, the frame, and what they hide. */
  const MAP = 1 / 8;
  function shapeMap(from, quick) {
    const [W, H] = size(), w = Math.round(W * MAP), h = Math.round(H * MAP), canvas = newCanvas(w, h), g = canvas.getContext('2d', { willReadFrequently: true });
    if (quick) paintPerson(canvas, { W, H, scale: MAP, photo: { ...o.photo, src: media.src }, mask: { cut: media.mask.small } }); else g.drawImage(from, 0, 0, w, h);
    const { data } = g.getImageData(0, 0, w, h), a = new Uint8Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = data[i * 4 + 3];
    return { w, h, a, canvas, box: bounds(a, w, h) ?? [0, 0, w, h] };
  }
  let settle = 0;
  /** The shape that belongs to the person as painted last. Reading the large picture back holds up a frame, so while the
   *  photo is being moved the small copy has to do, and the exact shape follows once it lies still. */
  function mapOf(cache, mark) {
    const had = cache.map, now = performance.now();
    if (had && (had.of === mark.person || media.kind === 'video')) return had;
    const quick = !!had && !recording && !!media.mask.small && now - had.at < 150;
    if (quick) { clearTimeout(settle); settle = setTimeout(() => { if (cache.map) cache.map.of = null, cache.map.at = 0; if (canvas.isConnected) touch(); }, 180); }
    return cache.map = { ...shapeMap(cache.person, quick), of: mark.person, at: now };
  }
  function personMap() { if (!hasPerson()) return null; if (!done.person) paint(); return mapOf(buffers, done); }
  const onShape = (map, x, y) => !!map && x >= 0 && y >= 0 && map.a[Math.floor(y * MAP) * map.w + Math.floor(x * MAP)] > 100;
  const previewScale = () => Math.min(1, 1500 / Math.max(...size()));
  function paint(scale = previewScale()) { if (gl.lost) return; gl.render(sceneAt(clockT, scale)); if (stale || !(moving || recording)) { stale = false; frameUi(); } } // while it only moves, nothing over the picture changes

  // ---- Moving preview
  let lastMask = 0;
  async function videoMask() {
    const now = performance.now();
    if (media.kind !== 'video' || !o.cutout || now - lastMask < 60) return;
    lastMask = now;
    try { const seen = await personIn(media.src, now); media.mask = seen && maskCanvas(seen, media.maskCanvas); } catch { media.mask = null; }
  }
  const modeBar = segmented([['gambar', say('Gambar')], ['video', 'Video']], 'gambar', v => (v === 'video' ? run() : halt()));
  function run() {
    if (moving || recording) return;
    moving = stale = true; modeBar.show('video');
    const t0 = performance.now() - clockT * 1000;
    const loop = async () => {
      if (!moving || !canvas.isConnected) return;
      clockT = (performance.now() - t0) / 1000;
      if (media.kind === 'video') await videoMask();
      if (moving) { paint(); requestAnimationFrame(loop); }
    };
    loop();
  }
  function halt() { moving = false; modeBar.show('gambar'); clockT = 0; touch(); }

  // ---- Picking and dragging on the picture
  const ns = 'http://www.w3.org/2000/svg', wire = document.createElementNS(ns, 'svg'), outline = document.createElementNS(ns, 'polygon');
  const guides = [0, 1].map(() => document.createElementNS(ns, 'line')); let snap = [false, false]; // the middle lines, while something is dragged onto them
  wire.setAttribute('class', 'ed-wire'); wire.append(...guides, outline);
  const lampDot = el('button.ed-lamp', { hidden: true, title: say('Geser sumber cahaya'), attrs: { 'aria-label': say('Geser sumber cahaya') } }, icon('sun', { size: 18 }));
  // What is chosen: a bar with what can be done with it, and for a text or sticker a corner to turn and size it by.
  const knob = el('button.ed-knob', { hidden: true, title: say('Tarik untuk memutar dan mengubah ukuran'), attrs: { 'aria-label': say('Tarik untuk memutar dan mengubah ukuran') } });
  const act = (name, label, run) => iconBtn(name, label, run, { size: 19 });
  const itemBar = el('div.ed-itembar', { hidden: true, attrs: { role: 'toolbar', 'aria-label': say('Yang dipilih') } },
    act('edit', say('Rapikan stiker'), () => retouch(o.items[sel.item].pic)), act('copy', say('Gandakan'), () => { const it = o.items[sel.item], [W, H] = size(); addItem({ ...it, x: clamp(it.x + 50, 0, W), y: clamp(it.y + 70, 0, H) }, itemKey(it)); }),
    act('flip', say('Balik'), () => set('items', sel.item, { flip: !o.items[sel.item].flip })), act('front', say('Ke depan'), () => restack(1)), act('behind', say('Ke belakang'), () => restack(-1)), act('trash', say('Hapus'), () => remove()));
  const keyOf = x => (x?.card != null ? cardKey(o.cards[x.card]) : x?.item != null ? itemKey(o.items[x.item]) : x?.person ? PERSON : null);
  const selOf = key => { const card = o.cards.findIndex(c => cardKey(c) === key), item = o.items.findIndex(it => itemKey(it) === key); return card >= 0 ? { card } : item >= 0 ? { item } : key === PERSON && hasPerson() ? { person: true } : null; };
  const shapeOf = key => { const x = selOf(key), [W, H] = size(); if (x?.card != null) return corners(o.cards[x.card]); if (x?.item != null) return itemCorners(withPic(o.items[x.item])); const [a, b, w, h] = personMap()?.box.map(v => v / MAP) ?? [0, 0, W, H]; return [[a, b], [a + w, b], [a + w, b + h], [a, b + h]]; };
  const meet = (a, b) => [0, 1].every(k => Math.min(...a.map(p => p[k])) < Math.max(...b.map(p => p[k])) && Math.min(...b.map(p => p[k])) < Math.max(...a.map(p => p[k])));
  /** Take a new order of the visible layers. In front of all means in front of a person still to come, too. */
  const reorder = (key, seen) => { const i = seen.indexOf(key); o.order = i === seen.length - 1 ? [...order().filter(k => k !== key), key] : place(order(), key, seen[i - 1] ?? null); change({}, true); frameUi(); };
  const restack = by => { const key = keyOf(sel), own = shapeOf(key), now = layers(), next = stepLayer(now, key, by, k => meet(own, shapeOf(k))); if (next !== now) reorder(key, next); };
  let held = false; // while something is dragged the bar is out of the way
  const stage = el('div.ed-frame', {}, canvas, wire, lampDot, knob, itemBar);
  const inside = (q, x, y) => { let hit = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) hit = !hit; return hit; };
  const withPic = it => ({ ...it, img: pictures.get(it.pic) });
  const shape = () => (sel ? shapeOf(keyOf(sel)) : null);
  function frameUi() {
    const [W, H] = size(), q = moving || recording ? null : shape(), box = { x: canvas.offsetLeft, y: canvas.offsetTop, w: canvas.offsetWidth, h: canvas.offsetHeight }, wide = stage.clientWidth, tall = stage.clientHeight; // read before anything is written: afterwards it would be laid out twice
    Object.assign(wire.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' }); wire.setAttribute('viewBox', `0 0 ${W} ${H}`);
    outline.setAttribute('points', q ? q.map(p => p.join()).join(' ') : ''); outline.setAttribute('stroke-width', 2.2 * W / (box.w || 1));
    guides.forEach((g, k) => { const on = snap[k] && !!q, a = on ? (k ? [0, H / 2, W, H / 2] : [W / 2, 0, W / 2, H]) : [0, 0, 0, 0]; ['x1', 'y1', 'x2', 'y2'].forEach((n, i) => g.setAttribute(n, a[i])); g.setAttribute('stroke-width', on ? 1.6 * W / (box.w || 1) : 0); });
    const it = q && sel.item != null ? o.items[sel.item] : null;
    knob.hidden = !it; itemBar.hidden = !q; // whatever is chosen can go to the front and to the back
    if (!itemBar.hidden) {
      const k = box.w / W, low = Math.max(...q.map(p => p[1])) * k, own = it?.kind === 'gambar' && mine.some(st => st.id === it.pic), [edit, copy, flip, front, behind, bin] = itemBar.children;
      knob.style.left = clamp(box.x + q[2][0] * k, 14, wide - 14) + 'px'; knob.style.top = clamp(box.y + q[2][1] * k, 14, tall - 14) + 'px';
      itemBar.classList.toggle('held', held); itemBar.classList.toggle('top', box.y + low > tall - 74);
      edit.hidden = !own; flip.hidden = !it || it.kind === 'teks'; copy.hidden = bin.hidden = !it; const now = layers(), key = keyOf(sel); front.disabled = now.at(-1) === key; behind.disabled = now[0] === key;
    }
    lampDot.hidden = s?.tool !== 'cahaya' || recording;
    lampDot.style.left = box.x + box.w * (.5 + o.light.x * .46) + 'px'; lampDot.style.top = box.y + box.h * (.5 + o.light.y * .46) + 'px';
  }
  const toScene = e => { const r = canvas.getBoundingClientRect(), [W, H] = size(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
  /** `click` runs instead when the pointer stayed where it was. */
  const drag = (e, move, click) => { const at = toScene(e); let far = !click; const go = ev => { far ||= Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 3; if (!far) return; held = true; move(...toScene(ev).map((v, i) => v - at[i]), ev.altKey); }, end = () => { held = false; removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); snap = [false, false]; if (!far) click(); frameUi(); note(); }; addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end); };
  /** Choose a layer and show its tool; the list of layers stays where it is. */
  function choose(key) {
    const before = keyOf(sel);
    sel = selOf(key);
    const tool = s.tool === 'lapisan' ? s.tool : sel?.card != null ? 'kartu' : sel?.item != null ? toolOf(o.items[sel.item]) : s.tool;
    if (s.tool !== tool) s.show(tool); else if (before !== keyOf(sel)) s.refresh();
    frameUi();
  }
  canvas.addEventListener('pointerdown', e => {
    if (recording || e.button) return;
    if (moving) halt();
    // What is chosen can be dragged even where something lies on it; a click takes the uppermost.
    const [x, y] = toScene(e), hits = layers().reverse().filter(k => (k === PERSON ? onShape(personMap(), x, y) : inside(shapeOf(k), x, y))), chosen = keyOf(sel), under = hits.includes(chosen) && hits[0] !== chosen;
    const photo = media.src && s.tool === 'latar' && (hits[0] === PERSON || !hits.length); // here dragging moves the photo; a click still chooses
    if (!under && !photo) choose(hits[0]);
    if (sel && !sel.person && !photo) { const [list, i, what] = sel.card != null ? ['cards', sel.card, 'ground'] : ['items', sel.item, 'over'], from = o[list][i]; drag(e, (dx, dy, free) => {
      const [W, H] = size(), pull = (v, half, k) => { snap[k] = !free && Math.abs(v - half) < 14; return snap[k] ? half : v; };
      o[list] = o[list].with(i, { ...o[list][i], x: clamp(pull(from.x + dx, W / 2, 0), 0, W), y: clamp(pull(from.y + dy, H / 2, 1), 0, H) }); touch(what === 'over' ? 'over' : 'ground'); }, under ? () => choose(hits[0]) : null); }
    else if (photo) { const [W, H] = size(), room = photoRoom(media.src, o.photo, W, H), from = o.photo; drag(e, (dx, dy) => { const by = (d, r, half) => d / (o.photo.fit ? half : r || 1e9); o.photo = { ...o.photo, x: clamp(from.x + by(dx, room[0], W / 2), -1, 1), y: clamp(from.y + by(dy, room[1], H / 2), -1, 1) }; touch('ground', 'person'); }, () => choose(hits[0])); }
  });
  canvas.addEventListener('wheel', e => {
    if (recording) return;
    e.preventDefault();
    const k = Math.exp(-e.deltaY * .0011);
    if (sel?.card != null) set('cards', sel.card, { w: clamp(o.cards[sel.card].w * k, 160, 960) });
    else if (sel?.item != null) set('items', sel.item, { size: clamp(o.items[sel.item].size * k, 24, sizeMost(o.items[sel.item])) });
    else if (media.src) { o.photo = { ...o.photo, zoom: clamp(o.photo.zoom * k, 1, 4) }; touch('ground', 'person'); step(); }
    s.refreshSoon?.();
  }, { passive: false });
  canvas.addEventListener('keydown', e => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], list = sel?.card != null ? 'cards' : 'items', i = sel?.card ?? sel?.item;
    if (i == null) return;
    if (by) { e.preventDefault(); e.stopPropagation(); const k = e.shiftKey ? 40 : 10; set(list, i, { x: o[list][i].x + by[0] * k, y: o[list][i].y + by[1] * k }); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
  });
  knob.addEventListener('pointerdown', e => {
    if (e.button || sel?.item == null) return;
    e.preventDefault();
    const i = sel.item, from = o.items[i], start = toScene(e), polar = (x, y) => [Math.hypot(x - from.x, y - from.y), Math.atan2(y - from.y, x - from.x) * 180 / Math.PI], [r0, a0] = polar(...start);
    drag(e, (dx, dy, free) => {
      const [r, a] = polar(start[0] + dx, start[1] + dy), turned = ((from.roll + a - a0 + 540) % 360 + 360) % 360 - 180, near = Math.round(turned / 45) * 45;
      o.items = o.items.with(i, { ...o.items[i], size: clamp(from.size * r / Math.max(1, r0), 24, sizeMost(from)), roll: !free && Math.abs(turned - near) < 4 ? near : turned }); touch('over'); s.refreshSoon?.();
    });
  });
  knob.addEventListener('keydown', e => { const by = { ArrowLeft: [-5, 1], ArrowRight: [5, 1], ArrowUp: [0, 1.06], ArrowDown: [0, .94] }[e.key]; if (!by || sel?.item == null) return; e.preventDefault(); e.stopPropagation(); const it = o.items[sel.item]; set('items', sel.item, { roll: (it.roll + by[0] + 540) % 360 - 180, size: clamp(it.size * by[1], 24, sizeMost(it)) }); s.refreshSoon?.(); });
  lampDot.addEventListener('pointerdown', e => { const { x, y } = o.light, [W, H] = size(); e.preventDefault(); drag(e, (dx, dy) => { o.light = { ...o.light, x: clamp(x + dx / W / .46, -1, 1), y: clamp(y + dy / H / .46, -1, 1) }; touch(); }); });
  lampDot.addEventListener('keydown', e => { const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (by) { e.preventDefault(); o.light = { ...o.light, x: clamp(o.light.x + by[0] * .08, -1, 1), y: clamp(o.light.y + by[1] * .08, -1, 1) }; touch(); step(); } });

  // ---- Changes
  const set = (list, i, more) => { o[list] = o[list].with(i, { ...o[list][i], ...more }); touch(list === 'items' ? 'over' : 'ground'); step(); };
  const change = (more, again = false) => { Object.assign(o, more); touch('ground', 'over', 'person'); step(); if (again) s.refresh(); };
  const remove = () => {
    if (sel?.card != null) { if (o.cards.length < 2) { toast(say('Poster butuh minimal satu lagu.')); return; } o.cards = o.cards.toSpliced(sel.card, 1); } else if (sel?.item != null) o.items = o.items.toSpliced(sel.item, 1); else return;
    sel = null; change({}, true);
  };
  const percent = v => `${Math.round(v * 100)}%`, degrees = v => `${Math.round(v)}°`;
  const range = (label, obj, key, { min = 0, max = 1, step: st = .01, format = percent } = {}) => slider(label, { min, max, step: st, value: o[obj][key], format, onInput: v => { o[obj] = { ...o[obj], [key]: v }; touch('ground', 'person'); step(); } });

  // ---- Small pictures for the tools, drawn by a second, small renderer
  let small = null, waiting = [];
  const seen = new Map(); // place in a tool → what it showed last, { canvas, state }
  /** A small picture of the poster with `more` changed. They are drawn a few per frame, so that a tool opens at once;
   *  until its turn a place shows what it showed last. */
  const thumb = (place, more, W2 = 132) => {
    const out = newCanvas(1, 1), last = seen.get(place), now = { ...o, items: [], brand: false };
    if (last) copyOf(last.canvas, out);
    Object.assign(now, typeof more === 'function' ? more(now) : more);
    const { style, order: _, ...shown } = now, state = [JSON.stringify(shown), JSON.stringify(now.order), media.src, media.mask, arts.size, W2];
    if (last && media.kind !== 'video' && state.every((v, i) => v === last.state[i])) return out;
    if (!waiting.length) requestAnimationFrame(drawWaiting);
    waiting.push({ place, out, now, state, W2 });
    return out;
  };
  const copyOf = (from, to) => { to.width = from.width; to.height = from.height; to.getContext('2d').drawImage(from, 0, 0); };
  function drawWaiting() {
    const until = performance.now() + 5;
    do {
      const { place, out, now, state, W2 } = waiting.shift();
      if (!out.isConnected) continue; // the tool was closed or built again
      const keep = o;
      try {
        small ??= { gl: new PosterGL(newCanvas(1, 1)), n: 0 };
        o = now;
        const [W] = size(), cache = { ground: newCanvas(1, 1), person: newCanvas(1, 1), overs: [], faces: (small.faces ??= new Map()) }, mark = {}, sc = sceneAt(0, W2 / W, cache, mark);
        for (const l of [sc.ground, ...sc.layers]) if (l.canvas) l.version = ++small.n;
        small.gl.render(sc);
        copyOf(small.gl.canvas, out); seen.set(place, { canvas: out, state });
      } catch (e) { console.warn('thumb', e); }
      o = keep;
    } while (waiting.length && performance.now() < until);
    if (waiting.length) requestAnimationFrame(drawWaiting);
  }
  const styled = name => cur => { const [, layout, glass, ground, light, film] = STYLES[name], [W, H] = size(); return { layout, glass, ground, base: null, light, film, order: null, cards: arrange(layout, cur.cards.length, W, H, { seed: cur.seed, person: !!media.mask && cur.cutout, photo: !!media.src }).map((c, i) => ({ id: cur.cards[i].id, at: cur.cards[i].at, ...c })) }; };
  /** An arrangement as a drawing of its cards. */
  const plan = name => {
    const [W, H] = size(), k = 150 / Math.max(W, H), c = newCanvas(W * k, H * k), g = c.getContext('2d'); g.scale(k, k); g.lineJoin = 'round';
    for (const card of arrange(name, o.cards.length, W, H, { seed: o.seed, person: !!media.mask && o.cutout, photo: !!media.src }).sort((a, b) => a.elev - b.elev)) { g.beginPath(); corners(card).forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.lineWidth = 46; g.strokeStyle = 'rgba(20,22,28,.9)'; g.stroke(); g.lineWidth = 30; g.fillStyle = g.strokeStyle = '#cfd3db'; g.stroke(); g.fill(); }
    return c;
  };

  // ---- Own photo or video
  const fileInput = el('input', { type: 'file', hidden: true, on: { change: e => { useFile(e.target.files[0]); e.target.value = ''; } } });
  const stickerInput = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, on: { change: e => { const files = [...e.target.files]; e.target.value = ''; newStickers(files); } } });
  const ask = kind => { if (kind === 'image' && o.cutout) warm(); fileInput.accept = kind + '/*'; fileInput.click(); };
  async function useFile(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      if (file.type.startsWith('video/')) {
        const v = el('video', { src: url, muted: true, loop: true, playsInline: true });
        await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; });
        await v.play(); dropMedia(); media.kind = 'video'; media.src = v;
      } else { const img = await loadImage(url); await img.decode(); dropMedia(); media.kind = 'image'; media.src = img; media.spots = brightSpots(img); }
    } catch { toast(say('Berkas itu tidak bisa dibuka.')); return; }
    o.photo = { ...o.photo, x: 0, y: 0, zoom: 1, turn: 0, mirror: false };
    layCards(); touch('ground', 'over', 'person'); s.refresh(); // the photo is there at once, the person in it follows
    const { src } = media;
    await cutAndLay();
    if (media.src !== src) return; // another one was chosen meanwhile
    s.refresh();
    if (media.kind === 'video') run();
  }
  let aside = false; // the person lies behind the cards for one photo only, because cards were moved while they were cut out
  /** Cut the person out and lay the cards around them. Cards that were moved meanwhile stay where they are, and in sight. */
  async function cutAndLay() {
    const { src } = media, laid = JSON.stringify(o.cards);
    await cutOut();
    if (media.src !== src) return; // another photo was chosen meanwhile
    const moved = JSON.stringify(o.cards) !== laid;
    if (moved) o.order = place(order(), PERSON);
    else { if (aside) o.order = order().filter(k => k !== PERSON); layCards(); }
    aside = moved;
    change({});
  }
  const free = part => { for (const k of ['cut', 'core', 'small']) part?.[k]?.close(); }; // the memory is free at once
  const dropMask = () => { free(media.mask); media.mask = null; };
  const dropMedia = () => { media.src?.pause?.(); dropMask(); media.kind = media.src = buffers.map = null; media.spots = []; };
  /** Choose by hand what stands out of the photo. */
  async function pickPart() {
    const { src } = media, had = hasPerson(), part = await choosePart(src, had ? media.mask.cut : null);
    if (!part) return;
    if (media.src !== src) { free(part); return; }
    dropMask(); media.mask = part; o.cutout = true; buffers.map = null;
    if (!had) layCards();
    touch('ground', 'person'); change({}, true); s.note(say('Pilihanmu jadi satu lapisan. Atur maju mundurnya di Lapisan.'));
  }
  async function cutOut() {
    dropMask();
    if (!o.cutout || !media.src) return;
    const { src } = media;
    s.note(say('Memotong orang dari fotonya…'));
    try {
      if (media.kind === 'image') { const found = await standOut(src); if (media.src !== src || media.mask) { free(found); return; } media.mask = found; } else { lastMask = 0; await videoMask(); }
      s.note(!media.mask ? say('Tidak ada orang atau objek yang bisa dipotong di sana.') : media.mask.person === false ? say('Objeknya terpotong. Atur maju mundurnya di Lapisan.') : say('Orangnya terpotong. Atur maju mundurnya di Lapisan.'));
    } catch (e) { s.note(say('Pemotong latar tidak tersedia: ') + e.message); }
  }
  const toolOf = it => (it.kind === 'teks' ? 'teks' : 'stiker'), sizeMost = it => (it.kind === 'teks' ? 420 : 1024), stickers = () => o.items.filter(it => it.kind !== 'teks').length;
  let made = 0;
  /** In front of everything, or right in front of `on`. */
  const addItem = (more, on) => {
    const [W, H] = size(), it = { x: W / 2, y: H * .16, roll: 0, color: '#ffffff', ...more, id: ++made };
    if (it.kind !== 'teks' && stickers() >= MAX_STICKERS) { toast(say('Stiker sudah penuh. Hapus satu dulu.')); return; }
    o.items = [...o.items, it]; o.order = on ? place(order(), itemKey(it), on) : order(); sel = { item: o.items.length - 1 }; change({}); s.show(toolOf(it)); frameUi();
  };
  /** A sticker lands in the middle, the next one a little beside it. */
  const addSticker = more => { const [W, H] = size(), k = stickers() % 5; addItem({ size: 256, x: W / 2 + (k - (k ? 2.5 : 0)) * 46, y: H / 2 + (k ? (k % 2 ? -1 : 1) * 70 : 0), ...more }); };

  // ---- The user's own stickers
  let mine = [];
  const loadMine = () => myStickers().then(list => { mine = list; }, e => console.warn('stickers', e));
  const refreshMine = async () => { await loadMine(); if (s?.tool === 'stiker') s.refresh(); };
  const useMine = async st => { try { if (!pictures.has(st.id)) pictures.set(st.id, await loadImage(stickerPic(st))); } catch { toast(say('Stiker ini tidak terbaca.')); return; } addSticker({ kind: 'gambar', pic: st.id, size: 380 }); };
  async function newStickers(files) {
    for (const [i, file] of files.entries()) { const st = await editSticker({ file, place: files.length > 1 ? ` · ${i + 1}/${files.length}` : '' }); if (st) { await loadMine(); await useMine(st); } }
  }
  async function retouch(id) {
    const st = await editSticker({ sticker: mine.find(m => m.id === id) ?? { id, at: 0 } });
    if (!st) return;
    try { pictures.set(id, await loadImage(stickerPic(st))); } catch (e) { console.warn('sticker', e); }
    touch('over'); refreshMine();
  }
  const throwAway = st => askRemove(say('Hapus stiker ini?'), say('Stikernya hilang dari koleksi dan dari poster ini.'), async () => {
    try { await api.stickers.remove(st.id); } catch (e) { toast(e.message); return; }
    if (o.items.some(it => it.pic === st.id)) { sel = null; o.items = o.items.filter(it => it.pic !== st.id); change({}); }
    refreshMine();
  });

  /** Titles for a poster, with how each is written. */
  const headings = () => {
    const now = new Date(), n = o.cards.length;
    return [[`TOP ${n}`, 'judul'], [say('Sedang kuputar'), 'bersih'], [now.toLocaleDateString(locale, { month: 'long', year: 'numeric' }), 'serif'], [say('Favoritku'), 'tebal'], [say('Soundtrack minggu ini'), 'sorot'], [say('Dengar ini deh'), 'ketik']];
  };

  // ---- Tools
  const tools = {
    gaya: () => [
      el('button.pill.full', { on: { click: () => {
        const r = (a, b) => a + Math.random() * (b - a), base = STYLES[any(Object.keys(STYLES))];
        Object.assign(o, { style: null, seed: Math.random() * 100, layout: any(LAYOUT_NAMES)[0], glass: any(GLASS_NAMES)[0], ground: any(GROUND_NAMES)[0], base: null, light: { ...base[4], x: r(-.9, .9), y: r(-.9, .3), lamp: any(LAMP_NAMES)[0], pool: r(0, .7) }, film: { ...base[5], grade: any(GRADE_NAMES)[0] } });
        layCards(); sel = null; change({}, true);
      } } }, icon('shuffle', { size: 17 }), say('Acak desain')),
      tiles(Object.keys(STYLES).map(k => [k, STYLES[k][0], thumb('gaya ' + k, styled(k), 190)]), o.style, v => { wear(v); sel = null; change({}); }, { cls: 'three', label: say('Gaya siap') }),
    ],
    lagu: () => {
      const count = el('span.ed-count'), list = el('div.ed-lines', { attrs: { role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': say('Lagu') } });
      const row = el('div.ed-chosen', { attrs: { role: 'group', 'aria-label': say('Lagu di poster') } });
      let shown = [];
      const relay = () => { sel = null; layCards(); sync(); change({}); s.backdrop(songOf(o.cards[0].id).thumb); };
      const move = (i, to) => { if (to < 0 || to >= o.cards.length || to === i) return false; const c = o.cards[i]; o.cards = o.cards.toSpliced(i, 1).toSpliced(to, 0, c); relay(); return true; };
      const drop = i => { if (o.cards.length < 2) { toast(say('Poster butuh minimal satu lagu.')); return; } o.cards = o.cards.toSpliced(i, 1); relay(); };
      const chosen = (c, i) => {
        const t = songOf(c.id), b = el('button.ed-pickcard', { title: `${t.title} · ${t.artist}`, attrs: { 'aria-label': say`${i + 1}. ${t.title}. Panah kiri dan kanan memindahkan, Delete menghapus.` } }, cover(t.thumb), el('i', { textContent: i + 1 }));
        b.addEventListener('keydown', e => {
          const to = { ArrowLeft: i - 1, ArrowRight: i + 1 }[e.key];
          if (to != null) { e.preventDefault(); e.stopPropagation(); if (move(i, to)) row.children[to].focus(); }
          else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); drop(i); row.children[Math.min(i, o.cards.length - 1)]?.focus(); }
        });
        b.addEventListener('pointerdown', e => { // dragged to another place in the row
          if (e.button) return;
          b.setPointerCapture(e.pointerId);
          const x0 = e.clientX, wide = row.children[1] ? row.children[1].offsetLeft - row.children[0].offsetLeft : 1; let to = i;
          const go = ev => { const dx = ev.clientX - x0; if (!b.classList.contains('held') && Math.abs(dx) < 5) return; b.classList.add('held'); b.style.translate = `${dx}px`; to = clamp(Math.round(i + dx / wide), 0, o.cards.length - 1); [...row.children].forEach((n, k) => { if (n !== b) n.style.translate = k > i && k <= to ? `${-wide}px` : k < i && k >= to ? `${wide}px` : ''; }); };
          const end = () => { b.removeEventListener('pointermove', go); b.classList.remove('held'); for (const n of row.children) n.style.translate = ''; move(i, to); };
          b.addEventListener('pointermove', go); b.addEventListener('pointerup', end, { once: true }); b.addEventListener('pointercancel', end, { once: true });
        });
        return b;
      };
      const sync = () => {
        count.textContent = say`${o.cards.length} dari ${MAX_CARDS} lagu`;
        row.replaceChildren(...o.cards.map(chosen));
        [...list.children].forEach((b, i) => { if (!shown[i]) return; const n = o.cards.findIndex(c => c.id === shown[i].id); b.classList.toggle('on', n >= 0); b.setAttribute('aria-selected', String(n >= 0)); b.lastChild.textContent = n >= 0 ? n + 1 : ''; });
      };
      const songs = () => sources.find(x => x[0] === from)[2]();
      const draw = () => {
        const want = find.toLowerCase().split(/\s+/).filter(Boolean);
        shown = songs().filter(t => want.every(w => `${t.title} ${t.artist}`.toLowerCase().includes(w))).slice(0, 80);
        list.replaceChildren(...shown.map(t => el('button.ed-line.ed-song', { attrs: { role: 'option' }, on: { click: async () => {
          const i = o.cards.findIndex(c => c.id === t.id);
          if (i >= 0) { drop(i); return; }
          if (o.cards.length >= MAX_CARDS) { toast(say('Paling banyak delapan lagu.')); return; }
          await loadSongs([t.id]); o.cards = [...o.cards, { id: t.id, at: startAt(t.id, o.cards.length) }]; relay();
        } } }, cover(t.thumb), el('span', {}, el('b', { textContent: t.title }), el('small', { textContent: t.artist })), el('span.ed-dot'))));
        if (!shown.length) list.append(el('p.ed-hint.ed-none', { textContent: say('Tidak ada lagu yang cocok.') }));
        sync();
      };
      draw();
      return [
        group(say('Lagu di poster'), row, el('div.ed-row', {}, el('p.ed-hint', { textContent: say('Seret untuk mengurutkan. Yang pertama memberi warna.') }), count)),
        el('div.ed-row', {},
          el('select.input.ed-from', { attrs: { 'aria-label': say('Ambil lagu dari') }, on: { change: e => { from = e.target.value; draw(); } } }, ...sources.map(([v, n]) => el('option', { value: v, textContent: n, selected: v === from }))),
          el('button.pill', { title: say('Ganti semua kartu dengan lagu teratas dari daftar ini'), on: { click: async () => { const top = mixed(shown, Math.max(3, o.cards.length)); if (!top.length) return; await loadSongs(top.map(t => t.id)); o.cards = deal(top); relay(); } } }, icon('sparkles', { size: 15 }), say('Isi otomatis'))),
        el('input.input', { type: 'search', placeholder: say('Cari judul atau artis'), value: find, attrs: { 'aria-label': say('Cari judul atau artis') }, on: { input: e => { find = e.target.value; draw(); } } }),
        list];
    },
    kartu() {
      const c = o.cards[sel?.card], i = sel?.card;
      if (c) {
        const one = (label, key, min, max, format = degrees, st = 1) => slider(label, { min, max, step: st, value: c[key], format, onInput: v => set('cards', i, { [key]: v }) }), dur = songOf(c.id).duration || 200;
        return [
          el('div.ed-picked', {}, cover(songOf(c.id).thumb), el('span', {}, el('b', { textContent: songOf(c.id).title }), el('small', { textContent: songOf(c.id).artist })), el('button.pill', { textContent: say('Selesai'), on: { click: () => { sel = null; frameUi(); s.refresh(); } } })),
          one(say('Lebar'), 'w', 160, 960, v => Math.round(v)), one(say('Putar##miring'), 'roll', -45, 45), one(say('Hadap samping'), 'yaw', -60, 60), one(say('Hadap atas'), 'pitch', -60, 60), one(say('Melayang'), 'elev', 0, 240, v => Math.round(v)),
          slider(say('Detik lagu'), { min: 0, max: dur, step: 1, value: c.at, format: v => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`, onInput: v => set('cards', i, { at: v }) }),
          media.mask ? toggle(say('Di depan orang'), order().indexOf(cardKey(c)) > order().indexOf(PERSON), v => { const key = cardKey(c), rest = order().filter(k => k !== key), at = rest.indexOf(PERSON); change({ order: rest.toSpliced(v ? at + 1 : at, 0, key) }); }) : null,
          el('div.ed-buttons', {},
            el('button.pill', { textContent: say('Luruskan'), on: { click: () => { set('cards', i, { roll: 0, yaw: 0, pitch: 0 }); s.refresh(); } } }),
            el('button.pill', { textContent: say('Hapus'), on: { click: remove } })),
        ];
      }
      return [
        group(say('Susunan'), tiles(LAYOUT_NAMES.map(([v, n]) => [v, n, plan(v)]), o.layout, v => { o.layout = v; layCards(); change({}); }, { cls: 'three.plan', label: say('Susunan') }),
          el('button.pill.full', { on: { click: () => { o.seed = Math.random() * 100; layCards(); const [W, H] = size(); o.cards = o.cards.map(c => keepIn({ ...c, x: c.x + (Math.random() - .5) * W * .1, y: c.y + (Math.random() - .5) * H * .07, roll: c.roll + (Math.random() - .5) * 14, yaw: c.yaw + (Math.random() - .5) * 16 }, W, H, 26, 84)); change({}); } } }, icon('shuffle', { size: 16 }), say('Geser acak'))),
        group(say('Jenis kaca'), tiles(GLASS_NAMES.map(([v, n]) => [v, n, thumb('kaca ' + v, cur => ({ glass: v, ground: cur.ground === 'polos' ? 'kabut' : cur.ground, cards: [{ ...cur.cards[0], x: size()[0] / 2, y: size()[1] / 2, w: 760, roll: -5, yaw: 14, pitch: 0, elev: 90 }], order: [PERSON, cardKey(cur.cards[0])] }), 180)]), o.glass, v => change({ glass: v }), { cls: 'three', label: say('Jenis kaca') })),
        group(say('Tanda di atas kartu'), segmented(BADGES, o.badge, v => change({ badge: v }))),
        toggle(say('Label "Baru keluar"'), o.fresh, v => change({ fresh: v })),
        el('p.ed-hint', { textContent: say('Klik kartu di gambar untuk menggeser, memiringkan, atau menghapusnya. Roda tetikus mengubah ukurannya.') }),
      ];
    },
    latar: () => [
      group(say('Foto atau video sendiri'), el('div.ed-buttons', {},
        el('button.pill', { on: { click: () => ask('image') } }, icon('image', { size: 16 }), say('Pilih foto')), el('button.pill', { on: { click: () => ask('video') } }, icon('video', { size: 16 }), say('Pilih video')),
        media.src ? el('button.pill', { textContent: say('Lepas'), on: { click: () => { halt(); dropMedia(); layCards(); change({}, true); } } }) : null)),
      media.src ? [
        toggle(say('Potong orang dari latar'), o.cutout, v => { o.cutout = v; return cutAndLay(); }, say('Jadi satu lapisan sendiri, di depan atau di belakang kartu.')),
        media.kind === 'image' ? el('div.ed-buttons', {}, el('button.pill', { on: { click: pickPart } }, icon('edit', { size: 16 }), say('Pilih sendiri'))) : null,
        segmented([[false, say('Penuhi gambar')], [true, say('Tampil utuh')]], o.photo.fit, v => { o.photo = { ...o.photo, fit: v }; change({}); }),
        range(say('Perbesar'), 'photo', 'zoom', { min: 1, max: 4 }), range(say('Redupkan'), 'photo', 'dim'), range(say('Kabur'), 'photo', 'blur', { max: 40, step: 1, format: v => String(v) }),
        el('div.ed-buttons', {}, el('button.pill', { textContent: say('Cerminkan'), on: { click: () => { o.photo = { ...o.photo, mirror: !o.photo.mirror }; change({}); } } }), el('button.pill', { textContent: say('Putar 90°'), on: { click: () => { o.photo = { ...o.photo, turn: (o.photo.turn + 90) % 360 }; change({}); } } })),
        el('p.ed-hint', { textContent: say('Tarik gambar untuk menggeser fotonya.') }),
      ] : null,
      !media.src || o.photo.fit || o.ground === 'dua' ? group(say('Latar'), tiles(GROUND_NAMES.map(([v, n]) => [v, n, thumb('latar ' + v, { ground: v, cards: o.cards.slice(0, 1).map(c => ({ ...c, w: 1, x: -900 })), film: { ...o.film, glints: 0, flare: 0 }, light: { ...o.light, pool: 0 } }, 120)]), o.ground, v => change({ ground: v }, true), { cls: 'three.low', label: say('Latar') })) : toggle(say('Dua warna'), false, () => change({ ground: 'dua' }, true)),
      group(say('Warna latar'), swatches((pals.get(o.cards[0].id) ?? []).slice(0, 4).flatMap(p => [tone(p.h, Math.min(p.c, 50), 22), tone(p.h, Math.min(p.c, 55), 45)]), o.base, v => change({ base: v }), { auto: say('Sampul') })),
    ],
    cahaya: () => [
      el('p.ed-hint', { textContent: say('Tarik matahari di gambar untuk memindahkan cahayanya.') }),
      group(say('Warna cahaya'), swatches2(LAMP_NAMES.map(([v, n]) => [v, n, hex(lampColor(v, seedColor()))]), o.light.lamp, v => { o.light = { ...o.light, lamp: v }; change({}); })),
      group(say('Cahaya'), range(say('Terang##nada'), 'light', 'key'), range(say('Tepi menyala'), 'light', 'rim'), range(say('Pendar di dinding'), 'light', 'pool')),
      group(say('Bayangan'), range(say('Pekat'), 'light', 'depth'), range(say('Lembut'), 'light', 'spread'), segmented(CAST_NAMES, o.light.cast, v => { o.light = { ...o.light, cast: v }; change({}); })),
    ],
    film: () => [
      group(say('Nuansa warna'), tiles(GRADE_NAMES.map(([v, n]) => [v, n, thumb('nuansa ' + v, { film: { ...o.film, grade: v } }, 130)]), o.film.grade, v => { o.film = { ...o.film, grade: v }; change({}); }, { cls: 'three.low', label: say('Nuansa warna') })),
      group(say('Efek'), range(say('Pendar'), 'film', 'bloom'), range(say('Kilau'), 'film', 'glints'), range(say('Suar lensa'), 'film', 'flare'), range(say('Bintik film'), 'film', 'grain'), range(say('Tepi gelap'), 'film', 'vignette')),
    ],
    teks() {
      const i = sel?.item, it = o.items[i]?.kind === 'teks' ? o.items[i] : null;
      const add = [
        group(say('Judul siap pakai'), el('div.ed-buttons', {}, headings().map(([text, v]) => el('button.pill.small', { textContent: text, on: { click: async () => {
          const [, , font, weight] = TEXT_STYLES.find(x => x[0] === v), [W, H] = size(); await loadFont(font);
          const it = { kind: 'teks', style: v, font, weight, text, size: 150 }, q = itemCorners({ x: 0, y: 0, roll: 0, ...it }), wide = q[1][0] - q[0][0];
          addItem({ ...it, size: Math.min(190, 150 * W * .8 / wide), y: H * .1 });
        } } })))),
        group(say('Tambah tulisan'), el('div.ed-words', {}, TEXT_STYLES.map(([v, n, font, weight]) => { loadFont(font); return el('button.ed-word.w-' + v, { style: `font-family:'${font}';font-weight:${weight}`, on: { click: async () => { await loadFont(font); addItem({ kind: 'teks', style: v, font, weight, text: say('Tulisanmu'), size: 120 }); } } }, el('span', { textContent: n })); }))),
        toggle(say('Nama RythMe di bawah'), o.brand, v => change({ brand: v })),
      ];
      if (!it) return add;
      const area = el('textarea.input.ed-text', { value: it.text, rows: 2, maxLength: 160, attrs: { 'aria-label': say('Tulisan') }, on: { input: e => set('items', i, { text: e.target.value }), focus: e => { if (e.target.value === say('Tulisanmu')) e.target.select(); } } });
      return [
        area, segmentedWrap(TEXT_STYLES.map(([v, n]) => [v, n]), it.style, async v => { const [, , font, weight] = TEXT_STYLES.find(x => x[0] === v); await loadFont(font); set('items', i, { style: v, font, weight }); }),
        ...itemTools(i),
      ];
    },
    stiker() {
      const i = sel?.item, it = o.items[i] && o.items[i].kind !== 'teks' ? o.items[i] : null, n = stickers(), full = n >= MAX_STICKERS;
      return [
        el('div.ed-row', {}, el('span.ed-count', { textContent: say`${n} dari ${MAX_STICKERS}` }), el('button.pill', { disabled: full, on: { click: () => { warm(); stickerInput.click(); } } }, icon('plus', { size: 15 }), say('Tambah stiker'))),
        it ? itemTools(i) : n ? el('p.ed-hint', { textContent: say('Klik stiker di gambar untuk mengubahnya.') }) : null,
        group(say('Bawaan##stiker'), el('div.stk-grid', {}, STICKERS.map(([v, name]) => el('button.stk-tile' + (v === 'burung' ? '.pale' : ''), { disabled: full, on: { click: () => addSticker({ kind: v, color: stickerColor(v) }) } }, el('span.stk-pic', {}, stickerThumb(v, accent())), el('span.ed-name', { textContent: name }))))),
        group(say('Stiker kamu'), mine.length ? el('div.stk-grid', {}, mine.map((st, k) => el('div.stk-tile', {}, el('button.stk-pic', { disabled: full, attrs: { 'aria-label': say`Pakai stiker ${k + 1}` }, on: { click: () => useMine(st) } }, el('img', { src: stickerPic(st), alt: '', loading: 'lazy' })),
          el('span.stk-acts', {}, iconBtn('edit', say('Rapikan stiker'), () => retouch(st.id), { size: 15 }), iconBtn('trash', say('Hapus stiker'), () => throwAway(st), { size: 15 }))))) : el('p.ed-hint', { textContent: say('Belum ada stiker. Tambahkan dari fotomu; latarnya dihapus otomatis.') })),
      ];
    },
    lapisan() {
      const list = el('div.lay-list', { attrs: { role: 'group', 'aria-label': say('Lapisan') } }), seen = layers().reverse(); // the uppermost first
      const about = key => {
        const x = selOf(key), it = o.items[x?.item];
        if (x?.card != null) { const t = songOf(o.cards[x.card].id); return [cover(t.thumb), t.title, say('Kartu')]; }
        if (!it) { const { canvas: small, box: [bx, by, bw, bh] } = personMap(), k = 80 / Math.max(bw, bh), pic = newCanvas(80, 80); pic.getContext('2d').drawImage(small, bx, by, bw, bh, 40 - bw * k / 2, 40 - bh * k / 2, bw * k, bh * k); return [pic, media.mask.person === false ? say('Objek di foto') : say('Orang di foto'), say('Latar##poster')]; }
        if (it.kind === 'teks') return [el('b', { textContent: 'Aa' }), it.text.trim() || say('Tulisan'), say('Teks')];
        return [it.kind === 'gambar' ? el('img', { src: pictures.get(it.pic)?.src ?? '', alt: '' }) : stickerThumb(it.kind, accent(), 84), it.kind === 'gambar' ? say('Stiker kamu') : STICKERS.find(x => x[0] === it.kind)[1], say('Stiker')];
      };
      const move = (i, to) => { if (to < 0 || to >= seen.length || to === i) return; const key = seen[i]; reorder(key, seen.toSpliced(i, 1).toSpliced(to, 0, key).reverse()); return key; };
      const focus = key => stage.closest('.ed').querySelector(`.lay-row[data-key="${CSS.escape(key)}"]`)?.focus();
      list.append(...seen.map((key, i) => {
        const [pic, name, kind] = about(key), on = key === keyOf(sel);
        const row = el('button.lay-row' + (on ? '.on' : ''), { attrs: { 'data-key': key, 'aria-pressed': String(on), 'aria-label': say`${name}, ${kind}, lapisan ${i + 1} dari ${seen.length}. Panah atas dan bawah memindahkan.` } },
          el('span.lay-pic', {}, pic), el('span', {}, el('b', { textContent: name }), el('small', { textContent: kind })), icon('grip', { size: 18 }));
        row.addEventListener('keydown', e => { const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!by) return; e.preventDefault(); e.stopPropagation(); const moved = move(i, i + by); if (moved) focus(moved); });
        row.addEventListener('pointerdown', e => {
          if (e.button) return;
          row.setPointerCapture(e.pointerId);
          const scroller = row.closest('.ed-panel'), y0 = e.clientY + scroller.scrollTop, high = list.children[1] ? list.children[1].offsetTop - list.children[0].offsetTop : 1; let to = i, held = false;
          const go = ev => { const dy = ev.clientY + scroller.scrollTop - y0; if (!held && Math.abs(dy) < 5) return; held = true; row.classList.add('held'); row.style.translate = `0 ${dy}px`; to = clamp(Math.round(i + dy / high), 0, seen.length - 1); [...list.children].forEach((n, k) => { if (n !== row) n.style.translate = k > i && k <= to ? `0 ${-high}px` : k < i && k >= to ? `0 ${high}px` : ''; }); };
          const end = ev => { row.removeEventListener('pointermove', go); row.removeEventListener('pointerup', end); row.removeEventListener('pointercancel', end); row.classList.remove('held'); for (const n of list.children) n.style.translate = ''; if (held && ev.type === 'pointerup') { row.dataset.moved = '1'; move(i, to); } };
          row.addEventListener('pointermove', go); row.addEventListener('pointerup', end); row.addEventListener('pointercancel', end);
        });
        row.addEventListener('click', () => { if (row.dataset.moved) { delete row.dataset.moved; return; } choose(key); focus(key); });
        return row;
      }));
      return [el('p.ed-hint', { textContent: say('Seret untuk mengatur urutan. Yang paling atas di daftar tampil paling depan di gambar.') }), list];
    },
    ukuran: () => [
      tiles(SHAPE_NAMES.map(([v, n]) => [v, n, shapePic(...SHAPES[v])]), o.shape, v => { const [w0, h0] = size(); o.shape = v; layCards(); sel = null; const [W, H] = size(); o.items = o.items.map(it => ({ ...it, x: it.x / w0 * W, y: it.y / h0 * H })); change({}); }, { cls: 'three', label: say('Bentuk') }),
      group(say('Ketajaman gambar'), segmented([[1, say('Tajam')], [4 / 3, 'HD'], [2, '4K']], video.size, v => { video.size = v; })),
      group(say('Video'), segmented([[8, say('8 dtk')], [10, say('10 dtk')], [15, say('15 dtk')], [30, say('30 dtk')]], video.seconds, v => { video.seconds = v; }), slider(say('Volume'), { min: 0, max: 1, step: .01, value: video.volume, format: percent, onInput: v => { video.volume = v; } })),
      el('button.pill.full', { on: { click: () => film3(false) } }, icon('sparkles', { size: 16 }), say('Simpan foto bergerak (3 detik)')),
      el('button.pill.full', { on: { click: () => film3(false, true) } }, icon('phone', { size: 16 }), say('Kirim foto bergerak ke HP')),
      el('p.ed-hint', { textContent: say('Tersimpan sebagai foto (JPG) dan video (MOV). Android cukup fotonya; iPhone butuh keduanya sekaligus.') }),
    ],
  };
  /** What a chosen text and a chosen sticker have in common. */
  const itemTools = i => { const it = o.items[i]; return [
    slider(say('Ukuran'), { min: 24, max: sizeMost(it), step: 1, value: it.size, format: v => Math.round(v), onInput: v => { set('items', i, { size: v }); frameUi(); } }),
    slider(say('Putar##miring'), { min: -180, max: 180, step: 1, value: it.roll, format: degrees, onInput: v => { set('items', i, { roll: v }); frameUi(); } }),
    it.kind !== 'gambar' ? group(say('Warna'), swatches([[255, 255, 255], [17, 17, 20], ...(pals.get(o.cards[0].id) ?? []).slice(0, 4).map(p => tone(p.h, Math.min(p.c, 55), 82))], it.color, v => set('items', i, { color: v }))) : null,
    el('div.ed-buttons', {}, el('button.pill', { textContent: say('Ke tengah'), on: { click: () => set('items', i, { x: size()[0] / 2 }) } }), el('button.pill', { textContent: say('Selesai'), on: { click: () => { sel = null; frameUi(); s.refresh(); } } })),
  ]; };
  const swatches2 = (list, value, onPick) => { const box = el('div.ed-lamps', { attrs: { role: 'radiogroup' } }); box.append(...list.map(([v, n, c]) => el('button.ed-lampc' + (c ? '' : '.bare') + (v === value ? '.on' : ''), { attrs: { role: 'radio', 'aria-checked': String(v === value) }, on: { click: e => { for (const b of box.children) { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); } onPick(v); } } }, c ? el('i', { style: `background:${c}` }) : null, el('span', { textContent: n })))); return box; };
  const segmentedWrap = (list, value, onPick) => swatches2(list.map(([v, n]) => [v, n]), value, onPick);

  // ---- Saving
  const bigScale = () => Math.min(video.size, 4096 / Math.max(...size()));
  async function still(then) { halt(); sel = null; note(); recording = stale = true; try { paint(bigScale()); await then(canvas); clean = JSON.stringify(o); } catch (e) { toast(say('Gambar gagal dibuat: ') + e.message); } recording = false; touch('ground', 'over', 'person'); s.refresh(); }
  /** With sound a video, without a moving photo: to a file, or `toPhone`. */
  async function film3(withSound, toPhone = false) {
    if (recording) return;
    halt(); sel = null; note(); recording = true; stage.closest('.ed').classList.add('recording'); s.refresh();
    const scale = Math.min(1, 1920 / Math.max(...size())) * (video.size > 1 && withSound ? 4 / 3 : 1), seconds = withSound ? video.seconds : 3;
    // The moving photo starts from its still, which is as sharp as a saved picture.
    let still = null, live = null, ok = false, stopMask = false;
    clockT = 0;
    if (!withSound) { paint(bigScale()); const { width, height } = canvas; still = { width, height, blob: await new Promise(r => canvas.toBlob(r, 'image/jpeg', .95)) }; }
    paint(scale);
    if (media.kind === 'video') (async () => { while (!stopMask && canvas.isConnected) { await videoMask(); await new Promise(r => setTimeout(r, 30)); } })();
    try {
      ok = await recordVideo({
        canvas, seconds, volume: video.volume, sound: withSound, bitrate: scale > 1 ? 18_000_000 : 12_000_000, name: withSound ? 'poster-rythme' : say('poster-rythme-bergerak'),
        message: withSound ? say('Video poster disimpan.') : say('Foto bergerak disimpan.'), onProgress: s.busy,
        prepare: !withSound ? undefined : async () => {
          // Sound: the song playing now if it is on the poster, otherwise the first one from the middle.
          const now = player.current(), main = o.cards.some(c => c.id === now?.id) ? now : songOf(o.cards[0].id);
          if (now?.id !== main.id) { playList([main], 0, 'Poster'); await new Promise(r => setTimeout(r, 2500)); seek(Math.min(45, (main.duration || 90) / 3)); }
          play(); await new Promise(r => setTimeout(r, 600));
        },
        draw: t => { clockT = t; paint(scale); },
        ...(withSound ? {} : { save: async ({ bytes, ext }) => {
          if (ext !== 'mp4' || !still.blob) throw new Error(say('PC ini tidak bisa merekam MP4.'));
          live = await livePhoto(still.blob, bytes, still);
          return toPhone ? null : saveLive(live, say('poster-rythme-bergerak'));
        } }),
      });
      if (toPhone && live) { const sent = JSON.stringify(o); await sendLive(live, say('poster-rythme-bergerak'), () => { clean = sent; }).catch(e => toast(e.message)); }
    } catch (e) { s.busy(null); toast(say('Video gagal dibuat: ') + e.message); }
    stopMask = true; recording = false; clockT = 0; if (ok) clean = JSON.stringify(o);
    stage.closest('.ed')?.classList.remove('recording');
    touch('ground', 'over', 'person');
  }

  // ---- Window
  const hint = el('span.ed-note', { attrs: { role: 'status' } });
  let s = null;
  await Promise.all([loadMine(), loadSongs(o.cards.map(c => c.id)), document.fonts.load("650 40px 'Plus Jakarta Sans'")]);
  s = studio(say('Poster lagu'), {
    stage, art: songOf(o.cards[0].id).thumb, steps, bar: [modeBar, hint, fileInput, stickerInput],
    tools: [['gaya', 'sparkles', say('Gaya'), tools.gaya], ['lagu', 'music', say('Lagu'), tools.lagu], ['kartu', 'cards', say('Kartu'), tools.kartu], ['latar', 'image', say('Latar##poster'), tools.latar],
      ['cahaya', 'sun', say('Cahaya'), tools.cahaya], ['film', 'palette', 'Film', tools.film], ['teks', 'text', say('Teks'), tools.teks], ['stiker', 'sticker', say('Stiker'), tools.stiker], ['lapisan', 'layers', say('Lapisan'), tools.lapisan], ['ukuran', 'resize', say('Hasil'), tools.ukuran]],
    actions: [
      iconBtn('copy', say('Salin gambar'), () => still(copyPng), { cls: 'round' }),
      el('button.pill', { on: { click: () => still(c => savePng(c, 'poster-rythme')) } }, icon('image', { size: 17 }), say('Simpan gambar')),
      el('button.pill.primary', { on: { click: () => film3(true) } }, icon('video', { size: 17 }), say('Simpan video')),
    ],
    onShow: () => frameUi(),
    mayClose: leave => {
      note();
      if (recording || JSON.stringify(o) === clean) return true;
      const q = sheet(say('Tutup poster ini?'), el('div.stack', {}, el('p.ed-hint', { textContent: say('Perubahannya belum disimpan sebagai gambar atau video.') }), el('div.ed-buttons.end', {}, el('button.pill', { textContent: say('Tetap di sini'), on: { click: () => q.close() } }), el('button.pill.primary', { textContent: say('Tutup'), on: { click: () => { q.close(); leave(); } } }))));
      return false;
    },
    onClose: () => { moving = false; dropMedia(); watch.disconnect(); setTimeout(() => { gl.dispose(); small?.gl.dispose(); }, 400); },
  });
  s.note = text => { hint.textContent = text; };
  s.refreshSoon = () => { clearTimeout(s.soon); s.soon = setTimeout(s.refresh, 180); };
  const watch = new ResizeObserver(() => frameUi()); watch.observe(stage);
  touch('ground');
}
