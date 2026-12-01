#!/bin/sh
# Copia o motor web do Tracker (furnace.js + furnace.wasm) para o site, só se os dois forem do MESMO build completo.
# (2026-12-01: um build interrompido por tempo publicou .wasm novo pela metade com .js velho e o Tracker não abria.)
B=${1:-/home/claude/furnace/build-web}
J=$B/furnace.js; W=$B/furnace.wasm
[ -f "$J" ] && [ -f "$W" ] || { echo "faltam arquivos do build"; exit 1; }
dj=$(stat -c %Y "$J"); dw=$(stat -c %Y "$W"); d=$((dj-dw)); [ $d -lt 0 ] && d=$((-d))
[ $d -le 60 ] || { echo "furnace.js e furnace.wasm são de builds diferentes ($d s): rode o make até o fim"; exit 1; }
tam=$(stat -c %s "$W"); [ "$tam" -gt 24000000 ] || { echo "furnace.wasm pequeno demais ($tam): build incompleto?"; exit 1; }
cp "$J" "$W" "$(dirname "$0")/../../chiptune-player/" && echo "motor copiado ($tam bytes)"
