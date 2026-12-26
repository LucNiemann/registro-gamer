#!/bin/sh
# tocador de SSF (Sega Saturn) do Chiptune Player: rg-ssf.js/.wasm (Highly Theoretical: SCSP + 68000 c68k, de Neill
# Corlett, GPLv3, em ht/) + rgssf.c; e, para testes, ssfwav (nativo). uso: sh build.sh pasta_do_zlib
# (o 68000 é o c68k em modo switch, C68K_NO_JUMP_TABLE: o Starscream do original é assembly x86)
set -e
cd "$(dirname "$0")"
Z=${1:?informe a pasta do zlib, por exemplo furnace/extern/zlib}
SRC="ht/satsound.c ht/dcsound.c ht/arm.c ht/yam.c ht/c68k/c68k.c ht/c68k/c68kexec.c"   # (dcsound + arm: DSF do Dreamcast, rgdsf.c)
ZS="$Z/adler32.c $Z/crc32.c $Z/inflate.c $Z/inffast.c $Z/inftrees.c $Z/uncompr.c $Z/zutil.c"
FL="-DEMU_COMPILE -DEMU_LITTLE_ENDIAN -DNDEBUG -DC68K_NO_JUMP_TABLE -I$Z -Iht -w"
emcc -O3 $FL rgssf.c rgdsf.c $SRC $ZS -sMODULARIZE=1 -sEXPORT_NAME=RGSSF -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,node \
  -sEXPORTED_FUNCTIONS=_ssf_begin,_ssf_add_psf,_ssf_start,_ssf_render,_ssf_mute,_ssf_ganho,_dsf_begin,_dsf_add_psf,_dsf_start,_dsf_render,_dsf_mute,_dsf_ganho,_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16 \
  -o ../../chiptune-player/rg-ssf.js
gcc -O2 $FL rgssf.c rgdsf.c ssfwav.c $SRC -lz -o ssfwav || echo "(ssfwav nativo não compilou: precisa do zlib do sistema)"
