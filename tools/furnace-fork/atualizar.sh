#!/bin/sh
# Envia os commits para o fork e regera esta pasta a partir dele (uso: tools/furnace-fork/atualizar.sh /caminho/do/furnace)
set -e
F=${1:-/home/claude/furnace}
D=$(cd "$(dirname "$0")" && pwd)
B=$(cat "$D/BASE_COMMIT_tildearrow.txt")
cd "$F"
# envia primeiro para o fork de verdade (github.com/LucNiemann/furnace, branch registro-gamer); SEM_FORK=1 pula
[ -n "$SEM_FORK" ] || git -c push.negotiate=true push https://github.com/LucNiemann/furnace HEAD:registro-gamer
# patches: só os commits novos desde o último espelhado (ULTIMO_COMMIT.txt), numerados em sequência. (2026-12-21: o
# histórico do fork foi compactado e regerar tudo a partir da base fazia um 0001 de 213 MB, acima do limite do GitHub)
U=$(cat "$D/ULTIMO_COMMIT.txt")
N=$(ls "$D"/[0-9]*.patch | wc -l)
git format-patch -q --start-number $((N+1)) "$U..HEAD" -o "$D"
git rev-parse HEAD > "$D/ULTIMO_COMMIT.txt"
rm -f "$D"/sdl/*.patch
SDLB=$(git ls-tree "$B" extern/SDL | awk '{print $3}')
mkdir -p "$D/sdl"
(cd extern/SDL && git format-patch -q "$SDLB" -o "$D/sdl")
rm -rf "$D/arquivos"
git diff --name-only --diff-filter=AM "$B" HEAD | while read f; do
  [ -f "$f" ] && { mkdir -p "$D/arquivos/$(dirname "$f")"; cp "$f" "$D/arquivos/$f"; }
done
(cd extern/SDL && git diff --name-only "$SDLB" HEAD | while read f; do
  mkdir -p "$D/arquivos/extern/SDL/$(dirname "$f")"; cp "$f" "$D/arquivos/extern/SDL/$f"; done)
git diff --name-status "$B" HEAD | grep -v "extern/SDL$" > "$D/arquivos/LISTA.txt"
find "$D" -name "*.patch" -size +90M | grep -q . && { echo "patch acima de 90 MB: o GitHub recusa"; exit 1; }
echo "pronto: $(ls "$D"/*.patch | wc -l) alterações, $(find "$D/arquivos" -type f | wc -l) arquivos"
