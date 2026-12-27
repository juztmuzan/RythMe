// Touch-like feedback and motion shared by the whole app:
// a pressed control swells, lights up under the finger and springs back; big cards sink instead;
// liking a song pops the heart inside a ring of dots; pages crossfade between tabs and slide when
// you go deeper or back.
import { on } from './state.js';
import { say, locale } from './i18n.js';
import { fx } from './perf.mjs';
import { Spring, wake } from './spring.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const moves = () => fx.motion && !calm.matches;
/** Whether glass moves like a drop: tabs that lift off, buttons that swell, menus that grow out of their button. */
export const flows = () => moves() && fx.liquid;
export const SPRING = 'linear(0, .12 3%, .44 8%, .9 15%, 1.06 20%, 1.1 24%, 1.04 32%, .99 42%, 1)';
export const GLIDE = 'cubic-bezier(.22, 1, .36, 1)';

// ---- Press ------------------------------------------------------------------------------------
const PRESSABLE = 'button, .trow, .srow, .streak-card';
// Groups with a sliding glass lens already react through the lens; story taps have no shape of their own.
const LENS = '.seg, #nav, .np-tabs, .text-tabs, .chips:has(.tab-lens), .recap-nav';
const HOLD = 110; // ms a quick tap stays pressed, so it is still seen
let press = null;
const swells = new WeakMap(); // control → its springs while they move

function lightAt(p, e) {
  p.light.style.setProperty('--px', `${e.clientX - p.box.left}px`);
  p.light.style.setProperty('--py', `${e.clientY - p.box.top}px`);
}

/** A small control swells, leans after the pointer like a drop being pulled, and springs back. One that is still moving goes on from there. */
function swell(node) {
  let s = swells.get(node);
  if (s) return s;
  const w = node.offsetWidth, h = node.offsetHeight, min = Math.min(w, h), max = Math.max(w, h);
  const grow = .85 * (16 - 12 * (max < 120 ? 0 : Math.min(1, Math.max(0, (min - 44) / 116) + (max - 120) / 140))) / max; // the larger it is, the less it needs
  const lean = d => (Math.tanh(d * .05 / min) * min * .6).toFixed(2), pull = d => Math.min(.12, Math.abs(d) / max * 4 / h);
  s = { p: new Spring(0, .5, 300), x: new Spring(0, .5, 300), y: new Spring(0, .5, 300) };
  s.frame = dt => {
    for (const k of ['p', 'x', 'y']) s[k].step(dt);
    const k = 1 + grow * s.p.x;
    node.style.scale = `${(k + pull(s.x.x)).toFixed(4)} ${(k + pull(s.y.x)).toFixed(4)}`;
    node.style.translate = `${lean(s.x.x)}px ${lean(s.y.x)}px`;
    if (!s.p.still || !s.x.still || !s.y.still) return true;
    if (!s.p.to) { node.style.scale = node.style.translate = ''; swells.delete(node); }
    return false;
  };
  swells.set(node, s);
  return s;
}

function pressStart(e) {
  if (e.button !== 0) return;
  const node = e.target.closest?.(PRESSABLE);
  if (!node || node.disabled || node.closest(LENS)) return;
  pressEnd();
  const box = node.getBoundingClientRect();
  const small = box.width <= 260 && box.height <= 64;
  if (getComputedStyle(node).position === 'static') node.style.position = 'relative';
  const light = document.createElement('i');
  light.className = 'press-light';
  node.append(light);
  press = { node, box, light, x: e.clientX, y: e.clientY, at: performance.now() };
  lightAt(press, e);
  if (!moves()) return;
  if (small && flows()) { press.swell = swell(node); press.swell.p.go(1); wake(press.swell.frame); } // cards and rows sink instead
  else press.anim = node.animate([{ scale: String(1 - Math.min(small ? .06 : .04, 9 / box.width)) }], { duration: 150, easing: GLIDE, fill: 'forwards' });
}

function pressMove(e) {
  if (!press) return;
  lightAt(press, e);
  const s = press.swell;
  if (!s) return;
  s.x.set(e.clientX - press.x); s.y.set(e.clientY - press.y);
  wake(s.frame);
}

function pressEnd() {
  if (!press) return;
  const p = press;
  press = null;
  setTimeout(() => {
    p.light.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' }).finished.then(() => p.light.remove(), () => p.light.remove());
    p.light.style.opacity = '0';
    if (p.swell && press?.node !== p.node) { p.swell.p.go(0); p.swell.x.go(0); p.swell.y.go(0); wake(p.swell.frame); }
    if (!p.anim) return;
    const { scale } = getComputedStyle(p.node);
    p.anim.cancel();
    p.node.animate([{ scale: scale === 'none' ? '1' : scale }, { scale: '1' }], { duration: 560, easing: SPRING });
  }, Math.max(0, HOLD - (performance.now() - p.at)));
}

