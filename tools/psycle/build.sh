#!/bin/bash
# rg-psycle.js / rg-psycle.wasm. Uso: bash build.sh [pasta do Psycle: github.com/psycle-tracker… com cpsycle/ e diversalis/]
# Cada máquina é compilada à parte e as funções dela ficam internas (llvm-link + internalize): os nomes se repetem entre elas.
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"; P=${1:-/tmp/rp/psycle}; B=${B:-/tmp/psy2}; mkdir -p $B/o $B/bc; rm -rf $B/c $B/diversalis; cp -r $P/cpsycle $B/c; cp -r $P/diversalis $B/; cd $B/c
python3 -I - <<'Y'
import re
def m(f,l):
    s=open(f,encoding='latin1').read()
    for a,b in l:
        assert a in s,(f,a); s=s.replace(a,b,1)
    open(f,'w',encoding='latin1').write(s)
m('audio/src/library.c',[('#include <dlfcn.h>','''extern void* rg_psy_plugin(const char*, const char*);
static void* dlopen(const char* p, int x) { return p && rg_psy_plugin(p, "GetInfo") ? (void*)strdup(p) : 0; }
static void* dlsym(void* h, const char* n) { return h ? rg_psy_plugin((const char*)h, n) : 0; }
static void dlclose(void* h) { free(h); }
static const char* dlerror(void) { return 0; }
#define RTLD_LAZY 0
#define perror(x)''')])
s=open('audio/src/plugincatcher.c',encoding='latin1').read()
s=s.replace('char* psy_audio_plugincatcher_modulepath(','extern char* rg_psy_acha(const char*, char*);\nchar* psy_audio_plugincatcher_modulepath(psy_audio_PluginCatcher* self, psy_audio_MachineType t, int n, const char* p, char* o) { return rg_psy_acha(p, o); }\nstatic char* modulepath_original(',1)
open('audio/src/plugincatcher.c','w',encoding='latin1').write(s)
m('audio/src/player.c',[('static psy_dsp_amp_t* psy_audio_player_work(','psy_dsp_amp_t* psy_audio_player_work('),('					psy_audio_activechannels_write(&self->playon,','					{ extern void rg_psy_evento(int, int, int, int, double); const psy_audio_PatternEvent* q = psy_audio_patternentry_front(patternentry); if (q) rg_psy_evento((int)slot, (int)patternentry->track, q->note, q->inst, patternentry->delta); }\n					psy_audio_activechannels_write(&self->playon,')])
Y
cp "$AQUI/psyx.c" audio/src/; sed -i 's/^\(.*#define PSYCLE_USE_\(LV2\|VST2\).*\)$/\/* \1 *\//' detail/*.h
D="-D__i386__ -D__linux__"; I="-Ithread/src -Iscript/src -Idsp/src -Ifile/src -Icontainer/src -Iaudio/src -I../diversalis/src -Ilua54/src -Iluaui/src -Iui/src"
for f in $(ls audio/src/*.c container/src/*.c dsp/src/*.c file/src/*.c script/src/*.c thread/src/*.c | grep -v "/lv2"); do echo "$f $B/o/$(echo $f|tr / _).o"; done | xargs -P${J:-3} -L1 sh -c "emcc -O2 -w -DNDEBUG $D $I -c \$0 -o \$1"
for f in $(ls lua54/src/l*.c | grep -v "/lua.c\|/luac.c"); do emcc -O2 -w -DNDEBUG -Ilua54/src -c $f -o $B/o/$(echo $f|tr / _).o; done
em++ -O2 -w -DNDEBUG $D $I -c audio/src/plugin_interface.cpp -o $B/o/plugin_interface.o
: > $B/plug.txt
for d in plugins/*/src; do p=$(echo $d | cut -d/ -f2); case $p in stk*) continue;; esac   # (as do STK usam uma biblioteca à parte)
 n=$(sed -n 's/^OUTPUTFILE *= *\(.*\)\.so.*/\1/p' $d/makefile 2>/dev/null | head -1); [ -n "$n" ] || n=$(echo $p | tr _ -); [ $p = surround ] && n=karlkox-surround; id=$(echo $p | tr - _); echo "$id $n" >> $B/plug.txt; echo "$id $d"; done > $B/lista.txt
export B D AQUI; xargs -P${J:-3} -L1 sh -c 'id=$0; d=$1; b=$B/bc/$id; mkdir -p $b; i=0; for f in $(find $d -name "*.cpp" -o -name "*.c" -o -name "*.cc" | sort); do i=$((i+1)); em++ -x c++ -std=c++14 -O2 -w -DNDEBUG -include $AQUI/pre.h $D -Idsp/src -Icontainer/src -Iplugins -Iplugins/psycle -I$d -I$(dirname $f) -I$d/lib -I. -DGetInfo=GetInfo_$id -DCreateMachine=CreateMachine_$id -DDeleteMachine=DeleteMachine_$id -emit-llvm -c $f -o $b/$i.bc; done; llvm-link-15 $b/[0-9]*.bc -o $b/tudo.bc && opt-15 -passes=internalize -internalize-public-api-list=GetInfo_$id,CreateMachine_$id,DeleteMachine_$id $b/tudo.bc -o $b/int.bc && em++ -O2 -c $b/int.bc -o $B/bc/$id.o' < $B/lista.txt
python3 -I - $B/plug.txt > $B/tabela.cpp <<'Y'
import sys
l=[x.split() for x in open(sys.argv[1])]
print('#include <cstring>\nextern "C" {')
for i,n in l: print(f'void GetInfo_{i}(); void CreateMachine_{i}(); void DeleteMachine_{i}();')
print('static const struct { const char* n; void *a, *b, *c; } T[] = {'); 
for i,n in l: print(f'  {{ "{n}", (void*)GetInfo_{i}, (void*)CreateMachine_{i}, (void*)DeleteMachine_{i} }},')
print('};\nvoid* rg_psy_plugin(const char* n, const char* f) { for (auto& t : T) if (!strcmp(t.n, n)) return *f == \'G\' ? t.a : *f == \'C\' ? t.b : t.c; return 0; }\n}')
Y
cd "$AQUI"; em++ -O2 -w -std=c++17 -I../rgx rgp.cpp ../rgx/rgy_api.cpp $B/tabela.cpp $B/o/*.o $B/bc/*.o -sFORCE_FILESYSTEM=1 -sMODULARIZE=1 -sEXPORT_NAME=RGPSYCLE -sALLOW_MEMORY_GROWTH=1 -sTOTAL_STACK=4194304 -sINITIAL_MEMORY=33554432 -sENVIRONMENT=web,worker,node \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16,HEAPF32,HEAPF64,UTF8ToString,stringToUTF8,lengthBytesUTF8 -o ../../chiptune-player/rg-psycle.js
ls -la ../../chiptune-player/rg-psycle.*
