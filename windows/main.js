// Finestra del programma e file dei dati. La pagina non tocca il disco da sola: chiede qui, e solo per i file scelti dall'utente.
const { app, BrowserWindow, dialog, ipcMain, session, Menu } = require('electron');
const fs = require('fs/promises'), path = require('path');
const P = require('./package.json').programma;
const COPIE = 14;
if (process.env.PROGRAMMA_PROVA) { app.setPath('home', process.env.PROGRAMMA_PROVA); app.setPath('userData', path.join(process.env.PROGRAMMA_PROVA, 'conf')); }   // solo per prova.mjs: cartelle finte al posto di quelle vere

const impostazioni = () => path.join(app.getPath('userData'), 'programma.json');
const predefinito = () => path.join(app.getPath('home'), P.cartella, P.file);
const esiste = f => fs.access(f).then(() => true, () => false);
const permessi = new Set();                       // i soli percorsi che la pagina può leggere o scrivere
const dai = percorso => { permessi.add(percorso); return { percorso, nome: path.basename(percorso) }; };
const controlla = f => { if (!permessi.has(f)) throw Error('percorso non permesso'); };
const filtri = [{ name: P.tipo, extensions: ['json'] }];

// Prima un file temporaneo, poi il cambio di nome: se manca la corrente resta intero il vecchio o il nuovo.
async function sostituisci(f, testo) {
  await fs.mkdir(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`, h = await fs.open(tmp, 'w');
  try { await h.writeFile(testo, 'utf8'); await h.sync(); } finally { await h.close(); }
  for (let i = 0; ; i++) {
    try { return await fs.rename(tmp, f); }
    catch (e) { if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) { await fs.rm(tmp, { force: true }); throw e; } await new Promise(r => setTimeout(r, 100)); }   // antivirus e simili tengono il file occupato per un attimo
  }
}
// Una copia al giorno del file com'era prima della prima modifica di oggi.
async function copiaDelGiorno(f) {
  const dir = path.join(path.dirname(f), 'copie'), base = path.basename(f, '.json'), d = new Date();
  const oggi = `${base}-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  if (!await esiste(f) || await esiste(path.join(dir, oggi))) return;
  await fs.mkdir(dir, { recursive: true });
  await fs.copyFile(f, path.join(dir, oggi));
  const mie = (await fs.readdir(dir)).filter(n => n.startsWith(base + '-') && /-\d{4}-\d\d-\d\d\.json$/.test(n)).sort();
  for (const n of mie.slice(0, -COPIE)) await fs.rm(path.join(dir, n), { force: true });
}

const azioni = {
  async ricordato() {
    let f = null; try { f = JSON.parse(await fs.readFile(impostazioni(), 'utf8')).file; } catch { }
    const primaVolta = !f && !await esiste(predefinito());
    return { ...dai(f || predefinito()), primaVolta };
  },
  async ricorda(f) { if (f) controlla(f); await sostituisci(impostazioni(), JSON.stringify({ file: f || null })); },
  async leggi(f) { controlla(f); return fs.readFile(f, 'utf8'); },
  async scrivi(f, testo) { controlla(f); try { await copiaDelGiorno(f); } catch (e) { console.error('copia del giorno:', e.message); } await sostituisci(f, testo); session.defaultSession.flushStorageData(); },   // anche la copia interna va subito sul disco: Chromium la terrebbe in memoria per qualche secondo
  async apri() {
    const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), { filters: filtri, properties: ['openFile'], defaultPath: path.dirname(predefinito()) });
    if (r.canceled) return null; const f = r.filePaths[0]; return { ...dai(f), testo: await fs.readFile(f, 'utf8') };
  },
  async nuovo() {
    const r = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow(), { filters: filtri, defaultPath: predefinito() });
    return r.canceled ? null : dai(r.filePath);
  },
};
for (const [n, f] of Object.entries(azioni))
  ipcMain.handle('programma:' + n, async (_e, ...a) => { try { return { ok: await f(...a) }; } catch (e) { return { errore: e.code || 'ERR', testo: e.message }; } });

function finestra() {
  const w = new BrowserWindow({ width: 1366, height: 820, minWidth: 1024, minHeight: 640, show: false, backgroundColor: '#ffffff',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  w.once('ready-to-show', () => w.show());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  // La pagina blocca la chiusura finché sta salvando: si riprova per tre secondi, poi decide l'utente.
  let prove = 0;
  w.webContents.on('will-prevent-unload', e => {
    if (prove++ < 15) return void setTimeout(() => w.isDestroyed() || w.close(), 200);
    prove = 0;
    if (dialog.showMessageBoxSync(w, { type: 'warning', message: 'Ci sono modifiche non salvate.', detail: 'Se chiudi adesso potrebbero andare perse.', buttons: ['Torna al programma', 'Chiudi lo stesso'], defaultId: 0, cancelId: 0, noLink: true }) === 1) e.preventDefault();
  });
  w.loadFile(P.pagina);
  return w;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const [w] = BrowserWindow.getAllWindows(); if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.webRequest.onBeforeRequest((d, ok) => ok({ cancel: !/^(file|blob|data|devtools):/.test(d.url) }));   // niente internet, mai
    session.defaultSession.setPermissionRequestHandler((_w, p, ok) => ok(p === 'fileSystem'));
    finestra();
  });
  app.on('window-all-closed', () => app.quit());
}
