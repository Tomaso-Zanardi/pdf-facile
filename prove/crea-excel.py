#!/usr/bin/env python3
"""Crea i file Excel di prova, con dati inventati. La copia "-calcolato" passa da LibreOffice: altro programma, altro modo di scrivere il file."""
import datetime as D, pathlib, subprocess, tempfile, openpyxl
from openpyxl.utils.datetime import CALENDAR_MAC_1904
Q = pathlib.Path(__file__).resolve().parent
def crea(nome, mac=False):
    w = openpyxl.Workbook(); w.properties.creator = 'prova'
    if mac: w.epoch = CALENDAR_MAC_1904
    w.active.title = 'Istruzioni'; w.active['A1'] = 'Questo foglio spiega come usare il file'
    n = w.create_sheet('Nascosto'); n['A1'] = 'non deve comparire'; n.sheet_state = 'hidden'
    s = w.create_sheet('Personale'); s['A1'] = 'Elenco del personale'
    T = ['Cognome', 'Nome', 'Codice Fiscale', 'Matricola', 'CAP', 'Data assunzione', 'Nascita', 'Stipendio', 'Doppio', 'Telefono', 'Part time', 'Errore']
    F = {4: '000000', 5: '00000', 6: 'dd/mm/yyyy', 7: '[$-410]d\\ mmmm\\ yyyy', 8: '#,##0.00\\ "€"', 11: '0%'}
    R = [['Rossi', 'Giulia', 'RSSGLI85C41X000X', 42, 123, D.date(2021, 3, 1), D.date(1985, 3, 1), 1850.5, '=H4*2', 3331234567, .5, None],
         ["D'Àmico", 'Nicolò', None, 1207, 40121, D.date(2019, 9, 15), D.date(1900, 2, 1), 2100, '=H5*2', None, 1, '=1/0'],
         [None] * 12, ['Bianchi', None, 'BNCXXX90A01X000X', None, 4010, None, None, None, None, None, None, None]]
    for c, t in enumerate(T, 1): s.cell(3, c, t)
    for r, riga in enumerate(R, 4):
        for c, v in enumerate(riga, 1):
            if v is not None: s.cell(r, c, v).number_format = F.get(c, 'General')
    w.save(Q / nome)
crea('personale.xlsx'); crea('personale-1904.xlsx', True)
with tempfile.TemporaryDirectory() as t:
    subprocess.run(['soffice', f'-env:UserInstallation=file://{t}/p', '--headless', '--convert-to', 'xlsx:Calc MS Excel 2007 XML', '--outdir', t, str(Q / 'personale.xlsx')], check=True, capture_output=True, timeout=100)
    (Q / 'personale-calcolato.xlsx').write_bytes(pathlib.Path(t, 'personale.xlsx').read_bytes())
w = openpyxl.Workbook(); w.properties.creator = 'prova'; s = w.active; s.title = 'Personale'
for r in (['Cognome', 'Nome', 'Codice fiscale', 'Matricola', 'Città', 'Data assunzione'], ['Rossi', 'Giulia', 'RSSGLI85C41X000X', 17, 'Villaprova', D.date(2021, 3, 1)], ['Bianchi', 'Marco', 'BNCMRC79H12X000X', 9, 'Borgofinto', D.date(2019, 9, 15)],
          ['Conti', 'Laura', 'CNTLRA90E47X000X', 31, 'Montesempio', D.date(2025, 10, 6)], ['Galli', 'Pietro', 'GLLPTR83M18X000X', 32, 'Borgofinto', D.date(2026, 1, 12)]): s.append(r)
for r in range(2, 6): s.cell(r, 4).number_format = '0000'; s.cell(r, 6).number_format = 'dd/mm/yyyy'
w.save(Q / 'personale-esempio.xlsx')
