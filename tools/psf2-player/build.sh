#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# tocador de PSF2 (PlayStation 2) do Chiptune Player: rg-psf2.js/.wasm = Highly Experimental (../rip-src/he) + rgpsx.c +
# rgpsf2.c. As mesmas fontes do motor nativo do programa (chiptune-player/programa/motor/fontes).
# uso: sh build.sh pasta_do_zlib
set -e
cd "$(dirname "$0")"
Z=${1:?informe a pasta do zlib, por exemplo furnace/extern/zlib}
ZS="$Z/adler32.c $Z/crc32.c $Z/inflate.c $Z/inffast.c $Z/inftrees.c $Z/uncompr.c $Z/zutil.c"
emcc -O3 -DEMU_COMPILE -DEMU_LITTLE_ENDIAN -DNDEBUG -I$Z -I../rip-src -w rgpsf2.c rgpsx.c ../rip-src/he/*.c $ZS -sMODULARIZE=1 -sEXPORT_NAME=RGPSF2 \
  -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,node -sEXPORTED_FUNCTIONS=_psf2_begin,_psf2_add_psf,_psf2_start,_psf2_render,_psf2_mute,_psf2_ganho,_psf_begin,_psf_add_psf,_psf_start,_psf_render,_psf_mute,_psf_ganho,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16 -o ../../chiptune-player/rg-psf2.js
