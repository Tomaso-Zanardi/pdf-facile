'use strict';
/* ---------- piccoli aiuti ---------- */
const $ = s => document.querySelector(s);
function el(tag, props = {}, ...figli) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v; else if (k === 'style') n.style.cssText = v;
    else if (k in n) n[k] = v; else n.setAttribute(k, v);
  }
  n.append(...figli.flat().filter(f => f != null));
  return n;
}
const nuovoId = () => 'i' + crypto.getRandomValues(new Uint32Array(2)).join('');
const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
const daB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aB64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const pulisci = s => String(s ?? '').normalize('NFC').replace(/[\s\u0000-\u001f\u007f\u200b\ufeff]+/g, ' ').trim();
const uguali = (a, b) => pulisci(a).toLowerCase() === pulisci(b).toLowerCase();

/* Finestra di dialogo: restituisce il valore del pulsante, null se si annulla.
   Un'azione con "prima" può restituire false per tenere aperta la finestra. */
let coda = Promise.resolve();
function chiedi(titolo, corpo, azioni, largo) {
  const una = () => new Promise(ok => {
    const d = $('#dlg'); let esito = null;
    d.className = largo ? 'largo' : '';
    d.replaceChildren(el('h2', { textContent: titolo }), el('div', { class: 'cd' }, ...[corpo].flat().map(c => typeof c === 'string' ? el('p', { textContent: c }) : c)),
      el('div', { class: 'pd' }, azioni.map(a => el('button', { textContent: a.t, class: a.c || '', onclick: () => { if (a.prima && a.prima() === false) return; esito = a.v ?? null; d.close(); } }))));
    d.onclose = () => ok(esito);
    d.onkeydown = e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); d.querySelector('.pd .a')?.click(); } };
    d.showModal();
    (d.querySelector('.cd input:not([type=checkbox]):not([type=file]),.cd textarea') || d.querySelector('.pd button')).focus();
  });
  return coda = coda.then(una, una);
}
const ANNULLA = { t: 'Annulla' };
const avvisa = (titolo, ...testo) => chiedi(titolo, testo, [{ t: 'Ho capito', c: 'a' }]);
async function chiediTesto(titolo, etichetta, valore, controllo) {
  const i = el('input', { value: valore }), err = el('p', { class: 'err', role: 'alert' });
  const si = await chiedi(titolo, [el('label', { class: 'campo' }, etichetta, i), err], [ANNULLA, { t: 'Va bene', c: 'a', v: true, prima: () => { const e = pulisci(i.value) ? controllo?.(pulisci(i.value)) : 'Scrivi un nome.'; err.textContent = e || ''; return !e; } }]);
  return si ? pulisci(i.value) : null;
}

/* ---------- dati ---------- */
const vuoti = () => ({ app: 'moduli', versione: 2, categorie: ['Cognome', 'Nome', 'Codice fiscale', 'Indirizzo', 'Città', 'Data assunzione'].map(nome => ({ id: nuovoId(), nome })), dipendenti: [], modelli: [] });
/* Controllo severo: se qualcosa non torna si rifiuta tutto il file, senza scartare pezzi in silenzio. */
function leggi(testo) {
  let d; try { d = JSON.parse(testo); } catch { throw Error('Il contenuto è rovinato o incompleto.'); }
  const no = m => { throw Error(m); }, id = x => typeof x === 'string' && /^i\d+$/.test(x);
  if (d?.app !== 'moduli') no('Non è un file di dati di questa app.');
  if (d.versione === 1) { for (const m of Array.isArray(d.modelli) ? d.modelli : []) for (const c of Array.isArray(m?.campi) ? m.campi : []) if (c) delete c.caselle; d.versione = 2; }   // la prima versione aveva una lettera per quadratino
  if (d.versione !== 2) no('È stato creato con una versione più nuova dell\'app.');
  const lista = x => Array.isArray(x) && new Set(x.map(y => y?.id)).size === x.length && x.every(y => id(y?.id));
  if (!lista(d.categorie) || !lista(d.dipendenti) || !lista(d.modelli)) no('Alcune parti del file mancano.');
  const cat = new Set(d.categorie.map(c => c.id));
  if (!d.categorie.every(c => typeof c.nome === 'string')) no('Le categorie sono rovinate.');
  if (!d.dipendenti.every(p => p.v && typeof p.v === 'object' && Object.entries(p.v).every(([k, v]) => cat.has(k) && typeof v === 'string'))) no('I dati dei dipendenti sono rovinati.');
  const parte = p => p && (p.t === 'cat' ? cat.has(p.id) : p.t === 'testo' ? typeof p.v === 'string' : p.t === 'sceltaX' || p.t === 'sceltaData' ? typeof p.nome === 'string' && !!p.nome : p.t === 'oggi' || p.t === 'x');
  if (!d.modelli.every(m => typeof m.nome === 'string' && typeof m.pdf === 'string' && lista(m.campi) && m.campi.every(c =>
    Number.isInteger(c.pag) && c.pag >= 0 && Array.isArray(c.r) && c.r.length === 4 && c.r.every(Number.isFinite) && c.max > 0 && Array.isArray(c.parti) && c.parti.every(parte)))) no('I moduli sono rovinati.');
  return d;
}
let dati = vuoti(), modificato = false, contatore = 0;
let file = null, nomeFile = '', impronta = null;   // il file su disco e com'era quando l'abbiamo letto o scritto
const nomeDi = p => pulisci(dati.categorie.slice(0, 2).map(c => p.v[c.id] || '').join(' ')) || 'Senza nome';
const inOrdine = () => [...dati.dipendenti].sort((a, b) => nomeDi(a).localeCompare(nomeDi(b), 'it'));
const cerca = q => { q = pulisci(q).toLowerCase(); return inOrdine().filter(p => !q || dati.categorie.some(c => (p.v[c.id] || '').toLowerCase().includes(q))); };

