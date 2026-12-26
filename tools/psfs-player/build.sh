#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# tocadores do Chiptune Player web feitos das MESMAS fontes do motor nativo do programa (chiptune-player/programa/motor/fontes):
#   rg-gsf.js/.wasm  Game Boy Advance (GSF): viogsf (VBA-M, de kode54) + rggsf.cpp
#   rg-usf.js/.wasm  Nintendo 64 (USF): lazyusf2 (Mupen64plus, kode54/derselbst) + rgusf.c
#   rg-2sf.js/.wasm  Nintendo DS (2SF): vio2sf (DeSmuME, de Christopher Snowhill) + rg2sf.c
# Com eles, o site também cala e muda o volume de cada canal desses formatos.
# uso: sh build.sh pasta_do_zlib [pasta motor/fontes]
set -e
cd "$(dirname "$0")"
Z=$(cd "${1:?informe a pasta do zlib, por exemplo furnace/extern/zlib}" && pwd)
F=${2:-../../../chiptune-player/programa/motor/fontes}
S=../../chiptune-player
O=/tmp/rg-psfs; mkdir -p $O; rm -f $O/*.o
n=0
c() { # opções... arquivo
  n=$((n+1)); eval "a=\${$#}"; case $a in *.cpp) k=em++;; *) k=emcc;; esac
  $k -O3 -w -DNDEBUG -I$Z "$@" -c -o $O/$P-$n.o & [ $((n % 4)) -ne 0 ] || wait; }
P=z; for f in adler32 crc32 inflate inffast inftrees uncompr zutil; do c $Z/$f.c; done; wait
liga() { # nome do módulo, arquivo, funções
  em++ -O3 $O/$P-*.o $O/z-*.o -sMODULARIZE=1 -sEXPORT_NAME=$1 -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,node -sEXPORTED_FUNCTIONS=$3,_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16 -o $S/$2.js; }
P=gsf; V=$F/viogsf/vbam
for f in $F/rggsf.cpp $V/apu/Multi_Buffer.cpp $V/apu/Gb_Oscs.cpp $V/apu/Gb_Apu.cpp $V/apu/Effects_Buffer.cpp $V/apu/Blip_Buffer.cpp $V/gba/Sound.cpp $V/gba/GBA.cpp $V/gba/GBA-thumb.cpp $V/gba/GBA-arm.cpp $V/gba/bios.cpp; do c -std=c++11 -I$F/viogsf -I$V $f; done; wait
liga RGGSF rg-gsf _gsf_begin,_gsf_add_psf,_gsf_start,_gsf_render,_gsf_mute,_gsf_ganho
P=usf; L=$F/lazyusf2
for f in $F/rgusf.c $(ls $L/ai/*.c $L/api/*.c $L/debugger/*.c $L/main/*.c $L/memory/*.c $L/pi/*.c $L/r4300/*.c $L/rdp/*.c $L/ri/*.c $L/rsp/*.c $L/rsp_hle/*.c $L/rsp_lle/*.c $L/si/*.c $L/usf/*.c $L/vi/*.c | grep -v "bench\.c\|main_lle\.c\|dbg_print\.c\|disassemble_rsp\.c"); do c -I$L -I$F $f; done; wait
liga RGUSF rg-usf _usf_rg_begin,_usf_rg_add_psf,_usf_rg_start,_usf_rg_render,_usf_rg_mute,_usf_rg_ganho,_usf_rg_usadas
P=ds
for f in $F/rg2sf.c $F/vio2sf/*.c $F/vio2sf/*.cpp; do c -I$F/vio2sf -I$F $f; done; wait
liga RG2SF rg-2sf _ds_begin,_ds_add_psf,_ds_start,_ds_render,_ds_mute,_ds_ganho
ls -la $S/rg-gsf.* $S/rg-usf.* $S/rg-2sf.*
