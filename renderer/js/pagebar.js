// The page runs on behind both side panels, so its own scroll bar would lie under the song panel. This one stands where the page ends.
const view = document.querySelector('#view'), bar = document.querySelector('#pageBar'), thumb = bar.firstElementChild;
const LEAST = 36; // px, the shortest handle
let room = 0, way = 0; // px the handle can travel, px the page can

function draw() {
  way = view.scrollHeight - view.clientHeight;
  bar.hidden = way < 2;
  if (bar.hidden) return;
  const all = bar.clientHeight, long = Math.max(LEAST, all * view.clientHeight / view.scrollHeight);
  room = all - long;
  thumb.style.height = `${long.toFixed(1)}px`;
  thumb.style.translate = `0 ${(room * view.scrollTop / way).toFixed(1)}px`;
}
// It shows under the pointer only, so that is when it has to be right.
for (const [node, type] of [[view, 'scroll'], [view, 'pointerover'], [bar, 'pointerenter'], [window, 'resize']]) node.addEventListener(type, draw, { passive: true });
draw();

bar.addEventListener('wheel', e => { view.scrollTop += e.deltaY; }, { passive: true });
bar.addEventListener('pointerdown', e => {
  if (e.button) return;
  e.preventDefault();
  const box = thumb.getBoundingClientRect();
  if (e.clientY < box.top || e.clientY > box.bottom) { view.scrollBy({ top: Math.sign(e.clientY - box.top) * view.clientHeight * .9, behavior: 'smooth' }); return; }
  const from = e.clientY, top = view.scrollTop;
  const move = ev => { view.scrollTop = top + (ev.clientY - from) * way / room; };
  bar.setPointerCapture(e.pointerId);
  bar.classList.add('held');
  bar.addEventListener('pointermove', move);
  bar.addEventListener('lostpointercapture', () => { bar.removeEventListener('pointermove', move); bar.classList.remove('held'); }, { once: true });
});