/* ---------- archivio: tutto ciò che tocca il disco sta qui ---------- */
const TIPO_DATI = [{ description: 'Dati di Moduli', accept: { 'application/json': ['.json'] } }];
const TIPO_PDF = [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }];
const improntaDi = f => ({ size: f.size, lastModified: f.lastModified });
const Archivio = {
  _db: null, rev: 0,
  db() {
    return this._db ||= new Promise((ok, no) => { const r = indexedDB.open('moduli', 1); r.onupgradeneeded = () => r.result.createObjectStore('copia'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  },
  async leggiCopia() {
    const db = await this.db();
    return new Promise((ok, no) => { const r = db.transaction('copia').objectStore('copia').get('corrente'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  },
  /* Scrive solo se nessun'altra finestra ha scritto nel frattempo: errore 'altra' in quel caso. */
  async scriviCopia(valore, chiave = 'corrente') {
    const db = await this.db(), prova = v => new Promise((ok, no) => {
      const t = db.transaction('copia', 'readwrite', { durability: 'strict' }), s = t.objectStore('copia'); let altra = false;
      const g = s.get('corrente');
      g.onsuccess = () => { if (chiave === 'corrente' && (g.result?.rev || 0) !== this.rev) { altra = true; t.abort(); return; } try { s.put({ ...v, rev: this.rev + 1 }, chiave); } catch (e) { no(e); t.abort(); } };
      t.oncomplete = () => { if (chiave === 'corrente') this.rev++; ok(); }; t.onabort = t.onerror = () => no(altra ? Error('altra') : t.error);
    });
    try { await prova(valore); } catch (e) { if (e.name !== 'DataCloneError') throw e; await prova({ ...valore, file: null }); }
  },
  scarica(blob, nome) { const u = URL.createObjectURL(blob); el('a', { href: u, download: nome }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); },
  /* Scrive e rilegge: il salvataggio vale solo se sul disco c'è davvero lo stesso contenuto. */
  async scrivi(h, blob) {
    const w = await h.createWritable();
    try { await w.write(blob); await w.close(); } catch (e) { await w.abort?.().catch(() => { }); throw e; }
    const f = await h.getFile(), a = new Uint8Array(await f.arrayBuffer()), b = new Uint8Array(await blob.arrayBuffer());
    if (a.length !== b.length || !a.every((x, i) => x === b[i])) throw Error('Il file scritto non corrisponde.');
    return f;
  },
  async permesso(h) { return !h.queryPermission || await h.queryPermission({ mode: 'readwrite' }) === 'granted' || await h.requestPermission({ mode: 'readwrite' }) === 'granted'; },
  scegliFile(input) { return new Promise(ok => { input.value = ''; input.onchange = () => ok(input.files[0] || null); input.oncancel = () => ok(null); input.click(); }); },
};
const annullato = e => e?.name === 'AbortError';

/* Dentro il programma per Windows c'è un file dei dati vero, che si salva da solo a ogni modifica. */
const PROG = window.programma;
const chiediProg = async p => { const r = await p; if (r.errore) throw Object.assign(Error(r.testo), { name: r.errore === 'ENOENT' ? 'NotFoundError' : 'NotReadableError' }); return r.ok; };
if (PROG) Object.assign(Archivio, {
  ultimo: null,   // il contenuto del file come lo conosciamo: se sul disco è diverso, qualcun altro l'ha cambiato
  async leggiCopia() {
    const r = await chiediProg(PROG.ricordato()); file = { percorso: r.percorso }; nomeFile = r.nome;
    if (r.primaVolta) {
      const testo = JSON.stringify(dati); await chiediProg(PROG.scrivi(r.percorso, testo)); await chiediProg(PROG.ricorda(r.percorso)); this.ultimo = testo;
      return null;
    }
    const testo = await chiediProg(PROG.leggi(r.percorso)); this.ultimo = testo;
    return { testo, file, nomeFile, rev: 0, modificato: false };
  },
  async scriviCopia(valore, chiave = 'corrente') {
    if (chiave !== 'corrente') throw Error('rovinato');   // il file rovinato resta com'è
    if (await chiediProg(PROG.leggi(file.percorso)) !== this.ultimo) throw Error('altra');
    const punto = contatore; await chiediProg(PROG.scrivi(file.percorso, valore.testo)); this.ultimo = valore.testo;
    if (contatore === punto) modificato = false; mostraStato();
  },
});
async function salvaUnaCopia() {
  try {
    const r = await chiediProg(PROG.nuovo()); if (!r) return;
    if (r.percorso === file?.percorso && !copiaFerma) return avvisa('È già salvato', 'Questo è il file che il programma aggiorna da solo. Per una copia scegli un altro nome o un\'altra cartella.');
    const testo = JSON.stringify(dati); await chiediProg(PROG.scrivi(r.percorso, testo));
    if (!copiaFerma) return avvisa('Copia salvata', `La copia è in ${r.percorso}. Il programma continua a usare ${file.percorso}.`);
    file = { percorso: r.percorso }; nomeFile = r.nome; Archivio.ultimo = testo; await chiediProg(PROG.ricorda(r.percorso));   // il vecchio file dava problemi: si continua da questo
    copiaFerma = ''; modificato = false; $('#avviso').hidden = true; mostraStato();
  } catch (e) { avvisa('Copia non salvata', 'Non sono riuscito a scrivere il file. Prova in un\'altra cartella.', String(e.message || e)); }
}
async function apriDatiProg() {
  let r; try { r = await chiediProg(PROG.apri()); } catch (e) { return avvisa('Questo file non si può aprire', String(e.message || e)); }
  if (!r) return;
  let d; try { d = leggi(r.testo); } catch (e) { return avvisa('Questo file non si può aprire', e.message, 'Non ho cambiato niente.'); }
  if (modificato && !await chiedi('Hai modifiche non salvate', 'Se apri un altro file, le modifiche fatte qui si perdono.', [{ t: 'Torna indietro', c: 'a' }, { t: 'Apri lo stesso', c: 'via', v: true }])) return;
  clearTimeout(timerCopia); await codaCopia; copiaInAttesa = false;
  dati = d; file = { percorso: r.percorso }; nomeFile = r.nome; Archivio.ultimo = r.testo; copiaFerma = ''; modificato = false; contatore++;
  await chiediProg(PROG.ricorda(r.percorso)).catch(() => { }); $('#avviso').hidden = true; azzeraViste(); mostraStato(); mostra(vista);
}

let copiaFerma = '', timerCopia, codaCopia = Promise.resolve(), copiaInAttesa = false;
function salvaCopia() {
  clearTimeout(timerCopia); if (copiaFerma) return codaCopia;
  copiaInAttesa = true;
  timerCopia = setTimeout(() => { codaCopia = codaCopia.then(async () => {
    if (copiaFerma) return;
    try { await Archivio.scriviCopia({ testo: JSON.stringify(dati), file, nomeFile, impronta, modificato }); copiaInAttesa = false; }
    catch (e) {
      copiaFerma = PROG ? (e.message === 'altra' ? `Il file ${file.percorso} è stato cambiato da un altro programma: non l'ho toccato. Premi «Salva una copia» per conservare quello che vedi, oppure «Apri dati» per usare l'altro.` : `Non riesco a salvare in ${file.percorso}. Premi «Salva una copia» e scegli un'altra cartella.`) : e.message === 'altra' ? 'I dati sono cambiati in un\'altra finestra di questa app. Usa una finestra sola: qui la copia automatica è ferma.' : 'La copia automatica nel browser non funziona. Salva spesso i dati nel tuo file.';
      mostraAvviso(copiaFerma);
    }
  }); }, 200);
}
function cambiato() { modificato = true; contatore++; mostraStato(); salvaCopia(); }
function mostraStato() {
  const s = $('#stato'); s.className = modificato && !(PROG && !copiaFerma) ? 'no' : '';
  if (PROG) { s.textContent = copiaFerma ? (modificato ? 'Modifiche non salvate' : '') : modificato ? 'Sto salvando…' : `Tutto salvato in ${nomeFile}`; return; }
  s.textContent = modificato ? (nomeFile ? `Modifiche non ancora salvate in ${nomeFile}` : 'Non ancora salvato in un file') : nomeFile ? `Tutto salvato in ${nomeFile}` : '';
}
function mostraAvviso(testo, ...pulsanti) { const a = $('#avviso'); a.hidden = !testo; a.replaceChildren(el('span', { textContent: testo || '' }), ...pulsanti, el('button', { textContent: 'Chiudi', onclick: () => { a.hidden = true; } })); }

async function salvaDati(comeNuovo = false) {
  if (PROG) return salvaUnaCopia();
  const nomeProposto = `dati-moduli-${new Date().toLocaleDateString('sv')}.json`;
  try {
    let h = comeNuovo ? null : file;
    if (h) {
      if (!await Archivio.permesso(h)) return avvisa('Dati non salvati', 'Il browser non ha il permesso di scrivere nel file. Premi di nuovo «Salva dati» e scegli di consentire le modifiche.');
      let f = null; try { f = await h.getFile(); } catch { }
      if (!f) {
        if (!await chiedi('Il file non si trova più', `${nomeFile} è stato spostato, rinominato o eliminato. Vuoi salvare i dati in un nuovo file?`, [ANNULLA, { t: 'Salva in un nuovo file', c: 'a', v: true }])) return;
        h = null;
      } else if (impronta && (f.size !== impronta.size || f.lastModified !== impronta.lastModified)) {
        const r = await chiedi('Il file è cambiato', [`${nomeFile} è stato modificato fuori da questa finestra. Se lo sostituisci, quelle modifiche si perdono.`], [ANNULLA, { t: 'Sostituisci', c: 'via', v: 'si' }, { t: 'Salva in un nuovo file', c: 'a', v: 'nuovo' }]);
        if (!r) return; if (r === 'nuovo') h = null;
      }
    }
    if (!h && window.showSaveFilePicker) h = await window.showSaveFilePicker({ suggestedName: nomeProposto, types: TIPO_DATI });
    const punto = contatore, blob = new Blob([JSON.stringify(dati)], { type: 'application/json' });
    if (h) { const f = await Archivio.scrivi(h, blob); file = h; nomeFile = f.name; impronta = improntaDi(f); }
    else { Archivio.scarica(blob, nomeProposto); nomeFile = nomeProposto + ' (cartella Download)'; }
    modificato = contatore !== punto; mostraStato(); salvaCopia();
  } catch (e) { if (!annullato(e)) avvisa('Dati non salvati', 'Non sono riuscito a scrivere il file. I dati sono ancora qui: prova a salvarli in un\'altra cartella.', String(e.message || e)); }
}
async function apriDati() {
  if (PROG) return apriDatiProg();
  try {
    if (modificato && !await chiedi('Hai modifiche non salvate', 'Se apri un altro file, le modifiche fatte qui si perdono.', [{ t: 'Torna indietro', c: 'a' }, { t: 'Apri lo stesso', c: 'via', v: true }])) return;
    let h = null, f;
    if (window.showOpenFilePicker) { [h] = await window.showOpenFilePicker({ types: TIPO_DATI }); f = await h.getFile(); } else f = await Archivio.scegliFile($('#fDati'));
    if (!f) return;
    let d; try { d = leggi(await f.text()); } catch (e) { return avvisa('Questo file non si può aprire', e.message, 'Non ho cambiato niente: il file è rimasto com\'era e i dati che avevi qui ci sono ancora.'); }
    dati = d; file = h; nomeFile = f.name; impronta = improntaDi(f); modificato = false; contatore++; azzeraViste(); mostraStato(); salvaCopia(); mostra(vista);
  } catch (e) { if (!annullato(e)) avvisa('Questo file non si può aprire', String(e.message || e)); }
}
function doveSono() {
  if (PROG) return avvisa('Dove sono i miei dati?', `Il programma salva da solo ogni modifica in ${file.percorso}. Il file contiene i dipendenti e i moduli preparati.`,
    'Nella cartella «copie», accanto al file, trovi una copia per ognuno degli ultimi giorni in cui hai fatto modifiche.',
    'Il file non è protetto da password: chi può usare questo computer con il tuo nome utente può leggerlo. Tienine ogni tanto una copia in un posto sicuro.',
    'Il programma funziona senza internet e non invia niente a nessuno.', el('details', {}, el('summary', { textContent: 'Licenze dei componenti usati' }), el('pre', { textContent: $('#licenze').textContent })));
  avvisa('Dove sono i miei dati?', nomeFile ? `Il tuo file si chiama ${nomeFile}. Contiene i dipendenti e i moduli preparati.` : 'Non hai ancora salvato i dati in un file. Premi «Salva dati» in alto e scegli una cartella del tuo computer.',
    'Il file è l\'unica copia sicura: tienilo in una cartella di cui fai il backup. Non è protetto da password, quindi chi può aprire quella cartella può leggerlo.',
    'Mentre lavori l\'app tiene anche una copia automatica in questo browser, su questo computer. Serve solo se la finestra si chiude per sbaglio: sparisce se cancelli i dati di navigazione.',
    'L\'app funziona senza internet e non invia niente a nessuno.', el('details', {}, el('summary', { textContent: 'Licenze dei componenti usati' }), el('pre', { textContent: $('#licenze').textContent })));
}

/* ---------- viste ---------- */
let vista = 'dipendenti', modelloId = null, sceltoId = null, zoom = 1, personaId = null; const spuntati = new Set();
function azzeraViste() { modelloId = sceltoId = personaId = null; spuntati.clear(); for (const d of aperti.values()) d.then(x => x.loadingTask.destroy(), () => { }); aperti.clear(); }
const modello = () => dati.modelli.find(m => m.id === modelloId) || (modelloId = dati.modelli[0]?.id, dati.modelli[0]);
function mostra(v) {
  vista = v;
  for (const s of document.querySelectorAll('section')) s.hidden = s.id !== v;
  for (const b of document.querySelectorAll('nav [data-v]')) b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  return { dipendenti: disegnaTabella, moduli: disegnaModulo, compila: disegnaCompila }[v]();
}

/* ---------- dipendenti ---------- */
function disegnaTabella() {
  const t = $('#tabella'), righe = cerca($('#cerca').value);
  if (!dati.dipendenti.length) return t.replaceChildren(el('div', { class: 'vuoto' }, el('b', { textContent: 'Non c\'è ancora nessun dipendente' }), 'Aggiungine uno, oppure copia una tabella da Excel. Se hai già usato l\'app, premi «Apri dati» in alto.', el('div', { class: 'bar' }, el('button', { textContent: 'Importa da Excel', onclick: importa }), el('button', { class: 'a', textContent: 'Aggiungi dipendente', onclick: () => schedaDipendente() }))));
  t.replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, dati.categorie.map(c => el('th', {}, el('button', { textContent: c.nome, title: 'Rinomina o elimina la categoria', onclick: () => schedaCategoria(c) }))))),
    el('tbody', {}, righe.map(p => el('tr', { tabIndex: 0, title: 'Apri per modificare', onclick: () => schedaDipendente(p), onkeydown: e => { if (e.key === 'Enter') schedaDipendente(p); } }, dati.categorie.map(c => el('td', { textContent: p.v[c.id] || '' })))))),
    ...(righe.length ? [] : [el('div', { class: 'vuoto' }, 'Nessun dipendente corrisponde alla ricerca.')]));
}
async function schedaDipendente(p) {
  const campi = dati.categorie.map(c => ({ c, i: el('input', { value: p?.v[c.id] || '' }) })), err = el('p', { class: 'err', role: 'alert' });
  const r = await chiedi(p ? nomeDi(p) : 'Nuovo dipendente', [el('div', { class: 'due' }, campi.map(({ c, i }) => el('label', { class: 'campo' }, c.nome, i))), err],
    [...(p ? [{ t: 'Elimina', c: 'via', v: 'elimina' }] : []), ANNULLA, { t: p ? 'Salva le modifiche' : 'Aggiungi', c: 'a', v: 'ok', prima: () => { const pieno = campi.some(({ i }) => pulisci(i.value)); err.textContent = pieno ? '' : 'Scrivi almeno un dato.'; return pieno; } }]);
  if (r === 'ok') {
    const v = Object.fromEntries(campi.map(({ c, i }) => [c.id, pulisci(i.value)]));
    if (p) p.v = v; else dati.dipendenti.push({ id: nuovoId(), v });
  } else if (r === 'elimina') {
    if (!await chiedi(`Eliminare ${nomeDi(p)}?`, 'Tutti i suoi dati verranno tolti dalla tabella. I PDF già salvati restano.', [{ t: 'Annulla', c: 'a' }, { t: 'Elimina', c: 'via', v: true }])) return;
    dati.dipendenti = dati.dipendenti.filter(x => x !== p); spuntati.delete(p.id);
  } else return;
  cambiato(); disegnaTabella();
}
const nomeLibero = escluso => n => dati.categorie.some(c => c !== escluso && uguali(c.nome, n)) ? 'Esiste già una categoria con questo nome.' : '';
async function nuovaCategoria() {
  const nome = await chiediTesto('Nuova categoria', 'Nome, per esempio Telefono o IBAN', '', nomeLibero()); if (!nome) return;
  dati.categorie.push({ id: nuovoId(), nome }); cambiato(); disegnaTabella();
}
async function schedaCategoria(c) {
  const i = el('input', { value: c.nome }), err = el('p', { class: 'err', role: 'alert' });
  const r = await chiedi('Categoria', [el('label', { class: 'campo' }, 'Nome', i), err], [{ t: 'Elimina la categoria', c: 'via', v: 'elimina' }, ANNULLA, { t: 'Rinomina', c: 'a', v: 'ok', prima: () => { err.textContent = pulisci(i.value) ? nomeLibero(c)(i.value) : 'Scrivi un nome.'; return !err.textContent; } }]);
  if (r === 'ok') c.nome = pulisci(i.value);
  else if (r === 'elimina') {
    const n = dati.dipendenti.filter(p => p.v[c.id]).length, m = dati.modelli.filter(m => m.campi.some(f => f.parti.some(p => p.id === c.id)));
    if (!await chiedi(`Eliminare la categoria ${c.nome}?`, [n ? `Si perde questo dato per ${plurale(n, 'dipendente', 'dipendenti')}.` : 'Nessun dipendente ha questo dato.', ...(m.length ? [`Verrà tolta anche dai rettangoli di: ${m.map(x => x.nome).join(', ')}.`] : [])], [{ t: 'Annulla', c: 'a' }, { t: 'Elimina', c: 'via', v: true }])) return;
    dati.categorie = dati.categorie.filter(x => x !== c);
    for (const p of dati.dipendenti) delete p.v[c.id];
    for (const x of dati.modelli) for (const f of x.campi) f.parti = f.parti.filter(p => p.id !== c.id);
  } else return;
  cambiato(); disegnaTabella();
}

/* ---------- importazione ---------- */
function leggiTabella(testo) {
  testo = testo.replace(/^\ufeff/, '');
  const prima = testo.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, ''), n = s => prima.split(s).length;
  const sep = n('\t') > 1 ? '\t' : n(';') >= n(',') ? ';' : ',';
  const righe = [[]]; let c = '', dentro = false, inizio = true;
  for (let i = 0; i < testo.length; i++) {
    const x = testo[i];
    if (dentro) { if (x !== '"') c += x; else if (testo[i + 1] === '"') { c += x; i++; } else dentro = false; }
    else if (x === '"' && inizio) { dentro = true; inizio = false; }
    else if (x === sep) { righe.at(-1).push(c); c = ''; inizio = true; }
    else if (x === '\n' || x === '\r') { if (x === '\r' && testo[i + 1] === '\n') i++; righe.at(-1).push(c); c = ''; inizio = true; righe.push([]); }
    else { c += x; inizio = false; }
  }
  if (dentro) throw Error('Nella tabella ci sono delle virgolette aperte e mai chiuse: controllala e riprova.');
  righe.at(-1).push(c);
  return riempi(righe);
}
async function testoDaFile(f) {
  const b = await f.arrayBuffer(), u = new Uint8Array(b);
  if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}
const riempi = righe => { const piene = righe.map(r => Array.from(r, pulisci)).filter(r => r.some(Boolean)), largo = Math.max(0, ...piene.map(r => r.length)); return piene.map(r => [...r, ...Array(largo - r.length).fill('')]); };
const conosciuta = t => dati.categorie.find(c => uguali(c.nome, t));
/* la riga dei titoli è quella che nomina più categorie; altrimenti la prima, se non contiene numeri */
function trovaTitoli(righe) {
  const punti = righe.slice(0, 10).map(r => new Set(r.map(t => conosciuta(t)?.id).filter(Boolean)).size), i = punti.indexOf(Math.max(...punti));
  return punti[i] ? i : righe.length > 1 && !righe[0].some(x => /\d/.test(x)) ? 0 : -1;
}
async function importa() {
  let fogli = null, righe, foglio;
  const area = el('textarea', { rows: 6, 'aria-label': 'Tabella copiata da Excel', placeholder: 'Incolla qui' }), err = el('p', { class: 'err', role: 'alert' }), letto = el('div', { class: 'campo', hidden: true }), incolla = el('label', { class: 'campo' }, 'Oppure copia la tabella in Excel, titoli compresi, e incollala qui con Ctrl+V', area);
  const f = el('input', { type: 'file', accept: '.xlsx,.xlsm,.xls,.csv,.txt,.tsv', onchange: async () => {
    err.textContent = ''; fogli = null; letto.hidden = true; incolla.hidden = false; const x = f.files[0]; if (!x) return;
    try {
      const b = await x.arrayBuffer(), u = new Uint8Array(b);
      if (u[0] === 0x50 && u[1] === 0x4b || u[0] === 0xd0 && u[1] === 0xcf) {
        const l = await leggiExcel(b); if (f.files[0] !== x) return; fogli = l; incolla.hidden = true; letto.hidden = false;
        const s = el('select', { 'aria-label': 'Foglio' }, l.map((y, i) => el('option', { value: i, textContent: `${y.nome} (${plurale(y.righe.length, 'riga', 'righe')})` }))); letto.replaceChildren(l.length > 1 ? 'Quale foglio vuoi importare?' : 'Foglio', s);
      } else area.value = await testoDaFile(x);
    } catch (e) { err.textContent = e.message; f.value = ''; }
  } });
  if (!await chiedi('Importa da Excel', [el('label', { class: 'campo' }, 'Scegli il file Excel', f), letto, incolla, err],
    [ANNULLA, { t: 'Continua', c: 'a', v: true, prima: () => { try { foglio = fogli?.[letto.querySelector('select').value]; righe = foglio ? riempi(foglio.righe) : leggiTabella(area.value); } catch (e) { err.textContent = e.message; return false; } err.textContent = righe.length ? '' : 'Non c\'è ancora niente da importare.'; return !!righe.length; } }])) return;
  /* secondo passo: ogni colonna va in una categoria */
  const titoli = el('select', {}, el('option', { value: -1, textContent: 'Non ci sono titoli' }), righe.slice(0, 10).map((r, i) => el('option', { value: i, textContent: `Riga ${i + 1}: ${r.filter(Boolean).join(', ').slice(0, 60)}` }))); titoli.value = trovaTitoli(righe);
  const scatola = el('div', { class: 'tab', style: 'max-height:40vh;flex:none' }), err2 = el('p', { class: 'err', role: 'alert' }), quante = el('p', { class: 'pic' }); let scelte = [];
  const corpo = () => righe.slice(+titoli.value + 1), disegna = () => {
    const usate = new Set(), t0 = +titoli.value;
    scelte = righe[0].map((_, i) => {
      const t = t0 >= 0 ? righe[t0][i] : '', c = t0 >= 0 ? conosciuta(t) : dati.categorie[i], nuova = t || `Colonna ${i + 1}`;
      const s = el('select', { 'aria-label': `Colonna ${i + 1}` }, el('option', { value: '', textContent: 'Non importare' }), dati.categorie.map(k => el('option', { value: k.id, textContent: k.nome })), el('option', { value: '+' + nuova, textContent: `Nuova categoria: ${nuova}` }));
      s.value = c && !usate.has(c.id) ? c.id : !t && !corpo().some(r => r[i]) ? '' : '+' + nuova; usate.add(s.value); return s;
    });
    quante.textContent = `${plurale(corpo().length, 'riga', 'righe')} da importare. Qui vedi le prime.`;
    scatola.replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, scelte.map(s => el('th', {}, s)))), el('tbody', {}, corpo().slice(0, 5).map(r => el('tr', {}, r.map(x => el('td', { textContent: x })))))));
  };
  titoli.onchange = disegna; disegna();
  const daVedere = [...(foglio?.note || []), ...(foglio?.dubbi.length ? [`${plurale(foglio.dubbi.length, 'cella non si può leggere con certezza e resta vuota', 'celle non si possono leggere con certezza e restano vuote')}:`, ...foglio.dubbi.slice(0, 8), ...(foglio.dubbi.length > 8 ? ['…'] : [])] : [])];
  if (!await chiedi('Controlla le colonne', ['Sopra ogni colonna scegli in quale categoria va.', el('label', { class: 'campo' }, 'Dove sono i titoli delle colonne?', titoli), quante, scatola, ...(daVedere.length ? [el('div', { class: 'att' }, elenco(daVedere))] : []), err2],
    [ANNULLA, { t: 'Importa', c: 'a', v: true, prima: () => { const v = scelte.map(s => s.value.toLowerCase()).filter(Boolean); err2.textContent = !v.length ? 'Scegli almeno una colonna.' : new Set(v).size < v.length ? 'Due colonne vanno nella stessa categoria: cambiane una.' : !corpo().length ? 'Sotto i titoli non c\'è nessuna riga.' : ''; return !err2.textContent; } }], true)) return;
  /* terzo passo: si guarda chi c'è già, e solo dopo la conferma si cambia qualcosa */
  const nuove = [], ids = scelte.map(s => { if (s.value[0] !== '+') return s.value; const c = { id: nuovoId(), nome: s.value.slice(1) }; nuove.push(c); return c.id; });
  const esito = confronta(corpo().map(r => Object.fromEntries(r.map((x, i) => [ids[i], x]).filter(([k, x]) => k && x))).filter(v => Object.keys(v).length)), nomeCat = id => [...dati.categorie, ...nuove].find(c => c.id === id).nome;
  let aggiorna = true;
  if (esito.cambiati.length || esito.incerti.length) {
    const r = await chiedi('Alcune persone ci sono già', [`${plurale(esito.nuovi.length, 'persona nuova', 'persone nuove')}${esito.uguali ? `, ${plurale(esito.uguali, 'già presente e identica', 'già presenti e identiche')}` : ''}.`,
      ...(esito.cambiati.length ? [`${plurale(esito.cambiati.length, 'persona già presente ha', 'persone già presenti hanno')} dati diversi in Excel:`, el('div', { class: 'att' }, el('ul', {}, esito.cambiati.slice(0, 30).map(({ p, diff }) => el('li', { textContent: `${nomeDi(p)}. ${diff.map(([k, v]) => `${nomeCat(k)}: ${p.v[k] || 'vuoto'} → ${v}`).join('; ')}` })), esito.cambiati.length > 30 ? el('li', { textContent: `e altre ${esito.cambiati.length - 30}` }) : null)), 'Le celle vuote in Excel non cancellano mai i dati che hai già.'] : []),
      ...(esito.incerti.length ? [`${plurale(esito.incerti.length, 'riga non viene importata', 'righe non vengono importate')}, perché non è chiaro di chi ${esito.incerti.length === 1 ? 'è' : 'sono'}:`, el('div', { class: 'att' }, el('ul', {}, esito.incerti.map(t => el('li', { textContent: t }))))] : [])],
      [ANNULLA, ...(esito.cambiati.length ? [{ t: 'Aggiungi solo i nuovi', v: 'nuovi' }, { t: 'Aggiorna e aggiungi', c: 'a', v: 'tutto' }] : [{ t: 'Continua', c: 'a', v: 'nuovi' }])]);
    if (!r) return; aggiorna = r === 'tutto';
  }
  const fatti = aggiorna ? esito.cambiati : []; if (!esito.nuovi.length && !fatti.length) return avvisa('Importazione finita', 'Non c\'era niente di nuovo: non ho cambiato niente.');
  dati.categorie.push(...nuove); for (const { p, diff } of fatti) Object.assign(p.v, Object.fromEntries(diff));
  for (const v of esito.nuovi) dati.dipendenti.push({ id: nuovoId(), v });
  cambiato(); disegnaTabella();
  avvisa('Importazione finita', `${plurale(esito.nuovi.length, 'dipendente aggiunto', 'dipendenti aggiunti')}${fatti.length ? `, ${plurale(fatti.length, 'aggiornato', 'aggiornati')}` : ''}.`, ...(esito.uguali ? [`${plurale(esito.uguali, 'riga saltata', 'righe saltate')}: c'erano già, identiche.`] : []));
}
/* Riconosce le persone dal codice fiscale; se da una delle due parti manca, dal nome (le prime due categorie). */
function confronta(righe) {
  const cf = dati.categorie.find(c => /codice\s*fiscale|^c\.?\s?f\.?$/i.test(c.nome))?.id, diCf = v => (v[cf] || '').replace(/\s/g, '').toUpperCase(), [a, b] = dati.categorie.map(c => c.id), diNome = v => v[a] && (v[b] || !b) ? pulisci(`${v[a]} ${v[b] || ''}`).toLowerCase() : '', chi = v => pulisci(`${v[a] || ''} ${v[b] || ''}`) || Object.values(v).join(', ').slice(0, 60);
  const stessa = (x, y) => diCf(x) && diCf(y) ? diCf(x) === diCf(y) : !!diNome(x) && diNome(x) === diNome(y);
  const piatta = v => JSON.stringify(Object.entries(v).filter(([, x]) => x).sort()), viste = [], e = { nuovi: [], cambiati: [], incerti: [], uguali: 0 };
  for (const v of righe) {
    const doppia = viste.find(x => stessa(x, v) || piatta(x) === piatta(v));
    if (doppia) { if (piatta(doppia) === piatta(v)) e.uguali++; else e.incerti.push(`${chi(v)}: compare più volte nel file, con dati diversi. Vale la prima riga.`); continue; }
    viste.push(v); const trovati = dati.dipendenti.filter(p => stessa(p.v, v) || piatta(p.v) === piatta(v));
    if (!trovati.length) { e.nuovi.push(v); continue; }
    if (trovati.length > 1) { e.incerti.push(`${chi(v)}: nella tabella ci sono ${trovati.length} persone con questo nome o codice fiscale.`); continue; }
    const diff = Object.entries(v).filter(([k, x]) => pulisci(trovati[0].v[k]) !== x); diff.length ? e.cambiati.push({ p: trovati[0], diff }) : e.uguali++;
  }
  return e;
}

