#!/bin/sh
# Ida e volta do projeto de teste do Mega Drive (YM2612 + SN76489): gera o .fur com todos os efeitos (genesis.js),
# exporta VGM, importa de volta (vgmfull.js, o mesmo conversor do Tracker), exporta de novo e compara os dois VGM seção
# por seção, canal por canal (cmpvgm.js). uso: sh rodar-genesis.sh [Hz] [editar]   (60 padrão; testado com 60, 120, 250)
# precisa: o furnace de linha de comando do fork (FURNACE=...)
H=${1:-60}; D=${DIR:-/tmp/ida-e-volta-genesis}/hz$H${2:+-$2}; F=${FURNACE:-/home/claude/furnace/build-cli/furnace}; A=$(cd "$(dirname "$0")" && pwd)
mkdir -p $D; cd $D
HZ=$H node $A/genesis.js $D/t.fur >/dev/null
$F -console -loglevel error -vgmout A.vgm t.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
RM=$2 node $A/vgmfull.js A.vgm $D/B 2>&1 | tail -1
$F -console -loglevel error -vgmout B.vgm B.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
node $A/cmpvgm.js A.vgm B.vgm t.json 2>&1 | grep -v "^✓" | cut -c1-200
