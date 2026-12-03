#!/bin/sh
# Ida e volta do projeto de teste do PlayStation: gera o .fur com todos os efeitos (psx.js), exporta PSF, importa de
# volta (psffull.js, o mesmo conversor do Tracker), exporta de novo e compara os dois PSF seção por seção (cmppsf.js).
# uso: sh rodar-psx.sh [Hz]   (60 padrão; testado com 60, 120, 250, 500 e 1000); REV=1 sh rodar-psx.sh: o projeto do reverb
# precisa: o furnace de linha de comando do fork (FURNACE=...) e o rgrip-dev.js (leitor dos PSF) no caminho de cmppsf.js
H=${1:-60}; D=${DIR:-/tmp/ida-e-volta-psx}/hz$H${REV:+-reverb}; F=${FURNACE:-/home/claude/furnace/build-cli/furnace}; A=$(cd "$(dirname "$0")" && pwd)
mkdir -p $D; cd $D
REV=$REV HZ=$H node $A/psx.js $D/t.fur >/dev/null
$F -console -loglevel error -romout A.psf t.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
node $A/psffull.js A.psf $D/B 95 2>&1 | grep "^hz"
$F -console -loglevel error -romout B.psf B.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error" | head -2
node $A/cmppsf.js A.psf B.psf t.json 2>&1 | grep -v "^✓" | cut -c1-170