/* ---------- PDF ---------- */
const risorsa = id => daB64($(id).textContent.trim());
const urlJs = id => URL.createObjectURL(new Blob([risorsa(id)], { type: 'text/javascript' }));
/* Da un file aperto con doppio clic il browser non avvia i "worker": pdf.js lavora nella pagina, basta per dei moduli. */
let _pdfjs; const pdfjs = () => _pdfjs ||= (async () => { globalThis.pdfjsWorker = await import(urlJs('#pdfjsWorker')); return import(urlJs('#pdfjs')); })();
async function apriPdf(bytes) { return (await pdfjs()).getDocument({ data: bytes.slice(), isEvalSupported: false }).promise; }
const aperti = new Map();
function pdfDi(m) { if (!aperti.has(m.id)) aperti.set(m.id, apriPdf(daB64(m.pdf))); return aperti.get(m.id); }
async function disegnaPagina(pagina, scala) {
  const vp = pagina.getViewport({ scale: scala }), k = Math.max(1, devicePixelRatio || 1), c = el('canvas', { width: Math.round(vp.width * k), height: Math.round(vp.height * k) });
  await pagina.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: [k, 0, 0, k, 0, 0] }).promise;
  return { vp, nodo: el('div', { class: 'pag', style: `width:${vp.width}px;height:${vp.height}px` }, c) };
}
const larghezzaUtile = d => Math.max(300, d.clientWidth - 40);
const piuLarga = async pdf => { let l = 0; for (let i = 1; i <= pdf.numPages; i++) l = Math.max(l, (await pdf.getPage(i)).getViewport({ scale: 1 }).width); return l; };

