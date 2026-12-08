#!/bin/sh
# Ida e volta da família OPN e do AY (YM2203, YM2608, YM2610, YM2610B, AY-3-8910): gera o .fur com todos os efeitos
# ao extremo (opn.js), exporta VGM, importa de volta (vgmfull.js, o mesmo conversor do Tracker), exporta de novo e
# compara os dois VGM seção por seção, canal por canal (cmpopn.js: FM, SSG, bateria, ADPCM-A/B).
# uso: sh rodar-opn.sh CHIP [Hz] [editar]   (CHIP = 2203 2608 2610 2610b ay; testado com 60, 120, 250)
# precisa: o furnace de linha de comando do fork (FURNACE=...)
C=$1; H=${2:-60}; D=${DIR:-/tmp/ida-e-volta-opn}/$C-$H${3:+-$3}; F=${FURNACE:-/home/claude/furnace/build-cli/furnace}; A=$(cd "$(dirname "$0")" && pwd)
mkdir -p $D; cd $D
rm -f A.vgm B.fur B.vgm; CHIP=$C HZ=$H node $A/opn.js $D/t.fur >/dev/null
$F -console -loglevel error -vgmout A.vgm t.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
RM=$3 node $A/vgmfull.js A.vgm $D/B 2>&1 | tail -1
$F -console -loglevel error -vgmout B.vgm B.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
node $A/cmpopn.js A.vgm B.vgm t.json 2>&1 | grep -v "^✓" | cut -c1-230
