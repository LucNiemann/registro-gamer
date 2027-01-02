#!/bin/sh
# Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
# SPDX-License-Identifier: GPL-3.0-or-later
# Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
# GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
# Copia o Chiptune Player (motor + gadget) para o repositório próprio dele, github.com/LucNiemann/chiptune-player.
# Uso: sh tools/sincronizar-player.sh /caminho/do/chiptune-player [/caminho/do/gadget-chiptune-player.html]
# O blog continua carregando o Player daqui (registro-gamer/chiptune-player); o outro repositório é a casa do código.
set -e
R="$(cd "$(dirname "$0")/.." && pwd)"; D="$1"; G="$2"
[ -d "$D/.git" ] || { echo "uso: $0 repositorio-do-player [gadget.html]"; exit 1; }
P="$R/chiptune-player"
# o número de versão do rg-player.js e do rg-recursos.js sai do próprio conteúdo: mudou o arquivo, o navegador baixa de novo
V=$(cat "$P/rg-player.js" "$P/rg-msdk.js" "$P/rg-scope-worker.js" "$P/rg-furnace.wasm" | sha1sum | cut -c1-10)
sed -i "s/rg-player\.js?v=[0-9a-z]*/rg-player.js?v=$V/" "$P/player.html"
mkdir -p "$D/player/icones" "$D/player/soundfonts" "$D/player/art" "$D/gadget"
for f in player.html rg-player.js rg-worklet.js rg-motor.js rg-motor.wasm rg-audiodec.js rg-audiodec.wasm \
         rg-furnace.js rg-furnace.wasm furnace.js furnace.wasm rg-ssf.js rg-ssf.wasm rg-snsf.js rg-snsf.wasm \
         rg-qsf.js rg-qsf.wasm rg-ncsf.js rg-ncsf.wasm rg-psf2.js rg-psf2.wasm rg-gsf.js rg-gsf.wasm rg-usf.js rg-usf.wasm rg-2sf.js rg-2sf.wasm rg-mpt.js rg-mpt.wasm rg-extra.js rg-extra.wasm rg-raros.js rg-raros.wasm rg-zx.js rg-zx.wasm rg-goat.js rg-goat.wasm rg-ptk.js rg-ptk.wasm rg-sunvox.js rg-sunvox.wasm rg-vgmstream.js rg-vgmstream.wasm rg-arkos.js rg-arkos.wasm rg-psycle.js rg-psycle.wasm rg-uade.js rg-uade.wasm rg-comum.js rg-mais.js rg-mais.wasm rg-at3.js rg-at3.wasm rg-ned.bin rg-ned.lbl rg-xgm.js rg-msdk.js rg-pistas.js rg-busca-voz.js rg-nomes.txt \
         rg-scope-worker.js rg-nativo.js rg-recursos.js rg-online.js rg-pacote.js rg-pacote.wasm libopenmpt.js scriptprocessor_player.min.js ahx.js asap.js \
         backend_ds.js 2sf.wasm backend_gsf.js gsf.wasm backend_n64.js n64.wasm backend_nez.js nez.wasm \
         chiptunes-index.json subfaixas.json playlists-fixas.json loops.json ganhos.json \
         LICENCAS.txt COPYING.txt LICENSE-chiptune3.txt icones/player.svg soundfonts/gmgsx-plus.sf2; do
  cp "$P/$f" "$D/player/$f"
done
cp "$P"/art/* "$D/player/art/"
# letras da skin Pistas (Archivo, OFL)
mkdir -p "$D/player/letras"; cp "$P"/letras/* "$D/player/letras/"
# visualização MilkDrop (Butterchurn, MIT)
mkdir -p "$D/player/milkdrop"; cp "$P"/milkdrop/* "$D/player/milkdrop/"
# conversor de áudio (MP3, M4A, OGG, Opus, FLAC, WAV, AIFF): também funciona sem internet no programa
mkdir -p "$D/player/enc"; cp "$P/audio.html" "$P/tags.html" "$P/rg-tags.js" "$P/rg-skins.js" "$D/player/"; cp "$P"/enc/* "$D/player/enc/"
# o programa para Android usa a interface do gadget do celular
cp "$R/gadget-mobile.html" "$D/gadget/gadget-mobile.html"
[ -n "$G" ] && ! [ "$G" -ef "$D/gadget/chiptune-player.html" ] && cp "$G" "$D/gadget/chiptune-player.html"
# a página fora do blog (lucniemann.github.io/chiptune-player/app/) é gerada do gadget
# e a tela da aba Chiptune do gadget do celular também
python3 "$R/tools/gerar-player-celular.py" "$D/gadget/chiptune-player.html" "$P/celular.html"; cp "$P/celular.html" "$D/player/celular.html"
mkdir -p "$D/app"; python3 "$R/tools/gerar-player-app.py" "$D/gadget/chiptune-player.html" "$D/app/index.html"
echo "pronto: $(find "$D/player" "$D/gadget" -type f | wc -l) arquivos em $D"
