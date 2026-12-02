#!/bin/sh
# ida e volta do projeto de teste do SNES numa velocidade de tique: sh rthz.sh 250
H=$1; D=/tmp/tg/hz$H; mkdir -p $D; cd $D
HZ=$H node /home/claude/work/testgen/snes.js $D/t.fur >/dev/null
RG_EXPORT_LOG=1 /home/claude/furnace/build-cli/furnace -console -loglevel error -romout A.spc t.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error\|fit" | head -2
node /tmp/sp/spcfull.js A.spc $D/B 95 2>&1 | grep "^hz"
RG_EXPORT_LOG=1 /home/claude/furnace/build-cli/furnace -console -loglevel error -romout B.spc B.fur 2>&1 | tr '\r' '\n' | grep -i "fail\|error\|fit" | head -2
node /home/claude/work/testgen/cmpspc.js A.spc B.spc t.json 2>&1 | grep -v "^✓" | cut -c1-160
