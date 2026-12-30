// Prova completa con Chromium: node prova.mjs [cartella per le immagini]. Con "schermate" rifà solo le immagini di anteprime/schermate.
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
const QUI = import.meta.dirname, T = fs.mkdtempSync(path.join(os.tmpdir(), 'prova-moduli-')), SOLO = process.argv[2] === 'schermate', FOTO = SOLO ? path.join(QUI, 'anteprime/schermate') : process.argv[2]; if (FOTO) fs.mkdirSync(FOTO, { recursive: true });
const { PDFDocument, degrees, rgb } = createRequire(import.meta.url)('./librerie/pdf-lib.min.js'), pausa = ms => new Promise(r => setTimeout(r, ms));
let fatte = 0; const ok = (c, m) => { assert.ok(c, m); fatte++; console.log('  ok', m); }, pari = (a, b, m) => { assert.deepEqual(a, b, m); fatte++; console.log('  ok', m); };

/* modulo di prova: normale, girato 90, ritagliato, girato 270 con ritaglio e origine negativa, girato 180 */
const PAGINE = [{ box: [0, 0, 595, 842] }, { box: [0, 0, 595, 842], rot: 90 }, { box: [0, 0, 700, 900], crop: [60, 40, 500, 700] }, { box: [-50, -30, 700, 900], crop: [20, 10, 500, 700], rot: 270 }, { box: [0, 0, 595, 842], rot: 180 }];
const doc = await PDFDocument.create();
for (const p of PAGINE) { const g = doc.addPage([10, 10]); g.setMediaBox(...p.box); if (p.crop) g.setCropBox(...p.crop); g.setRotation(degrees(p.rot || 0)); const [x, y, w, h] = p.crop || p.box; g.drawRectangle({ x: x + 5, y: y + 5, width: w - 10, height: h - 10, borderColor: rgb(.8, .8, .8), borderWidth: 1 }); }
const MODULO = path.join(T, 'Modulo prova.pdf'); fs.writeFileSync(MODULO, await doc.save());
const ROTTO = path.join(T, 'rotto.pdf'); fs.writeFileSync(ROTTO, 'non sono un pdf');

