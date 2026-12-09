#!/bin/sh
# Ida e volta do projeto de teste do arcade Sega (YM2151 + SegaPCM): gera o .fur com todos os efeitos (arcade.js),
# exporta VGM, importa de volta (vgmfull.js), exporta de novo e compara seção por seção, canal por canal (cmparc.js).
# uso: sh rodar-arcade.sh [Hz] [editar]   (60 padrão; testado com 60, 120, 250; OPMCLK=2 = YM2151 a 4 MHz;
#      PCM=6295 ou PCM=6258 = YM2151 + OKIM6295 (Capcom e outros) ou + OKIM6258 (X68000))
H=${1:-60}; D=${DIR:-/tmp/ida-e-volta-arcade}/${PCM:+oki$PCM-}hz$H${2:+-$2}; F=${FURNACE:-/home/claude/furnace/build-cli/furnace}; A=$(cd "$(dirname "$0")" && pwd)
mkdir -p $D; cd $D
HZ=$H node $A/arcade.js $D/t.fur >/dev/null   # (PCM=6295 ou 6258: OKI no lugar do SegaPCM)
$F -console -loglevel error -vgmout A.vgm t.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
RM=$2 node $A/vgmfull.js A.vgm $D/B 2>&1 | tail -1
$F -console -loglevel error -vgmout B.vgm B.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
node $A/cmparc.js A.vgm B.vgm t.json 2>&1 | grep -v "^✓" | cut -c1-230
