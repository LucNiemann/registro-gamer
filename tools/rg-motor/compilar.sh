#!/bin/sh
# Registro Gamer — compila o motor de chiptune (chiptune-player/rg-motor.js + rg-motor.wasm)
#
# Precisa do Emscripten (emcc), git, autoconf/automake/libtool, cmake e do xa65 (montador de 6502,
# usado pelo libsidplayfp para montar o player de MUS). Uso:  sh tools/rg-motor/compilar.sh [pasta-de-trabalho]
#
# As bibliotecas são baixadas dos repositórios dos autores, nas versões abaixo. O que é do Registro
# Gamer: as ligações em ligacoes/ e duas alterações pequenas em alteracoes/ (silenciar vozes no
# mdxmini e calcular as tabelas do filtro do reSIDfp sem threads, que o navegador não tem).
set -e
AQUI=$(cd "$(dirname "$0")" && pwd)
W=${1:-/tmp/rg-motor}
mkdir -p "$W/src" "$W/obj" "$W/out"; cd "$W/src"
baixa() { [ -d "$2" ] || { git clone -q "https://github.com/$1" "$2"; git -C "$2" checkout -q "$3"; }; }
baixa ValleyBell/libvgm          libvgm         b27cbcd
baixa libgme/game-music-emu      game-music-emu 579fc3b
baixa libxmp/libxmp              libxmp         5c63c2f
baixa mistydemeo/mdxmini         mdxmini        003531a
baixa jgilje/v2m-player          v2m-player     8a09be0
baixa divideconcept/FluidLite    FluidLite      4a01cf1
baixa madler/zlib                zlib           a28e8d5
[ -d libsidplayfp ] || git clone -q --depth 1 --branch v2.16.1 --recurse-submodules --shallow-submodules https://github.com/libsidplayfp/libsidplayfp libsidplayfp
# volume de cada canal no player (as mesmas alterações do programa: chiptune-player/programa/motor/alteracoes)
volumes() { [ -f "$1/.rg-volumes" ] || { (cd "$1/$2" && patch -s -p1 < "$AQUI/alteracoes/$3-volumes.patch") && touch "$1/.rg-volumes"; }; }
volumes game-music-emu gme gme
volumes libxmp src libxmp
volumes v2m-player src v2m
volumes mdxmini src mdxmini
O="$W/obj"; mkdir -p $O/z $O/vgm $O/mdx $O/v2m $O/sid $O/midi $O/g
# zlib (para .vgz)
for f in adler32 crc32 deflate infback inffast inflate inftrees trees zutil compress uncompr gzclose gzlib gzread gzwrite; do
  emcc -O3 -DHAVE_UNISTD_H -c zlib/$f.c -o $O/z/$f.o; done
