#!/bin/bash
# rg-at3.js / rg-at3.wasm. Uso: bash build.sh [Arkos Tracker 3, bitbucket.org/JulienNevo/arkostracker3 @ 14d975b] [JUCE @ 2d14a1f]
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
set -e
cd "$(dirname "$0")"; AQUI=$PWD; A=${1:-/tmp/fim/s/arkostracker3-14d975b}; J=${2:-/tmp/fim/s/JUCE-2d14a1f}; B=${B:-/tmp/rgat3b}; mkdir -p $B/o
if [ ! -d $B/src ]; then
  mkdir -p $B/juce; for m in core events data_structures audio_basics; do cp -r $J/modules/juce_$m $B/juce/; done; cp -r $A/source $B/src; cp -r $A/thirdParty $B/
  python3 -I - $B <<'P'
import sys
B=sys.argv[1]
def r(f,a,b):
    s=open(B+'/'+f,encoding='utf-8').read(); assert s.count(a)==1,(f,a); open(B+'/'+f,'w',encoding='utf-8').write(s.replace(a,b))
# o JUCE no WebAssembly
r('juce/juce_core/juce_core.h','#pragma once\n','#pragma once\n#include <emscripten.h>\n')
r('juce/juce_core/system/juce_TargetPlatform.h','  #define       JUCE_WASM 1','  #define       JUCE_WASM 1\n  #define JUCE_LITTLE_ENDIAN 1')
r('juce/juce_core/native/juce_ThreadPriorities_native.h','#if JUCE_LINUX || JUCE_BSD\n        {','#if JUCE_LINUX || JUCE_BSD || JUCE_WASM\n        {')
r('juce/juce_data_structures/app_properties/juce_PropertiesFile.cpp','                                                    : applicationName);\n   #endif','                                                    : applicationName);\n   #else\n    File dir;\n   #endif')
# o título: o da música ("Main" é só o nome que toda subfaixa ganha)
r('src/export/vgm/VgmExporter.cpp','writeGd3Text(*vgmData, subsongMetadata.getName());','{ const auto t = song->getTitle() == "Untitled" ? juce::String() : song->getTitle(), n = subsongMetadata.getName() == "Main" ? juce::String() : subsongMetadata.getName(); writeGd3Text(*vgmData, song->getSubsongCount() < 2 ? (t.isNotEmpty() ? t : n) : t.isNotEmpty() && n.isNotEmpty() ? t + " - " + n : t + n); }')
# músicas do Starkos com defeito (os consertos são do bbmp, tools/build-ay.sh)
d='src/import/starkos/'
r(d+'TrackReader.cpp','    while (trackIndex < 0xffff) {','    while (readSuccess && trackIndex < 0xffff) {')
r(d+'TrackReader.cpp','    while (specialTrackIndex < 0xffff) {','    while (success && specialTrackIndex < 0xffff) {')
r(d+'InstrumentReader.cpp','#include "InstrumentReader.h"\n','#include "InstrumentReader.h"\n\n#include <set>\n')
r(d+'InstrumentReader.cpp','    while (instrumentIndex < 0xffff) {          // 0xffff marks the end of the Instrument section.\n','    std::set<int> vistos;\n    while (instrumentIndex < 0xffff) {\n        if (instrumentIndex == 0 || !vistos.insert(instrumentIndex).second) { builder.addError("Invalid PSG instrument number " + juce::String(instrumentIndex)); return; }\n')
P
fi
cp rgat3.cpp $B/; cd $B
D="-O2 -w -std=c++17 -fexceptions -DJUCE_GLOBAL_MODULE_SETTINGS_INCLUDED=1 -DNDEBUG=1 -DJUCE_USE_CURL=0 -DJUCE_WEB_BROWSER=0 -DDONT_SET_USING_JUCE_NAMESPACE=1 -DJUCE_STANDALONE_APPLICATION=1 -DJUCE_LOG_ASSERTIONS=0 -Ijuce -Isrc"
S=src/business/song
{ for m in core events data_structures audio_basics; do echo juce/juce_$m/juce_$m.cpp; done; echo rgat3.cpp; ls thirdParty/lzh/*.cpp
  find src/song src/player src/import $S src/business/{instrument,link,model,serialization,sid,period,channels} src/utils src/export/vgm src/export/at3/SongNodes.cpp src/ui/lookAndFeel/LookAndFeelConstants.cpp -name "*.cpp" | grep -v "GenerateInstrument\|SampleLoader\|GeneratePeriods\|EffectContextImpl\|MainControllerNoOp\|ZipHelper"; } | while read f; do o=o/$(echo $f | tr / _).o; [ $o -nt $f ] || echo "$f $o"; done | xargs -r -P${N:-3} -L1 sh -c 'em++ '"$D"' -c $0 -o $1 || exit 255'
em++ -O2 -fexceptions o/*.o -sMODULARIZE=1 -sEXPORT_NAME=RGAT3 -sALLOW_MEMORY_GROWTH=1 -sTOTAL_STACK=1048576 -sENVIRONMENT=web,worker,node -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,UTF8ToString,stringToUTF8 -o $AQUI/../../chiptune-player/rg-at3.js
ls -la $AQUI/../../chiptune-player/rg-at3.*
