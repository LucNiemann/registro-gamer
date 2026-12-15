# lista os .c do libxmp (núcleo + ProWizard, sem os descompactadores) a partir do cmake/libxmp-sources.cmake dele
import re, sys
x = sys.argv[1]
s = open(x + '/cmake/libxmp-sources.cmake').read()
b = dict(re.findall(r'set\((\w+)\s+(.*?)\)', s, re.S))
print(' '.join(x + '/' + f for k in ('LIBXMP_SRC_LIST', 'LIBXMP_SRC_LIST_PROWIZARD') for f in b[k].split()))
