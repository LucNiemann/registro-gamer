#!/bin/sh
# Ida e volta de músicas reais da do YM2151 com OKI (OKIM6295: Capcom e outros; OKIM6258: X68000): importa o VGM, exporta pelo
# Furnace e compara os dois VGM (cmparc.js).
# uso: sh rodar-opn-reais.sh lista saida   (lista: uma linha por música, "chip|arquivo", chip = 6295 ou 6258)
F=${FURNACE:-/home/claude/furnace/build-cli/furnace}; A=$(cd "$(dirname "$0")" && pwd)
mkdir -p $2; while IFS='|' read C f; do n=$(echo "$f" | md5sum | cut -c1-8); D=$2/$n; mkdir -p $D; cd $D
 rm -f B.fur B.vgm; python3 -c "import gzip,sys;d=open(sys.argv[1],'rb').read();d=gzip.decompress(d) if d[:2]==b'\x1f\x8b' else d;open('A.vgm','wb').write(d)" "$f"
 node -e "const d=require('fs').readFileSync('A.vgm');const n=Math.min(120,Math.floor(d.readUInt32LE(0x18)/44100));const sec=[];for(let i=0;i<n;i+=10)sec.push({name:'t'+i,row:i*10,sec:i});console.log(JSON.stringify({hz:10,speed:1,rows:n*10,sections:sec,chip:'$C',pcm:$C}))" > t.json
 node $A/vgmfull.js A.vgm B >/dev/null 2>&1
 timeout 600 $F -console -loglevel error -vgmout B.vgm B.fur >/dev/null 2>&1
 R=$(node $A/cmparc.js A.vgm B.vgm t.json 2>&1); echo "$C $(basename "$f" | cut -c1-40) | $(echo "$R" | grep -c '^    ') problemas | $(echo "$R" | grep 'seções dif')"
done < $1
