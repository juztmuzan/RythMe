// The sliding indicator of a tab group. At rest a quiet capsule under the label (.tab-lens). Touched, it lifts off as a clear drop of
// glass (.tab-drop, there only meanwhile) that bends what lies under it, glides or is dragged to another tab and settles there. Springs
// move it (spring.js), so it can turn round on the way and never jumps.
//
// Two ways to drive it:
//   attach(container, axis)    — watches the container for .on changes (used for
//                                persistent groups whose state other code flips:
//                                the sidebar nav and now-playing tabs).
//   slideLens(container, axis) — observer-free; the component repositions the lens
//                                itself via the returned controller's to(btn). Used
//                                by segmented controls and filter-chip rows, which are
//                                rebuilt on navigation, so no MutationObserver lingers.
import { dropGlass, inkGlass } from './liquid.js';
import { flows, moves } from './motion.js';
import { Spring, wake } from './spring.js';

const WIDER = 14, TALLER = 18; // px the drop is larger than the capsule
const SEEN = 220;                // ms a short tap keeps the drop up
const GRAB = 4;                  // px the pointer has to move before a press becomes a drag
const LARGER = .18;              // how much a coloured label grows inside the drop
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;

// Whenever a group gets another size (first shown, window resized, a scrollbar beside it), its glass follows.
// One observer and a WeakMap, so a group that is gone from the page is not kept alive.
const fit = new WeakMap();
const sizes = new ResizeObserver(all => { for (const { target } of all) fit.get(target)?.(); });

const SVG = 'http://www.w3.org/2000/svg';
let count = 0;
/** Coloured, larger copies of the labels for inside the drop; under it the real ones are cut out with a mask, which leaves them clickable. */
function inkIn(drop, labels, w, h, r) {
  const ink = document.createElement('div'), copy = document.createElement('div'), svg = document.createElementNS(SVG, 'svg');
  ink.className = 'tab-ink'; copy.className = 'tab-copy';
  ink.style.cssText = `clip-path:inset(0 round ${r}px);filter:${inkGlass(w, h, r)}`;
  svg.style.cssText = 'position:absolute;width:0;height:0';
  const holes = labels.map(b => {
    const c = b.cloneNode(true), mask = document.createElementNS(SVG, 'mask'), path = document.createElementNS(SVG, 'path');
    for (const a of [...c.attributes]) if (a.name !== 'class') c.removeAttribute(a.name);
    c.style.cssText = `position:absolute;left:${b.offsetLeft}px;top:${b.offsetTop}px;width:${b.offsetWidth}px;height:${b.offsetHeight}px`;
    copy.append(c);
    mask.id = `tab-hole-${++count}`;
    for (const [k, v] of Object.entries({ maskUnits: 'userSpaceOnUse', x: -50, y: -50, width: 4000, height: 4000 })) mask.setAttribute(k, v);
    path.setAttribute('fill', '#fff'); path.setAttribute('fill-rule', 'evenodd');
    mask.append(path); svg.append(mask);
    b.style.mask = `url(#${mask.id})`;
    return { b, path, x: b.offsetLeft, y: b.offsetTop };
  });
  ink.append(copy); drop.append(svg, ink);
  return {
    /** The drop's middle, its size on screen, and how far it is lifted. */
    draw(x, y, dw, dh, p) {
      copy.style.transform = `translate(${w / 2 - x * w / dw}px, ${h / 2 - y * h / dh}px) scale(${w / dw}, ${h / dh})`;
      copy.style.setProperty('--big', 1 + LARGER * p);
      const e = dh / 2, half = Math.max(0, dw / 2 - e);
      for (const o of holes) {
        const l = x - half - o.x, t = y - e - o.y;
        o.path.setAttribute('d', `M-50-50H4000V4000H-50ZM${l} ${t}h${2 * half}a${e} ${e} 0 0 1 0 ${dh}h${-2 * half}a${e} ${e} 0 0 1 0 ${-dh}Z`);
      }
    },
    out() { for (const { b } of holes) b.style.mask = ''; },
  };
}