const dataItaliana = iso => iso.split('-').reverse().join('/');
/* scelte: quello che si decide al momento di compilare, { x: { nome: true }, data: { nome: 'aaaa-mm-gg' } } */
const nessunaScelta = () => ({ x: {}, data: {} });
const parteInTesto = (p, dip, scelte, oggi) => ({ cat: () => dip.v[p.id] || '', oggi: () => oggi.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }), x: () => 'X', sceltaX: () => scelte.x[p.nome] ? 'X' : '', sceltaData: () => scelte.data[p.nome] ? dataItaliana(scelte.data[p.nome]) : '', testo: () => p.v })[p.t]();
const nomiScelte = (m, t) => [...new Set(m.campi.flatMap(f => f.parti.filter(p => p.t === t).map(p => p.nome)))];
const dateVuote = (m, scelte) => nomiScelte(m, 'sceltaData').filter(n => !scelte.data[n]);
let _font; const byteFont = () => _font ||= risorsa('#carattere');

/* Nei PDF compilabili il campo originale sta sopra al testo e può coprirlo: si toglie quello che cade nel rettangolo. */
function togliCampoSotto(pag, [x1, y1, x2, y2]) {
  const { PDFName, PDFArray, PDFDict } = PDFLib, lista = pag.node.Annots(); if (!lista) return;
  for (let i = lista.size() - 1; i >= 0; i--) {
    const a = lista.lookup(i); if (!(a instanceof PDFDict) || a.lookup(PDFName.of('Subtype')) !== PDFName.of('Widget')) continue;
    const r = a.lookup(PDFName.of('Rect'), PDFArray).asRectangle(), mx = r.x + r.width / 2, my = r.y + r.height / 2;
    if (mx > x1 && mx < x2 && my > y1 && my < y2) lista.remove(i);
  }
}
/* Scrive i dati di una persona sul modulo. Le coordinate dei rettangoli sono quelle interne del PDF,
   quindi non dipendono da rotazione o ritaglio della pagina; qui si gira solo il testo. */
