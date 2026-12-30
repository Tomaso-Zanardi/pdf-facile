const { contextBridge, ipcRenderer } = require('electron');
const chiama = n => (...a) => ipcRenderer.invoke('programma:' + n, ...a);
contextBridge.exposeInMainWorld('programma', Object.fromEntries(['ricordato', 'ricorda', 'leggi', 'scrivi', 'apri', 'nuovo'].map(n => [n, chiama(n)])));
