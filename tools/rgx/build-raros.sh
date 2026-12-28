#!/bin/bash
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
  R="-Irgn -Irgn/fmp -Irgn/prt"; for f in rgn/fmp/common/*.c rgn/fmp/fmdriver/*.c rgn/fmp/libopna/*.c rgn/prt/*.c z80/rg_*.c; do cc $f emcc -O2 -w -std=gnu11 -DNDEBUG $R -Iz80 -Iz80/kmz80; done
  S=rgn/sc68; SI="-DINT68_BITS=64 -DHAVE_STDINT_H -include stdint.h -DHAVE_CONFIG_H -Irgn/sc68 -I$S/libsc68 -I$S/file68 -I$S/file68/sc68 -I$S/unice68 -I$S/sc68-libc -I$S/libsc68/sc68 -I$S/libsc68/emu68"
  for f in $S/file68/src/*.c; do cc $f emcc -O2 -w -std=gnu11 -DNDEBUG $SI -I$S/file68/src; done
  for f in rgn/sc68_mapa.c $S/unice68/*.c $S/sc68-libc/basename.c $S/libsc68/dial68/*.c $S/libsc68/emu68/{emu68,error68,getea68,inst68,ioplug68,lines68,mem68}.c $S/libsc68/io68/{io68,mfpemul,mfp_io,mwemul,mw_io,paulaemul,paula_io,shifter_io,ymemul,ym_blep,ym_dump,ym_envel,ym_io,ym_puls}.c $S/libsc68/src/*.c; do cc $f emcc -O2 -w -std=gnu11 -DNDEBUG $SI; done
  for f in rgo/pac/{effect,error,init,read,seek}.c rgo/rg_pac.c rgo/rg_mtp.c rgo/mtp/{ssmt,ntgs,asif}.c rgo/rg_xrns.c; do cc $f emcc -O2 -w -std=gnu11 -DNDEBUG -Irgo -Irgo/xrns; done
  for f in rgo/rg_uni.c $(ls rgo/mikmod/*/*.c | grep -v virtch_common); do cc $f emcc -O2 -w -DNDEBUG -Irgo/mikmod/include -DHAVE_SNPRINTF -DHAVE_FCNTL_H -DHAVE_LIMITS_H -DHAVE_UNISTD_H -DNO_HQMIXER -DNO_DEPACKERS -DMIKMOD_STATIC; done
  BZ="-Irgo -Irgo/beep/include -Irgo/beep/lib/z80cpu -Irgo/beep/lib/bbsong -Irgo/beep/lib/z80gen -Dz80_init=rgb_z80_init -Dz80_step=rgb_z80_step -Dz80_gen_int=rgb_z80_gen_int -Dz80_gen_nmi=rgb_z80_gen_nmi -Dz80_debug_output=rgb_z80_dbg"
  cc rgo/beep/lib/z80cpu/z80.c emcc -O2 -w -DNDEBUG $BZ; for f in rgo/rg_beep.cpp $(find rgo/beep/lib -name '*.cpp'); do cc $f em++ -O2 -w -std=c++17 -fexceptions -DNDEBUG $BZ; done
  cc atari/ym2149c.cpp em++ -O2 -w -std=c++17 -DNDEBUG -Iatari
  K=$L/libkss/modules; cc $K/emu76489/emu76489.c emcc -O2 -w -DNDEBUG; cc $K/emu2413/emu2413.c emcc -O2 -w -DNDEBUG
} | xargs -P${J:-3} -d '\n' -I{} sh -c '{}'
em++ -O2 -w -std=c++17 -fexceptions -DNDEBUG -DRGY_COM_XMP -DRGY_COM_RGO -DLIBXMP_STATIC -I. -I$N/include -I$N/src -I$L/libxmp/include -I$L/tfmx/src -Irgn/fmp -Irgn/sc68/libsc68 -Irgn/sc68/file68 -I$L/libkss/modules/emu76489 -I$L/libkss/modules/emu2413 rgy.cpp rgy_tfmx.cpp rgn.cpp rgo.cpp rgy_api.cpp $O/*.o -sMODULARIZE=1 -sEXPORT_NAME=RGRAROS -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16,HEAPF64,UTF8ToString,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-raros.js
ls -la ../../chiptune-player/rg-raros.*
