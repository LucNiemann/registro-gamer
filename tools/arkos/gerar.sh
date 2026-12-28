#!/bin/sh
# rg-arkos.js / rg-arkos.wasm: o tocador do Arkos Tracker 2 e 3 do projeto ym2149-rs (MIT), como o autor o distribui,
# mais a casca com as funções do player. Uso: sh gerar.sh (baixa de github.com/slippyex/ym2149-rs)
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
set -e
cd "$(dirname "$0")"; D=${1:-/tmp/rp/ym2149-rs}; [ -d "$D" ] || git clone -q --depth 1 https://github.com/slippyex/ym2149-rs "$D"
P=../../chiptune-player; L=$D/docs/pkg
{ echo '// ym2149-rs (Arkos Tracker replayer) - Copyright (c) 2025 YM2149 Contributors - MIT (ver LICENCAS.txt)'
  echo 'var ArkosLib = (function () {'; sed -e 's/^export default .*//' -e 's/^export {.*//' -e 's/^export //' -e 's/console\.log(/void (/g' -e "s/new URL('ym2149_wasm_bg.wasm', import.meta.url)/'rg-arkos.wasm'/" $L/ym2149_wasm.js
  echo 'return { init: __wbg_init, Player: Ym2149Player, w: function () { return wasm; } }; });'; cat rg-arkos.src.js; } > $P/rg-arkos.js
cp $L/ym2149_wasm_bg.wasm $P/rg-arkos.wasm; chmod 644 $P/rg-arkos.wasm
