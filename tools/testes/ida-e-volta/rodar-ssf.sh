#!/bin/sh
# Ida e volta do projeto de teste do Saturn: gera o .fur com todos os efeitos (scsp.js), exporta SSF, importa de volta
# (ssffull.js, o mesmo conversor do Tracker), exporta de novo e compara os dois SSF seção por seção (cmpssf.js).
# uso: sh rodar-ssf.sh [Hz]   (60 padrão; testado com 60, 120, 250, 500 e 1000)
# precisa: o furnace de linha de comando do fork (FURNACE=...) e o rgrip-dev.js (RIP=...) e o vgm-midi.js (VM=...)
H=${1:-60}; D=${DIR:-/tmp/ida-e-volta-ssf}/hz$H; F=${FURNACE:-/home/claude/furnace/build-cli/furnace}; A=$(cd "$(dirname "$0")" && pwd)
mkdir -p $D; cd $D
HZ=$H node $A/scsp.js $D/t.fur >/dev/null
$F -console -loglevel error -romout A.ssf t.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
node $A/ssffull.js A.ssf $D/B 200 2>&1 | grep "^seg"
$F -console -loglevel error -romout B.ssf B.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
node $A/cmpssf.js A.ssf B.ssf t.json 2>&1 | grep -v "^✓" | cut -c1-170
