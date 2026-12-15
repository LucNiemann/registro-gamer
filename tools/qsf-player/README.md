# Tocador de QSF (Capcom QSound) do Chiptune Player

`rg-qsf.js` / `rg-qsf.wasm`: o Z80 e o chip QSound (CPS1, CPS2, ZN) emulados pelo **Highly Quixotic**, de Neill Corlett
(GPLv3, pasta `hq/`, da versão do kode54), com a cola `rgqsf.c` (carrega .qsf/.miniqsf/.qsflib na ordem do psflib,
blocos KEY/Z80/SMP, e reamostra de 24038 Hz para a taxa pedida). As mesmas fontes tocam no motor nativo do programa.

Mudanças no Highly Quixotic (marcadas "Registro Gamer"): `qsound.c` ganhou o gancho `qsound_rg_log` (escritas no chip,
usado pela importação do Tracker/Studio, em `../rip2-src`); `qsound_ctr.c` com `INLINE` estático (o clang exige).

Compilar: `sh build.sh pasta_do_zlib` (Emscripten).
