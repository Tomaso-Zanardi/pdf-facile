# Moduli

Un programma per Windows che compila i moduli PDF con i dati dei dipendenti. Funziona senza internet.

1. **Dipendenti:** importi il tuo elenco Excel o aggiungi le persone a mano, con le categorie che vuoi.
2. **Moduli:** apri un PDF, disegni i rettangoli e scegli quale dato va in ognuno. Anche crocette e date.
3. **Compila:** scegli una o più persone e salvi i PDF pronti.

I dati si salvano da soli nella cartella `Moduli` del tuo utente, con una copia al giorno in `copie`. Non vengono inviati a nessuno. Il file non è protetto da password.

## Per chi sviluppa

I sorgenti sono in `sorgente/`; `python3 sorgente/costruisci.py` crea `Moduli.html`, e `windows/` lo trasforma in un programma. Prove: `node prova.mjs` e, in `windows/`, `npm ci` e `npm run prova`. Installatore: `npm run windows`. Le licenze dei componenti usati sono in `librerie/LICENZE.txt`.
