#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# rg-raros.js / rg-raros.wasm: o motor dos formatos raros para o site (rgy.cpp + rgy_api.cpp): nuade e libxmp, das mesmas
# fontes do programa (chiptune-player/programa/motor/libs, baixadas e alteradas por baixar.sh).
set -e
cd "$(dirname "$0")"
L=${LIBS:-../../../chiptune-player/programa/motor/libs}
O=/tmp/rgy-wasm; mkdir -p $O
N=$L/nuade
sh nuade_lista.sh $N > nuade_players.c
cc() { s=$1; shift; o=$O/$(echo "$s" | sed 's#^\.\./*##;s#[/.]#_#g').o; [ "$o" -nt "$s" ] || echo "$* -c $s -o $o"; }
{ ND="-O2 -w -std=gnu11 -DNDEBUG -I$N/include -I$N/src"
  for f in $N/src/*.c nuade_players.c; do cc $f emcc $ND; done
  for p in $(sed -n 's/.*&nuade_player_\(.*\),/\1/p' nuade_players.c); do for f in $N/players/$p/*.c; do cc $f emcc $ND -I$N/players/$p; done; done
  X=$L/libxmp; for f in $(tr ' \t' '\n\n' < $X/cmake/libxmp-sources.cmake | tr -d '")' | grep '\.c$' | grep -v 'win32\|/lite' | sort -u); do cc $X/$f emcc -O2 -w -DNDEBUG -DLIBXMP_STATIC -DBUILDING_STATIC -I$X/include -I$X/src; done
  T=$L/tfmx/src; [ -f $T/Config.h ] || printf '#define PACKAGE "libtfmxaudiodecoder"\n#define VERSION "1.0.18"\n' > $T/Config.h
  for f in $T/*.cpp $T/Chris/*.cpp $T/Chris/DNS/*.cpp $T/Jochen/*.cpp; do cc $f em++ -O2 -w -std=c++17 -DNDEBUG -I$T -I$T/Chris -I$T/Chris/DNS -I$T/Jochen; done
} | xargs -P${J:-3} -d '\n' -I{} sh -c '{}'
em++ -O2 -w -std=c++17 -DNDEBUG -DRGY_COM_XMP -DLIBXMP_STATIC -I. -I$N/include -I$N/src -I$L/libxmp/include -I$L/tfmx/src rgy.cpp rgy_tfmx.cpp rgy_api.cpp $O/*.o -sMODULARIZE=1 -sEXPORT_NAME=RGRAROS -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16,HEAPF64,UTF8ToString,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-raros.js
ls -la ../../chiptune-player/rg-raros.*
