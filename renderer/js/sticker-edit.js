// "Rapikan stiker": a photo becomes a sticker. It is cut out by itself first; what that got wrong is put right by
// circling, tapping or brushing. The same tools choose by hand what stands out of a poster's photo. The arithmetic is in cutout.mjs.
import { el, iconBtn, segmented, slider, toggle, toast, sheet, clamp, loadImage } from './ui.js';
import { newCanvas } from './studio.js';
import { personMask, colourMask, inLoop, warm, workPhoto, dressed, pixels, toCanvas } from './person.js';
import * as Cut from './cutout.mjs';
import { say } from './i18n.js';

const api = window.api;
const LARGEST = 1600;  // px of the longer side
const FADED = .25;     // how much of the removed parts stays visible while editing
const MEMORY = 96e6;   // bytes of undo
const NS = 'http://www.w3.org/2000/svg';
const urlOf = (s, part) => `/stickers/${s.id}/${part}?v=${s.at}`;

/** The saved stickers, newest first. */
export const myStickers = () => api.stickers.list();
export const stickerPic = s => urlOf(s, 'cut.png');

const bytesOf = async (canvas, type, quality) => new Uint8Array(await (await new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('canvas'))), type, quality))).arrayBuffer());

/** Make a sticker from `file`, or touch up a saved `sticker`. Resolves to the saved one, or null. */
export async function editSticker({ file, sticker, place = '' }) {
  let photo, mask = null;
  const url = file && URL.createObjectURL(file);
  try {
    const img = await loadImage(url ?? urlOf(sticker, 'photo.webp'));
    photo = pixels(img, Math.min(1, LARGEST / Math.max(img.width, img.height)));
    if (sticker) { const m = pixels(await loadImage(urlOf(sticker, 'mask.png'))); if (m.w === photo.w && m.h === photo.h) mask = Uint8Array.from({ length: m.w * m.h }, (_, i) => m.data[i * 4]); }
  } catch (e) { console.warn('sticker', e); toast(say('Stiker ini tidak terbaca.')); return null; } finally { if (url) URL.revokeObjectURL(url); }
  const save = async (now, area) => {
    const { w, h } = photo, cutOut = toCanvas({ w, h, data: Cut.finish(photo, now) }), [x, y, cw, ch] = area, small = newCanvas(cw, ch);
    small.getContext('2d').drawImage(cutOut, -x, -y);
    const grey = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < now.length; i++) { grey[i * 4] = grey[i * 4 + 1] = grey[i * 4 + 2] = now[i]; grey[i * 4 + 3] = 255; }
    return api.stickers.save(sticker?.id ?? null, { cut: await bytesOf(small, 'image/png'), photo: await bytesOf(toCanvas(photo), 'image/webp', .94), mask: await bytesOf(toCanvas({ w, h, data: grey }), 'image/png') });
  };
  return new Promise(done => open(photo, mask, { title: say('Rapikan stiker') + place, saveName: say('Simpan stiker'), lost: say('Buang perubahan stiker?'), about: say('Foto stiker. Bagian yang pudar akan dibuang.'), save }, done));
}

/** Choose by hand what of a poster's photo `img` becomes a layer of its own, starting from the cut-out there is (`cut`, may be null).
 *  Resolves to the same as standOut in person.js, or null when nothing was changed. */
export async function choosePart(img, cut) {
  const photo = workPhoto(img), { w, h } = photo;
  warm();
  return new Promise(done => open(photo, cut ? Cut.alphaOf(pixels(cut)) : new Uint8Array(w * h), { title: say('Pilih sendiri'), saveName: say('Pakai pilihan ini'), lost: say('Buang perubahan pilihan?'), about: say('Foto poster. Bagian yang pudar tidak ikut terpotong.'), byHand: true, save: now => dressed(img, photo, now) }, done));
}