/* browser */
const br = spawn(process.env.CHROME || 'chromium', ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${T}/profilo`, '--window-size=1280,800', '--no-first-run', 'about:blank'], { stdio: 'ignore', detached: true, env: { ...process.env, LANGUAGE: 'it', LANG: 'it_IT.UTF-8' } });
/* Chiude il browser con tutti i suoi processi, aspetta che non scrivano più, poi toglie la cartella. Vale anche se la prova fallisce o viene interrotta. */
let uscendo; const esci = (codice, e) => uscendo ||= (async () => {
  if (e) console.error(e); const morto = br.exitCode !== null || br.signalCode ? null : new Promise(r => br.once('exit', r)); try { process.kill(-br.pid, 'SIGKILL'); } catch { } await morto;
  for (let i = 0; i < 40 && fs.existsSync(T); i++) { try { fs.rmSync(T, { recursive: true, force: true }); } catch { } await pausa(100); }
  if (fs.existsSync(T)) { console.error('Cartella non eliminata:', T); codice ||= 1; } process.exit(codice);
})();
process.on('uncaughtException', e => esci(1, e)); process.on('unhandledRejection', e => esci(1, e)); for (const x of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(x, () => esci(130));
const pf = `${T}/profilo/DevToolsActivePort`; for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await pausa(100); await pausa(200);
const porta = fs.readFileSync(pf, 'utf8').split('\n')[0], URLAPP = 'file://' + path.join(QUI, 'Moduli.html'), errori = [], rete = [];
async function scheda() {
  const t = await (await fetch(`http://127.0.0.1:${porta}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let n = 0; const attese = new Map(); const s = { file: null };
  s.cmd = (method, params = {}) => new Promise((si, no) => { attese.set(++n, [si, no]); ws.send(JSON.stringify({ id: n, method, params })); });
  ws.onmessage = async e => {
    const m = JSON.parse(e.data); if (m.id) { const [si, no] = attese.get(m.id); attese.delete(m.id); return m.error ? no(Error(m.error.message)) : si(m.result); }
    if (m.method === 'Runtime.exceptionThrown') errori.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errori.push(m.params.entry.text);
    if (m.method === 'Network.requestWillBeSent' && !/^(file|blob|data):/.test(m.params.request.url)) rete.push(m.params.request.url);
    if (m.method === 'Page.javascriptDialogOpening') { s.uscita = m.params.type; s.cmd('Page.handleJavaScriptDialog', { accept: true }); }
    if (m.method === 'Page.fileChooserOpened') s.cmd('DOM.setFileInputFiles', { files: [s.file], backendNodeId: m.params.backendNodeId });
  };
  for (const d of ['Page', 'Runtime', 'Network', 'Log', 'DOM']) await s.cmd(d + '.enable'); await s.cmd('Page.setInterceptFileChooserDialog', { enabled: true });
  s.js = async x => { const r = await s.cmd('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description + '\n' + x); return r.result.value; };
  s.fino = async (x, m = x) => { for (let i = 0; i < 150; i++) { if (await s.js(`!!(${x})`).catch(() => false)) return; await pausa(60); } await s.foto('errore'); throw Error('mai vero: ' + m); };
  s.apri = async () => { await s.cmd('Page.navigate', { url: URLAPP }); await s.fino(`typeof avviato==='object'&&document.readyState==='complete'`); await s.js(`avviato.then(()=>1)`); };
  s.mouse = (type, x, y, premuto = 1) => s.cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: premuto, clickCount: 1 });
  s.dove = x => s.js(`(()=>{const n=${x}; if(!n) return null; n.scrollIntoView({block:'nearest'}); const r=n.getBoundingClientRect(); const [x,y]=[r.x+r.width/2,r.y+r.height/2]; const h=document.elementFromPoint(x,y); return {x,y,libero:n===h||n.contains(h)}})()`);
  s.clicEl = async x => { const p = await s.dove(x); if (!p?.libero) await s.foto('errore'); assert.ok(p, 'non trovato: ' + x); assert.ok(p.libero, 'coperto: ' + x); await s.mouse('mousePressed', p.x, p.y); await s.mouse('mouseReleased', p.x, p.y, 0); await pausa(40); };
  s.clic = (testo, dentro = 'body') => s.clicEl(`[...document.querySelectorAll('${dentro} button')].find(b=>b.offsetParent&&(b.childNodes[0]?.textContent||'')===${JSON.stringify(testo)})`);
  s.dlg = t => s.clic(t, '#dlg'); s.titolo = t => s.fino(`$('#dlg').open&&$('#dlg h2').textContent.includes(${JSON.stringify(t)})`, 'finestra ' + t);
  s.scrivi = async (sel, t) => { await s.js(`(()=>{const n=${sel}; n.focus(); n.select?.()})()`); await s.cmd('Input.insertText', { text: t }); };
  s.trascina = async (a, b) => { await s.mouse('mousePressed', ...a); for (let i = 1; i <= 5; i++) await s.mouse('mouseMoved', a[0] + (b[0] - a[0]) * i / 5, a[1] + (b[1] - a[1]) * i / 5); await s.mouse('mouseReleased', ...b, 0); await pausa(40); };
  s.foto = async n => { if (!FOTO) return; const { data } = await s.cmd('Page.captureScreenshot'); fs.writeFileSync(path.join(FOTO, n + '.png'), Buffer.from(data, 'base64')); };
  s.quieto = () => s.fino('!copiaInAttesa');
  return s;
}
/* confronto a immagini, con poppler e non con il codice dell'app: dove è comparso inchiostro nuovo? */
function raster(f, pag) { const o = path.join(T, 'r'); execFileSync('pdftoppm', ['-r', '100', '-gray', '-cropbox', '-f', pag, '-l', pag, '-singlefile', f, o]); const b = fs.readFileSync(o + '.pgm'), [, w, h] = b.subarray(0, 40).toString('latin1').match(/^P5\s+(\d+)\s+(\d+)\s+255\s/).map(Number); return { w, h, d: b.subarray(b.length - w * h) }; }
function inchiostro(f, pag) { const a = raster(MODULO, pag), b = raster(f, pag); assert.deepEqual([a.w, a.h], [b.w, b.h]); let r = [1e9, 1e9, -1, -1]; for (let i = 0; i < a.d.length; i++) if (Math.abs(a.d[i] - b.d[i]) > 60) { const x = i % a.w, y = i / a.w | 0; r = [Math.min(r[0], x), Math.min(r[1], y), Math.max(r[2], x), Math.max(r[3], y)]; } return Object.assign([r[0] / a.w, r[1] / a.h, r[2] / a.w, r[3] / a.h], { largo: (r[2] - r[0]) / (r[3] - r[1]) }); }

/* le finestre di sistema non si possono premere qui: al loro posto ci sono file finti, il resto è il codice vero */
const FINTO = `if(!window.__f){window.__f={};const mk=n=>({name:n,kind:'file',async getFile(){if(!(n in __f))throw new DOMException('x','NotFoundError');return new File([__f[n].b],n,{lastModified:__f[n].t})},async createWritable(){let p=[];return{async write(b){p.push(await b.arrayBuffer())},async close(){if(window.__guasto)throw Error('disco pieno');__f[n]={b:new Blob(p),t:(window.__t=(window.__t||0)+1)}},async abort(){}}}});
 window.showSaveFilePicker=async o=>mk('dati.json');window.showOpenFilePicker=async()=>[mk(window.__apri)];
 window.showDirectoryPicker=async()=>({async getFileHandle(n,o){if(!(n in __f)&&!o?.create)throw new DOMException('x','NotFoundError');return mk(n)}})}`;