export function initPress() {
  document.addEventListener('pointerdown', pressStart, true);
  document.addEventListener('pointermove', pressMove, { passive: true });
  for (const ev of ['pointerup', 'pointercancel', 'dragend']) document.addEventListener(ev, pressEnd, true);
  addEventListener('blur', pressEnd);
}

// ---- Like burst -------------------------------------------------------------------------------
let heartAt = null;
document.addEventListener('click', e => {
  const b = e.target.closest?.(`button.ibtn[aria-label="${say('Suka')}"]`);
  if (b) heartAt = b.getBoundingClientRect();
}, true);

on('liked', (id, liked) => {
  const r = heartAt;
  heartAt = null;
  if (!liked || !r || !moves()) return;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const burst = document.createElement('div');
  burst.className = 'like-burst';
  burst.style.cssText = `left:${cx}px;top:${cy}px`;
  const ring = document.createElement('i');
  burst.append(ring);
  document.body.append(burst);
  ring.animate([{ scale: '.3', opacity: .9 }, { scale: '1.15', opacity: 0 }], { duration: 480, easing: GLIDE, fill: 'forwards' });
  for (let i = 0; i < 9; i++) {
    const dot = document.createElement('b');
    const a = (i / 9) * Math.PI * 2;
    burst.append(dot);
    const to = `${(Math.cos(a) * 27).toFixed(1)}px ${(Math.sin(a) * 27).toFixed(1)}px`;
    dot.animate([{ translate: '0px 0px', scale: '0', opacity: 1 }, { translate: to, scale: '1', opacity: 1, offset: .55 }, { translate: to, scale: '0', opacity: 0 }],
      { duration: 680, delay: 40, easing: GLIDE, fill: 'both' });
  }
  setTimeout(() => burst.remove(), 760);
  // The heart button may be redrawn by the page, so pop whichever one is there now.
  requestAnimationFrame(() => document.elementsFromPoint(cx, cy).find(n => n.matches('.ibtn'))?.querySelector('svg')
    ?.animate([{ scale: '.4' }, { scale: '1' }], { duration: 620, easing: SPRING }));
});

// ---- Pages ------------------------------------------------------------------------------------
/** Lift the current page out of `view` into a layer that animates away. Call before filling `view`. */
export function leavePage(view, dir) {
  if (!moves() || !view.childNodes.length) return;
  document.querySelector('.page-ghost')?.remove();
  const r = view.getBoundingClientRect();
  const inner = document.createElement('div');
  inner.style.marginTop = `${-view.scrollTop}px`;
  const ghost = document.createElement('div');
  ghost.className = 'page-ghost';
  ghost.inert = true;
  ghost.style.cssText = `left:${r.left}px;top:${r.top}px;width:${view.clientWidth}px;height:${r.height}px`;
  inner.append(...view.childNodes);
  ghost.append(inner);
  document.body.append(ghost);
  const x = { push: -44, pop: 72 }[dir] ?? 0;
  ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${x}px)` }], { duration: x ? 240 : 130, easing: x ? GLIDE : 'ease-out', fill: 'forwards' })
    .finished.then(() => ghost.remove(), () => ghost.remove());
}

/** Bring the new page in, then let its cards and rows rise one after another. */
export function enterPage(view, dir) {
  if (!moves()) return;
  const x = { push: 72, pop: -44 }[dir] ?? 0;
  view.animate([{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: 1, transform: 'none' }], { duration: x ? 380 : 190, easing: x ? GLIDE : 'ease-out' });
  if (dir === 'pop') return; // coming back lands on a page you already know
  let i = 0;
  for (const it of view.querySelectorAll('.surface, .card, .trow, .tile')) {
    if (i > 16) break;
    if (it.parentElement.closest('.surface')) continue;
    it.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 26, easing: GLIDE, fill: 'backwards' });
    i++;
  }
}

/** Count a number up from zero, for the big figures. */
export function countUp(node, to) {
  if (!moves() || to < 2) { node.textContent = to.toLocaleString(locale); return; }
  const t0 = performance.now();
  const step = now => {
    const k = Math.min(1, (now - t0) / 700);
    node.textContent = Math.round(to * (1 - (1 - k) ** 4)).toLocaleString(locale);
    if (k < 1) requestAnimationFrame(step);
  };
  step(t0);
}
