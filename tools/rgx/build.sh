#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# rg-extra.js / rg-extra.wasm: o motor rgx (AdLib, AY/YM, SNDH, PMD, HVL/AHX, PxTone, Organya, klystrack) para o site e
# para a importação do Tracker/Studio. O programa (PC/Android) compila as mesmas fontes (chiptune-player/programa/motor).
set -e
cd "$(dirname "$0")"
O=/tmp/rgx-wasm; mkdir -p $O; rm -f $O/*.o
D="-O2 -w -Wno-c++11-narrowing -DNDEBUG -Dstricmp=strcasecmp -DpxINCLUDE_OGGVORBIS -DpxINCLUDE_OGGVORBIS_STB -DNOSDL_MIXER"
I="-I. -Iadplug -Ibinio -Iatari -Iatari/external -Iatari/external/Musashi -Ipxtone -Ipxtone/stb_vorbis -Ipmd -Ipmd/pmdwin -Ipmd/fmgen -Iklys/sdl -Iklys/snd -Iklys"
n=0
for f in $(ls adplug/*.cpp | grep -v "realopl\|analopl") binio/*.cpp atari/*.cpp atari/external/*.cpp atari/external/Musashi/*.cpp pxtone/*.cpp pmd/fmgen/*.cpp pmd/pmdwin/*.cpp; do
  n=$((n+1)); em++ $D -std=c++17 $I -c $f -o $O/$n.o &
  [ $((n % 4)) -eq 0 ] && wait
done
for f in adplug/*.c pt3/*.c hvl/replay.c hvl/hvl_rg.c organya/organya.c pmd/pmdmini.c klys/snd/*.c klys/lib/ksnd.c; do
  n=$((n+1)); emcc $D $I -c $f -o $O/$n.o &
  [ $((n % 4)) -eq 0 ] && wait
done
wait
em++ $D -std=c++17 $I rgx.cpp $O/*.o -sMODULARIZE=1 -sEXPORT_NAME=RGX -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free,_rgx_kind,_rgx_add_file,_rgx_clear_files,_rgx_open,_rgx_close,_rgx_tracks,_rgx_track,_rgx_set_track,_rgx_render,_rgx_ended,_rgx_info,_rgx_voices,_rgx_voice_name,_rgx_mute,_rgx_str,_rgx_chip_clock,_rgx_chip_type,_rgx_seek,_rgx_rip,_rgx_rip_log \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16,HEAPF64,UTF8ToString,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-extra.js
ls -la ../../chiptune-player/rg-extra.*
