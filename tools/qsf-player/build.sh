#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# tocador de QSF (Capcom QSound: CPS1/CPS2/ZN) do Chiptune Player: rg-qsf.js/.wasm = Highly Quixotic (Neill Corlett /
# Christopher Snowhill, hq/) + rgqsf.c. As mesmas fontes do motor nativo do programa (chiptune-player/programa/motor/fontes).
# uso: sh build.sh pasta_do_zlib
set -e
cd "$(dirname "$0")"
Z=${1:?informe a pasta do zlib, por exemplo furnace/extern/zlib}
ZS="$Z/adler32.c $Z/crc32.c $Z/inflate.c $Z/inffast.c $Z/inftrees.c $Z/uncompr.c $Z/zutil.c"
emcc -O3 -DEMU_COMPILE -DEMU_LITTLE_ENDIAN -DNDEBUG -I$Z -Ihq -I. -w rgqsf.c hq/*.c $ZS -sMODULARIZE=1 -sEXPORT_NAME=RGQSF \
  -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,node -sEXPORTED_FUNCTIONS=_qsf_begin,_qsf_add_psf,_qsf_start,_qsf_render,_qsf_mute,_qsf_ganho,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16 -o ../../chiptune-player/rg-qsf.js
