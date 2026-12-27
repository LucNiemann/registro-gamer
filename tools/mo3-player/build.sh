#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# rg-mo3.js (um arquivo só): o carregador de módulos do OpenMPT (libopenmpt, BSD) com a gravação em IT ligada, para
# abrir MO3 na importação do Tracker e do Chiptune Studio. Samples em MP3/OGG: minimp3 (lieff, CC0) e stb_vorbis
# (Sean Barrett, domínio público), que vêm no próprio OpenMPT.
# uso: sh build.sh [pasta_de_trabalho]   (baixa o OpenMPT do GitHub: libopenmpt 0.8.11, o mesmo do player)
set -e
AQUI=$(cd "$(dirname "$0")" && pwd)
W=${1:-/tmp/rg-mo3-08}; mkdir -p "$W"; cd "$W"
[ -d openmpt ] || git clone -q --depth 1 --branch libopenmpt-0.8.11 https://github.com/OpenMPT/openmpt.git openmpt
cd openmpt
# no modo biblioteca o OpenMPT não grava arquivos: aqui grava (só o SaveIT é usado)
sed -i 's|^#define MODPLUG_NO_FILESAVE$|#ifndef RG_COM_SALVAR\n#define MODPLUG_NO_FILESAVE\n#endif|' common/BuildSettings.h
# o OpenMPT 0.8 pede o Emscripten 3.1.51, mas o que ele usa já compila no 3.1.6: só o aviso é tirado
sed -i 's,#error "Emscripten >= 3.1.51 is required.",// Registro Gamer: compila também no 3.1.6,' src/mpt/base/detect_os.hpp
mkdir -p "$W/obj"
FL="-O2 -w -std=c++17 -DLIBOPENMPT_BUILD -DRG_COM_SALVAR -DMPT_WITH_MINIMP3 -DMPT_WITH_STBVORBIS -Isrc -Icommon -I. -Iinclude"
ls src/openmpt/all/*.cpp src/openmpt/base/*.cpp src/openmpt/logging/*.cpp src/openmpt/random/*.cpp common/*.cpp \
   src/openmpt/fileformat_base/*.cpp src/openmpt/soundbase/*.cpp src/openmpt/soundfile_data/*.cpp soundlib/*.cpp \
   soundlib/plugins/*.cpp soundlib/plugins/dmo/*.cpp sounddsp/*.cpp 2>/dev/null \
 | xargs -P 2 -I{} sh -c 'o="$1/obj/$(echo {} | tr / _).o"; [ -f "$o" ] || em++ $2 -c {} -o "$o"' _ "$W" "$FL"
emcc -O2 -w -c include/minimp3/minimp3.c -o "$W/obj/minimp3.o"
emcc -O2 -w -c include/stb_vorbis/stb_vorbis.c -o "$W/obj/stb_vorbis.o"
em++ $FL "$AQUI/rgmo3.cpp" "$W"/obj/*.o -sMODULARIZE=1 -sEXPORT_NAME=RGMO3 -sALLOW_MEMORY_GROWTH=1 -sDISABLE_EXCEPTION_CATCHING=0 \
  -sENVIRONMENT=web,worker,node -sSINGLE_FILE=1 -sEXPORTED_FUNCTIONS=_malloc,_free,_mo3_para_it,_mo3_tamanho \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8 -o "$AQUI/../../chiptune-player/rg-mo3.js"