function makeLens(container, axis, inked = false) {
  const lens = document.createElement('div');
  lens.className = 'tab-lens';
  const x = new Spring(0, 1, 1000), y = new Spring(0, 1, 1000), w = new Spring(0, 1, 1000), h = new Spring(0, 1, 1000); // middle and size of the capsule
  const up = new Spring(0, 1, 632), pull = new Spring(0, .5, 300); // lifted 0-1, stretched along the way
  const all = [x, y, w, h, up, pull], along = axis === 'x' ? x : y;
  let W = 0, H = 0, cur = null, held = false, since = 0, landing = 0, drop = null, ink = null;
  const buttons = () => [...container.querySelectorAll('button')].filter(b => !drop?.contains(b));
  const ensure = () => { if (!lens.isConnected || container.firstChild !== lens) container.prepend(lens); };

  const draw = () => {
    const p = up.x, by = clamp(pull.x, 0, .27), long = 1 / (1 - Math.min(.2, by * .41)), thin = 1 - by * .14;
    const dw = (w.x + WIDER * p) * (axis === 'x' ? long : thin), dh = (h.x + TALLER * p) * (axis === 'x' ? thin : long);
    const put = (node, nw, nh) => { node.style.transform = `translate(${(x.x - nw / 2).toFixed(2)}px, ${(y.x - nh / 2).toFixed(2)}px) scale(${(nw ? dw / nw : 1).toFixed(4)}, ${(nh ? dh / nh : 1).toFixed(4)})`; };
    put(lens, W, H);
    if (!drop) return;
    const q = clamp(p, 0, 1);
    lens.style.opacity = 1 - q;
    drop.style.setProperty('--up', q.toFixed(3));
    put(drop, W + WIDER, H + TALLER);
    ink?.draw(x.x, y.x, dw, dh, q);
  };
  const frame = dt => {
    for (const s of all) if (s !== pull) s.step(dt);
    pull.go(drop ? Math.min(.27, Math.abs(along.v) / 6000) : 0); pull.step(dt);
    if (drop && !up.to && up.x < .01) { up.set(0); lower(); }
    draw();
    return all.some(s => !s.still);
  };

  /** The drop is drawn for one exact size: another tab, another drop. */
  const build = () => {
    ink?.out();
    const dw = W + WIDER, dh = H + TALLER, r = Math.min(dh / 2, dw / 2, axis === 'y' && H > 44 ? (parseFloat(getComputedStyle(lens).borderTopLeftRadius) || 0) + TALLER / 2 : 1e4);
    const made = document.createElement('div');
    made.className = 'tab-drop'; made.inert = true;
    made.style.cssText = `width:${dw}px;height:${dh}px;border-radius:${r}px;--lens:${dropGlass(dw, dh, r)}`;
    ink = inked ? inkIn(made, buttons(), dw, dh, r) : null;
    if (drop) drop.replaceWith(made); else lens.after(made);
    drop = made;
    container.classList.add('lifted');
  };
  const lower = () => { ink?.out(); drop.remove(); drop = ink = null; container.classList.remove('lifted'); lens.style.opacity = cur ? 1 : 0; };
  const lift = () => {
    clearTimeout(landing);
    if (!flows() || !document.body.classList.contains('glass-on') || !W) return;
    since = performance.now();
    if (!drop) build();
    up.go(1); wake(frame);
  };
  const land = () => { clearTimeout(landing); landing = setTimeout(() => { up.go(0); wake(frame); }, Math.max(0, SEEN - (performance.now() - since))); };

  const size = btn => {
    const nw = btn.offsetWidth, nh = btn.offsetHeight;
    w.go(nw); h.go(nh);
    if (nw === W && nh === H) return;
    W = nw; H = nh;
    lens.style.width = W + 'px'; lens.style.height = H + 'px';
    if (drop) build();
  };
  const place = (btn, animate) => {
    ensure();
    if (!btn) { cur = null; if (drop) lower(); lens.style.opacity = 0; return; }
    const glide = animate && cur && moves(); // nothing to glide from: it simply is there, instead of flying in from the corner of the bar
    cur = btn;
    size(btn);
    const px = btn.offsetLeft + W / 2, py = btn.offsetTop + H / 2, far = px !== x.to || py !== y.to;
    if (!drop) lens.style.opacity = 1;
    x.go(px); y.go(py);
    if (!glide) { for (const s of [x, y, w, h]) s.set(s.to); draw(); return; }
    if (!far) return;
    lift();
    if (!held) land();
    wake(frame);
  };

  // While the glass is held it answers to the pointer, not to the group's state.
  const sync = animate => { if (!held) place(buttons().find(b => b.classList.contains('on')), animate); };

  container.addEventListener('pointerdown', e => {
    const pressed = e.target.closest('button');
    if (e.button !== 0 || !pressed || pressed.disabled) return;
    held = true;
    place(pressed, true);
    lift();
    const row = buttons();
    // Rows that wrap have no single line to slide along, so there only a click works.
    const inLine = axis === 'y' || row.every(b => b.offsetTop === row[0].offsetTop);
    const at = ev => (axis === 'x' ? ev.clientX : ev.clientY), mid = b => (axis === 'x' ? b.offsetLeft + b.offsetWidth / 2 : b.offsetTop + b.offsetHeight / 2);
    const start = at(e), from = mid(pressed);
    let over = pressed, dragging = false;

    const move = ev => {
      const by = at(ev) - start;
      if (!dragging && (!inLine || Math.abs(by) < GRAB)) return;
      dragging = true;
      const to = clamp(from + by, mid(row[0]), mid(row.at(-1)));
      over = row.reduce((a, b) => (Math.abs(mid(b) - to) < Math.abs(mid(a) - to) ? b : a));
      size(over);
      if (moves()) { along.go(to); wake(frame); } else { along.set(to); w.set(w.to); h.set(h.to); draw(); }
    };
    const end = ev => {
      for (const [k, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) document.removeEventListener(k, f, true);
      held = false;
      if (dragging && ev.type === 'pointerup') {
        // The browser may still send a click to whatever is under the pointer: only the chosen tab counts.
        const mute = c => { if (c.isTrusted) { c.stopPropagation(); c.preventDefault(); } };
        document.addEventListener('click', mute, { capture: true });
        setTimeout(() => { document.removeEventListener('click', mute, { capture: true }); if (!over.classList.contains('on')) over.click(); sync(true); });
      } else setTimeout(() => sync(true)); // a click has flipped the tab by now; a press let go elsewhere has not
      land();
    };
    for (const [k, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) document.addEventListener(k, f, true);
  });

  ensure();
  fit.set(container, () => sync(!!drop)); // a glide under way goes on to the new place
  sizes.observe(container);
  return { place, sync, own: n => n === lens || n.classList?.contains('tab-drop') || !!n.closest?.('.tab-drop') };
}

/** Observer-free lens a component drives: call controller.to(activeButton, animate) on change. */
export function slideLens(container, axis = 'x') {
  if (!container) return null;
  const g = makeLens(container, axis);
  return { to: g.place, sync: g.sync };
}

/** Lens that watches a persistent container for .on changes (sidebar nav, now-playing tabs). */
function attach(container, axis, inked) {
  if (!container) return;
  const g = makeLens(container, axis, inked);
  new MutationObserver(muts => {
    let cls = false, child = false;
    for (const m of muts) {
      if (m.target === container && m.type === 'attributes' || g.own(m.target)) continue; // our own writes
      if (m.type === 'attributes') cls = true;
      else if ([...m.addedNodes, ...m.removedNodes].some(n => !g.own(n))) child = true;
    }
    if (!cls && !child) return;
    g.sync(cls && !child);                            // animate on a class flip, snap on a rebuild
  }).observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}

export function initGlassTabs() {
  attach(document.getElementById('nav'), 'y');       // sidebar nav slides vertically
  attach(document.getElementById('npTabs'), 'x', true);  // now-playing tabs slide horizontally
}
