#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# rg-mpt.js/.wasm: o libopenmpt (OpenMPT Devs, BSD) do Chiptune Player web, das mesmas fontes do programa
# (chiptune-player/programa/motor/libs/openmpt, baixado por baixar.sh, com a alteração do volume de cada canal:
# alteracoes/openmpt-volumes.patch e ligacoes/rgm_mpt.cpp). Toca MPTM, MED, MO3 e os módulos que o libxmp não abre.
# uso: sh build.sh [pasta do openmpt]
set -e
cd "$(dirname "$0")"
P=../../../chiptune-player/programa/motor
OM=${1:-$P/libs/openmpt}
# o OpenMPT 0.8 pede o Emscripten 3.1.51, mas o que ele usa já compila no 3.1.6: só o aviso é tirado
sed -i 's,#error "Emscripten >= 3.1.51 is required.",// Registro Gamer: compila também no 3.1.6,' $OM/src/mpt/base/detect_os.hpp
O=/tmp/rg-mpt; mkdir -p $O; rm -f $O/*.o
FL="-O2 -w -DNDEBUG -DLIBOPENMPT_BUILD -DMPT_WITH_MINIMP3 -DMPT_WITH_STBVORBIS -I$OM -I$OM/src -I$OM/common -I$OM/include"
n=0
for f in $OM/common/*.cpp $OM/soundlib/*.cpp $OM/soundlib/plugins/*.cpp $OM/soundlib/plugins/dmo/*.cpp $OM/sounddsp/*.cpp \
  $OM/libopenmpt/libopenmpt_c.cpp $OM/libopenmpt/libopenmpt_cxx.cpp $OM/libopenmpt/libopenmpt_impl.cpp $OM/libopenmpt/libopenmpt_ext_impl.cpp $P/ligacoes/rgm_mpt.cpp rgmpt.cpp; do
  n=$((n+1)); em++ $FL -std=c++17 -c $f -o $O/$n.o & [ $((n % 4)) -ne 0 ] || wait
done
wait
for f in $OM/include/minimp3/minimp3.c $OM/include/stb_vorbis/stb_vorbis.c; do n=$((n+1)); emcc $FL -c $f -o $O/$n.o; done
M=_openmpt_module
em++ $FL -std=c++17 $O/*.o -sMODULARIZE=1 -sEXPORT_NAME=RGMPT -sALLOW_MEMORY_GROWTH=1 -sDISABLE_EXCEPTION_CATCHING=0 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free,_rgm_mpt_gain,_rgm_mpt_intro,_openmpt_free_string,${M}_create_from_memory2,${M}_destroy,${M}_get_duration_seconds,${M}_get_metadata,${M}_get_num_channels,${M}_get_channel_name,${M}_read_float_stereo,${M}_set_position_seconds,${M}_set_repeat_count \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPF32,UTF8ToString,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-mpt.js
ls -la ../../chiptune-player/rg-mpt.*
