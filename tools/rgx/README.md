# rgx — motor dos formatos extras do Chiptune Player

Um só ponto de entrada (`rgx.cpp`, funções `rgx_*`) para várias bibliotecas abertas, escolhidas pela extensão:

| formato | biblioteca | pasta |
|---|---|---|
| AdLib: RAD, A2M/A2T, HSC, D00, IMF/WLF, CMF, SA2/SAT, AMD, DFM, XMS, ROL*, XMI, SCI*, LDS, BMF/XAD... | AdPlug + libbinio + Nuked OPL3 (LGPL 2.1) | `adplug/`, `binio/` |
| YM e SNDH (Atari ST) | AtariAudio, de Arnaud Carré (MIT) | `atari/` |
| PT3, VTX, PSG (AY-3-8910 / YM2149) | ayumi (MIT) + pt3player de Volutar (MIT) | `pt3/` |
| PMD (PC-98: .M, .M2, .MZ) | pmdmini / PMDWin / fmgen (GPL 2) | `pmd/` |
| HVL e AHX | HivelyTracker, de Pete Gordon (BSD 3) | `hvl/` |
| PxTone (.ptcop, .pttune) | libpxtone (Studio Pixel; versão de Vitaly Novichkov) | `pxtone/` |
| Organya (.org) | organya.h, de Strultz (zlib) — banco `default.wdb` embutido em `rg_wdb.h` | `organya/` |
| klystrack (.kt) | klystron, de Tero Lindeman (MIT), sem o SDL (`klys/sdl/SDL.h` mínimo) | `klys/` |

\* o ROL precisa do `standard.bnk` e o SCI do `patch.003` (arquivos de apoio: `rgx_add_file`). O PMD toca sem os sons de
bateria do YM2608 (os WAV `2608_*` são da ROM do chip e não vêm junto).

Importação dos formatos sem chip (Tracker/Studio, só no site): os módulos que o libxmp abre (MED, MTM, 669, OKT, STM, ULT,
FAR...) saem pelo `xmpler.c` (padrões, efeitos, instrumentos e amostras, em JSON) e passam pelo mesmo motor de tracker do
MOD/XM/IT do `fmt-import.js`; Organya usa as ondas e baterias do banco (`rgx_wdb`); PxTone usa os eventos e as vozes do
libpxtone (`rgx_pxt_json`, `rgx_pxt_voice`); HVL/AHX e klystrack avisam cada nota (`rgx_notes`) e cada instrumento vira a
amostra da 1ª vez que tocou, com o canal tocando sozinho (`rgx_solo`) — o timbre é o real, mas não muda com a nota.

Importação dos formatos com chip (Tracker/Studio): `rgx_rip()` toca sem som e grava cada escrita no chip — OPL3, AY/YM2149 ou YM2608 — e o
`fmt-import.js` transforma isso num VGM (tipos `rgxopl`, `rgxay`, `rgxopna`). HVL, PxTone, Organya e klystrack não têm chip
de som para importar.

Mudanças nas bibliotecas, marcadas "Registro Gamer": ganchos das escritas (`ym2149c.cpp`, `fmgen/opna.cpp`), canais
calados (`hvl/replay.c`, `klys/lib/ksnd.c`), `LzUnpack` público (`atari/external/lzh.h`, para o VTX), leitura sem o SDL
(`klys/macros.h`), `pt3player.c` sem `printf` e sem aritmética em `void*`, `pmdwin.cpp` e `fmgen/psg.cpp` com conversões
que o clang exige, `pmdmini.c` com a duração em ms.

Site: `sh build.sh` gera `chiptune-player/rg-extra.js` e `.wasm` (Emscripten). Programa: as mesmas fontes, copiadas em
`chiptune-player/programa/motor/fontes/rgx` (alvo `rg_rgx` do CMake).
