# Tocador de NCSF (Nintendo DS, Nitro Composer) do Chiptune Player

`rg-ncsf.js` / `rg-ncsf.wasm`: o **SSEQPlayer** do in_xsf, de Naram Qashat (CyberBotX), a partir do FeOS Sound System
de fincs (licença BSD de 2 cláusulas, `ncsf/LICENSE-in_xsf.txt`), com a cola `rgncsf.cpp` (carrega
.ncsf/.minincsf/.ncsflib na ordem do psflib e mistura os 16 canais como o in_ncsf). As mesmas fontes tocam no motor
nativo do programa.

Mudanças (marcadas "Registro Gamer"): `XSFCommon.h` e `convert.h` mínimos no lugar dos do framework do Winamp;
`Channel.cpp` com um `std::min` de tipos iguais e o contador `rgInicios` (notas que começaram, usado pela importação do
Tracker/Studio, em `../rip2-src`).

Compilar: `sh build.sh pasta_do_zlib` (Emscripten).