async function compila(m, dip, scelte, oggi = new Date()) {
  const doc = await PDFLib.PDFDocument.load(daB64(m.pdf), { updateMetadata: false }); doc.registerFontkit(fontkit); if (doc.catalog.getAcroForm()) doc.getForm().deleteXFA();
  const font = await doc.embedFont(byteFont(), { features: { liga: false } }), noti = new Set(font.getCharacterSet()), avvisi = new Set(dateVuote(m, scelte).map(n => `Manca la data: ${n}`)), CAP = 0.69;
  for (const f of m.campi) {
    if (!f.parti.length) { avvisi.add('C\'è un rettangolo senza nessun dato.'); continue; }
    for (const p of f.parti) if (p.t === 'cat' && !dip.v[p.id]) avvisi.add(`Manca: ${dati.categorie.find(c => c.id === p.id).nome}`);
    let testo = pulisci(f.parti.map(p => parteInTesto(p, dip, scelte, oggi)).join(' ')); if (!testo) continue;
    togliCampoSotto(doc.getPage(f.pag), f.r);
    const strani = [...testo].filter(c => !noti.has(c.codePointAt(0)));
    if (strani.length) avvisi.add(`Caratteri che non si possono scrivere: ${[...new Set(strani)].join(' ')}`);
    const pag = doc.getPage(f.pag), rot = ((pag.getRotation().angle % 360) + 360) % 360, [x1, y1, x2, y2] = f.r, dritto = rot % 180 === 0;
    const W = dritto ? x2 - x1 : y2 - y1, H = dritto ? y2 - y1 : x2 - x1;
    const [ox, oy, ux, uy] = { 0: [x1, y1, 1, 0], 90: [x2, y1, 0, 1], 180: [x2, y2, -1, 0], 270: [x1, y2, 0, -1] }[rot];
    const scrivi = (t, dx, corpo) => { const dy = (H - CAP * corpo) / 2; pag.drawText(t, { x: ox + ux * dx - uy * dy, y: oy + uy * dx + ux * dy, size: corpo, font, rotate: PDFLib.degrees(rot) }); };
    const largo = t => font.widthOfTextAtSize(t, 1);
    const soloX = f.parti.every(p => p.t === 'x' || p.t === 'sceltaX'), bordo = soloX ? 0 : Math.min(2, W * .03);
    const corpo = Math.min(soloX ? Infinity : f.max, H / (soloX ? .8 : 1.15), (W - 2 * bordo) / largo(testo));
    scrivi(testo, soloX ? (W - largo(testo) * corpo) / 2 : bordo, corpo);
    if (corpo < 5 && !soloX) avvisi.add(`«${testo}» viene scritto molto piccolo: allarga il rettangolo.`);
  }
  return { bytes: await doc.save({ updateFieldAppearances: false }), avvisi: [...avvisi] };
}

