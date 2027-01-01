// The only page of the hidden karaoke program (lib/kara-process.mjs): passes work on to kara-worker.js, and back what it makes.
const worker = new Worker(new URL('./kara-worker.js', import.meta.url), { type: 'module' });
let now = 0;
worker.onmessage = ({ data }) => window.kara.made(data);
worker.onerror = e => window.kara.made({ id: now, failed: e.message || 'worker' });
window.kara.onWork(m => { now = m.id; worker.postMessage(m); });
