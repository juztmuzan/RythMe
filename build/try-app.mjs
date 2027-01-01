// Opens a built RythMe with an empty library and uses it: node build/try-app.mjs <RythMe.exe> <empty folder> [version]
// The robot (renew.mjs) publishes nothing that fails here. Exits with 1 and names what is wrong.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [, , exe, work, version] = process.argv, PORT = 9412, sleep = ms => new Promise(r => setTimeout(r, ms));
const ffmpeg = path.join(path.dirname(exe), 'resources', 'ffmpeg.exe'), music = path.join(work, 'music'), profile = path.join(work, 'profile');
mkdirSync(music, { recursive: true }); mkdirSync(profile, { recursive: true });
// One song Chromium plays itself, and one that goes through ffmpeg first.
for (const [name, codec] of [['Plain.flac', 'flac'], ['Rare.m4a', 'alac']]) {
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=220:d=40', '-metadata', `title=${name.split('.')[0]}`, '-metadata', 'artist=Trial', '-c:a', codec, path.join(music, name)]);
}
writeFileSync(path.join(profile, 'library.json'), JSON.stringify({ volume: 0.03, settings: { lang: 'id', langStamp: 0, onClose: 'stop', autoUpdate: false }, localFolders: [music] }));

// Hardly audible, but not with --mute-audio: then the equalizer hears nothing either.
const app = spawn(exe, [`--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--remote-allow-origins=*',
  '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows'], { stdio: ['ignore', 'pipe', 'pipe'] });
let log = '', ended = null;
for (const s of [app.stdout, app.stderr]) s.on('data', d => { log += d; });
app.on('exit', code => { ended = code ?? 'killed'; });
app.on('error', e => { ended = e.message; });

const faults = [], told = [];
async function check(name, work) {
  try { const r = await work(); console.log('ok   ', name, r === undefined ? '' : JSON.stringify(r)); } catch (e) { faults.push(name); console.log('FAULT', name, e.message.slice(0, 400)); }
}
const must = (ok, what) => { if (!ok) throw new Error(what); };
try {
  let tab;
  for (let i = 0; i < 240 && !tab && ended === null; i++) {
    await sleep(250);
    tab = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()).then(l => l.find(x => x.type === 'page' && /index\.html/.test(x.url))).catch(() => null);
  }
  if (!tab) throw new Error(`no window; ended: ${ended}\n${log.slice(-1500)}`);
  const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map();
  let id = 0;
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = no; });
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) { waiting.get(d.id)?.(d); waiting.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') told.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => Promise.race([new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }), sleep(90e3).then(() => { throw new Error('no answer in 90 s'); })]);
  const js = async code => {
    const r = await send('Runtime.evaluate', { expression: `(async()=>{const zz=ms=>new Promise(r=>setTimeout(r,ms));${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'failed');
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  await sleep(4000);

  await check('the version', async () => { const v = await js('return window.api.app.version()'); must(!version || v === version, `${v} in place of ${version}`); return v; });
  await check('the language is kept', async () => must(await js('return window.api.lang') === 'id', 'not Indonesian'));
  for (const p of ['home', 'search', 'library', 'you', 'statistik', 'settings', 'history', 'liked', 'local', 'songs', 'downloads', 'tone', 'wakes', 'routines', 'night']) {
    await check(`page ${p}`, async () => must(await js(`await import('/js/statistik.js');(await import('/js/views.js')).go('${p}');await zz(700);return document.querySelector('#view').textContent.trim().length`) > 20, 'empty'));
  }
  const PLAY = name => `const P=await import('/js/player.js'),{state}=await import('/js/state.js'),t=state.localTracks.find(t=>t.title==='${name}');if(!t)throw new Error('not in the library');`
    + 'let top=0;const stop=(await import("/js/loud.js")).hearing(v=>{top=Math.max(top,...v.slice(0,4))});P.playList([t],0,"trial");for(let i=0;i<80&&!(P.player.time()>3);i++)await zz(250);'
    + 'const at=P.player.time();await zz(2000);stop();const r={on:P.player.playing,at:+at.toFixed(1),after:+P.player.time().toFixed(1),level:+top.toFixed(3)};P.pause();return r;';
  await check('music on this PC is found', async () => { const n = await js(`for(let i=0;i<60;i++){const{state}=await import('/js/state.js');if(state.localTracks.length>1)return state.localTracks.length;if(i===8)(await import('/js/groups.js')).rescanLocal();await zz(500);}return 0`); must(n === 2, `${n} songs`); return n; });
  for (const name of ['Plain', 'Rare']) {
    await check(`a song plays, and is heard by the equalizer: ${name}`, async () => { const r = await js(PLAY(name)); must(r.on && r.at >= 3 && r.after > r.at + 1, JSON.stringify(r)); must(r.level > 0, `silent: ${JSON.stringify(r)}`); return r; });
  }
  await check('stage and ambient mode open', () => js(`const b=await import('/js/big.js');for(const n of ['stage','ambient']){await b.openBig(n);await zz(1500);if(b.bigOpen()!==n)throw new Error(n);await b.closeBig();await zz(900);}`));
  await check('ffmpeg, yt-dlp and the modules answer', async () => { const v = await js(`return Promise.all(['electron','ffmpeg','yt-dlp','music-metadata'].map(window.api.modules.version))`); must(v.every(Boolean), JSON.stringify(v)); return v; });
  await check('the window shows something', async () => { const png = (await send('Page.captureScreenshot', { format: 'png' })).result?.data ?? ''; writeFileSync(path.join(work, 'window.png'), Buffer.from(png, 'base64')); must(png.length > 60e3, `${png.length} characters`); });
  await check('no errors on the page', () => must(!told.length, told.join('\n')));
  // YouTube often turns away machines like GitHub's, so this only tells.
  console.log('YouTube Music:', await js(`return window.api.yt.songs('hati hati di jalan tulus').then(r=>r.songs[0]?.title??'nothing',e=>e.message)`).catch(e => e.message));
  await check('it closes by itself', async () => { js('window.close()').catch(() => {}); for (let i = 0; i < 60 && ended === null; i++) await sleep(250); must(ended === 0, `ended: ${ended}`); });
  await check('the library is saved', () => must(existsSync(path.join(profile, 'library.json')), 'gone'));
} catch (e) { faults.push('start'); console.log('FAULT', e.message); }
if (ended === null) try { execFileSync('taskkill', ['/pid', String(app.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* it just ended */ }
if (faults.length) console.log(`\n${faults.length} wrong: ${faults.join('; ')}\n${log.slice(-3000)}`); else console.log('\nEverything works.');
process.exit(faults.length ? 1 : 0);
