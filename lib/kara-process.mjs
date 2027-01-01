// The hidden program that takes voices out of songs. It is a process of its own (started by kara-engine.mjs) for two reasons: in the app, every
// step of the model stood in line with the drawing of the window, and a process chooses its graphics card once, for everything it does.
// This one asks for the fast card, so on a laptop with two the screen and the app keep the other for themselves.
import { app, BrowserWindow, ipcMain } from 'electron';
import { constants, setPriority } from 'node:os';
import path from 'node:path';
import { cardOf } from './kara-engine.mjs';

if (!process.send) app.exit(0); // only the app starts this
if (!process.argv.includes('--karaoke-any-card')) app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('disable-http-cache');
try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed: as it is, then */ }

const page = (async () => {
  const [{ origin, card }] = await Promise.all([new Promise(r => process.once('message', r)), app.whenReady()]);
  const win = new BrowserWindow({ show: false, webPreferences: { preload: path.join(import.meta.dirname, 'kara-preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('render-process-gone', () => app.exit(1));
  await win.loadURL(`${origin}/karaoke.html`);
  const own = await cardOf(app);
  return { win, shared: !own || own === card };
})();
page.catch(e => { console.error('karaoke', e); app.exit(1); });
process.on('message', async m => { if (!m.origin) { const { win, shared } = await page; win.webContents.send('work', { ...m, shared }); } });
ipcMain.on('made', (_, m) => { if (process.connected) process.send(m); });
// What it holds is mostly left over from opening the model: the app has it handed back to Windows (lib/steady.mjs).
setInterval(() => {
  const all = app.getAppMetrics();
  if (process.connected) process.send({ pids: all.map(m => m.pid), size: all.reduce((sum, m) => sum + m.memory.workingSetSize, 0) });
}, 5000);
process.on('disconnect', () => app.exit(0)); // the app has closed, or has no more work