const s = await scheda(); await s.apri(); if (SOLO) { await (await import('./prove/schermate.mjs')).default({ s, T, FINTO, PDFDocument, rgb }); await esci(0); }
console.log('Dipendenti');
ok(await s.js(`isSecureContext&&!!window.showSaveFilePicker&&!!window.showDirectoryPicker`), 'da file:// ci sono le finestre per salvare');
await s.clic('Importa da Excel'); await s.titolo('Importa');
await s.scrivi(`$('#dlg textarea')`, 'Cognome\tNome\tCodice fiscale\tCAP\nD\'Àmico\tNicolò\tXXXXXX00X00X000X\t00123\nŽižka\tŁukasz\tYYYYYY00Y00Y000Y\t04010\nFinto\tPaolo\t\t\n');
await s.dlg('Continua'); await s.titolo('Controlla'); await s.foto('1-colonne'); await s.dlg('Importa'); await s.titolo('finita'); await s.dlg('Ho capito');
pari(await s.js(`[dati.dipendenti.length,dati.categorie.at(-1).nome,dati.dipendenti[0].v[dati.categorie.at(-1).id]]`), [3, 'CAP', '00123'], 'incolla da Excel, con una categoria nuova e gli zeri iniziali');
await s.clic('Aggiungi dipendente'); await s.titolo('Nuovo'); await s.scrivi(`$('#dlg input')`, 'Prova'); await s.scrivi(`$('#dlg').querySelectorAll('input')[1]`, 'Lucia'); await s.dlg('Aggiungi');
const riga = t => `[...document.querySelectorAll('tbody tr')].find(r=>r.textContent.includes('${t}'))`;
await s.clicEl(riga('Lucia')); await s.titolo('Prova Lucia'); await s.scrivi(`$('#dlg').querySelectorAll('input')[1]`, 'Lucio'); await s.dlg('Salva le modifiche');
ok(await s.js(`$('tbody').textContent.includes('Lucio')`), 'aggiungi e modifica');
await s.clicEl(riga('Lucio')); await s.dlg('Elimina'); await s.titolo('Eliminare'); await s.dlg('Annulla'); pari(await s.js('dati.dipendenti.length'), 4, 'elimina chiede conferma e si può annullare');
await s.clicEl(riga('Lucio')); await s.dlg('Elimina'); await s.titolo('Eliminare'); await s.dlg('Elimina'); pari(await s.js('dati.dipendenti.length'), 3, 'elimina');
await s.clic('Aggiungi categoria'); await s.titolo('Nuova'); await s.scrivi(`$('#dlg input')`, 'nome'); await s.dlg('Va bene'); ok(await s.js(`$('#dlg').open`), 'due categorie con lo stesso nome non si possono fare'); await s.scrivi(`$('#dlg input')`, 'Telefono'); await s.dlg('Va bene');
await s.clic('Telefono', 'th'); await s.titolo('Categoria'); await s.scrivi(`$('#dlg input')`, 'Cellulare'); await s.dlg('Rinomina'); ok(await s.js(`dati.categorie.at(-1).nome==='Cellulare'`), 'aggiungi e rinomina categoria');
await s.clic('Cellulare', 'th'); await s.dlg('Elimina la categoria'); await s.titolo('Eliminare'); await s.dlg('Elimina'); ok(await s.js(`dati.categorie.length===7`), 'elimina categoria');
await s.scrivi(`$('#cerca')`, 'łuk'); await pausa(50); pari(await s.js(`document.querySelectorAll('tbody tr').length`), 1, 'ricerca'); await s.js(`$('#cerca').value=''; disegnaTabella()`);
pari(await s.js(`(async()=>leggiTabella(await testoDaFile(new File([new Uint8Array([67,59,78,13,10,34,65,59,34,34,66,34,59,78,105,99,111,108,242])],'a.csv'))))()`), [['C', 'N'], ['A;"B', 'Nicolò']], 'CSV di Excel italiano: punto e virgola, virgolette, accenti');

