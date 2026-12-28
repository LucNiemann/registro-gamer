#!/bin/bash
# rg-uade.js / rg-uade.wasm. Uso: bash build.sh [pasta do uade-2.13 de Juergen Wothke, bitbucket.org/wothke/uade-2.13]
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
set -e
cd "$(dirname "$0")"; U=${1:-/tmp/tst/uade-2.13}; B=${B:-/tmp/rgu}; mkdir -p $B/o $B/rg/amigasrc/score $B/rg/players; rm -rf $B/u $B/o; mkdir $B/o; cp -r $U/src $B/u

python3 -I - $B/u <<'P'
import sys
d=sys.argv[1]; f=d+'/audio.c'; s=open(f,encoding='latin1').read()
def r(a,b,n=1):
    global s
    assert s.count(a)>=1,a; s=s.replace(a,b) if n==0 else s.replace(a,b,n)
r('int sound_available;','int sound_available;\nextern int rg_uade_voz(int, int); extern void rg_uade_dma(int, unsigned, unsigned, int); extern void rg_uade_par(int, int, int, int);')
r('datas[i] = audio_channel[i].current_sample * audio_channel[i].vol;','datas[i] = rg_uade_voz(i, audio_channel[i].current_sample * audio_channel[i].vol);')
r('output = (acd->current_sample * acd->vol) & acd->adk_mask;','output = rg_uade_voz(i, (acd->current_sample * acd->vol) & acd->adk_mask);',0)
r('	cdp->evtime = maxhpos;\n','	cdp->evtime = maxhpos; rg_uade_par(nr, cdp->per, cdp->vol, 1); rg_uade_dma(nr, cdp->pt, cdp->wlen, 1);\n')
r('	    cdp->state = 0;\n	    cdp->current_sample = 0;\n','	    cdp->state = 0;\n	    cdp->current_sample = 0; rg_uade_par(nr, 0, 0, 0);\n')
r('    audio_channel[nr].per = v;','    audio_channel[nr].per = v; rg_uade_par(nr, v, audio_channel[nr].vol, 1);')
r('    audio_channel[nr].vol = v2;','    audio_channel[nr].vol = v2; rg_uade_par(nr, audio_channel[nr].per, v2, 1);')
open(f,'w',encoding='latin1').write(s)
f=d+'/custom.c'; s=open(f,encoding='latin1').read()
r('		    cdp->wlen = cdp->len;\n','		    cdp->wlen = cdp->len; { extern void rg_uade_dma(int, unsigned, unsigned, int); rg_uade_dma(nr, cdp->lc, cdp->len, 0); }\n')
open(f,'w',encoding='latin1').write(s)
P
sed -i 's/^struct uade_sample_data sample_data;/extern &/' $B/u/include/uade.h
cp $U/uaerc $U/uade.conf $U/eagleplayer.conf $U/song.conf $B/rg/; sed -i 's/^SonicArranger[ \t].*/SonicArranger\t\tprefixes=sa,sonic,sa-p,lion,sa_old/; s/^MajorTom[ \t].*/MajorTom\t\tprefixes=hn,mtp2,thn,arp/; s/^YM-2149[ \t].*/YM-2149\t\t\tprefixes=ym,ymst/; s/prefixes=dmu2,mug2/prefixes=dmu2,mug2,dmu3/' $B/rg/eagleplayer.conf; echo '# fim' >> $B/rg/eagleplayer.conf; cp $U/amigasrc/score/score $B/rg/amigasrc/score/
S=$B/u; F=$S/frontends/common
for f in $S/{newcpu,memory,custom,cia,audio,compiler,cpustbl,missing,sd-sound,md-support,cfgfile,fpp,readcpu,cpudefs,cpuemu1,cpuemu2,cpuemu3,cpuemu4,cpuemu5,cpuemu6,cpuemu7,cpuemu8,uade,unixatomic,ossupport,uademain,sinctable,text_scope}.c $F/{effects,uadeconf,support,songinfo,songdb,amifilemagic,eagleplayer,md5,unixwalkdir,vplist}.c; do
  case $f in *sd-sound.c) [ -s $f ] || continue;; esac; [ -f $f ] && echo "$f"; done | xargs -P${J:-3} -I{} sh -c 'emcc -O2 -w -std=gnu89 -DNDEBUG -include standalonesupport.h -Wno-int-conversion -D_GNU_SOURCE -I'$S' -I'$S'/include -I'$F' -c {} -o '$B'/o/$(basename {} .c).o'
em++ -O2 -w -std=c++17 -I../rgx rgu.cpp ../rgx/rgy_api.cpp $B/o/*.o --embed-file $B/rg@/rg -sFORCE_FILESYSTEM=1 -sMODULARIZE=1 -sEXPORT_NAME=RGUADE -sALLOW_MEMORY_GROWTH=1 -sTOTAL_STACK=1048576 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16,HEAPF64,UTF8ToString,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-uade.js
ls -la ../../chiptune-player/rg-uade.*
