#!/bin/bash
# Lote do Mega Drive, 2 por vez. uso: bash rodar-md-lista.sh vgm-midi.js lista saida > resultado.txt
# (lista: um arquivo por linha; a de referencia, uma musica por jogo, e a lista-md.txt sem o "md|")
export VM=$1 OUT=$3 A=$(cd "$(dirname "$0")" && pwd) F=${FURNACE:-/home/claude/furnace/build-cli/furnace}; mkdir -p $OUT
um() { f=$1; n=$(echo "$f"|md5sum|cut -c1-8); D=$OUT/$n; mkdir -p $D; cd $D; rm -f B.fur B.vgm
python3 -I -c "import gzip,sys;d=open(sys.argv[1],'rb').read();d=gzip.decompress(d) if d[:2]==b'\x1f\x8b' else d;open('A.vgm','wb').write(d)" "$f"
node -e "const d=require('fs').readFileSync('A.vgm');const n=Math.min(120,Math.floor(d.readUInt32LE(0x18)/44100));const sec=[];for(let i=0;i<n;i+=10)sec.push({name:'t'+i,row:i*10,sec:i});console.log(JSON.stringify({hz:10,speed:1,rows:n*10,sections:sec,chip:'md'}))" > t.json
I=$(timeout 400 node --max-old-space-size=3000 $A/vgmfull.js A.vgm B 2>&1 | tail -1 | cut -c1-70); timeout 400 $F -console -loglevel error -vgmout B.vgm B.fur >/dev/null 2>&1
timeout 300 node $A/cmpvgm.js A.vgm B.vgm t.json > r.txt 2>&1; echo "$n | $(grep -c '^    ' r.txt) problemas | $(grep 'dif' r.txt | tail -1 | cut -c1-60) | $(basename "$f"|cut -c1-60) | $I"; }
export -f um; tr '\n' '\0' < $2 | xargs -0 -P2 -I{} bash -c 'um "$1"' _ {} 