/* ---------- moduli ---------- */
const nomeParte = p => p.t === 'cat' ? dati.categorie.find(c => c.id === p.id).nome : { oggi: 'Data di oggi', x: 'X', sceltaX: `X: ${p.nome}`, sceltaData: `Data: ${p.nome}`, testo: `«${p.v}»` }[p.t];
const nomeCampo = f => f.parti.map(nomeParte).join(' + ') || 'Scegli un dato';
let giro = 0, viewports = [];
function riempiModuli(s) { const m = modello(); s.replaceChildren(...dati.modelli.map(x => el('option', { value: x.id, textContent: x.nome }))); s.value = m?.id || ''; s.disabled = !m; }
const vuotoModuli = () => el('div', { class: 'vuoto' }, el('b', { textContent: 'Non c\'è ancora nessun modulo' }), 'Scegli un PDF vuoto dal tuo computer. Poi disegni i rettangoli dove vanno scritti i dati.', el('button', { class: 'a', textContent: 'Nuovo modulo da PDF', onclick: nuovoModulo }));
async function disegnaModulo() {
  const mio = ++giro, d = $('#tavolo'), m = modello(); riempiModuli($('#qualeModulo'));
  for (const b of ['#bRinomina', '#bElimina', '#moduli [data-z="1"]', '#moduli [data-z="-1"]']) $(b).disabled = !m;
  disegnaScelte();
  if (!m) return d.replaceChildren(vuotoModuli());
  try {
    const pdf = await pdfDi(m), nodi = [], vps = [];
    const scala = Math.min(1.7, larghezzaUtile(d) / await piuLarga(pdf)) * zoom;
    for (let i = 1; i <= pdf.numPages; i++) {   // ponytail: disegna tutte le pagine subito; solo quelle visibili se arrivano moduli lunghissimi
      const { vp, nodo } = await disegnaPagina(await pdf.getPage(i), scala); if (mio !== giro) return;
      nodo.dataset.p = i - 1; nodo.onpointerdown = premi; nodi.push(nodo); vps.push(vp);
    }
    const su = d.scrollTop; viewports = vps; d.replaceChildren(...nodi); d.scrollTop = su; disegnaRettangoli();
  } catch (e) { if (mio === giro) d.replaceChildren(el('div', { class: 'vuoto' }, el('b', { textContent: 'Non riesco a mostrare questo PDF' }), String(e.message || e))); }
}
const aSchermo = (vp, r) => { const [a, b, c, d] = vp.convertToViewportRectangle(r); return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]; };
const aPdf = (vp, s) => { const [a, b] = vp.convertToPdfPoint(s[0], s[1]), [c, d] = vp.convertToPdfPoint(s[2], s[3]); return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]; };
const metti = (n, s) => { n.style.left = s[0] + 'px'; n.style.top = s[1] + 'px'; n.style.width = s[2] - s[0] + 'px'; n.style.height = s[3] - s[1] + 'px'; };
function disegnaRettangoli() {
  const m = modello(), attivo = document.activeElement?.classList.contains('m');
  document.querySelectorAll('#tavolo .m').forEach(n => n.remove()); if (!m) return;
  for (const f of m.campi) {
    const pag = $(`#tavolo .pag[data-p="${f.pag}"]`); if (!pag) continue;
    const su = f.id === sceltoId, n = el('div', { class: 'm' + (su ? ' on' : '') + (f.parti.length ? '' : ' vuota'), tabIndex: 0, role: 'button', 'aria-label': nomeCampo(f), title: nomeCampo(f), 'data-f': f.id, onkeydown: tasto, onfocus: () => { if (sceltoId !== f.id) scegli(f.id); } }, el('span', { textContent: f.parti.length === 1 && f.parti[0].t === 'sceltaX' ? '?' : nomeCampo(f) }), su ? ['nw', 'ne', 'sw', 'se'].map(a => el('i', { 'data-a': a })) : null);
    metti(n, aSchermo(viewports[f.pag], f.r)); pag.append(n);
    if (su && attivo) n.focus({ preventScroll: true });
  }
}
function scegli(id) { sceltoId = id; disegnaRettangoli(); disegnaScelte(); }
const campoScelto = () => modello()?.campi.find(f => f.id === sceltoId);
function togliCampo() { const m = modello(); m.campi = m.campi.filter(f => f.id !== sceltoId); sceltoId = null; cambiato(); disegnaRettangoli(); disegnaScelte(); }
function tasto(e) {
  const f = campoScelto(); if (!f) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return togliCampo(); }
  const passo = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!passo) return;
  e.preventDefault(); const vp = viewports[f.pag], s = aSchermo(vp, f.r);
  f.r = aPdf(vp, dentroPagina(vp, [s[0] + passo[0], s[1] + passo[1], s[2] + passo[0], s[3] + passo[1]])); cambiato(); disegnaRettangoli();
}
function dentroPagina(vp, s) { const dx = Math.max(0, -s[0]) - Math.max(0, s[2] - vp.width), dy = Math.max(0, -s[1]) - Math.max(0, s[3] - vp.height); return [s[0] + dx, s[1] + dy, s[2] + dx, s[3] + dy]; }
function premi(e) {
  if (e.button !== 0) return;
  const pag = e.currentTarget, m = modello(), p = +pag.dataset.p, vp = viewports[p], q = pag.getBoundingClientRect();
  const punto = ev => [Math.min(vp.width, Math.max(0, ev.clientX - q.left - pag.clientLeft)), Math.min(vp.height, Math.max(0, ev.clientY - q.top - pag.clientTop))];
  const angolo = e.target.dataset.a, sopra = e.target.closest('.m'), [x0, y0] = punto(e); e.preventDefault();
  if (sopra) scegli(sopra.dataset.f); else { sceltoId = null; disegnaRettangoli(); disegnaScelte(); }
  const f = campoScelto(), inizio = f ? aSchermo(vp, f.r) : null; let ora = null;
  const nodo = f ? pag.querySelector('.m.on') : el('div', { class: 'm on' }); if (!f) pag.append(nodo); else nodo.focus({ preventScroll: true });
  pag.setPointerCapture(e.pointerId);
  pag.onpointermove = ev => {
    const [x, y] = punto(ev), dx = x - x0, dy = y - y0; if (!ora && Math.hypot(dx, dy) < 3) return;
    if (!f) ora = [Math.min(x0, x), Math.min(y0, y), Math.max(x0, x), Math.max(y0, y)];
    else if (!angolo) ora = dentroPagina(vp, [inizio[0] + dx, inizio[1] + dy, inizio[2] + dx, inizio[3] + dy]);
    else { ora = [...inizio]; const h = angolo[1] === 'w' ? 0 : 2, v = angolo[0] === 'n' ? 1 : 3; ora[h] = h ? Math.max(inizio[0] + 6, x) : Math.min(inizio[2] - 6, x); ora[v] = v === 3 ? Math.max(inizio[1] + 6, y) : Math.min(inizio[3] - 6, y); }
    metti(nodo, ora);
  };
  const fine = ok => {
    pag.onpointermove = pag.onpointerup = pag.onpointercancel = null; if (!f) nodo.remove();
    if (!ok || !ora) return disegnaRettangoli();
    if (f) f.r = aPdf(vp, ora);
    else { if (ora[2] - ora[0] < 6 || ora[3] - ora[1] < 6) return; const n = { id: nuovoId(), pag: p, r: aPdf(vp, ora), parti: [], max: m.campi.at(-1)?.max || 11 }; m.campi.push(n); sceltoId = n.id; }
    cambiato(); disegnaRettangoli(); disegnaScelte();
  };
  pag.onpointerup = () => fine(true); pag.onpointercancel = () => fine(false);
}
function disegnaScelte() {
  const a = $('#scelte'), m = modello(), f = campoScelto();
  if (!m) return a.replaceChildren(el('p', { class: 'pic', textContent: 'Un modulo si prepara una volta sola. Poi lo usi per tutti i dipendenti.' }));
  if (!f) return a.replaceChildren(el('p', { class: 'lab', textContent: 'Disegna un rettangolo' }), el('p', { class: 'pic', textContent: 'Tieni premuto il mouse sul modulo e trascina, dove va scritto un dato. Poi scegli qui quale.' }), el('p', { class: 'pic', textContent: 'Per cambiare un rettangolo, cliccaci sopra: puoi spostarlo, allargarlo dagli angoli o toglierlo.' }), el('p', { class: 'pic', textContent: m.campi.length ? `In questo modulo: ${plurale(m.campi.length, 'rettangolo', 'rettangoli')}.` : '' }));
  const agg = () => { const su = $('#voci').scrollTop, i = [...a.querySelectorAll('button,input')].indexOf(document.activeElement); cambiato(); disegnaRettangoli(); disegnaScelte(); $('#voci').scrollTop = su; [...a.querySelectorAll('button,input')][i]?.focus({ preventScroll: true }); };
  const voce = (nome, p, stessa) => { const i = f.parti.findIndex(stessa); return el('button', { class: 'o', 'aria-pressed': i >= 0, onclick: () => { i >= 0 ? f.parti.splice(i, 1) : f.parti.push(p); agg(); } }, nome, i >= 0 && f.parti.length > 1 ? el('span', { textContent: i + 1 + 'º' }) : null); };
  /* questi due non ridisegnano il pannello: altrimenti il clic che toglie il cursore dalla casella andrebbe perso */
  const lieve = () => { cambiato(); disegnaRettangoli(); }, fisso = () => f.parti.findIndex(p => p.t === 'testo');
  const testo = el('input', { value: f.parti[fisso()]?.v || '', placeholder: 'Testo sempre uguale', 'aria-label': 'Testo sempre uguale', oninput: () => { const v = pulisci(testo.value), i = fisso(); if (i >= 0) v ? f.parti[i].v = v : f.parti.splice(i, 1); else if (v) f.parti.push({ t: 'testo', v }); lieve(); } });
  const grande = el('input', { type: 'number', min: 4, max: 72, value: f.max, onchange: () => { const v = Math.round(+grande.value); if (v >= 4 && v <= 72) { f.max = v; lieve(); } grande.value = f.max; } });
  /* crocetta o data da decidere in Compila: si riconosce dal nome. Stesso nome in due rettangoli, stessa scelta. */
  const daScegliere = (t, etichetta, domanda) => { const p = f.parti.find(p => p.t === t); return el('button', { class: 'o', 'aria-pressed': !!p, onclick: async () => {
    if (p) { f.parti.splice(f.parti.indexOf(p), 1); return agg(); }
    const nome = await chiediTesto(etichetta, domanda, ''); if (!nome || !modello()?.campi.includes(f)) return;
    f.parti.push({ t, nome: nomiScelte(modello(), t).find(n => uguali(n, nome)) || nome }); agg(); } }, p ? `${etichetta}: ${p.nome}` : etichetta + '…'); };
  a.replaceChildren(...[el('p', { class: 'lab', textContent: 'Cosa va in questo rettangolo?' }), el('p', { class: 'pic', textContent: 'Se ne scegli più di uno, vengono scritti in quest\'ordine.' }),
    el('div', { id: 'voci' }, dati.categorie.map(c => voce(c.nome, { t: 'cat', id: c.id }, p => p.id === c.id)), voce('Data di oggi', { t: 'oggi' }, p => p.t === 'oggi'), daScegliere('sceltaData', 'Una data che scelgo quando compilo', 'Come si chiama questa data? Per esempio: Inizio contratto'), voce('Una X, sempre', { t: 'x' }, p => p.t === 'x'), daScegliere('sceltaX', 'Una X che scelgo quando compilo', 'A cosa serve la crocetta? Per esempio: Coniuge a carico')), testo,
    el('label', { class: 'riga' }, grande, 'grandezza massima del testo'), el('button', { class: 'via', textContent: 'Togli il rettangolo', onclick: togliCampo })].filter(Boolean));
}
async function nuovoModulo() {
  const f = await Archivio.scegliFile($('#fPdf')); if (!f) return;
  try {
    const bytes = new Uint8Array(await f.arrayBuffer());
    try { await PDFLib.PDFDocument.load(bytes); }
    catch (e) { return avvisa('Questo PDF non si può usare', /encrypt/i.test(e.message) ? 'È protetto e non permette modifiche. Chiedi a chi te l\'ha dato una copia non protetta.' : 'Il file è rovinato oppure non è un PDF.'); }
    const pdf = await apriPdf(bytes), libero = n => dati.modelli.some(m => uguali(m.nome, n)) ? 'Esiste già un modulo con questo nome.' : '';
    const nome = await chiediTesto('Nuovo modulo', 'Come vuoi chiamarlo?', f.name.replace(/\.pdf$/i, ''), libero); if (!nome) return pdf.loadingTask.destroy();
    const m = { id: nuovoId(), nome, pdf: await aB64(new Blob([bytes])), campi: [] }; aperti.set(m.id, Promise.resolve(pdf));
    dati.modelli.push(m); modelloId = m.id; sceltoId = null; cambiato(); await mostra('moduli');
  } catch (e) { avvisa('Questo PDF non si può usare', String(e.message || e)); }
}
async function eliminaModulo() {
  const m = modello(); if (!await chiedi(`Eliminare il modulo ${m.nome}?`, `Si perdono anche i suoi ${plurale(m.campi.length, 'rettangolo', 'rettangoli')}. Il PDF originale sul tuo computer resta.`, [{ t: 'Annulla', c: 'a' }, { t: 'Elimina', c: 'via', v: true }])) return;
  dati.modelli = dati.modelli.filter(x => x !== m); aperti.get(m.id)?.then(x => x.loadingTask.destroy(), () => { }); aperti.delete(m.id); modelloId = sceltoId = null; cambiato(); disegnaModulo();
}