/* --- Excel --- */
const PROVE = path.join(QUI, 'prove'), excel = f => s.js(`leggiExcel(daB64('${fs.readFileSync(f).toString('base64')}').buffer)`), atteso = ['Rossi', 'Giulia', 'RSSGLI85C41X000X', '000042', '00123', '01/03/2021', '01/03/1985', '1.850,50 €', '3.701,00 €', '3331234567', '50%'];
{ const [i, p] = await excel(path.join(PROVE, 'personale-calcolato.xlsx')); pari([i.nome, p.nome], ['Istruzioni', 'Personale'], 'Excel: tutti i fogli visibili, non quello nascosto');
  const r = p.righe.find(r => r[0] === 'Rossi').slice(0, 11); r[8] = r[8].replace(/^3701$/, '3.701,00 €'); pari(r, atteso, 'Excel (scritto da LibreOffice): zeri iniziali, date, euro, percentuali, formule');
  ok(p.righe.find(r => r[0] === "D'Àmico")[6] === '01/02/1900' && p.righe.find(r => r[0] === 'Bianchi')[1] == null, 'Excel: date prima di marzo 1900 e celle vuote'); ok(p.dubbi.some(x => /^L5: errore di Excel/.test(x)), 'Excel: una cella con errore viene segnalata');
  const [, q] = await excel(path.join(PROVE, 'personale.xlsx')); pari(q.righe.find(r => r[0] === 'Rossi').slice(0, 8), atteso.slice(0, 8), 'Excel (scritto da openpyxl): stessi valori'); ok(q.dubbi.some(x => /^I4: formula senza risultato/.test(x)), 'Excel: una formula mai calcolata viene segnalata');
  const [, m] = await excel(path.join(PROVE, 'personale-1904.xlsx')); pari([m.righe.find(r => r[0] === 'Rossi')[5], m.righe.find(r => r[0] === 'Rossi')[6]], ['01/03/2021', '01/03/1985'], 'Excel: calendario 1904'); }
{ const casi = [[44256, 'dd/mm/yyyy', '01/03/2021'], [44256.5, 'dd/mm/yyyy hh:mm', '01/03/2021 12:00'], [44256, 'mmmm\\ yyyy', '01/03/2021'], [.75, 'h:mm', '18:00'], [1.5, '[h]:mm', '36:00'], [1, 'd/m/yyyy', '01/01/1900'], [59, 'd/m/yyyy', '28/02/1900'], [61, 'd/m/yyyy', '01/03/1900'], [60, 'd/m/yyyy', null], [-3, 'd/m/yyyy', null], [123, '00000', '00123'], [0, '000', '000'], [3331234567, '000\\ 0000000', '333 1234567'], [1234567.891, '#,##0.00', '1.234.567,89'], [1.005, '0.00', '1,01'], [-5.5, '#,##0.00;[Red]-#,##0.00', '-5,50'], [-5, '0;(0)', '(5)'], [0, '0;-0;"nessuno"', 'nessuno'], [.1 + .2, 'General', '0,3'], [12, '"Mod. "0', 'Mod. 12'], [2.5, '0.##', '2,5'], [3, '0.##', '3'], [.125, '0.0%', '12,5%'], [1e16, 'General', null], [1e16, '0', null], [1234, '0.00E+00', null], [.5, '# ?/?', null], [5, '[>3]0;0', null], [1500000, '0,,', null], [7, '@', '7'], [0, '_-* #,##0.00\\ "€"_-;-* #,##0.00\\ "€"_-;_-* "-"??\\ "€"_-;_-@_-', '- €'], [9.5, '_-* #,##0.00\\ "€"_-;-* #,##0.00\\ "€"_-', '9,50 €'], [8, null, null]];
  const v = await s.js(`${JSON.stringify(casi)}.map(([n,f])=>{const r=numeroExcel(n,f,false);return r.dubbio?null:pulisci(r.x)})`); casi.forEach((c, i) => assert.equal(v[i], c[2], `formato ${c[1]} con ${c[0]}`)); ok(true, `Excel: ${casi.length} formati di numero; quelli incerti restano vuoti e segnalati`); }
{ const b = fs.readFileSync(path.join(PROVE, 'personale.xlsx')), prova = async x => s.js(`leggiExcel(daB64('${Buffer.from(x).toString('base64')}').buffer).then(()=>'letto',e=>e.message)`);
  const guasto = Buffer.from(b), k = guasto.indexOf('xl/worksheets/sheet3.xml') + 300; guasto[k] ^= 1; assert.match(await prova(b.subarray(0, 3000)), /rovinato/); assert.match(await prova(guasto), /rovinato/); ok(true, 'Excel: file tagliato, o rovinato anche in un solo bit, rifiutato'); ok(/password/.test(await prova([0xd0, 0xcf, 0x11, 0xe0, ...Array(60).fill(0)])), 'Excel: file con password o .xls spiegato'); }
{ // dalla finestra vera: scelta del file, del foglio, riga dei titoli trovata, persone riconosciute
  const prima = await s.js('JSON.stringify(dati)'), scegli = async () => { await s.clic('Importa da Excel'); await s.titolo('Importa'); s.file = path.join(PROVE, 'personale-calcolato.xlsx'); await s.clicEl(`$('#dlg input[type=file]')`); await s.fino(`$('#dlg select')`); await s.js(`$('#dlg select').value='1'`); await s.dlg('Continua'); await s.titolo('Controlla'); };
  await scegli(); ok(await s.js(`$('#dlg select').value==='1'&&$('#dlg').textContent.includes('3 righe da importare')&&$('#dlg').textContent.includes('L5: errore')`), 'Excel: trova da solo la riga dei titoli e mostra le celle da controllare'); await s.foto('1b-excel');
  await s.dlg('Importa'); await s.titolo('ci sono già'); const t = await s.js(`$('#dlg').textContent`); ok(/2 persone nuove/.test(t) && /D'Àmico Nicolò\..*CAP: 00123 → 40121/.test(t), 'Excel: riconosce chi c\'è già e mostra cosa cambia'); await s.foto('1c-gia-presenti');
  await s.dlg('Annulla'); pari(await s.js('JSON.stringify(dati)'), prima, 'annullando non cambia niente, nemmeno le categorie');
  await scegli(); await s.dlg('Importa'); await s.titolo('ci sono già'); await s.dlg('Aggiorna e aggiungi'); await s.titolo('finita'); await s.dlg('Ho capito');
  const d = await s.js(`(()=>{const c=n=>dati.categorie.find(c=>uguali(c.nome,n)).id,p=dati.dipendenti.find(p=>nomeDi(p).startsWith("D'À"));return [dati.dipendenti.length,p.v[c('CAP')],p.v[c('codice fiscale')],p.v[c('Data assunzione')]]})()`); pari(d, [5, '40121', 'XXXXXX00X00X000X', '15/09/2019'], 'aggiorna senza duplicare, e una cella vuota non cancella il codice fiscale');
  await scegli(); await s.dlg('Importa'); await s.titolo('finita'); ok(await s.js(`$('#dlg').textContent.includes('non ho cambiato niente')&&dati.dipendenti.length===5`), 'la seconda volta non aggiunge nessuno'); await s.dlg('Ho capito');
  pari(await s.js(`(()=>{const [a,b,c]=dati.categorie.map(c=>c.id),r=confronta([{[a]:'Rossi',[b]:'Giulia',[c]:'ALTRO0000'},{[a]:'Verdi',[b]:'Ugo'},{[a]:'verdi',[b]:'ugo',[c]:'X1'}]);return [r.nuovi.length,r.incerti.length]})()`), [2, 1], 'omonimi con codice fiscale diverso sono due persone; righe doppie e diverse vengono segnalate');
  await s.js(`dati=JSON.parse(${JSON.stringify(prima)});cambiato();disegnaTabella()`); }
