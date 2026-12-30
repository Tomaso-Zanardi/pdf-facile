#!/usr/bin/env python3
"""Mette pagina, codice, librerie e carattere in un solo file: Moduli.html"""
import base64, pathlib
Q = pathlib.Path(__file__).resolve().parent; L = Q.parent / 'librerie'
b64 = lambda n: base64.b64encode((L / n).read_bytes()).decode()
js = lambda p: p.read_text('utf-8').replace('</script', '<\\/script').replace('<!--', '<\\!--')
dato = lambda i, n: f'<script type="application/octet-stream" id="{i}">{b64(n)}</script>\n'
lic = (L / 'LICENZE.txt').read_text('utf-8'); assert '</script' not in lic
blocco = (f'<script type="text/plain" id="licenze">{lic}</script>\n' + dato('pdfjs', 'pdf.min.mjs') + dato('pdfjsWorker', 'pdf.worker.min.mjs') + dato('carattere', 'LiberationSans-Regular.ttf')
          + ''.join(f'<script>{js(L / n)}</script>\n' for n in ('pdf-lib.min.js', 'fontkit.umd.min.js')) + f'<script>{js(Q / "excel.js")}</script>\n<script>{js(Q / "app.js")}</script>')
h = (Q / 'app.html').read_text('utf-8'); assert h.count('<!--LIBRERIE-->') == 1
out = Q.parent / 'Moduli.html'; out.write_text(h.replace('<!--LIBRERIE-->', blocco), 'utf-8'); print(out.name, round(out.stat().st_size / 1e6, 1), 'MB')
