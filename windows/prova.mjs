// Prova del programma vero (Electron), node prova.mjs. Con ELECTRON=percorso ed ELECTRON_INSTALLATO=1 prova il programma installato
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const qui = import.meta.dirname, electron = process.env.ELECTRON || createRequire(import.meta.url)('electron'), attendi = ms => new Promise(r => setTimeout(r, ms));
const argomenti = process.env.ELECTRON_INSTALLATO ? [] : [qui]; if (process.platform === 'linux') argomenti.push('--ozone-platform=headless');
// I processi di Chromium scrivono ancora per un attimo dopo la chiusura: si riprova.
async function via(d) { for (let i = 0; ; i++) try { return fs.rmSync(d, { recursive: true, force: true }); } catch (e) { if (i > 50) throw e; await attendi(100); } }
let ok = 0; const bene = t => { ok++; console.log('  ok  ' + t); };
const vivi = new Set();
function casa() { const c = fs.mkdtempSync(path.join(os.tmpdir(), 'moduli-win-')); return { c, dati: path.join(c, 'Moduli', 'moduli-dati.json'), copie: path.join(c, 'Moduli', 'copie') }; }
async function avvia(c) {
  const p = spawn(electron, [...argomenti, '--disable-gpu', '--remote-debugging-port=0'], { env: { ...process.env, PROGRAMMA_PROVA: c, ELECTRON_ENABLE_LOGGING: '1' } });
  vivi.add(p); let log = ''; const uscita = new Promise(r => p.once('exit', x => { vivi.delete(p); r(x); }));
  const porta = await new Promise((si, no) => { const t = setTimeout(() => no(Error('non parte: ' + log.slice(-600))), 15000); p.stderr.on('data', d => { log += d; const m = log.match(/ws:\/\/127\.0\.0\.1:(\d+)/); if (m) { clearTimeout(t); si(m[1]); } }); });
  let pag; for (let i = 0; i < 60 && !pag; i++) { pag = (await (await fetch(`http://127.0.0.1:${porta}/json`)).json()).find(x => x.type === 'page' && x.url.startsWith('file:')); if (!pag) await attendi(100); }
  const ws = new WebSocket(pag.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const att = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); att.get(m.id)?.(m); att.delete(m.id); };
  const manda = (method, params = {}) => new Promise(r => { att.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async e => { const r = (await manda('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true })).result; if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const finche = async (e, che) => { for (let i = 0; i < 80; i++) { if (await js(e)) return; await attendi(100); } throw Error('mai vero: ' + (che || e) + '\n' + await js('document.body.innerText.slice(0,500)')); };
  await finche('document.readyState=="complete"&&document.querySelector("#corpo")?.inert===false');
  return { js, finche, manda, uscita, async foto(f) { fs.writeFileSync(f, Buffer.from((await manda('Page.captureScreenshot')).result.data, 'base64')); }, async chiudi() { js('window.close()').catch(() => { }); const x = await Promise.race([uscita, attendi(8000).then(() => 'fermo')]); ws.close(); assert.notEqual(x, 'fermo', 'il programma non si chiude'); }, uccidi() { p.kill('SIGKILL'); return uscita; } };
}
const nuovo = t => `(()=>{dati.dipendenti.push({id:nuovoId(),v:{[dati.categorie[0].id]:${JSON.stringify(t)}}});cambiato();mostra('dipendenti')})()`;
const leggi = f => JSON.parse(fs.readFileSync(f, 'utf8')), quanti = f => leggi(f).dipendenti.length, stato = 'document.querySelector("#stato").textContent';

async function vita() {
  const k = casa(); let a = await avvia(k.c);
  await a.finche(`${stato}.includes("Tutto salvato in moduli-dati.json")`); assert.ok(fs.existsSync(k.dati)); assert.equal(await a.js('document.querySelector("#avviso").hidden'), true); bene('primo avvio: il file dei dati nasce da solo, nessun avviso');
  assert.equal(await a.js('fetch("https://example.com").then(()=>"rete",()=>"niente")'), 'niente');
  assert.match(await a.js(`programma.leggi(${JSON.stringify(path.join(k.c, 'altro.txt'))}).then(r=>r.testo)`), /non permesso/); bene('niente internet, nessun altro file');
  await a.js(nuovo('Primo')); await a.chiudi(); assert.equal(quanti(k.dati), 1); bene('modifica e chiusura immediata: è nel file');
  a = await avvia(k.c); await a.finche(`dati.dipendenti.length==1&&${stato}.startsWith("Tutto")`); assert.match(await a.js('document.querySelector("#tabella,table,main").innerText'), /Primo/); bene('riapertura: i dati ci sono'); if (process.env.FOTO) await a.foto(process.env.FOTO);
  for (let i = 0; i < 25; i++) await a.js(nuovo('n' + i)); await a.finche('!modificato&&!copiaInAttesa'); assert.equal(quanti(k.dati), 26); assert.equal(fs.readdirSync(k.copie).length, 1); bene('molte modifiche di fila, una copia al giorno');
  await a.uccidi(); await via(path.join(k.c, 'conf')); a = await avvia(k.c); await a.finche('dati.dipendenti.length==26'); bene('programma reinstallato: riprende i dati dal file');
  const altro = leggi(k.dati); altro.dipendenti.pop(); const t = JSON.stringify(altro); fs.writeFileSync(k.dati, t); await a.js(nuovo('Dopo')); await a.finche('!!copiaFerma'); assert.equal(fs.readFileSync(k.dati, 'utf8'), t); assert.equal(await a.js('dati.dipendenti.length'), 27); bene('file cambiato da altri: non lo sovrascrive e avvisa'); await a.uccidi(); return k.c;
}
async function guai() {
  const k = casa(); let a = await avvia(k.c); await a.js(nuovo('Buono')); await a.finche('!modificato&&!copiaInAttesa'); await a.chiudi();
  fs.writeFileSync(k.dati, '{"rotto'); a = await avvia(k.c); await a.finche('!document.querySelector("#avviso").hidden&&document.querySelector("#avviso").textContent.includes("rovinato")'); await a.js(nuovo('Dopo')); await attendi(600);
  assert.equal(fs.readFileSync(k.dati, 'utf8'), '{"rotto'); assert.equal(await a.js(stato), 'Modifiche non salvate'); bene('file rovinato: avvisa e non lo sovrascrive'); await a.uccidi();
  fs.rmSync(k.dati); a = await avvia(k.c); await a.finche('document.querySelector("#avviso").textContent.includes("Non trovo più il file")'); await a.js(nuovo('Dopo')); await attendi(600); assert.ok(!fs.existsSync(k.dati)); bene('file sparito: avvisa e non riparte da vuoto in silenzio'); await a.uccidi(); return k.c;
}
const t0 = Date.now(), esiti = await Promise.allSettled([vita(), guai()]); for (const p of vivi) p.kill('SIGKILL');
await attendi(300); for (const e of esiti) if (e.status === 'rejected') console.error('  NO  ' + (e.reason.stack || e.reason)); else await via(e.value);
const male = esiti.some(e => e.status === 'rejected'); console.log(`${ok} prove riuscite, ${male ? 'ALCUNE FALLITE' : 'nessuna fallita'}, ${((Date.now() - t0) / 1000).toFixed(1)} s`); process.exit(male ? 1 : 0);
