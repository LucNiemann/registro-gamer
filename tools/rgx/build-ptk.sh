#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# rg-ptk.js / rg-ptk.wasm: ProTrekkr e NoiseTrekker (rgy_ptk.cpp + rgy_api.cpp)
# uso: [REPLAYER=pasta do rePlayer] [ZLIB=pasta da zlib] sh build-ptk.sh
set -e
cd "$(dirname "$0")"
L=${LIBS:-../../../chiptune-player/programa/motor/libs}
ZL=${ZLIB:-/home/claude/furnace/extern/zlib}   # zlib do Furnace
O=/tmp/rgy-ptk; mkdir -p $O
cc() { s=$1; shift; o=$O/$(echo "$s" | sed 's#^\.\./*##;s#[/.]#_#g').o; [ "$o" -nt "$s" ] || echo "$* -c $s -o $o"; }
{
  # ProTrekkr: o tocador sem janelas do rePlayer (só os arquivos dele)
  P=${REPLAYER:-/tmp/rg-replayer}; [ -d $P/source/Replays/ProTrekkr ] || { git clone -q --filter=blob:none --no-checkout https://github.com/arnaud-neny/rePlayer $P; (cd $P; git sparse-checkout set source/Replays/ProTrekkr; git checkout -q bb625a2204dd1a726e54eb51c0d1ef3228bf1cc1); }
  K=$P/source/Replays/ProTrekkr/protrekkr; KI="-I$K -I$K/include -I$ZL"; KD="-D__STAND_ALONE__ -D__WINAMP__ -D__REPLAYER__ -D__MP3_CODEC__"
  for f in $K/editors/patterns_blocks.cpp $K/files/303s.cpp $K/files/files.cpp $K/files/reverbs.cpp $K/files/synths.cpp $K/replay/replay.cpp $K/replay/synth.cpp $K/replay/tb_303.cpp; do cc $f em++ -O2 -w -std=c++17 $KD $KI; done
  cc $K/replay/samples_unpack.cpp em++ -O2 -w -std=c++17 $KI
  cc $K/replay/wavpack.cpp em++ -O2 -w -std=c++17 $KD -D__GCC__ -D__LINUX__ $KI
  for f in adler32 crc32 inflate inffast inftrees zutil uncompr; do cc $ZL/$f.c emcc -O2 -w -I$ZL; done
  cc ./rgy_ptk.cpp em++ -O2 -w -std=c++17 $KD $KI -I. -I$L/openmpt/include
} | xargs -P${J:-3} -d '\n' -I{} sh -c '{}'
em++ -O2 -w -std=c++17 -I. rgy_api.cpp $O/*.o -sMODULARIZE=1 -sEXPORT_NAME=RGPTK -sINITIAL_MEMORY=67108864 -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16,HEAPF64,UTF8ToString,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-ptk.js
ls -la ../../chiptune-player/rg-ptk.*