/* ---------- compila ---------- */
let pronto = null, giroC = 0, scelteOra = nessunaScelta(), scelteDi = '';
/* Caselle e date da decidere adesso. Non si ricordano da una persona all'altra: una crocetta rimasta da prima sarebbe un errore invisibile. */
function pannelloScelte(m, scelte, cambia) {
  const x = nomiScelte(m, 'sceltaX'), d = nomiScelte(m, 'sceltaData');
  return [...x.map(n => el('label', { class: 'riga' }, el('input', { type: 'checkbox', checked: !!scelte.x[n], onchange: e => { scelte.x[n] = e.target.checked; cambia(); } }), n)),
    ...d.map(n => { const i = el('input', { type: 'date', min: '1900-01-01', max: '2100-12-31', value: scelte.data[n] || '', oninput: () => { scelte.data[n] = i.validity.valid ? i.value : ''; scrivi(); cambia(); } }), nota = el('span', { class: 'pic', style: 'font-weight:400' });
      const scrivi = () => { nota.textContent = scelte.data[n] ? new Date(scelte.data[n] + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Nessuna data scelta'; }; scrivi(); return el('label', { class: 'campo' }, n, i, nota); })];
}
const confermaDateVuote = async vuote => !vuote.length || await chiedi(vuote.length === 1 ? 'Manca una data' : 'Mancano delle date', [`Non hai scelto: ${vuote.join(', ')}.`, 'Se continui, nel PDF quello spazio resta vuoto.'], [{ t: 'Torna indietro', c: 'a' }, { t: 'Lascia vuoto', c: 'via', v: true }]);
const nomePdf = (m, p) => `${m.nome} - ${nomeDi(p)}`.replace(/[<>:"/\\|?*]/g, '-').slice(0, 150).replace(/[. ]+$/, '') + '.pdf';
function disegnaPersone() {
  const lista = cerca($('#cercaC').value);
  $('#persone').replaceChildren(...lista.map(p => el('div', { class: 'riga' }, el('input', { type: 'checkbox', checked: spuntati.has(p.id), 'aria-label': `Seleziona ${nomeDi(p)}`, onchange: e => { e.target.checked ? spuntati.add(p.id) : spuntati.delete(p.id); contaSpuntati(); } }), el('button', { textContent: nomeDi(p), 'aria-pressed': p.id === personaId, onclick: () => { personaId = p.id; disegnaCompila(); } }))));
  contaSpuntati();
}
function contaSpuntati() { const n = spuntati.size, l = cerca($('#cercaC').value); $('#bMolti').textContent = n ? `Salva ${plurale(n, 'PDF selezionato', 'PDF selezionati')}` : 'Salva i PDF selezionati'; $('#bMolti').disabled = !n || !modello(); $('#tutti').checked = l.length > 0 && l.every(p => spuntati.has(p.id)); }
const elenco = v => v.length ? [el('b', { textContent: 'Da controllare' }), el('ul', {}, v.map(x => el('li', { textContent: x })))] : [];
function disegnaCompila() {
  const m = modello(), p = dati.dipendenti.find(x => x.id === personaId); riempiModuli($('#moduloC')); disegnaPersone();
  if (scelteDi !== `${m?.id} ${p?.id}`) { scelteDi = `${m?.id} ${p?.id}`; scelteOra = nessunaScelta(); }
  const voci = m && p ? pannelloScelte(m, scelteOra, anteprima) : []; $('#scelteC').replaceChildren(...(voci.length ? [el('span', { class: 'lab', textContent: `Per ${nomeDi(p)}` }), ...voci] : []));
  return anteprima();
}
async function anteprima() {
  const mio = ++giroC, d = $('#risultato'), m = modello(); pronto = null; $('#bPdf').disabled = true; $('#problemi').replaceChildren();
  if (!m) return d.replaceChildren(vuotoModuli());
  const p = dati.dipendenti.find(x => x.id === personaId);
  if (!p) return d.replaceChildren(el('div', { class: 'vuoto' }, el('b', { textContent: dati.dipendenti.length ? 'Scegli un dipendente' : 'Non c\'è ancora nessun dipendente' }), dati.dipendenti.length ? 'Il modulo compilato appare qui, prima di salvarlo.' : 'Aggiungilo nella pagina Dipendenti.'));
  try {
    const scelte = structuredClone(scelteOra), r = await compila(m, p, scelte); if (mio !== giroC) return;
    const pdf = await apriPdf(r.bytes), nodi = [], scala = Math.min(1.5, larghezzaUtile(d) / await piuLarga(pdf));   // si mostra il PDF vero, non un'imitazione
    for (let i = 1; i <= pdf.numPages && mio === giroC; i++) nodi.push((await disegnaPagina(await pdf.getPage(i), scala)).nodo);
    pdf.loadingTask.destroy(); if (mio !== giroC) return;
    const su = d.scrollTop; d.replaceChildren(...nodi); d.scrollTop = su; $('#problemi').replaceChildren(...elenco(r.avvisi)); pronto = { bytes: r.bytes, nome: nomePdf(m, p), vuote: dateVuote(m, scelte) }; $('#bPdf').disabled = false;
  } catch (e) { if (mio === giroC) d.replaceChildren(el('div', { class: 'vuoto' }, el('b', { textContent: 'Non riesco a compilare questo modulo' }), String(e.message || e))); }
}
async function salvaPdf() {
  if (!pronto) return; const { bytes, nome, vuote } = pronto; if (!await confermaDateVuote(vuote)) return; const blob = new Blob([bytes], { type: 'application/pdf' });
  try { if (window.showSaveFilePicker) await Archivio.scrivi(await window.showSaveFilePicker({ suggestedName: nome, types: TIPO_PDF }), blob); else Archivio.scarica(blob, nome); }
  catch (e) { if (!annullato(e)) avvisa('PDF non salvato', 'Non sono riuscito a scrivere il file. Se è già aperto in un altro programma, chiudilo e riprova.', String(e.message || e)); }
}
async function salvaMolti() {
  const m = modello(), chi = inOrdine().filter(p => spuntati.has(p.id)); if (!m || !chi.length) return;
  const scelte = nessunaScelta(), voci = pannelloScelte(m, scelte, () => { });
  if (voci.length) {
    if (!await chiedi(`Scelte per ${plurale(chi.length, 'persona', 'persone')}`, [el('div', { class: 'att' }, el('b', { textContent: chi.length === 1 ? 'Valgono per la persona selezionata.' : `Le stesse scelte valgono per tutte le ${chi.length} persone selezionate.` }), chi.length > 1 ? el('div', { textContent: 'Se per qualcuno sono diverse, compila il suo modulo da solo.' }) : null), ...voci], [ANNULLA, { t: 'Continua', c: 'a', v: true }])) return;
    if (!await confermaDateVuote(dateVuote(m, scelte))) return;
  }
  try {
    const cartella = window.showDirectoryPicker ? await window.showDirectoryPicker({ mode: 'readwrite' }) : null, usati = new Set(), note = [], falliti = []; let fatti = 0;
    const occupato = async n => { if (usati.has(n.toLowerCase())) return true; if (!cartella) return false; try { await cartella.getFileHandle(n); return true; } catch (e) { if (e.name === 'NotFoundError') return false; if (e.name === 'TypeMismatchError') return true; throw e; } };
    $('#bMolti').disabled = true;
    for (const p of chi) {
      $('#bMolti').textContent = `Salvo ${fatti + falliti.length + 1} di ${chi.length}`;
      try {
        const r = await compila(m, p, scelte), base = nomePdf(m, p).slice(0, -4); let n = base + '.pdf'; for (let k = 2; await occupato(n); k++) n = `${base} (${k}).pdf`;   // mai sopra un file esistente
        const blob = new Blob([r.bytes], { type: 'application/pdf' });
        if (cartella) await Archivio.scrivi(await cartella.getFileHandle(n, { create: true }), blob); else { Archivio.scarica(blob, n); await new Promise(ok => setTimeout(ok, 300)); }
        usati.add(n.toLowerCase()); fatti++; if (r.avvisi.length) note.push(`${nomeDi(p)}: ${r.avvisi.join('; ')}`);
      } catch (e) { falliti.push(`${nomeDi(p)}: non salvato (${e.message || e})`); }
    }
    contaSpuntati(); avvisa(falliti.length ? 'Alcuni PDF non sono stati salvati' : 'Fatto', `${plurale(fatti, 'PDF salvato', 'PDF salvati')} su ${chi.length}.`, ...(falliti.length || note.length ? [el('div', { class: 'att' }, elenco([...falliti, ...note]))] : []));
  } catch (e) { contaSpuntati(); if (!annullato(e)) avvisa('PDF non salvati', String(e.message || e)); }
}

/* ---------- avvio ---------- */
document.querySelectorAll('nav [data-v]').forEach(b => b.onclick = () => mostra(b.dataset.v));
document.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { zoom = Math.min(4, Math.max(.4, zoom * (b.dataset.z > 0 ? 1.25 : .8))); disegnaModulo(); });
Object.entries({ '#bApri': apriDati, '#bSalva': () => salvaDati(), '#bDove': doveSono, '#bImporta': importa, '#bCategoria': nuovaCategoria, '#bAggiungi': () => schedaDipendente(), '#bNuovo': nuovoModulo, '#bElimina': eliminaModulo, '#bPdf': salvaPdf, '#bMolti': salvaMolti,
  '#bRinomina': async () => { const m = modello(), n = await chiediTesto('Rinomina il modulo', 'Nome', m.nome, x => dati.modelli.some(y => y !== m && uguali(y.nome, x)) ? 'Esiste già un modulo con questo nome.' : ''); if (n) { m.nome = n; cambiato(); riempiModuli($('#qualeModulo')); } } }).forEach(([s, f]) => $(s).onclick = f);
$('#cerca').oninput = disegnaTabella; $('#cercaC').oninput = disegnaPersone;
$('#tutti').onchange = e => { for (const p of cerca($('#cercaC').value)) e.target.checked ? spuntati.add(p.id) : spuntati.delete(p.id); disegnaPersone(); };
$('#qualeModulo').onchange = e => { modelloId = e.target.value; sceltoId = null; disegnaModulo(); }; $('#moduloC').onchange = e => { modelloId = e.target.value; sceltoId = null; disegnaCompila(); };
addEventListener('beforeunload', e => { if (modificato || copiaInAttesa) e.preventDefault(); });
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!$('#dlg').open) salvaDati(); } });
let ridisegna; addEventListener('resize', () => { clearTimeout(ridisegna); ridisegna = setTimeout(() => { if (vista !== 'dipendenti') mostra(vista); }, 250); });
const avviato = (async () => {
  $('#corpo').inert = true; let c;
  try { c = await Archivio.leggiCopia(); }
  catch (e) { copiaFerma = !PROG ? 'La copia automatica nel browser non funziona. Salva spesso i dati nel tuo file.' : e.name === 'NotFoundError' ? `Non trovo più il file ${file.percorso}. È stato spostato o cancellato? Premi «Apri dati» e scegli dov'è ora. Nella cartella «copie» ci sono le versioni dei giorni scorsi.` : `Non riesco a leggere o scrivere il file dei dati. ${e.message}`; mostraAvviso(copiaFerma); }
  if (c) {
    Archivio.rev = c.rev;
    try { dati = leggi(c.testo); file = c.file || null; nomeFile = c.nomeFile || ''; impronta = c.impronta || null; modificato = !!c.modificato; }
    catch (e) {   // la copia rovinata si mette da parte prima che qualcosa possa scriverci sopra
      try { await Archivio.scriviCopia(c, 'rovinata-' + Date.now()); } catch { copiaFerma = 'ferma'; }
      if (PROG) mostraAvviso(`Il file ${file.percorso} è rovinato: non l'ho toccato. Premi «Apri dati» e scegli una versione dei giorni scorsi nella cartella «copie».`);
      else mostraAvviso('La copia automatica nel browser è rovinata. L\'ho messa da parte. Apri il tuo file con «Apri dati».', el('button', { textContent: 'Salva la copia rovinata', onclick: () => Archivio.scarica(new Blob([String(c.testo)]), 'copia-rovinata.txt') }));
    }
  }
  if (PROG) $('#bSalva').textContent = 'Salva una copia';
  $('#corpo').inert = false; mostraStato(); mostra('dipendenti');
})();
