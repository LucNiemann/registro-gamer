#!/bin/bash
# Acervo inteiro do Mega Drive: uma linha por música, com problemas (cmpvgm), o que se ouve no FM 6 e a semelhança do DAC.
# uso: bash rodar-md-acervo.sh vgm-midi.js lista saida.txt   (continua de onde parou; só guarda os arquivos se KEEP=pasta)
export VM=$1 OUT=$3 A=$(cd "$(dirname "$0")" && pwd) F=${FURNACE:-/home/claude/furnace/build-cli/furnace}; touch $OUT
um() { f=$1; n=$(echo "$f"|md5sum|cut -c1-8); grep -q "^$n" $OUT && return; D=$(mktemp -d); cd $D
python3 -I -c "import gzip,sys;d=open(sys.argv[1],'rb').read();d=gzip.decompress(d) if d[:2]==b'\x1f\x8b' else d;open('A.vgm','wb').write(d)" "$f"
node -e "const d=require('fs').readFileSync('A.vgm');const n=Math.max(1,Math.min(120,Math.floor(d.readUInt32LE(0x18)/44100)));const sec=[];for(let i=0;i<n;i+=10)sec.push({name:'t'+i,row:i*10,sec:i});console.log(JSON.stringify({hz:10,speed:1,rows:n*10,sections:sec,chip:'md'}))" > t.json
I=$(timeout 200 node --max-old-space-size=2500 $A/vgmfull.js A.vgm B 2>&1 | tail -1 | cut -c1-90); timeout 200 $F -console -loglevel error -vgmout B.vgm B.fur >/dev/null 2>&1
P=FALHOU; [ -s B.vgm ] && { timeout 200 node $A/cmpvgm.js A.vgm B.vgm t.json > r.txt 2>&1; P=$(grep -c '^    ' r.txt); grep -q "atraso" r.txt || P=FALHOU; }
echo "$n | $P problemas | $(timeout 60 node $A/cmpfm6.js A.vgm B.vgm 2>/dev/null | cut -c1-95) | $(timeout 100 node $A/cmpdac.js A.vgm B.vgm 2>/dev/null | cut -c1-70) | $(echo "$f"|sed 's#.*Mega Drive (VGM)/##') | $I | $(grep '^    ' r.txt 2>/dev/null | sed -E 's/[0-9.,-]+/#/g' | sort | uniq -c | sort -rn | head -4 | tr '\n' ';' | tr -s ' ' | cut -c1-260)" >> $OUT; cd /; rm -rf $D; }
export -f um; tr '\n' '\0' < $2 | xargs -0 -P2 -I{} bash -c 'um "$1"' _ {}
