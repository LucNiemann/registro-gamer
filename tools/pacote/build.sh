#!/bin/sh
# Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
# SPDX-License-Identifier: GPL-3.0-or-later
# Compila rg-pacote.js/.wasm (abre 7z e lha no navegador). Precisa do Emscripten. Uso: sh build.sh
set -e
cd "$(dirname "$0")"
Z="7zAlloc 7zArcIn 7zBuf 7zCrc 7zCrcOpt 7zDec 7zStream Bcj2 Bra Bra86 BraIA64 CpuArch Delta Lzma2Dec LzmaDec Ppmd7 Ppmd7Dec"
H="crc16 ext_header lha_arch_unix lha_decoder lha_endian lha_file_header lha_input_stream lha_basic_reader lha_reader macbinary null_decoder lh1_decoder lh5_decoder lh6_decoder lh7_decoder lz5_decoder lzs_decoder pm2_decoder"
emcc -O2 -w -DZ7_PPMD_SUPPORT -DZ7_EXTRACT_ONLY -DZ7_ST -Ilzma -Ilhasa -Ilhasa/public rg_pacote.c $(for f in $Z; do echo lzma/$f.c; done) $(for f in $H; do echo lhasa/$f.c; done) \
  -sMODULARIZE=1 -sEXPORT_NAME=RGPacote -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=1GB -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free,_pac_abre,_pac_fecha,_pac_pasta,_pac_tam,_pac_nome,_pac_le,_pac_lista,_pac_remoto,_pac_trecho,_pac_falta_o,_pac_falta_n,_pac_prepara,_pac_bloco_o,_pac_bloco_n,_pac_pede,_pac_andou,_pac_alimenta,_pac_saiu -sEXPORTED_RUNTIME_METHODS=HEAPU8,UTF8ToString -o ../../chiptune-player/rg-pacote.js
ls -la ../../chiptune-player/rg-pacote.*
