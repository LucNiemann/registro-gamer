# rg-import-raros.js com as extensões de listas.py · uso: python3 gerar.py
import os
from listas import *
A = os.path.dirname(os.path.abspath(__file__)); s = open(A + '/rg-import-raros.src.js', encoding='utf-8').read()
for k, v in (('UADE', UADE), ('PREU', [x for x in UADE if x != 'hn']), ('AT3', AT3), ('CONV', CONV), ('ZX', ZX), ('OMPT', OMPT), ('RAROS', TFMX + NUADE + NOVOS + [x for x in NOVOS2 if x not in ('xrns', 'bbsong')] + ['mad']), ('PRE', [x for x in TFMX + NUADE + NOVOS + SO_PREFIXO if len(x) > 1])): s = s.replace('@' + k + '@', '|'.join(v))
open(A + '/../../chiptune-player/rg-import-raros.js', 'w', encoding='utf-8').write(s)
