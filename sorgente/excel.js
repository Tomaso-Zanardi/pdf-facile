'use strict';
/* Legge un file .xlsx senza librerie: è uno zip di file XML. Restituisce i fogli con i valori come si vedono in Excel.
   Regola: ciò che non si può leggere con certezza resta vuoto e finisce in "dubbi", mai un valore inventato. */
async function leggiExcel(buffer) {
  const u = new Uint8Array(buffer), dv = new DataView(buffer), no = m => { throw Error(m); }, ROTTO = 'Questo file Excel è rovinato o incompleto.';
  if (u[0] === 0xd0 && u[1] === 0xcf) no('Questo file Excel è protetto da password oppure è nel vecchio formato .xls. Aprilo in Excel e salvalo come «Cartella di lavoro di Excel (.xlsx)», senza password.');
  /* zip: l'indice è in fondo al file */
  let e = u.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) no(ROTTO);
  const quanti = dv.getUint16(e + 10, true), voci = new Map(), nomi = new TextDecoder(); let p = dv.getUint32(e + 16, true);
  if (quanti === 0xffff || p === 0xffffffff) no('Questo file Excel è troppo grande.');
  for (let i = 0; i < quanti; i++) {
    if (p + 46 > u.length || dv.getUint32(p, true) !== 0x02014b50) no(ROTTO);
    const n = dv.getUint16(p + 28, true), v = { bit: dv.getUint16(p + 8, true), metodo: dv.getUint16(p + 10, true), crc: dv.getUint32(p + 16, true), stretto: dv.getUint32(p + 20, true), largo: dv.getUint32(p + 24, true), qui: dv.getUint32(p + 42, true) };
    voci.set(nomi.decode(u.subarray(p + 46, p + 46 + n)).toLowerCase(), v); p += 46 + n + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  const xml = async nome => {
    const v = voci.get(nome.toLowerCase()); if (!v) return null;
    if (v.bit & 1) no('Questo file Excel è protetto da password.'); if (v.largo > 150e6) no('Questo file Excel è troppo grande.');
    if (v.qui + 30 > u.length || dv.getUint32(v.qui, true) !== 0x04034b50) no(ROTTO);
    const da = v.qui + 30 + dv.getUint16(v.qui + 26, true) + dv.getUint16(v.qui + 28, true), pezzo = u.slice(da, da + v.stretto); let b;
    if (v.metodo === 0) b = pezzo; else if (v.metodo === 8) try { b = new Uint8Array(await new Response(new Blob([pezzo]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); } catch { no(ROTTO); } else no(ROTTO);
    if (b.length !== v.largo || crc32(b) !== v.crc) no(ROTTO);
    const d = new DOMParser().parseFromString(new TextDecoder(b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(b), 'application/xml'); if (d.getElementsByTagName('parsererror').length) no(ROTTO); return d;
  };
  const tutti = (n, t) => n ? [...n.getElementsByTagNameNS('*', t)] : [], uno = (n, t) => n ? [...n.children].find(c => c.localName === t) : undefined;
  const attr = (n, nome) => [...n.attributes].find(a => a.localName === nome)?.value;
  /* collegamenti fra i pezzi */
  const legami = async parte => { const i = parte.lastIndexOf('/') + 1, base = parte.slice(0, i), m = new Map(); for (const r of tutti(await xml(`${base}_rels/${parte.slice(i)}.rels`), 'Relationship')) { const t = attr(r, 'Target') || ''; m.set(attr(r, 'Id'), { tipo: (attr(r, 'Type') || '').split('/').pop(), dove: new URL(t, 'http://x/' + base).pathname.slice(1) }); } return m; };
  const radice = [...(await legami('')).values()].find(r => r.tipo === 'officeDocument')?.dove || no('Questo non è un file Excel (.xlsx).');
  const libro = /\.bin$/i.test(radice) ? no('Questo file è nel formato .xlsb. In Excel salvalo come «Cartella di lavoro di Excel (.xlsx)».') : await xml(decodeURIComponent(radice));
  if (libro?.documentElement.localName !== 'workbook') no('Questo non è un file Excel (.xlsx).');
  const rel = await legami(radice), del1904 = ['1', 'true'].includes(tutti(libro, 'workbookPr')[0]?.getAttribute('date1904')), parte = async t => { const r = [...rel.values()].find(r => r.tipo === t); return r ? await xml(decodeURIComponent(r.dove)) : null; };
  const pulito = t => t.replace(/_x([0-9a-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const testoDi = n => pulito([...n.children].flatMap(c => c.localName === 't' ? [c.textContent] : c.localName === 'r' ? [...c.children].filter(t => t.localName === 't').map(t => t.textContent) : []).join(''));
  const comuni = tutti(await parte('sharedStrings'), 'si').map(testoDi), stili = await parte('styles');
  const codici = new Map(tutti(tutti(stili, 'numFmts')[0], 'numFmt').map(n => [n.getAttribute('numFmtId'), n.getAttribute('formatCode')]));
  const formati = tutti(tutti(stili, 'cellXfs')[0], 'xf').map(x => { const id = x.getAttribute('numFmtId') || '0'; return codici.get(id) ?? FORMATI_FISSI[id] ?? (id === '0' ? 'General' : null); });
  const fogli = [];
  for (const s of tutti(libro, 'sheet')) {
    const r = rel.get([...s.attributes].find(a => a.localName === 'id' && a.namespaceURI)?.value); if (r?.tipo !== 'worksheet' || /hidden/i.test(s.getAttribute('state') || '')) continue;
    const d = await xml(decodeURIComponent(r.dove)); if (!d) no(ROTTO);
    const righe = [], dubbi = [], note = []; let nr = 0, nascoste = 0;
    for (const riga of [...uno(d.documentElement, 'sheetData')?.children || []]) {
      nr = +riga.getAttribute('r') || nr + 1; let nc = 0; const valori = [];
      for (const c of riga.children) {
        if (c.localName !== 'c') continue; const rif = c.getAttribute('r'); nc = rif ? [...rif.match(/^[A-Z]+/i)?.[0].toUpperCase() || no(ROTTO)].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) : nc + 1; if (nc > 16384) no(ROTTO);
        const t = c.getAttribute('t') || 'n', v = uno(c, 'v')?.textContent ?? '', dubbio = m => dubbi.push(`${rif || `riga ${nr}`}: ${m}`); let x = '';
        if (t === 'inlineStr') x = uno(c, 'is') ? testoDi(uno(c, 'is')) : '';
        else if (v === '') { if (uno(c, 'f')) dubbio('formula senza risultato, apri il file in Excel e salvalo'); }
        else if (t === 's') x = comuni[+v] ?? no(ROTTO); else if (t === 'str') x = pulito(v); else if (t === 'b') x = v === '1' || v === 'true' ? 'VERO' : 'FALSO'; else if (t === 'e') dubbio(`errore di Excel ${v}`);
        else if (t === 'd') { const m = v.match(/^(\d{4})-(\d\d)-(\d\d)(?:T00:00(?::00(?:\.0+)?)?Z?)?$/); m ? x = `${m[3]}/${m[2]}/${m[1]}` : dubbio('data non riconosciuta'); }
        else { const st = c.getAttribute('s'), r = numeroExcel(+v, st ? formati[+st] ?? null : 'General', del1904); r.dubbio ? dubbio(r.dubbio) : x = r.x; }
        if (x !== '') valori[nc - 1] = x;
      }
      if (valori.length) { righe.push(valori); if (['1', 'true'].includes(riga.getAttribute('hidden'))) nascoste++; }
    }
    if (nascoste) note.push(nascoste === 1 ? 'Una riga è nascosta in Excel: qui è compresa.' : `${nascoste} righe sono nascoste in Excel: qui sono comprese.`);
    if (tutti(d, 'mergeCell').length) note.push('Nel foglio ci sono celle unite: il loro valore conta solo per la prima riga e la prima colonna.');
    fogli.push({ nome: s.getAttribute('name') || 'Foglio', righe, dubbi, note });
  }
  return fogli.filter(f => f.righe.length).length ? fogli.filter(f => f.righe.length) : no('In questo file Excel non ci sono dati.');
}
const TAVOLA_CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
const crc32 = b => { let c = -1; for (const x of b) c = TAVOLA_CRC[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };
const FORMATI_FISSI = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'd/m/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm', 19: 'h:mm:ss', 20: 'h:mm', 21: 'h:mm:ss', 22: 'd/m/yyyy h:mm', 27: 'yyyy/m/d', 28: 'yyyy/m/d', 29: 'yyyy/m/d', 30: 'yyyy/m/d', 31: 'yyyy/m/d', 36: 'yyyy/m/d', 37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss', 49: '@', 50: 'yyyy/m/d', 57: 'yyyy/m/d', 58: 'yyyy/m/d' };
/* Un numero e il suo formato: { x: testo } oppure { dubbio: motivo } */
function numeroExcel(n, codice, del1904) {
  const strano = { dubbio: 'numero con un formato che non so leggere' };
  if (!Number.isFinite(n) || codice == null) return strano;
  /* scompone il formato in pezzi; ogni pezzo fra virgolette è solo testo */
  const sezioni = [[]]; let quadre = [];
  for (let i = 0; i < codice.length; i++) {
    const c = codice[i], z = sezioni.at(-1);
    if (c === '"') { const f = codice.indexOf('"', i + 1); if (f < 0) return strano; z.push({ lit: codice.slice(i + 1, f) }); i = f; }
    else if (c === '\\') z.push({ lit: codice[++i] || '' }); else if (c === '_') { z.push({ lit: ' ' }); i++; } else if (c === '*') i++;
    else if (c === '[') { const f = codice.indexOf(']', i); if (f < 0) return strano; const q = codice.slice(i + 1, f); i = f; if (/^[<>=]/.test(q)) return strano; if (/^(h+|m+|s+)$/i.test(q)) { z.push({ c: q[0].toLowerCase(), passati: true }); quadre.push(q); } else if (q[0] === '$') z.push({ lit: q.slice(1).split('-')[0] }); }
    else if (c === ';') sezioni.push([]); else if (/^general/i.test(codice.slice(i))) { z.push({ gen: true }); i += 6; } else if (/^(am\/pm|a\/p)/i.test(codice.slice(i))) i += /^am/i.test(codice.slice(i)) ? 4 : 2; else z.push({ c });
  }
  const lettere = new Set(sezioni[0].filter(t => t.c && /[a-z]/i.test(t.c)).map(t => t.c.toLowerCase()));
  if ([...lettere].some(l => 'dmyhsg'.includes(l)) && !lettere.has('e')) {   // date e ore
    if ([...lettere].some(l => !'dmyhs'.includes(l))) return strano;
    const conData = lettere.has('d') || lettere.has('y') || (lettere.has('m') && !lettere.has('h') && !lettere.has('s')), conOra = lettere.has('h') || lettere.has('s'), due = v => String(v).padStart(2, '0');
    if (n < 0) return { dubbio: 'data non valida' };
    const secondi = Math.round(n * 86400), g = Math.floor(secondi / 86400), sec = secondi % 86400, ora = `${due(sec / 3600 | 0)}:${due((sec % 3600) / 60 | 0)}` + (sec % 60 ? ':' + due(sec % 60) : '');
    if (quadre.length) return /h/i.test(quadre[0]) && !conData ? { x: `${secondi / 3600 | 0}:${due((secondi % 3600) / 60 | 0)}` + (secondi % 60 ? ':' + due(secondi % 60) : '') } : strano;
    if (!conData) return n < 1 ? { x: ora } : strano;
    let giorno = del1904 ? g + 1462 : g; if (giorno < 1 || giorno === 60 && !del1904 || giorno > 2958465) return { dubbio: 'data non valida' }; if (giorno < 60) giorno++;   // Excel crede che il 29/2/1900 sia esistito
    const d = new Date(Date.UTC(1899, 11, 30) + giorno * 864e5);
    return { x: `${due(d.getUTCDate())}/${due(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}` + (conOra && sec ? ' ' + ora : '') };
  }
  if (Math.abs(n) >= 1e15) return { dubbio: 'numero troppo lungo, Excel ne ha perso le ultime cifre' };
  let s = sezioni[0], meno = n < 0 ? '-' : ''; if (n < 0 && sezioni[1]) { s = sezioni[1]; meno = ''; } else if (n === 0 && sezioni[2]) s = sezioni[2];
  let a = Math.abs(n); const conta = f => s.filter(f).length, cifra = t => t.c && '0#?'.includes(t.c), generale = v => { const t = String(Number(v.toPrecision(15))); return /e/i.test(t) ? null : t.replace('.', ','); };
  if (conta(t => t.gen) || s.length === 1 && s[0].c === '@') { const g = generale(a); return g === null ? strano : { x: (meno + s.map(t => t.lit ?? (t.gen || t.c === '@' ? g : t.c)).join('')).trim() }; }
  if (s.some(t => t.c && !/[0#?.,% \-+()\/:€$£]/.test(t.c)) || conta(t => t.c === '.') > 1) return strano;
  if (!s.some(cifra)) return { x: s.map(t => t.lit ?? t.c).join('').trim() };
  a = a * 100 ** conta(t => t.c === '%'); const punto = s.findIndex(t => t.c === '.'), primaP = punto < 0 ? s : s.slice(0, punto), dopo = punto < 0 ? [] : s.slice(punto + 1), ultima = primaP.findLastIndex(cifra);
  if (s.some((t, i) => t.c === '/' && s.some(cifra) && s.some(x => x.c === '?')) || dopo.some(t => t.c === ',') || primaP.some((t, i) => t.c === ',' && i > ultima)) return strano;   // frazioni e "migliaia"
  const dec = dopo.filter(cifra).length, tondo = Number(Math.round(Number(Number(a.toPrecision(15)) + 'e' + dec)) + 'e-' + dec); if (!Number.isFinite(tondo)) return strano;
  let [intero, resto = ''] = tondo.toFixed(dec).split('.'); if (intero === '0') intero = ''; if (!tondo) meno = '';
  const posti = primaP.filter(cifra), zeri = posti.length - Math.max(posti.findIndex(t => t.c === '0'), 0); if (posti.some(t => t.c === '0')) intero = intero.padStart(zeri, '0');
  let fuori = '';
  if (primaP.some(t => t.c === ',')) { const i1 = primaP.findIndex(cifra); if (primaP.slice(i1, ultima + 1).some(t => t.lit?.trim())) return strano; fuori = primaP.slice(0, i1).map(t => t.lit ?? t.c).join('') + intero.replace(/\B(?=(\d{3})+$)/g, '.') + primaP.slice(ultima + 1).map(t => t.lit ?? t.c).join(''); }
  else { let k = intero.length, restano = posti.length; for (let i = primaP.length - 1; i >= 0; i--) { const t = primaP[i]; if (!cifra(t)) { fuori = (t.lit ?? t.c) + fuori; continue; } restano--; const n1 = restano ? 1 : Math.max(k, 0); fuori = intero.slice(Math.max(0, k - n1), Math.max(0, k)) + fuori; k -= n1; } }
  let j = 0, coda = ''; for (const t of dopo) coda += cifra(t) ? resto[j++] : t.lit ?? t.c;
  if (dec) { const facoltative = dopo.filter(cifra).reverse().findIndex(t => t.c === '0'), togli = facoltative < 0 ? dec : facoltative; let c = resto; for (let i = 0; i < togli && c.endsWith('0'); i++) c = c.slice(0, -1); coda = coda.replace(/^\d*/, c); fuori += (c ? ',' : '') + coda; }
  return { x: (meno + fuori).trim() };
}
