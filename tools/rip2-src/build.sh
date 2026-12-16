#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# rg-rip2.js (um arquivo só): extrator de QSF, NCSF e PSF2 para a importação do Tracker e do Chiptune Studio.
# Usa as fontes de ../qsf-player (Highly Quixotic), ../ncsf-player (SSEQPlayer) e ../psf2-player + ../rip-src/he (Highly Experimental). uso: sh build.sh pasta_do_zlib
set -e
cd "$(dirname "$0")"
Z=${1:?informe a pasta do zlib}
ZS="$Z/adler32.c $Z/crc32.c $Z/inflate.c $Z/inffast.c $Z/inftrees.c $Z/uncompr.c $Z/zutil.c"
mkdir -p /tmp/rgrip2 && rm -f /tmp/rgrip2/*.o
for f in $ZS ../qsf-player/hq/*.c; do emcc -O2 -w -DEMU_COMPILE -DEMU_LITTLE_ENDIAN -DNDEBUG -I$Z -I../qsf-player/hq -c $f -o /tmp/rgrip2/$(basename $f .c).o; done
for f in ../rip-src/he/*.c ../psf2-player/rgpsx.c; do emcc -O2 -w -DEMU_COMPILE -DEMU_LITTLE_ENDIAN -DNDEBUG -DRG_PSF2_RIP -I$Z -I../rip-src -c $f -o /tmp/rgrip2/he_$(basename $f .c).o; done
for f in ../ncsf-player/ncsf/*.cpp; do em++ -O2 -w -std=c++17 -DNDEBUG -I../ncsf-player/ncsf -c $f -o /tmp/rgrip2/n_$(basename $f .cpp).o; done
em++ -O2 -w -std=c++17 -DEMU_COMPILE -DEMU_LITTLE_ENDIAN -DNDEBUG -I$Z -I../qsf-player -I../qsf-player/hq -I../ncsf-player -I../ncsf-player/ncsf \
  rgrip2.cpp /tmp/rgrip2/*.o -sMODULARIZE=1 -sEXPORT_NAME=RGRIP2 -sALLOW_MEMORY_GROWTH=1 -sDISABLE_EXCEPTION_CATCHING=0 \
  -sENVIRONMENT=web,worker,node -sSINGLE_FILE=1 \
  -sEXPORTED_FUNCTIONS=_malloc,_free,_qrip_begin,_qrip_section,_qrip_run,_nrip_begin,_nrip_section,_nrip_sseq,_nrip_run,_p2rip_begin,_p2rip_section,_p2rip_run,_rip_log,_rip_blob,_rip_blob_size \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPF64 -o ../../chiptune-player/rg-rip2.js
