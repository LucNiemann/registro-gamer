#!/bin/sh
# Ida e volta de músicas reais do NES: importa o VGM, exporta pelo Furnace e compara (cmpnes.js).
# uso: sh rodar-nes-reais.sh lista saida   (lista: um arquivo por linha; RM=editar para o modo "Para editar")
F=${FURNACE:-/home/claude/furnace/build-cli/furnace}; A=$(cd "$(dirname "$0")" && pwd); export A F OUT=$2 VM=${VM:-$A/../../../chiptune-player/vgm-midi.js}
mkdir -p $2
um() { f=$1; n=$(echo "$f" | md5sum | cut -c1-8); D=$OUT/$n; mkdir -p $D; cd $D; rm -f B.fur B.vgm
 python3 -I -c "import gzip,sys;d=open(sys.argv[1],'rb').read();d=gzip.decompress(d) if d[:2]==b'\x1f\x8b' else d;open('A.vgm','wb').write(d)" "$f"
 I=$(node $A/vgmfull.js A.vgm B 2>&1 | tail -1 | cut -c1-60); timeout 300 $F -console -loglevel error -vgmout B.vgm B.fur >/dev/null 2>&1
 echo "$n $(basename "$f" | cut -c1-32) | $(node $A/cmpnes.js A.vgm B.vgm 2>&1 | tail -1) | $I"; }
export -f um 2>/dev/null
while IFS= read -r f; do um "$f"; done < $1
