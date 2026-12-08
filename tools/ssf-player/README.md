# Tocador de SSF (Sega Saturn) do Chiptune Player

`rg-ssf.js` / `rg-ssf.wasm`: o som do Saturn (SCSP + 68000) emulado pelo **Highly Theoretical**, de Neill Corlett
(GPLv3, pasta `ht/`, da versão do kode54), com a cola `rgssf.c` (carrega .ssf/.minissf/.ssflib na ordem do psflib,
reamostra de 44100 Hz para a taxa do navegador e cala canais).

Mudanças no Highly Theoretical (marcadas "Registro Gamer"):
- `c68k/c68kexec.c`: o switch dos 65536 opcodes vira dois níveis (os 4 bits de cima primeiro). No WebAssembly o
  switch único mandava instruções para o caso errado.
- `yam.c`: sem `regparm` fora do x86 de 32 bits; máscara de canais calados (`yam_rg_mute`) e gancho das escritas nos
  registradores do SCSP (`yam_rg_log`, usado na importação do Tracker).
- `satsound.c`: conversão explícita de ponteiro que o clang do wasm exige.

Compilar: `sh build.sh pasta_do_zlib` (Emscripten). Gera também `ssfwav` (nativo) para testes:
`./ssfwav saida.wav segundos arquivo.ssflib arquivo.minissf`.