await s.foto('2-dipendenti');

console.log('Moduli');
await s.clic('Moduli', 'nav'); s.file = ROTTO; await s.clicEl(`$('#bNuovo')`); await s.titolo('non si può usare'); await s.dlg('Ho capito'); pari(await s.js('dati.modelli.length'), 0, 'un PDF rotto viene rifiutato');
s.file = MODULO; await s.clicEl(`$('#bNuovo')`); await s.titolo('Nuovo modulo'); await s.dlg('Va bene'); await s.fino(`document.querySelectorAll('#tavolo .pag').length===5`); ok(true, 'PDF di 5 pagine aperto');
const pagina = async p => { await s.js(`$('#tavolo .pag[data-p="${p}"]').scrollIntoView({block:'start'})`); return s.js(`(()=>{const r=$('#tavolo .pag[data-p="${p}"] canvas').getBoundingClientRect(); return [r.x,r.y,r.width,r.height]})()`); };
const R = [.2, .1, .7, .14], disegna = async (p, r = R) => { const [x, y, w, h] = await pagina(p); await s.trascina([x + w * r[0], y + h * r[1]], [x + w * r[2], y + h * r[3]]); };
for (let p = 0; p < 5; p++) { await disegna(p); await s.clic('Cognome', '#scelte'); await s.clic('Nome', '#scelte'); }
pari(await s.js(`modello().campi.map(f=>[f.pag,f.parti.length])`), [0, 1, 2, 3, 4].map(p => [p, 2]), 'un rettangolo col mouse su ogni pagina, Cognome + Nome');
await disegna(0, [.2, .2, .8, .23]); await s.clic('Codice fiscale', '#scelte');
await disegna(0, [.2, .3, .23, .32]); await s.clic('Una X, sempre', '#scelte');
await disegna(0, [.5, .3, .8, .33]); await s.scrivi(`$('#scelte input[placeholder]')`, 'Roma,'); await s.clic('Data di oggi', '#scelte'); pari(await s.js('campoScelto().parti.map(p=>p.t)'), ['testo', 'oggi'], 'testo fisso, poi data di oggi con un solo clic');
{ // sposta, ridimensiona, elimina
  await disegna(0, [.2, .36, .4, .39]); const [x, y, w, h] = await pagina(0), a = await s.js('campoScelto().r'); await s.trascina([x + w * .3, y + h * .375], [x + w * .4, y + h * .4]); const b = await s.js('campoScelto().r');
  ok(Math.abs(b[0] - a[0] - 59.5) < 1.5 && Math.abs(a[1] - b[1] - 21) < 1.5 && Math.abs((b[2] - b[0]) - (a[2] - a[0])) < .1, 'sposta col mouse');
  const q = await s.dove(`$('.m.on i[data-a=se]')`); await s.trascina([q.x, q.y], [q.x + w * .1, q.y + h * .02]); const c = await s.js('campoScelto().r'); ok(Math.abs(c[2] - b[2] - 59.5) < 7 && Math.abs(b[1] - c[1] - 16.8) < 7 && Math.abs(c[0] - b[0]) < .1 && Math.abs(c[3] - b[3]) < .1, 'ridimensiona col mouse'); await s.foto('3-moduli');
  await s.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 }); pari(await s.js('modello().campi.length'), 8, 'elimina con Canc');
}
await disegna(0, [.2, .42, .23, .44]); await s.clic('Una X che scelgo quando compilo…', '#scelte'); await s.titolo('Una X che'); await s.scrivi(`$('#dlg input')`, 'Coniuge a carico'); await s.dlg('Va bene');
await disegna(0, [.5, .42, .8, .45]); await s.clic('Una data che scelgo quando compilo…', '#scelte'); await s.titolo('Una data'); await s.scrivi(`$('#dlg input')`, 'Inizio contratto'); await s.dlg('Va bene');
pari(await s.js(`modello().campi.slice(-2).map(f=>f.parti)`), [[{ t: 'sceltaX', nome: 'Coniuge a carico' }], [{ t: 'sceltaData', nome: 'Inizio contratto' }]], 'crocetta e data da scegliere, con un nome');
console.log('Compila');
await s.clic('Compila', 'nav'); await s.clic("D'Àmico Nicolò", '#persone'); await s.fino('pronto'); await s.foto('4-compila');
const esporta = async f => { fs.writeFileSync(f, Buffer.from(await s.js(`aB64(new Blob([pronto.bytes]))`), 'base64')); return f; }, F = await esporta(path.join(T, 'a.pdf'));
pari(await s.js(`document.querySelectorAll('#risultato .pag').length`), 5, 'il risultato mostra tutte le pagine');
for (let p = 1; p < 5; p++) { const r = inchiostro(F, p + 1); ok(r[0] >= R[0] - .004 && r[0] < R[0] + .02 && r[1] >= R[1] - .003 && r[3] <= R[3] + .003 && r[2] < R[2] && r.largo > 4 && Math.abs((r[1] + r[3]) / 2 - .12) < .012, `pagina ${p + 1} (${JSON.stringify(PAGINE[p])}): testo nel rettangolo, dritto, da sinistra`); }
const testi = execFileSync('pdftotext', ['-layout', '-cropbox', F, '-']).toString().split('\f'); for (let p = 0; p < 5; p++) ok(testi[p].includes("D'Àmico Nicolò"), `pagina ${p + 1}: accenti leggibili nel PDF`);
{ const oggi = new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }); ok(testi[0].includes('Roma, ' + oggi), 'testo fisso e data');
  const parole = [...execFileSync('pdftotext', ['-bbox', '-f', 1, '-l', 1, F, '-']).toString().matchAll(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</g)].map(m => [...m.slice(1, 5).map(Number), m[5]]);
  const nome = parole.find(w => w[4].includes('mico')); ok(nome && nome[0] > 595 * .2 && nome[0] < 595 * .2 + 4 && Math.abs((nome[1] + nome[3]) / 2 - 842 * .12) < 5, 'pagina 1: nome nel punto giusto');
  const cf = parole.find(w => w[4] === 'XXXXXX00X00X000X'), rq = await s.js(`modello().campi.find(f=>f.pag===0&&f.parti.length===1&&f.parti[0].t==='cat').r`); ok(cf && Math.abs(rq[0] - 119) < 2 && cf[0] - rq[0] > 0 && cf[0] - rq[0] < 4 && Math.abs(842 - (cf[1] + cf[3]) / 2 - (rq[1] + rq[3]) / 2) < 3, 'codice fiscale nel suo rettangolo');
  const x = parole.find(w => w[4] === 'X' && Math.abs((w[1] + w[3]) / 2 - 842 * .31) < 5 && w[0] < 595 * .24); ok(x && Math.abs((x[0] + x[2]) / 2 - 595 * .215) < 2, 'la X è al centro della casella'); }
