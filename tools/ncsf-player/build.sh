#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# tocador de NCSF (Nintendo DS, Nitro Composer) do Chiptune Player: rg-ncsf.js/.wasm = SSEQPlayer do in_xsf (Naram Qashat,
# a partir do FeOS Sound System de fincs; ncsf/) + rgncsf.cpp. As mesmas fontes do motor nativo do programa.
# uso: sh build.sh pasta_do_zlib
set -e
cd "$(dirname "$0")"
Z=${1:?informe a pasta do zlib, por exemplo furnace/extern/zlib}
ZS="$Z/adler32.c $Z/crc32.c $Z/inflate.c $Z/inffast.c $Z/inftrees.c $Z/uncompr.c $Z/zutil.c"
for f in $ZS; do emcc -O3 -w -I$Z -c $f -o /tmp/rgncsf_$(basename $f .c).o; done
em++ -O3 -std=c++17 -DNDEBUG -I$Z -Incsf -I. -w rgncsf.cpp ncsf/*.cpp /tmp/rgncsf_*.o -sMODULARIZE=1 -sEXPORT_NAME=RGNCSF \
  -sALLOW_MEMORY_GROWTH=1 -sDISABLE_EXCEPTION_CATCHING=0 -sENVIRONMENT=web,node \
  -sEXPORTED_FUNCTIONS=_ncsf_begin,_ncsf_add_psf,_ncsf_start,_ncsf_render,_ncsf_mute,_ncsf_ganho,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16 -o ../../chiptune-player/rg-ncsf.js
