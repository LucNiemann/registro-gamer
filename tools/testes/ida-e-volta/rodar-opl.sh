#!/bin/sh
# Ida e volta da família OPL (YM2413, YM3812, YMF262, com e sem bateria): gera o .fur com todos os efeitos ao extremo
# (opl.js), exporta VGM, importa de volta (vgmfull.js, o mesmo conversor do Tracker), exporta de novo e compara os dois
# VGM seção por seção, canal por canal (cmpopl.js).
# uso: sh rodar-opl.sh CHIP [Hz] [editar]   (CHIP = opll opll-d opl2 opl2-d opl3 opl3-d)
# precisa: o furnace de linha de comando do fork (FURNACE=...)
C=$1; H=${2:-60}; D=${DIR:-/tmp/ida-e-volta-opl}/$C-$H${3:+-$3}; F=${FURNACE:-/home/claude/furnace/build-cli/furnace}; A=$(cd "$(dirname "$0")" && pwd)
mkdir -p $D; cd $D
rm -f A.vgm B.fur B.vgm; CHIP=$C HZ=$H node $A/opl.js $D/t.fur >/dev/null
$F -console -loglevel error -vgmout A.vgm t.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
RM=$3 node $A/vgmfull.js A.vgm $D/B 2>&1 | tail -1
$F -console -loglevel error -vgmout B.vgm B.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
node $A/cmpopl.js A.vgm B.vgm t.json 2>&1 | grep -v "^✓" | cut -c1-260