await s.clic('Žižka Łukasz', '#persone'); await s.fino('pronto'); ok(execFileSync('pdftotext', [await esporta(path.join(T, 'b.pdf')), '-']).toString().includes('Žižka Łukasz'), 'caratteri fuori dai font PDF standard');
await s.clic('Finto Paolo', '#persone'); await s.fino('pronto'); ok(await s.js(`$('#problemi').textContent.includes('Manca: Codice fiscale')`), 'segnala i dati mancanti');
const lungo = await s.js(`(async()=>{const m={...modello(),campi:[{...modello().campi[0],r:[100,700,160,715]}]}; const p={v:{[dati.categorie[0].id]:'Cognomelunghissimo-Doppiocognome 中'}}; const r=await compila(m,p,nessunaScelta()); return {a:r.avvisi, b:await aB64(new Blob([r.bytes]))}})()`); fs.writeFileSync(path.join(T, 'l.pdf'), Buffer.from(lungo.b, 'base64'));
{ const r = inchiostro(path.join(T, 'l.pdf'), 1); ok(r[0] * 595 >= 99 && r[2] * 595 <= 161.5, 'un testo lungo si rimpicciolisce e resta dentro'); ok(lungo.a.some(x => x.includes('中')) && lungo.a.some(x => /molto piccolo/.test(x)), 'segnala caratteri impossibili e testo minuscolo'); }

