#!/bin/sh
# ida e volta do projeto de teste do SNES
cd /tmp/tg && node /home/claude/work/testgen/snes.js /tmp/tg/teste-snes.fur >/dev/null && /home/claude/furnace/build-cli/furnace -console -loglevel error -romout A.spc teste-snes.fur >/dev/null 2>&1; node /tmp/sp/spcfull.js A.spc /tmp/tg/B 95 >/dev/null 2>&1; /home/claude/furnace/build-cli/furnace -console -loglevel error -romout B.spc B.fur >/dev/null 2>&1; node /home/claude/work/testgen/cmpspc.js A.spc B.spc teste-snes.json 2>&1 | grep -v "^✓" | cut -c1-200
