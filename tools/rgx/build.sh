#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# rg-extra.js / rg-extra.wasm: o motor rgx (AdLib, AY/YM, SNDH, PMD, HVL/AHX, PxTone, Organya, klystrack, WSR, SPU) para o site e
# para a importação do Tracker/Studio. O programa (PC/Android) compila as mesmas fontes (chiptune-player/programa/motor).
set -e
cd "$(dirname "$0")"
O=/tmp/rgx-wasm; mkdir -p $O; rm -f $O/*.o
D="-O2 -w -Wno-c++11-narrowing -DNDEBUG -Dstricmp=strcasecmp -DpxINCLUDE_OGGVORBIS -DpxINCLUDE_OGGVORBIS_STB -DNOSDL_MIXER"
I="-I. -Iadplug -Ibinio -Iatari -Iatari/external -Iatari/external/Musashi -Ipxtone -Ipxtone/stb_vorbis -Ipmd -Ipmd/pmdwin -Ipmd/fmgen -Iklys/sdl -Iklys/snd -Iklys"
n=0
for f in $(ls adplug/*.cpp | grep -v "realopl\|analopl") binio/*.cpp smaf/*.cpp atari/*.cpp atari/external/*.cpp atari/external/Musashi/*.cpp pxtone/*.cpp pmd/fmgen/*.cpp pmd/pmdwin/*.cpp; do
  n=$((n+1)); em++ $D -std=c++17 $I -c $f -o $O/$n.o &
  [ $((n % 4)) -eq 0 ] && wait
done
for f in adplug/*.c pt3/*.c cbm/*.c z80/*.c sv/*.c wsr/*.c wsr/nec/nec.c rgx-spu.c hvl/replay.c hvl/hvl_rg.c organya/organya.c pmd/pmdmini.c klys/snd/*.c klys/lib/ksnd.c; do
  n=$((n+1)); emcc $D $I -c $f -o $O/$n.o &
  [ $((n % 4)) -eq 0 ] && wait
done
# SPU do PlayStation (Highly Experimental, o mesmo do PSF): para o formato SPU
for f in ../rip-src/he/spu.c ../rip-src/he/spucore.c; do
  n=$((n+1)); emcc -O2 -w -DEMU_COMPILE -DEMU_LITTLE_ENDIAN -DNDEBUG -I../rip-src/he -c $f -o $O/$n.o &
done
wait
# libxmp (o mesmo do programa): só para ler os módulos na importação (xmpler.c)
X=${XMP:-../../../chiptune-player/programa/motor/libs/libxmp}
XD="-O2 -w -DLIBXMP_STATIC -DBUILDING_STATIC -DLIBXMP_NO_DEPACKERS -I$X/include -I$X/src"
XS=$(python3 xmp_fontes.py $X)
for f in $XS xmpler.c; do
  n=$((n+1)); emcc $XD -c $f -o $O/x$n.o &
  [ $((n % 4)) -eq 0 ] && wait
done
wait
# KSS (MSX, Master System, Game Gear): libkss e os chips dele, com o volume por canal (a mesma pasta do programa, já alterada)
KS=${LIBKSS:-../../../chiptune-player/programa/motor/libs/libkss}
KI="-I$KS/src -I$KS/modules -I$KS/modules/emu76489 -I$KS/modules/emu2149 -I$KS/modules/emu2212 -I$KS/modules/emu2413 -I$KS/modules/emu8950 -I$KS/modules/kmz80"
for f in $(ls $KS/src/*.c $KS/src/kss/*.c $KS/src/vm/*.c $KS/src/rconv/*.c $KS/src/filters/*.c | grep -v kss2vgm) \
  $KS/modules/emu2149/emu2149.c $KS/modules/emu2212/emu2212.c $KS/modules/emu2413/emu2413.c $KS/modules/emu8950/emu8950.c $KS/modules/emu8950/emuadpcm.c \
  $KS/modules/emu76489/emu76489.c $KS/modules/kmz80/kmdmg.c $KS/modules/kmz80/kmevent.c $KS/modules/kmz80/kmr800.c $KS/modules/kmz80/kmz80.c $KS/modules/kmz80/kmz80c.c $KS/modules/kmz80/kmz80t.c; do
  n=$((n+1)); emcc -O2 -w -DNDEBUG -DEXCLUDE_DRIVER_ALL $KI -c $f -o $O/k$n.o &
  [ $((n % 4)) -eq 0 ] && wait
done
wait
em++ $D -DRGX_COM_KSS $KI -std=c++17 $I rgx.cpp $O/*.o -sMODULARIZE=1 -sEXPORT_NAME=RGX -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free,_rgx_kind,_rgx_add_file,_rgx_clear_files,_rgx_open,_rgx_close,_rgx_tracks,_rgx_track,_rgx_set_track,_rgx_render,_rgx_ended,_rgx_info,_rgx_voices,_rgx_voice_name,_rgx_mute,_rgx_gain,_rgx_str,_rgx_chip_clock,_rgx_chip_type,_rgx_seek,_rgx_rip,_rgx_rip_log,_rgx_notes,_rgx_notes_log,_rgx_solo,_rgx_wdb,_rgx_wdb_len,_rgx_pxt_json,_rgx_pxt_voice,_rgx_xmp_load,_rgx_xmp_json,_rgx_xmp_sample \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP8,HEAP16,HEAPF32,HEAPF64,UTF8ToString,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-extra.js
ls -la ../../chiptune-player/rg-extra.*
