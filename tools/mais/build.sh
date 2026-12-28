#!/bin/bash
# rg-mais.js / rg-mais.wasm. Uso: bash build.sh [pasta com as fontes de github.com/creep-ltx/bbmp-sources abertas]
# Precisa de: libkss-15fb77f, StSound-a27c293, bmxplay-e77f921, scummvm-maxtrax-e6c3b10, zlib-blast-1.3.1, zlib (os .c da raiz)
# gerado/: os tocadores em código de 6502 e Z80 já montados (VIC-TRACKER com dasm; GBSoundSystem com rgbds; NerdTracker 2 com cc65)
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
set -e
cd "$(dirname "$0")"; A=$PWD; S=${1:-/tmp/fim/s}; B=${B:-/tmp/rgmais}; mkdir -p $B/o $B/inc $B/mx/audio/mods
# EdLib: só a parte que monta o D00 (quem toca é o AdPlug do rg-extra)
sed '/^\/\/ -* playing the D00/,$d' bbmp/misc/edl_cr.cpp | grep -v '#include <adplug\|#include <binstr' > $B/inc/edl_conv.inc
# Buzz: o BmxPlay com os consertos do bbmp (tools/build-pc.sh)
X=$S/bmxplay-e77f921/src; sed 's|#include "waveout_linux.h"|#define BUFSIZE 4096|' $X/bmxplay.h > $B/inc/bmxplay.h; cp $X/bmxmlist.h $B/inc/
sed 's|return malloc(bytes);|return calloc((size_t)bytes + 16, 1);|' $X/bmxmi.h > $B/inc/bmxmi.h; sed 's|if (index < length && t->play)|if (index >= 0 \&\& index < length \&\& t->play)|' $X/_xi.h > $B/inc/_xi.h
sed 's|m->length = gp->length/128.0f;|m->length = (gp->length > 0x80 ? 0x80 : gp->length)/128.0f;|' $X/_delay.h > $B/inc/_delay.h
# MaxTrax: o do ScummVM com os consertos do bbmp (tools/build-amiga.sh)
for f in maxtrax.cpp maxtrax.h paula.cpp paula.h; do cp $S/scummvm-maxtrax-e6c3b10/scummvm-$f $B/mx/audio/mods/$f; done
sed -i -E -e 's|_playerCtx\.tickUnit = calcTempo\(([^,]+), _playerCtx\.vBlankFreq\);|_playerCtx.tickUnit = calcTempo(_playerCtx.tempo = (\1), _playerCtx.vBlankFreq);|' -e 's|/ channel\.portamentoTime;|/ MAX<int>(1, channel.portamentoTime);|' -e 's|VoiceContext \*voice = ARRAYEND\(_voiceCtx\);|VoiceContext *voice = ARRAYEND(_voiceCtx) - 1;|' -e 's|for \(voiceNum = ARRAYSIZE\(_voiceCtx\); |for (voiceNum = ARRAYSIZE(_voiceCtx) - 1; |' -e 's|delete (curPatch\.(attackPtr\|samplePtr));|delete[] \1;|' $B/mx/audio/mods/maxtrax.cpp
sed -i -E 's|assert\(length < 32768/2\);||' $B/mx/audio/mods/paula.h
K=$S/libkss-15fb77f; cc() { o=$B/o/$1.o; f=$2; shift 2; if [ ! -f $o ] || [ $f -nt $o ] || [ rgm.h -nt $o ]; then echo "$f"; case $f in *.c) emcc -O2 -w -std=gnu17 "$@" -c $f -o $o;; *) em++ -O2 -w -std=gnu++20 -fexceptions -ffp-contract=off "$@" -c $f -o $o;; esac; fi; }
T="-Istubs -Istubs/chips -Istubs/gme"
cc rgm rgm.cpp; cc api ../rgx/rgy_api.cpp; cc c_vgm c_vgm.cpp; cc c_adlib c_adlib.cpp $T; for x in cal d01 fmt lem mus ppf sig vib; do cc ad_$x bbmp/adlib/${x}_cr.cpp $T -Ibbmp/adlib; done
cc c_fac c_fac.cpp $T; cc c_smx c_smx.cpp $T -Ibbmp/retro; cc c_strc c_strc.cpp $T; cc c_fls c_fls.cpp $T; cc c_edl c_edl.cpp -I$B/inc -I$S/zlib-blast-1.3.1 -Ibbmp/misc; cc blast $S/zlib-blast-1.3.1/blast.c
cc c_kss c_kss.cpp -I$K/src -I$K/modules; for f in $K/src/*.c $K/src/*/*.c $K/modules/*/*.c; do case $f in */example/*|*kss2wav*|*/tool/*|*kmz80/test*|*kmz80/make*) continue;; esac; cc kss_$(echo ${f#$K/} | tr '/.' '__') $f -I$K/src -I$K/modules -DEXCLUDE_DRIVER_KINROU -DEXCLUDE_DRIVER_MPK106 -DEXCLUDE_DRIVER_MPK103 -DEXCLUDE_DRIVER_OPX4KSS; done
cc sons_shroom sons_shroom.cpp; cc w_retro w_retro.cpp -Ibbmp/retro; for x in boyscout gbt jangle ned shroom smufi tss victracker wwsnd; do cc re_$x bbmp/retro/${x}_engine.cpp $T -Ibbmp/retro -Igerado; done
cc w_synth w_synth.cpp; cc kdm bbmp/synth/kdm_engine.c; cc buz bbmp/synth/buz_engine.cpp; cc jxs bbmp/synth/jxs_engine.cpp -fwrapv; cc mxm bbmp/pc/mxm_engine.cpp; cc dsm bbmp/pc/dsm_engine.cpp; cc buzz bbmp/pc/buzz_engine.c -I$B/inc -I$X
cc w_axs w_axs.cpp -Ibbmp/axs; cc w_synder w_synder.cpp -Ibbmp/synder; sed -E 's/typedef long double X;/typedef double X;/; s/\b([0-9]+\.?[0-9]*)L\b/\1/g; s/\b(sin|cos|exp|exp2)l\(/\1(/g' bbmp/t0ast/bbmp-t0ast.cpp > $B/inc/t0ast.inc   # no WebAssembly o long double tem 128 bits por software: lento demais
cc w_t0ast w_t0ast.cpp -Ibbmp/t0ast -I$B/inc; cc w_brt w_brt.cpp -Ibbmp/berotracker; cc w_piece w_piece.cpp; cc piece bbmp/piece/piece.cpp; cc ixs bbmp/ixs/ixs_engine.cpp -I$S/zlib; for f in adler32 crc32 inffast inflate inftrees zutil uncompr; do cc z_$f $S/zlib/$f.c; done; cc w_pc w_pc.cpp; cc w_sclub w_sclub.cpp
cc w_maxtrax w_maxtrax.cpp -Ibbmp/amiga/maxtrax_shim -DENABLE_KYRA -I$B/mx -Ibbmp/amiga; cc mxt $B/mx/audio/mods/maxtrax.cpp -Ibbmp/amiga/maxtrax_shim -DENABLE_KYRA -I$B/mx; cc paula $B/mx/audio/mods/paula.cpp -Ibbmp/amiga/maxtrax_shim -DENABLE_KYRA -I$B/mx
Y=$S/StSound-a27c293/StSoundLibrary; cc w_ym w_ym.cpp -I$Y; for f in $Y/*.cpp $Y/LZH/*.cpp; do cc ym_$(basename $f .cpp) $f -I$Y; done
em++ -O2 -fexceptions $B/o/*.o -sFORCE_FILESYSTEM=1 -sMODULARIZE=1 -sEXPORT_NAME=RGMAIS -sALLOW_MEMORY_GROWTH=1 -sTOTAL_STACK=1048576 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16,HEAPF32,HEAPF64,UTF8ToString,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-mais.js
ls -la ../../chiptune-player/rg-mais.*
