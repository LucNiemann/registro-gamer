#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# rg-goat.js / rg-goat.wasm: GoatTracker .sng → .sid (rggt.c), com o GoatTracker 2 (https://github.com/joelricci/goattracker2,
# cópia do 2.76, no commit de commit.txt; GPL 2 ou posterior)
# uso: sh build.sh [pasta do goattracker2]
set -e
cd "$(dirname "$0")"; A=$(pwd); G=${1:-/tmp/rg-goattracker2}
[ -d $G/src ] || { git clone -q https://github.com/joelricci/goattracker2 $G; git -C $G checkout -q $(cat commit.txt); }
S=$(cd $G/src && pwd); O=/tmp/rg-goat-o; rm -rf $O; mkdir -p $O
for f in gt2reloc gsong ginstr gpattern gorder gtable gplay asm/asmtab asm/chnkpool asm/expr asm/lexyy asm/log asm/membuf asm/membufio asm/namedbuf asm/parse asm/pc asm/vec; do
  emcc -O2 -w -Dmain=gt2_main -I$S -I$S/asm -I$S/bme -c $S/$f.c -o $O/$(basename $f).o; done
emcc -O2 -w rggt.c $O/*.o --embed-file $S/player.s@/player.s --embed-file $S/altplayer.s@/altplayer.s -sMODULARIZE=1 -sEXPORT_NAME=RGGOAT -sALLOW_MEMORY_GROWTH=1 \
  -sENVIRONMENT=web,worker,node -sFORCE_FILESYSTEM=1 --no-entry -sEXPORTED_RUNTIME_METHODS=FS -o ../../chiptune-player/rg-goat.js
ls -la ../../chiptune-player/rg-goat.*