/** The editor. `byHand`: one says whether to add or to take away, and starts from what is chosen already. */
function open(photo, ready, { title, saveName, lost, about, save: store, byHand = false }, done) {
  const { w, h } = photo, whole = Cut.alphaOf(photo);
  let add = true, shapely = true; // by hand: add or take away; a loop takes the shape of what is in it
  const way = () => (byHand ? add : undefined);
  let mask = ready ?? whole.slice(), tool = 'lingkari', brush = 40, preview = false, busy = false, dirty = false, saved = null, gone = false;
  let past = [], future = [];
  const most = clamp(Math.floor(MEMORY / (w * h)), 4, 60);

  // ---- The picture
  const canvas = el('canvas.stk-canvas', { width: w, height: h, tabIndex: 0, attrs: { role: 'img', 'aria-label': about } });
  const g = canvas.getContext('2d'), wire = document.createElementNS(NS, 'svg'), loopLine = document.createElementNS(NS, 'polyline'), ring = el('i.stk-ring', { hidden: true });
  wire.setAttribute('class', 'stk-wire'); wire.setAttribute('viewBox', `0 0 ${w} ${h}`); wire.append(loopLine);
  const paper = el('div.stk-paper', {}, canvas, wire), working = el('div.stk-busy', { hidden: true, attrs: { role: 'status' } }, el('i'), el('span', { textContent: say('Memotong…') }));
  const stage = el('div.stk-stage', {}, paper, ring, working);
  let zoom = 1, pan = [0, 0];
  function lay() {
    const box = stage.getBoundingClientRect(), k = Math.min((box.width - 36) / w, (box.height - 36) / h);
    if (!(k > 0)) return;
    const room = [Math.max(0, (w * k * zoom - box.width) / 2 + 30), Math.max(0, (h * k * zoom - box.height) / 2 + 30)];
    pan = pan.map((v, i) => clamp(v, -room[i], room[i]));
    Object.assign(paper.style, { width: w * k + 'px', height: h * k + 'px', transform: `translate(${pan[0]}px, ${pan[1]}px) scale(${zoom})` });
    loopLine.setAttribute('stroke-width', 2.4 / (k * zoom));
  }
  function paint([x0, y0, x1, y1] = [0, 0, w, h]) {
    if (x1 <= x0 || y1 <= y0) return;
    const img = g.createImageData(x1 - x0, y1 - y0), from = preview ? Cut.finish(photo, mask) : photo.data;
    for (let y = y0, j = 0; y < y1; y++) for (let x = x0; x < x1; x++, j += 4) {
      const i = y * w + x;
      img.data[j] = from[i * 4]; img.data[j + 1] = from[i * 4 + 1]; img.data[j + 2] = from[i * 4 + 2];
      img.data[j + 3] = preview ? mask[i] : Math.max(mask[i], whole[i] * FADED);
    }
    g.putImageData(img, x0, y0);
  }
  const keep = before => { past.push(before); if (past.length > most) past.shift(); future = []; dirty = true; marks(); };
  const travel = (from, to) => { if (busy || !from.length) return; to.push(mask); mask = from.pop(); dirty = true; marks(); paint(); };
  const undo = () => travel(past, future), redo = () => travel(future, past);
  const apply = next => { if (next === mask) return; keep(mask); mask = next; paint(); };

  // ---- Cutting by itself
  async function cut(first) {
    busy = true; working.hidden = false; marks();
    await new Promise(r => setTimeout(r, 60)); // lets the note appear
    let next = null;
    try {
      if (first && Cut.alreadyCut(photo)) { next = whole.slice(); toast(say('Gambar ini sudah tanpa latar.')); }
      else {
        if (!Cut.plainGround(photo)) {
          next = await personMask(photo).catch(e => { console.warn('person', e); return null; });
          if (!next) { toast(say('Tidak ada orang. Latar dihapus berdasarkan warna.')); }
        }
        next ??= await colourMask(photo);
      }
    } catch (e) { console.warn('cut', e); toast(say('Latar tidak bisa dihapus. Coba lingkari bagian yang mau disimpan.')); }
    busy = false; working.hidden = true;
    if (gone) return;
    if (next && first) { mask = next; paint(); } else if (next) apply(next);
    marks();
  }

  /** What a finished loop does. By hand it is put to the rest, or taken away. */
  async function circled(loop) {
    if (!byHand) { apply(Cut.lasso(photo, mask, loop)); return; }
    const adding = add; // the switch can be turned while the shape is looked for
    let area = Cut.within(photo, loop);
    if (!Cut.bounds(area, w, h)) return;
    if (adding && shapely) {
      busy = true; working.hidden = false; marks();
      const found = await inLoop(photo, area).catch(e => { console.warn('loop', e); return null; });
      busy = false; working.hidden = true;
      if (gone) return;
      if (found) area = found; else toast(say('Tidak ada bentuk yang jelas di dalamnya. Seluruh lingkaran dipilih.'));
    }
    apply(Cut.join(photo, mask, area, adding)); marks();
  }

  // ---- Circling, tapping, brushing
  const at = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * w, (e.clientY - r.top) / r.height * h]; };
  const perPixel = () => canvas.getBoundingClientRect().width / w;
  const radius = () => brush / 2 / perPixel(); // the brush keeps its size on the screen: zoom in for fine work
  const follow = (move, end) => { const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); end?.(); }; addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop); };
  function showRing(e) {
    const box = stage.getBoundingClientRect(); ring.hidden = tool !== 'kuas' || preview || busy;
    Object.assign(ring.style, { width: brush + 'px', height: brush + 'px', left: e.clientX - box.left - brush / 2 + 'px', top: e.clientY - box.top - brush / 2 + 'px' });
  }
  stage.addEventListener('pointermove', showRing);
  stage.addEventListener('pointerleave', () => { ring.hidden = true; });
  stage.addEventListener('contextmenu', e => e.preventDefault());
  stage.addEventListener('pointerdown', e => {
    if (e.button === 2 || e.button === 1) { const from = [e.clientX - pan[0], e.clientY - pan[1]]; e.preventDefault(); follow(ev => { pan = [ev.clientX - from[0], ev.clientY - from[1]]; lay(); }); return; }
    if (e.button || busy) return;
    if (preview) { preview = false; draw(); paint(); }
    const [x, y] = at(e);
    if (tool === 'ketuk') { if (x >= 0 && y >= 0 && x < w && y < h) apply(Cut.tap(photo, mask, Math.floor(x), Math.floor(y), way())); return; }
    if (tool === 'lingkari') {
      const loop = [[x, y]], show = () => loopLine.setAttribute('points', loop.map(p => p.map(v => v.toFixed(1)).join()).join(' '));
      follow(ev => { const p = at(ev), q = loop.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) * perPixel() > 3) { loop.push(p); show(); } },
        () => { loopLine.removeAttribute('points'); const xs = loop.map(p => p[0]), ys = loop.map(p => p[1]); if (loop.length > 5 && (Math.max(...xs) - Math.min(...xs)) * perPixel() > 12 && (Math.max(...ys) - Math.min(...ys)) * perPixel() > 12) circled(loop); });
      return;
    }
    const before = mask.slice(), line = Cut.stroke(photo, mask, x, y, way());
    let last = [x, y];
    const go = (px, py) => {
      const r = radius(), far = Math.hypot(px - last[0], py - last[1]), n = Math.max(1, Math.ceil(far / Math.max(1, r / 3)));
      let area = [w, h, 0, 0];
      for (let i = 1; i <= n; i++) { const d = line.dab(last[0] + (px - last[0]) * i / n, last[1] + (py - last[1]) * i / n, r); area = [Math.min(area[0], d[0]), Math.min(area[1], d[1]), Math.max(area[2], d[2]), Math.max(area[3], d[3])]; }
      last = [px, py]; paint(area);
    };
    go(x, y);
    follow(ev => { for (const p of ev.getCoalescedEvents?.() ?? [ev]) go(...at(p)); }, () => { if (before.some((v, i) => v !== mask[i])) keep(before); });
  });
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    const box = stage.getBoundingClientRect(), p = [e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2], k = clamp(zoom * Math.exp(-e.deltaY * .0015), 1, 8) / zoom;
    pan = pan.map((v, i) => p[i] - (p[i] - v) * k); zoom *= k; if (zoom === 1) pan = [0, 0];
    lay(); showRing(e);
  }, { passive: false });

  // ---- The tools
  const undoBtn = iconBtn('undo', `${say('Urungkan')} (Ctrl+Z)`, undo, { cls: 'round' }), redoBtn = iconBtn('redo', `${say('Ulangi##langkah')} (Ctrl+Y)`, redo, { cls: 'round' });
  const again = el('button.pill', { textContent: byHand ? say('Potong otomatis') : say('Potong lagi'), on: { click: () => cut(false) } });
  const reset = el('button.pill', { textContent: byHand ? say('Kosongkan') : say('Mulai dari foto asli'), on: { click: () => { if (byHand) { add = true; draw(); } apply(byHand ? new Uint8Array(w * h) : whole.slice()); } } });
  const saveBtn = el('button.pill.primary', { textContent: saveName, on: { click: save } });
  const marks = () => { undoBtn.disabled = busy || !past.length; redoBtn.disabled = busy || !future.length; for (const b of [again, reset, saveBtn]) b.disabled = busy; };
  const TIPS = { lingkari: say('Lingkari yang mau disimpan.'), ketuk: say('Ketuk bagian untuk membuang atau mengembalikannya.'), kuas: say('Sapu untuk membuang. Mulai di bagian pudar untuk mengembalikan.') };
  const BY_HAND = { lingkari: [say('Lingkari yang mau dibuang.'), say('Lingkari orang atau benda yang mau dipilih.')], ketuk: [say('Ketuk warna yang mau dibuang.'), say('Ketuk warna yang mau dipilih.')], kuas: [say('Sapu yang mau dibuang.'), say('Sapu yang mau dipilih.')] };
  const ways = segmented([['lingkari', say('Lingkari')], ['ketuk', say('Ketuk')], ['kuas', say('Kuas')]], tool, v => { tool = v; if (preview) { preview = false; paint(); } draw(); });
  const rest = el('div.stk-tools'), box = el('div.stk-tools', {}, ways, rest);
  function draw() {
    stage.dataset.tool = preview ? 'lihat' : tool;
    rest.replaceChildren(...[
      byHand ? segmented([[true, say('Tambah##pilihan')], [false, say('Buang##pilihan')]], add, v => { add = v; draw(); }) : null,
      el('p.ed-hint', { textContent: byHand ? BY_HAND[tool][+add] : TIPS[tool] }),
      byHand && add && tool === 'lingkari' ? toggle(say('Ikuti bentuknya'), shapely, v => { shapely = v; }, say('Tepinya dirapikan sendiri. Matikan untuk mengambil persis di dalam garis.')) : null,
      tool === 'kuas' ? slider(say('Ukuran kuas'), { min: 8, max: 160, step: 1, value: brush, format: v => Math.round(v), onInput: v => { brush = v; } }) : null,
      toggle(say('Lihat hasil'), preview, v => { preview = v; stage.dataset.tool = v ? 'lihat' : tool; ring.hidden = true; paint(); }),
      el('div.ed-buttons', {}, again, reset),
      el('p.ed-hint', { textContent: say('Gulir untuk memperbesar, tahan klik kanan untuk menggeser.') }),
    ].filter(Boolean));
  }

  async function save() {
    const area = Cut.bounds(mask, w, h);
    if (!area) { toast(byHand ? say('Belum ada yang dipilih.') : say('Semua bagian terhapus. Kembalikan sebagian dulu.')); return; }
    busy = true; marks();
    try {
      saved = await store(mask, area);
      s.close(true);
    } catch (e) { console.warn('sticker', e); toast(say('Tidak tersimpan. Coba lagi.')); busy = false; marks(); }
  }

  const s = sheet(title, el('div.stk', {}, stage, el('div.stk-side', {}, box, el('footer.stk-foot', {}, undoBtn, redoBtn, saveBtn))), {
    cls: 'stk-sheet',
    mayClose: leave => {
      if (saved || !dirty) return true;
      const q = sheet(lost, el('div.ed-buttons.end', {}, el('button.pill', { textContent: say('Tetap di sini'), on: { click: () => q.close() } }), el('button.pill.primary', { textContent: say('Buang'), on: { click: () => { q.close(); leave(); } } })));
      return false;
    },
    onClose: () => { gone = true; watch.disconnect(); done(saved); },
  });
  s.panel.addEventListener('keydown', e => {
    const key = e.key.toLowerCase();
    if (!e.ctrlKey || e.altKey || !'zy'.includes(key)) return;
    e.preventDefault(); e.stopPropagation(); if (key === 'y' || e.shiftKey) redo(); else undo();
  });
  const watch = new ResizeObserver(lay); watch.observe(stage);
  draw(); marks(); paint(); lay();
  if (!ready) cut(true);
}