{ // PDF compilabile con campi bianchi opachi: il testo si vede e gli altri campi restano; PDF protetto: spiegato
  const d = await PDFDocument.create(), g = d.addPage([595, 842]); for (const [n, y] of [['uno', 700], ['due', 600]]) d.getForm().createTextField(n).addToPage(g, { x: 100, y, width: 200, height: 20, backgroundColor: rgb(1, 1, 1), borderWidth: 1 });
  const f = path.join(T, 'comp.pdf'); fs.writeFileSync(f, await d.save()); const b = await s.js(`(async()=>{const c=modello().campi[0]; const r=await compila({pdf:'${fs.readFileSync(f).toString('base64')}',campi:[{...c,r:[98,698,302,722]}]},dati.dipendenti[0],nessunaScelta()); return aB64(new Blob([r.bytes]))})()`);
  fs.writeFileSync(f, Buffer.from(b, 'base64')); const i = raster(f, 1), scuri = (x1, y1, x2, y2) => { let n = 0; for (let y = y1; y < y2; y++) for (let x = x1; x < x2; x++) if (i.d[y * i.w + x] < 100) n++; return n; }, px = v => Math.round(v * 100 / 72);
  ok(scuri(px(104), px(842 - 717), px(200), px(842 - 703)) > 60, 'PDF compilabile: il campo originale non copre il testo'); pari((await PDFDocument.load(fs.readFileSync(f))).getPage(0).node.Annots().size(), 1, 'gli altri campi del PDF restano');
  const p = path.join(T, 'protetto.pdf'); execFileSync('gs', ['-q', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pdfwrite', '-sOwnerPassword=prova', '-dEncryptionR=3', '-dKeyLength=128', '-dPermissions=-3904', '-o', p, MODULO]);
  await s.clic('Moduli', 'nav'); s.file = p; await s.clicEl(`$('#bNuovo')`); await s.titolo('non si può usare'); ok(await s.js(`$('#dlg').textContent.includes('protetto')`), 'PDF protetto: rifiutato con una spiegazione'); await s.dlg('Ho capito'); await s.clic('Compila', 'nav'); await s.fino('pronto'); }

{ // crocetta e data scelte quando si compila
  const pdf = async () => { await s.fino('pronto'); return execFileSync('pdftotext', ['-f', 1, '-l', 1, '-layout', await esporta(path.join(T, 's.pdf')), '-']).toString(); }, x = t => (t.match(/(^|\s)X(?=\s|$)/g) || []).length;
  await s.clic("D'Àmico Nicolò", '#persone'); let t = await pdf(); ok(x(t) === 1 && await s.js(`$('#problemi').textContent.includes('Manca la data: Inizio contratto')`), 'senza scelte: nessuna crocetta in più, e la data mancante è segnalata');
  await s.js(FINTO); await s.clicEl(`$('#bPdf')`); await s.titolo('Manca una data'); await s.dlg('Torna indietro'); pari(await s.js('Object.keys(__f)'), [], 'con la data vuota chiede prima di salvare');
  await s.clicEl(`$('#scelteC input[type=checkbox]')`); await s.js(`(()=>{const i=$('#scelteC input[type=date]');i.value='2027-01-15';i.dispatchEvent(new Event('input'))})()`); t = await pdf(); ok(x(t) === 2 && t.includes('15/01/2027') && await s.js(`!$('#problemi').textContent.includes('data')`), 'crocetta e data scelta compaiono nel PDF'); ok(await s.js(`$('#scelteC').textContent.includes('15 gennaio 2027')`), 'la data scelta è scritta per esteso'); await s.foto('4b-scelte');
  const i = inchiostro(path.join(T, 's.pdf'), 1); ok(Math.abs(i[3] - .44) < .02, 'nel punto disegnato');
  await s.clicEl(`$('#bPdf')`); await s.fino(`__f['dati.json']`); ok(await s.js(`!$('#dlg').open`), 'con la data scelta salva senza altre domande'); await s.js(`delete __f['dati.json']`);
  await s.clic('Finto Paolo', '#persone'); await s.fino('pronto'); ok(await s.js(`!$('#scelteC input[type=checkbox]').checked&&!$('#scelteC input[type=date]').value`), 'passando a un\'altra persona le scelte ripartono da zero');
  await s.js(`$('#scelteC input[type=date]').value='2027-01-15';scelteOra.data['Inizio contratto']='';$('#scelteC input[type=date]').value='0202-01-15';$('#scelteC input[type=date]').dispatchEvent(new Event('input'))`); await s.fino('pronto'); pari(await s.js('pronto.vuote'), ['Inizio contratto'], 'una data impossibile (anno 0202) conta come mancante'); await s.js(`scelteDi='';disegnaCompila()`); await s.fino('pronto'); }

console.log('Salvataggio');
await s.js(FINTO); await s.clicEl(`$('#tutti')`); await s.js(`__f["Modulo prova - Finto Paolo.pdf"]={b:new Blob(['vecchio']),t:1}`); await s.clicEl(`$('#bMolti')`); await s.titolo('Scelte per 3 persone'); ok(await s.js(`$('#dlg').textContent.includes('Le stesse scelte valgono per tutte le 3 persone')`), 'più persone: dice che le scelte valgono per tutte'); await s.dlg('Continua'); await s.titolo('Manca una data'); await s.dlg('Torna indietro'); pari(await s.js('Object.keys(__f).length'), 1, 'più persone: senza data non salva niente da solo');
await s.clicEl(`$('#bMolti')`); await s.titolo('Scelte per'); await s.foto('5a-scelte-per-tutti'); await s.js(`(()=>{const i=$('#dlg input[type=date]');i.value='2027-02-01';i.dispatchEvent(new Event('input'))})()`); await s.clicEl(`$('#dlg input[type=checkbox]')`); await s.dlg('Continua'); await s.titolo('Fatto'); await s.foto('5-molti'); await s.dlg('Ho capito');
pari(await s.js(`Object.keys(__f).sort()`), ["Modulo prova - D'Àmico Nicolò.pdf", 'Modulo prova - Finto Paolo (2).pdf', 'Modulo prova - Finto Paolo.pdf', 'Modulo prova - Žižka Łukasz.pdf'], 'più persone insieme, senza sostituire file esistenti');
ok(await s.js(`__f["Modulo prova - Finto Paolo.pdf"].b.text().then(t=>t==='vecchio')`), 'il file che c\'era è intatto');
await s.js('window.__guasto=true'); await s.clicEl(`$('#bSalva')`); await s.titolo('Dati non salvati'); ok(await s.js('modificato'), 'se la scrittura fallisce lo dice, e i dati restano da salvare'); await s.dlg('Ho capito'); await s.js('window.__guasto=false');
await s.clicEl(`$('#bSalva')`); await s.fino('!modificato'); const salvato = await s.js(`__f['dati.json'].b.text()`); pari(JSON.parse(salvato), await s.js('dati'), 'il file salvato contiene tutto');
await s.js(`__f['dati.json'].t=999`); await s.clicEl(`$('#bSalva')`); await s.titolo('Il file è cambiato'); await s.dlg('Annulla'); ok(await s.js(`__f['dati.json'].t===999`), 'non sostituisce un file cambiato da altri senza chiedere');
const prima = await s.js('JSON.stringify(dati)'); await s.js(`__f['rotto.json']={b:new Blob([${JSON.stringify(salvato.slice(0, 900))}]),t:1};window.__apri='rotto.json'`); await s.clicEl(`$('#bApri')`); await s.titolo('non si può aprire'); await s.foto('6-rotto'); await s.dlg('Ho capito');
ok(await s.js('JSON.stringify(dati)') === prima && await s.js(`nomeFile==='dati.json'&&__f['rotto.json'].b.size>800`), 'file rovinato: dati, file scelto e file rovinato restano com\'erano');
await s.quieto(); await s.apri(); ok(await s.js('JSON.stringify(dati)') === prima && await s.js(`!modificato&&nomeFile==='dati.json'`), 'dopo aver riaperto l\'app ci sono tutti i dati');
await s.clic('Aggiungi dipendente'); await s.titolo('Nuovo'); await s.scrivi(`$('#dlg input')`, 'Nuovissimo'); await s.dlg('Aggiungi'); await s.quieto(); s.uscita = null; await s.apri(); pari(s.uscita, 'beforeunload', 'avvisa prima di chiudere con modifiche non salvate'); ok(await s.js(`modificato&&dati.dipendenti.length===4`), 'le modifiche non salvate si ritrovano, segnate come tali');
{ const z = await scheda(); await z.apri(); await z.js(`dati.dipendenti.pop();cambiato()`); await z.quieto(); await s.js('cambiato()'); await s.fino('copiaFerma'); ok(await s.js(`!$('#avviso').hidden`), 'due finestre aperte: la seconda non copre la prima, e avvisa'); await z.js(`modificato=false;copiaInAttesa=false`); await z.cmd('Page.navigate', { url: 'about:blank' }); await s.cmd('Page.bringToFront'); }
await s.js(`modificato=false;copiaInAttesa=false`); await s.apri(); await s.js(`(async()=>{const c=await Archivio.leggiCopia();await Archivio.scriviCopia({...c,testo:'{"app":"mod'});modificato=false})()`); await s.apri(); await s.foto('7-copia-rovinata');
ok(await s.js(`(async()=>{const d=await Archivio.db();const k=await new Promise(r=>{const q=d.transaction('copia').objectStore('copia').getAllKeys();q.onsuccess=()=>r(q.result)});return k.some(x=>x.startsWith('rovinata-'))&&!$('#avviso').hidden})()`), 'copia automatica rovinata: messa da parte e segnalata');
await s.js(FINTO); await s.js(`__f['buono.json']={b:new Blob([${JSON.stringify(salvato)}]),t:1};window.__apri='buono.json'`); await s.clicEl(`$('#bApri')`); await s.fino(`nomeFile==='buono.json'`); pari(await s.js('dati'), JSON.parse(salvato), 'il file salvato si riapre identico');
{ const v1 = fs.readFileSync(path.join(PROVE, 'dati-versione-1.json'), 'utf8'), o = JSON.parse(v1); assert.ok(o.versione === 1 && o.modelli[0].campi.some(f => f.caselle)); await s.js(`__f['vecchio.json']={b:new Blob([${JSON.stringify(v1)}]),t:1};window.__apri='vecchio.json'`); await s.clicEl(`$('#bApri')`); await s.fino(`nomeFile==='vecchio.json'`);
  const n = await s.js('dati'); for (const m of o.modelli) for (const f of m.campi) delete f.caselle; o.versione = 2; pari(n, o, 'un file della versione precedente si apre con tutto dentro'); await s.clic('Compila', 'nav'); await s.clic("D'Àmico Nicolò", '#persone'); await s.fino('pronto'); ok(execFileSync('pdftotext', [await esporta(path.join(T, 'v1.pdf')), '-']).toString().includes('XXXXXX00X00X000X'), 'e i suoi moduli si compilano ancora'); }
pari(rete, [], 'nessuna richiesta in rete'); pari(errori, [], 'nessun errore nella console');
console.log(`\nTutto bene: ${fatte} controlli.`); await esci(0);
