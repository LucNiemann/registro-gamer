#!/bin/bash
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# rg-vgmstream.js / rg-vgmstream.wasm. Baixa em $B (padrão /tmp/vg) e compila: vgmstream (ISC), FFmpeg n9.0.2 (LGPL 2.1, só os
# decodificadores de áudio), libvorbis e libogg (BSD), mpg123 (LGPL 2.1), LibAtrac9 (MIT) e Speex (BSD).
set -e
cd "$(dirname "$0")"; AQ=$PWD; B=${B:-/tmp/vg}; mkdir -p $B/o; I=$B/inst
pega() { [ -d $B/$2 ] || git clone -q --depth 1 ${3:+-b $3} https://github.com/$1 $B/$2; }
pega vgmstream/vgmstream vgmstream; pega FFmpeg/FFmpeg ffmpeg n9.0.2; pega xiph/ogg ogg; pega xiph/vorbis vorbis; pega xiph/speex speex; pega Thealexbarney/LibAtrac9 atrac9; pega madebr/mpg123 mpg123
if [ ! -f $I/lib/libavcodec.a ]; then mkdir -p $B/ffb; (cd $B/ffb; ../ffmpeg/configure --prefix=$I --cc=emcc --ranlib=emranlib --ar=emar --nm=emnm --enable-cross-compile --target-os=none --arch=x86_32 \
  --disable-runtime-cpudetect --disable-asm --disable-fast-unaligned --disable-pthreads --disable-w32threads --disable-os2threads --disable-debug --disable-stripping --enable-static --disable-shared --disable-programs --disable-doc \
  --disable-avdevice --disable-swscale --disable-avfilter --disable-network --disable-everything --disable-autodetect --enable-swresample --enable-parser=ac3,mpegaudio,xma,vorbis,opus \
  --enable-demuxer=ac3,eac3,spdif,asf,xwma,mov,oma,xmv,ogg,flac,wav,aac,mp3,smacker,bink,caf,mpc,mpc8,tak,ape,flv,voc \
  --enable-decoder=ac3,eac3,wmapro,wmav1,wmav2,xma1,xma2,aac,atrac3,atrac3p,mp2float,mp3float,smackaud,binkaudio_dct,binkaudio_rdft,pcm_s16be,pcm_s16be_planar,pcm_s16le,pcm_s16le_planar,pcm_s8,pcm_s8_planar,pcm_u8,flac,vorbis,opus,mpc7,mpc8,alac,adpcm_ima_qt,adpcm_ima_dk3,adpcm_ima_dk4,tak,ape,adpcm_swf \
  --extra-cflags="-O2 -w"; make -j${J:-3}; make install); fi
[ -f $B/mpgb/libmpg123.a ] || [ -n "$(find $B/mpgb -name libmpg123.a 2>/dev/null)" ] || { emcmake cmake -S $B/mpg123/ports/cmake -B $B/mpgb -DCMAKE_BUILD_TYPE=Release -DBUILD_LIBOUT123=OFF -DBUILD_PROGRAMS=OFF -DUSE_MODULES=OFF -DNO_FEEDER=OFF; sed -i "s|SIZEOF_OFF_T (.*|SIZEOF_OFF_T 8|" $B/mpgb/src/config.h; cmake --build $B/mpgb -j${J:-3} --target libmpg123; }
M=$(find $B/mpgb -name "libmpg123.a" | head -1); MI=$(dirname $(find $B/mpgb $B/mpg123/src -name "mpg123.h" | head -1)); FI=$(dirname $(find $B/mpgb $B/mpg123/src -name "fmt123.h" | head -1))
printf '#ifndef C_T\n#define C_T\n#include <stdint.h>\ntypedef int16_t ogg_int16_t; typedef uint16_t ogg_uint16_t; typedef int32_t ogg_int32_t; typedef uint32_t ogg_uint32_t; typedef int64_t ogg_int64_t; typedef uint64_t ogg_uint64_t;\n#endif\n' > $B/ogg/include/ogg/config_types.h
printf '#include <stdint.h>\ntypedef int16_t spx_int16_t; typedef uint16_t spx_uint16_t; typedef int32_t spx_int32_t; typedef uint32_t spx_uint32_t;\n' > $B/speex/include/speex/speex_config_types.h
V=$B/vgmstream/src
sed -i -E "s/^( *case [A-Za-z0-9_]+:) *$/\1;/" $V/base/codec_info.c   # (o clang 15 do Emscripten 3.1.6 não aceita declaração logo depois de "case")
D="-O2 -w -DNDEBUG -DVGM_USE_VORBIS -DVGM_USE_FFMPEG -DVGM_USE_MPEG -DVGM_USE_G7221 -DVGM_USE_G719 -DVGM_USE_ATRAC9 -DVGM_USE_SPEEX -DVGMSTREAM_VERSION_AUTO -DVGMSTREAM_VERSION=\\\"rg\\\" -I$V -I$B/vgmstream -I$I/include -I$B/ogg/include -I$B/vorbis/include -I$MI -I$FI -I$B/atrac9/C/src -I$B/speex/include"
cc() { s=$1; shift; o=$B/o/$(echo "$s" | sed "s#^$B/##;s#[/.]#_#g").o; [ "$o" -nt "$s" ] || echo "$* -c $s -o $o"; }
{ for f in $(find $V -name "*.c" | grep -v "/mp4_aac_fdk\|fdk" ); do cc $f emcc $D; done
  for f in $B/ogg/src/*.c; do cc $f emcc -O2 -w -I$B/ogg/include; done
  for f in $(ls $B/vorbis/lib/*.c | grep -v "psytune\|tone\|barkmel\|misc.c$"); do cc $f emcc -O2 -w -I$B/ogg/include -I$B/vorbis/include -I$B/vorbis/lib; done
  for f in $B/atrac9/C/src/*.c; do cc $f emcc -O2 -w; done
  for f in $(ls $B/speex/libspeex/*.c | grep -v "test\|_bfin\|kiss_fftr\?_test"); do cc $f emcc -O2 -w -DFLOATING_POINT -DUSE_KISS_FFT -DEXPORT= -DVAR_ARRAYS -I$B/speex/include -I$B/speex/libspeex; done
} | xargs -P${J:-3} -d '\n' -I{} sh -c '{}'
em++ -O2 -w -std=c++17 -DRG_VGMSTREAM -I$V -I../rgx rgv.cpp ../rgx/rgy_api.cpp $B/o/*.o $M $I/lib/libavformat.a $I/lib/libavcodec.a $I/lib/libswresample.a $I/lib/libavutil.a \
  -sMODULARIZE=1 -sEXPORT_NAME=RGVGMSTREAM -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=2147483648 -sTOTAL_STACK=2097152 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16,HEAPF64,UTF8ToString,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-vgmstream.js
ls -la ../../chiptune-player/rg-vgmstream.*
