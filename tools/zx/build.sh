#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# rg-zx.js / rg-zx.wasm: músicas de tracker do ZX Spectrum e do Sam Coupé → VGM (rgzx.cpp), com os leitores do ZXTune
# (LGPL 3, https://github.com/vitamin-caig/zxtune, no commit de commit.txt, com zxtune.patch).
# uso: sh build.sh [pasta do zxtune]
set -e
cd "$(dirname "$0")"; A=$(pwd)
Z=${1:-/tmp/rg-zxtune}
[ -d $Z/src ] || { git clone -q --filter=blob:none --no-checkout https://github.com/vitamin-caig/zxtune $Z; (cd $Z; git sparse-checkout set src include 3rdparty/fmt; git checkout -q $(cat $A/commit.txt); git apply $A/zxtune.patch); }
O=/tmp/rg-zx-o; mkdir -p $O; S=$(cd $Z && pwd)
echo "-O2 -w -std=c++20 -DNDEBUG -DNO_L10N -DSOURCES_ROOT=\"$S\" -I$S/src -I$S/include -I$S -I$S/3rdparty/fmt/include" | sed 's/"/\\"/g' > $O/op.rsp; F="@$O/op.rsp"
L=$(cd $S; for p in module/players/aym module/players/tfm module/players/saa module/players devices/aym/src devices/fm devices/saa formats/chiptune/aym formats/chiptune/fm \
  formats/chiptune/saa formats/chiptune/common binary/src binary/format parameters/src strings/src sound/impl tools/src l10n/stub; do ls src/$p/*.cpp; done | grep -v 'resampler.cpp\|ayemul.cpp')
L="$L 3rdparty/fmt/src/format.cc"
for f in $L; do o=$O/$(echo $f | tr '/.' '__').o; [ $o -nt $S/$f ] || echo "em++ $F -c $S/$f -o $o"; done | xargs -P${J:-3} -d '\n' -I{} sh -c '{}'
em++ $F -I$A rgzx.cpp rgzx_vt2.cpp $O/*.o -sMODULARIZE=1 -sEXPORT_NAME=RGZX -sALLOW_MEMORY_GROWTH=1 -sDISABLE_EXCEPTION_CATCHING=0 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-zx.js
ls -la ../../chiptune-player/rg-zx.*
