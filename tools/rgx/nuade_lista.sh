#!/bin/sh
# Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
# nuade_players.c: os tocadores do nuade que entram. Ficam de fora os que o THIRD_PARTY_NOTICES.md dele diz que não
# têm licença declarada (código ou dados copiados dos eagleplayers): pokeynoise davidhanney majortom steveturner
# richardjosephrj futureplayer.
# uso: sh nuade_lista.sh pasta-do-nuade > nuade_players.c
FORA=" pokeynoise davidhanney majortom steveturner richardjosephrj futureplayer "
L=$(cd "$1/players" && for d in */; do d=${d%/}; case "$FORA" in *" $d "*) ;; *) [ -f $d/nuade_player.cmake ] && echo $d;; esac; done)
echo "// gerado por nuade_lista.sh"
echo '#include "nuade_registry.h"'
for d in $L; do echo "extern const NuadePlayer nuade_player_$d;"; done
echo "const NuadePlayer* const nuade_registry_players[] = {"
for d in $L; do echo "    &nuade_player_$d,"; done
echo "    0,"; echo "};"
echo "const uint32_t nuade_registry_player_count = $(echo "$L" | wc -l);"
