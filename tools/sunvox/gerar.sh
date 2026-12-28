#!/bin/sh
# rg-sunvox.js / rg-sunvox.wasm: a biblioteca do SunVox (Alexander Zolotov, WarmPlace.ru) como o autor a distribui,
# mais a casca com as funções do player. Uso: sh gerar.sh (baixa de github.com/warmplace/sunvox_dll)
set -e
cd "$(dirname "$0")"; D=${1:-/tmp/svdll}; [ -d "$D" ] || git clone -q --depth 1 https://github.com/warmplace/sunvox_dll "$D"
P=../../chiptune-player; L=$D/sunvox_lib/js/lib
{ echo '// SunVox Library (modular synthesizer) — Powered by SunVox (modular synth & tracker)'; echo '// Copyright (c) 2008 - 2026, Alexander Zolotov <nightradio@gmail.com>, WarmPlace.ru (ver LICENCAS.txt)'; cat $L/sunvox.js; echo; cat rg-sunvox.src.js; } > $P/rg-sunvox.js
cp $L/sunvox.wasm $P/rg-sunvox.wasm; chmod 644 $P/rg-sunvox.wasm