# libvgm
S=libvgm; CF="-O3 -Izlib -I$S -DNDEBUG -DVGM_LITTLE_ENDIAN"
for f in $S/emu/*.c $S/emu/cores/*.c $S/player/*.c $S/utils/DataLoader.c $S/utils/MemoryLoader.c $S/utils/StrUtils-CPConv_IConv.c $S/utils/OSMutex_POSIX.c; do
  case $f in *_inc.c|*scsplfo.c) continue;; esac; emcc $CF -c $f -o $O/vgm/$(basename $f .c).o; done
for f in $S/player/*.cpp; do em++ $CF -std=c++11 -c $f -o $O/vgm/$(basename $f .cpp).o; done
for f in $S/emu/cores/ymfmintf.cpp $S/emu/cores/ymfm/ymfm_opz.cpp; do em++ $CF -std=c++14 -c $f -o $O/vgm/$(basename $f .cpp).o; done
em++ $CF -std=c++11 -c "$AQUI/ligacoes/rgm_vgm.cpp" -o $O/vgm/rgm_vgm.o
# Game Music Emu
mkdir -p game-music-emu/build && (cd game-music-emu/build && emcmake cmake .. -DCMAKE_BUILD_TYPE=Release -DGME_BUILD_SHARED=OFF -DGME_BUILD_STATIC=ON -DGME_ZLIB=OFF \
  -DGME_BUILD_TESTING=OFF -DGME_BUILD_EXAMPLES=OFF -DUSE_GME_VGM=OFF -DUSE_GME_GYM=OFF -DUSE_GME_KSS=OFF -DUSE_GME_SAP=OFF -DUSE_GME_SP2=OFF \
  -DGME_SPC_ISOLATED_ECHO_BUFFER=ON -DCMAKE_CXX_FLAGS=-O3 >/dev/null && emmake make -j4 >/dev/null)
emcc -O3 -Igame-music-emu/gme -c "$AQUI/ligacoes/rgm_gme.c" -o $O/g/rgm_gme.o
# libxmp
mkdir -p libxmp/build && (cd libxmp/build && emcmake cmake .. -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED=OFF -DBUILD_STATIC=ON -DWITH_UNIT_TESTS=OFF -DCMAKE_C_FLAGS=-O3 >/dev/null && emmake make -j4 >/dev/null)
emcc -O3 -Ilibxmp/include -c "$AQUI/ligacoes/rgm_xmp.c" -o $O/g/rgm_xmp.o
# mdxmini (com a alteração para silenciar vozes)
rm -rf mdxmini-rg && cp -r mdxmini/src mdxmini-rg && (cd mdxmini-rg && patch -s -p0 mdxmml_ym2151.c < "$AQUI/alteracoes/mdxmini-silenciar-vozes.patch")
for f in mdx2151 mdxfile mdxmini mdxmml_ym2151 pcm8 pdxfile ym2151; do emcc -O3 -Imdxmini-rg -c mdxmini-rg/$f.c -o $O/mdx/$f.o; done
emcc -O3 -Imdxmini-rg -c "$AQUI/ligacoes/rgm_mdx.c" -o $O/mdx/rgm_mdx.o
# V2 (Farbrausch)
for f in ronan sounddef synth_core v2mconv v2mplayer; do em++ -O3 -Iv2m-player/src -DRONAN -c v2m-player/src/$f.cpp -o $O/v2m/$f.o; done
em++ -O3 -Iv2m-player/src -DRONAN -c "$AQUI/ligacoes/rgm_v2m.cpp" -o $O/v2m/rgm_v2m.o
# libsidplayfp + reSIDfp (sem threads)
R=libsidplayfp/src/builders/residfp-builder/residfp
grep -q "Registro Gamer" $R/FilterModelConfig6581.cpp || (cd $R && patch -s -p0 < "$AQUI/alteracoes/residfp-sem-threads.patch")
# avanço rápido da barra de tempo (o SID não é emulado ciclo a ciclo enquanto avança) e o fim dos MUS
grep -q rg_sid_avanco libsidplayfp/src/builders/residfp-builder/residfp-emu.cpp || (cd libsidplayfp && patch -s -p1 < "$AQUI/alteracoes/residfp-avanco.patch")
volumes libsidplayfp src sid
(cd libsidplayfp && [ -f configure ] || autoreconf -vfi >/dev/null 2>&1)
mkdir -p libsidplayfp/bw && (cd libsidplayfp/bw && emconfigure ../configure --host=wasm32-unknown-emscripten --disable-shared --enable-static --disable-tests \
  CXXFLAGS="-O3 -fexceptions" CFLAGS=-O3 >/dev/null && emmake make -j4 >/dev/null)
em++ -O3 -fexceptions -Ilibsidplayfp/src -Ilibsidplayfp/bw/src -Ilibsidplayfp/bw -c "$AQUI/ligacoes/rgm_sid.cpp" -o $O/sid/rgm_sid.o
# FluidLite
mkdir -p FluidLite/build && (cd FluidLite/build && emcmake cmake .. -DCMAKE_BUILD_TYPE=Release -DFLUIDLITE_BUILD_SHARED=OFF -DFLUIDLITE_BUILD_STATIC=ON -DENABLE_SF3=OFF -DCMAKE_C_FLAGS=-O3 >/dev/null && emmake make -j4 >/dev/null)
emcc -O3 -IFluidLite/include -IFluidLite/src -IFluidLite/build -c "$AQUI/ligacoes/rgm_midi.c" -o $O/midi/rgm_midi.o
# ligação final
SB=libsidplayfp/bw/src
em++ -O3 -fexceptions $O/vgm/*.o $O/z/*.o $O/mdx/*.o $O/v2m/*.o $O/sid/*.o $O/midi/*.o $O/g/*.o \
  game-music-emu/build/gme/libgme.a libxmp/build/libxmp.a FluidLite/build/libfluidlite.a \
  $SB/.libs/libsidplayfp.a $SB/builders/residfp-builder/.libs/libsidplayfp-residfp.a $SB/builders/residfp-builder/residfp/.libs/libresidfp.a \
  -o "$W/out/rg-motor.js" -s MODULARIZE=1 -s EXPORT_NAME=RGMotor -s ALLOW_MEMORY_GROWTH=1 -s ENVIRONMENT=web,node -s FILESYSTEM=1 \
  -s "EXPORTED_FUNCTIONS=['_malloc','_free']" -s "EXPORTED_RUNTIME_METHODS=['UTF8ToString','HEAPU8','HEAPF32','FS']"
echo "pronto: $W/out/rg-motor.js e rg-motor.wasm (copiar para chiptune-player/)"
