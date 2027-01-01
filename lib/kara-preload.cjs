// Between the page of the hidden karaoke program (renderer/karaoke.html) and its process (kara-process.mjs).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('kara', { onWork: fn => ipcRenderer.on('work', (_, m) => fn(m)), made: m => ipcRenderer.send('made', m) });
