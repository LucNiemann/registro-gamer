# Tracker do blog (fork do Furnace) — onde parou (23/11/2026, madrugada)

Código-fonte: os `.patch` desta pasta, aplicados sobre o Furnace oficial
(`git clone https://github.com/tildearrow/furnace`, `git checkout $(cat BASE_COMMIT_tildearrow.txt)`, `git am *.patch`).
Build web: `emcmake cmake` + `emmake make furnace` → copiar `furnace.js` e `furnace.wasm` para `chiptune-player/`.

## Feito e testado
- **Exportar NSF** (Arquivo → exportar… → ROM → "NES NSF"): NES + DPCM + FDS/VRC6/VRC7/N163/MMC5.
  Player 6502 próprio (`src/engine/export/nsfdrv.asm`, montador `scripts/rg-asm6502.py`).
  Testado no gme: 0,92–0,99 de semelhança; NSF → Tracker → NSF de volta: 0,91–0,99. Testado também no navegador (arquivo gerado).
  Falta: PCM direto do VRC6/MMC5 (não exporta), Sunsoft 5B.
- **Exportar SPC** (ROM → "SNES SPC"): player SPC700 próprio (`spcdrv.asm`, `scripts/rg-asmspc.py`), log comprimido
  com referências aninhadas (`DivExportRG::pack`). 0,94–0,99 no gme. Limite: samples + música cabem em 64 KB;
  metade das demos do Furnace não cabe (samples grandes). Possível melhora: compressão melhor.
- **Chip novo "Sony PlayStation SPU"** (24 vozes ADPCM, ID 0x52 — não existe no Furnace oficial), `platform/psx.cpp`.
- **Exportar PSF** (ROM → "PlayStation PSF"): player MIPS (`psfdrv.s`, llvm-mc mipsel mips1 + ld.lld), contador 2 por alvo.
  Testado no aopsf: igual ao Tracker (1,00); PSF original → Tracker → PSF: 0,95–0,99, volume ~1,0.
- Importação no Studio: PSF agora vai para o chip PlayStation; 2SF → Nintendo DS; GSF → Game Boy + GBA MinMod.
- Exportação roda sem thread no navegador (`DivExportRG::start`).

- **Exportar GBS** (ROM → "Game Boy GBS"): player SM83 (`gbsdrv.asm`, `scripts/rg-asmgb.py`), log em bancos de 16 KB,
  timer a 4096 Hz/(256-TMA). 13 demos: 0,96–0,99 no gme; GBS do Pokémon → Tracker → GBS: 0,92.
- **Exportar SID** (ROM → "Commodore 64 SID"): PSID v4, até 3 SIDs, player 6502 (`siddrv.asm`) com timer da CIA,
  log comprimido. 6 de 8 demos cabem (limite $1000-$CFFF); conferido pelo ripador do Studio: 0,86–0,95.
- **Mais espaço no SPC e no SID** (23/11):
  - SPC: o registro virou 9 fluxos (um por voz + 1 geral), cada um comprimido à parte; ondas (wavetable) guardadas
    uma vez só e copiadas; fluxos espalhados nas áreas livres ($0384-$03FF, depois dos samples, $F808-$FFFF).
    Demos do Furnace que cabem: 18 de 30 (antes 12); som 0,94–0,99 no gme. As que não cabem têm samples enormes.
  - SID: um fluxo por voz + 1 de filtro/volume por SID; dados de $0800 até $FFF9 (lê a RAM sob E/S e KERNAL
    ligando $01=$34 só durante o byte). 63 KB livres (antes 48); 6 de 8 demos cabem, com logs ~40% menores.
- **SID refeito (23/11, noite): todas as 8 demos do Furnace cabem, inclusive ChaosTune (antes 91 KB) e deadlock
  (antes 199 KB, 3 SIDs a 200 Hz).**
  - 11 fluxos por SID. Frequência, pulso e corte são "fluxos de valor": a cada tique, valor de N tiques atrás (1-8)
    + delta — portamento, vibrato, varredura de pulso e arpejo não custam bytes enquanto mantêm a forma.
  - Referências aninhadas até 12 níveis, curtas (E1); o empacotador tenta primeiro só referências que economizam
    12+ bytes (menos trabalho para o 6502) e baixa para 8, 4, 1 se a música não couber.
  - Player por eventos (listas por tique + lista de ativos) e fila de escritas: o PLAY escreve o tique pronto e usa
    o tempo até a próxima interrupção (timer B da CIA 1, modo one-shot) para adiantar. Onde o timer B não existe
    (ripador do Studio) funciona igual, sem adiantar.
  - Conferido por emulação 6502 (`/home/claude/work/sidp/verify.js`): estado dos registradores idêntico ao do
    Furnace em TODOS os tiques das 8 demos. Atraso das escritas: zero nas demos normais; deadlock 99% < 1,8 ms
    (máx 9,5 ms), ChaosTune máx 3,7 ms. sidplayfp: 0,97-0,98 de semelhança com o Furnace.
  - Ferramentas de teste: `RG_DUMP=arquivo` no furnace da linha de comando salva o registro capturado;
    verify.js (compara), prof.js (ciclos por rotina), win.js (carga em janelas).
- NSF exportado no navegador = idêntico ao da linha de comando (conferido byte a byte).
- Descrições e erros dos exportadores em português (po/pt_BR.po).

## SNSF — PRONTO (23/11, noite)
- Exportador no fork (snsf.cpp, snsfdrv.s, snsfspc.asm; .inc por scripts/rg-snsfinc.py e rg-asmspc.py). 30/30 demos SNES
  exportam; semelhança com o Furnace 0,99-1,00 em 28 (tetristheme 0,95 e very chill snes 0,94 — iguais ao SPC).
  Exportação no navegador = idêntica à da linha de comando. SPC que não cabe agora sugere SNSF.
- Player: chiptune-player/rg-snsf.js/.wasm (fonte e build em tools/snsf-player), motor "SNSF" em rg-player.js
  (player.html ?v=18); gadgets (i18n/src chiptune.html e mobile.html) aceitam .snsf/.minisnsf/.snsflib.
- Depois: formatos/ferramentas do OpenMPT (MOD/XM/S3M/IT/MPTM
  para músicas de samples + ferramentas de sample), aprovado pelo usuário. Também: avisos de "adaptar formato" em
  outros exportadores quando aparecerem (pedido do usuário).
- Pendência de reprodutibilidade: nsfdrv.asm e spcdrv.asm dependem de constantes passadas por fora ao montador
  (os .inc estão certos); colocar as constantes dentro dos .asm.

## HES, KSS e AY — PRONTOS (23/11, madrugada)
- **HES** (ROM → "PC Engine HES"): hes.cpp + hesdrv.asm (HuC6280, montado com rg-asm6502.py; `tam` como bytes).
  Driver em $E000, registro em bancos de 8 KB (janela $4000), interrupção do timer com acumulador de 24 bits
  (~4 chamadas por tique), referências de 24 bits. 10/10 demos de PC Engine: 0,94-0,99 no gme.
- **KSS** (ROM → "MSX KSS"): kss.cpp + kssdrv.asm (Z80, z80asm + scripts/rg-z80inc.py). PSG, SCC, OPLL e Y8950
  (com a memória ADPCM enviada no início). Bancos de 8 KB na janela $A000. Clock do AY ajustado ao do MSX
  (ayconv.h). Cada chamada do PLAY é dividida em passos com espera contada (16+ por quadro), então qualquer taxa de
  tique toca no tempo certo. Demos de MSX: 0,92-0,99 no libkss (kss2wav).
- **AY** (ROM → "ZX Spectrum AY"): ay.cpp + aydrv.asm (Z80 em $4100, pilha logo abaixo). ZXAYEMUL v3, um AY,
  períodos convertidos para 1773400 Hz, mesmo esquema de passos do KSS a 50 Hz. Registro até $FFFF (~48 KB).
  11/11 demos de AY-3-8910 cabem: 0,95-0,99 no gme. Se não couber, o erro sugere VGM ou KSS.
- Player: .hes vai para o Game Music Emu (o motor do player aceita "hes"); .kss continua no NEZplug; .ay já tocava.
  Gadget do PC aceita .hes (o do celular já aceitava). Studio mostra HES / KSS / AY nos formatos de volta.
- Traduções em po/pt_BR.po.

## OpenMPT, parte 1: exportar MOD / S3M / XM / IT / MPTM — PRONTO (24/11)
- ROM → "ProTracker MOD", "Scream Tracker S3M", "FastTracker XM", "Impulse Tracker IT", "OpenMPT MPTM" (module.cpp).
  Chips aceitos: Amiga e PCM genérico (os outros chips da música são ignorados com aviso).
- Dois modos (opção na janela de exportação; na linha de comando `-romconf mode=editable`):
  - **fiel** (padrão): grava o estado de cada canal em cada tique (sample, frequência, volume, pan, início de nota)
    e escreve uma linha por tique. Velocidade 2 (andamento = 5 × taxa de tique) para slides normais no meio da linha;
    acima de 51 Hz, velocidade 1 com slides finos. A afinação segue com slides extra-finos (1/64 de semitom) e as
    samples ganham uma afinação de referência que deixa os inícios de nota em notas inteiras. Ondas do Amiga viram
    samples (repetidas são juntadas; se passar do limite, as menos usadas se juntam às mais parecidas).
    MOD: samples reamostradas por oitava para caber em 128 KB e nas 3 oitavas do ProTracker.
    MPTM: andamento até 1000 e fracionário (bloco "STPM" com DT.. e DTFR + bloco "228" vazio) → qualquer taxa exata.
    Resultado (openmpt123 × Furnace): IT/XM/S3M/MPTM 0,95–1,00; MOD 0,78–0,94 (formato limitado).
  - **editável**: os padrões viram padrões (uma posição da ordem por posição), instrumentos viram instrumentos
    (IT/MPTM/XM: mapa de samples por nota, macro de volume → envelope de volume, macro de arpejo → envelope de pitch
    no IT), efeitos traduzidos (00, 01, 02, 03, 04, 05/06, 07, 08/80, 09/0F, 0A, 0B, 0C, 0D, 90, EC, ED, F0, F1-F4,
    F8/F9, FA). Efeitos contínuos do Furnace são repetidos a cada linha; o que não cabe vai para a coluna de volume
    ou fica de fora (o log conta). Resultado: 0,96–1,00 nas músicas sem síntese de onda.
- Ganchos novos: DivEngine::rgCmdHook (comandos para os chips) e DivExportRG::tickHook (depois de cada tique).
- Verificação: `openmpt123 --batch --render --no-float --samplerate 44100 --end-time 45 arquivo` + cmpwav.py.

## Ferramentas de sample — PRONTAS (24/11)
- Botão de chave inglesa no editor de samples: remover DC, tirar estalos das pontas, afinação automática (YIN),
  levar o loop ao cruzamento com zero, esticar o tempo (WSOLA) e mudar a altura. src/engine/rgsampletools.*.
- O "erro" da afinação automática não existia: eu tinha lido 363 Hz no print, mas era 263 Hz (o teste nativo com a
  sample real dá 263,3 Hz → 8233 Hz, o mesmo do navegador).

## Tocador de projetos de tracker no Chiptune Player — PRONTO (24/11)
- O motor do Furnace sem interface: src/rgplayer.cpp (API C rgf_*) + src/engine/rgplay.cpp, opção -DRG_PLAYER=ON.
- Build web (pasta build-rgpweb):
  `emcmake cmake .. -DBUILD_GUI=OFF -DRG_PLAYER=ON -DUSE_SDL2=OFF -DUSE_RTMIDI=OFF -DWITH_JSON=OFF -DCMAKE_BUILD_TYPE=Release
   -DWITH_INSTRUMENTS=OFF -DWITH_WAVETABLES=OFF -DWITH_LOCALE=OFF -DUSE_SNDFILE=ON -DWITH_OGG=OFF -DWITH_MPEG=OFF
   -DUSE_FREETYPE=OFF -DCMAKE_CXX_FLAGS=-fexceptions -DCMAKE_C_FLAGS=-fexceptions` e `emmake make furnace`
  → copiar furnace.js/.wasm como chiptune-player/rg-furnace.js/.wasm (4,4 MB). Native de teste: build-rgp
  (`./furnace arquivo saida.raw segundos`).
- rg-player.js: EXT_FUR (fur, dmf, ftm, 0cc, dnm, eft, tfm, tfe, fc, fc13, fc14, smod) → makeFurEngine (ring),
  com loop/duração pelo calcSongTimestamps, subsongs, canais com mute. 20 s renderizam em ~0,1 s.
- Os 70+ projetos do acervo (.ftm, .dnm, .tfe, .dmf, .fur) abrem e tocam. SMB .ftm × NSF original: 0,98.
- 0CC: o importador do Furnace já lê grooves, PARAMS_EXTRA e taxas até 1000 Hz. NOVO (24/11): DETUNETABLES —
  a afinação de cada chip é medida em cents; a do 2A03 vira a afinação da música e os outros chips, se ficarem a
  meio semitom ou mais dela, têm as notas transpostas. O arquivo 0CC do acervo (DJ Maximum - Lights of are Minds.ftm,
  28 canais com as 6 expansões) tem todas as tabelas em +39 cents → afinação 450,04 Hz. O importador agora avisa
  no log quais efeitos do FamiTracker não têm equivalente (FDS volume/auto-FM, Mxy, VRC7 patch etc.); esse arquivo
  não usa nenhum. Sem um NSF exportado pelo próprio 0CC não dá para comparar o som.

## Fidelidade aos trackers originais (24/11) — EM ANDAMENTO, bem avançado
Pedido: "os módulos abertos no Furnace têm que tocar igual ao tracker de origem".
- Módulos (referência OpenMPT, 32 arquivos do acervo): IT/S3M/XM saíam 1,3×–2,5× mais altos e o IT estourava.
  Agora: volume global/mix volume (IT), master volume (S3M), nível do FT2 (XM), atenuação dentro do ES5506,
  lei de pan (linear; raiz quadrada no FT2), surround S91/XA4 (efeito novo 1Fxx do ES5506, fase invertida),
  S8x até 0xFF, Px do XM = x*16. Volume 0,89–1,10 do OpenMPT; largura estéreo igual. Teste: /tmp/modcmp/ratio.sh.
  Falta: volume global Vxx/Wxx (o Furnace não tem); XM salvos pelo ModPlug com nome de FT2 (nível diferente).
- FamiTracker/0CC: referência = player do próprio 0CC compilado aqui (tools/ref-0cc). Opção de compatibilidade
  nova `rgFamiTracker` (song.h, salva no .fur), ligada pelo importador. Comparação quadro a quadro do 2A03:
  antes "Time To Go Home" tinha >50% dos quadros diferentes; agora 0. Dos 31 módulos do acervo, 2A03 idêntico
  em ~22, quase idêntico no resto (G00 do driver; Hellpath.dnm; N163 cover; 2 VRC6 com diferenças de altura).
  Regras implementadas: ver a mensagem do commit 0044.
- 25/11: Axy exato (0Axy em oitavos no modo FamiTracker), sequência de pitch relativa no próprio período,
  vibrato antigo na fase 48, tempo 0 ≠ tempo 150 (flag rgFTTempo0). Agora 26 dos 31 módulos com o 2A03 idêntico;
  restam: penguins 3 quadros, Strut 27, gastly 3 (G00 do driver), Captain Houkin 304 (ruído não reescrito em
  algumas notas — investigar prevFreq do canal de ruído), Hellpath.dnm (o 0CC não é referência certa para .dnm:
  precisa do Dn-FamiTracker), laser.ftm (o 0CC não abre).
- 25/11 (tarde): ruído com vibrato/arpejo, 000/1xx/2xx/Qxy/Rxy substituem o 3xx da mesma linha, sweep de hardware,
  notas limitadas a C-0..B-7, slides até o limite do registrador. 30 de 31 módulos com o 2A03 idêntico
  (laser.ftm comparado com OCC_LENIENT=1). Falta só Hellpath.dnm (precisa de referência do Dn-FamiTracker,
  que só compila no Windows/MFC — pedir WAV/NSF ao usuário).
- Exportar áudio (WAV etc.) na web abortava a página: o Furnace usava std::thread, e a build web não tem threads.
  Agora roda numa fiber (ASYNCIFY), ~25 ms por quadro da interface (wavOps.cpp rgExportStep/rgExportYield).
- 25/11 (noite) — chips de expansão (pedido: DJ Maximum, WAV do Furnace x WAV do 0CC):
  * Mixagem do 0CC (CMixer): todos os chips menos o VRC7 multiplicados pelo produto das atenuações dos chips
    ligados (VRC6 0,80 · VRC7 0,64 · MMC5 0,83 · FDS 0,90 · N163 0,70 · S5B 0,50) e o N163 pelo "NamcoVolume"
    (cresce com os canais). O importador põe isso no volume de cada sistema (+ níveis medidos em 20 músicas).
    O WAV do Furnace saía ~7x mais alto e estourava; agora rms 1021 x 958 do 0CC, cada chip 0,93–1,07 do 0CC.
  * Triângulo: Sxx>=80 (contador linear), Exx (E00-E1F duração, EE0-EE3 envelope/laço) no 2A03 e no MMC5.
  * Tabelas de período/frequência do 0CC nota a nota com o detune em todos os chips (pitchTable initFT; N163 em
    unidades de tabela x4; FDS sem a transposição de 2 oitavas; VRC7 F-num no bloco da oitava).
  * Regras comuns em platform/rgFT.h (volume instrumento x canal / 15 nunca 0; 5B soma; dente de serra 64 passos;
    FDS ((i+1)(c+1)-1)/16; arpejo do efeito value2=1; pitch relativo no período; slides até o limite; nota com
    portamento volta volume/duty). Aplicadas no VRC6, MMC5, N163, FDS, VRC7 (opll) e 5B (ay).
  * VRC6: o 0CC não desliga o canal no fim da nota (só zera o volume). VRC7: sustain só no quadro da nota e na
    soltura (===), volume não reescrito com a nota parada, Pxx/vibrato 1 F-num, slide 1/4 F-num, núcleo emu2413
    com os timbres do 0CC (vrc7tone.h). 5B: ruído padrão (Wxx) volta a cada nota, escrito 1x por quadro.
    FDS: Hxx/Ixx/Jxx do 0CC (Jxy>=10 = modulação automática x/(y+1)), nota volta a modulação ao instrumento,
    tabela de modulação = valor do registrador (o importador tirava 3), sequência de pitch com o modo certo,
    núcleo NSFPlay + passa-baixas de 6 kHz (o 0CC filtra o FDS), volume até 32.
  * Tempo virtual exato no modo FamiTracker (400 Hz/224 Hz atrasavam ~1,3%: o importador dividia D por 2).
  * Ferramentas: occwav (áudio do próprio 0CC; OCC_SOLO=chip, OCC_SUB=canal, OCC_REGTEST), rgplayer com
    RGF_SYSSOLO/RGF_SYSCH/RGF_REGLOG/RGF_CHUNK/RGF_CONF, regcmp.py (registradores de todas as expansões).
  * Resultado: registradores idênticos ao 0CC no DJ Maximum (VRC6, VRC7, N163, MMC5; 5B e FDS só diferem com a
    nota parada); semelhança espectral por chip 0,967–0,990 nas 20 músicas com expansão; 2A03 sem regressão.
  * Falta: VRC7 com nível que muda por música (0,86–1,16: o 0CC usa um emu2413 antigo); atraso de modulação do
    FDS (o importador ignora); bias do FDS (Zxx); Hellpath.dnm (precisa do Dn-FamiTracker).

## Dn-FamiTracker como referência no lugar do 0CC (25/11) — PRONTO (o áudio), efeitos novos pendentes
- Pedido do usuário: trocar o 0CC pelo Dn-FamiTracker 0.5.3 (Gumball2415), com os emuladores mais novos dele.
- **APU do próprio Dn dentro do Furnace** (`extern/dnft-apu/`, cópia de Source/APU + Blip_Buffer do Dn, GPL):
  NSFPlay no 2A03, Mesen no FDS (passa-baixas 2 kHz) e no N163 (12 kHz, multiplexado), emu2413 1.5.2 com os timbres
  Nuke no VRC7, Blip_Buffer melhorado, filtros 30 Hz / 12 kHz / 24 dB. Tudo num arquivo só (`rgdn_unity.cpp`,
  namespace rgdn, C++17, sem PCH) + ponte `RGDnAPU` (rgdn.h).
- Como funciona: flag `rgDnAudio` (ligada em todo .ftm/.0cc/.dnm importado). As plataformas NES/VRC6/VRC7/FDS/
  MMC5/N163/5B continuam rodando (osciloscópio, exportações), mas repassam cada escrita de registrador para o APU do
  Dn; o motor gera um quadro do Dn a cada tick (`rgDn->tick()` em playback.cpp) e soma a saída mono no lugar da
  mixagem do patchbay. Mudo de canal = máscara do próprio APU (VRC7 por OPLL_setMask).
- .dnm: bloco JSON (apu1…s5b-offset + use-survey-mix → `rgDnLevels`/`rgDnSurvey`, mixagem "de hardware" do Dn) e
  PARAMS_EMU (timbres próprios do VRC7 → flag `rgDnOPLL` do sistema VRC7) agora são lidos.
- Medido contra o APU do Dn alimentado pelos registradores do player (`tools/ref-dn/dnwav.cpp`, `dncmp.py`):
  VRC6/VRC7/FDS/MMC5/N163/5B forma 0,95–1,000 e nível 0,99–1,01 em 11 músicas; registradores 2A03 sem regressão.
  O nível do 2A03 varia (0,72–1,32) porque a referência não recebe a memória das amostras do DPCM.
- Falta: efeitos novos do Dn (Kxx harmônico, =xx reinício de fase, Nxy volume-alvo) — nenhum módulo do acervo usa;
  Mxy (volume atrasado, 3 vezes no DJ Maximum) ainda sem equivalente; caixa no diálogo de compatibilidade.

## Módulos no Chiptune Studio (26/11) — PRONTO
- O Studio agora abre .fur/.dmf/.ftm/.0cc/.dnm/.eft/.tfm/.tfe/.fc/.smod (acervo e arquivos locais). O rg-furnace.wasm
  ganhou `rgf_vgm()` / `rgf_vgm_data()` / `rgf_vgm_kind()`: grava a música carregada em VGM; com VRC6, N163 ou MMC5
  (que o VGM não tem) grava NSF pelo exportador do fork, e o Studio lê pelo caminho de NSF que já existia.
  Roda num Worker (o rg-furnace.js também se chama RGFUR, o mesmo nome do conversor de .fur da página).
- O Studio mostra os dois (módulo e chiptune com o mesmo nome) — pedido do usuário; só o Chiptune Player esconde o módulo.
- Exportador NSF do fork agora leva o Sunsoft 5B (AY8910 com chipType 2 → $C000/$E000, bit 5 das expansões):
  no Studio o DJ Maximum mostra os canais do 5B.
- Subfaixas: menu "Faixa" do Studio para módulos (`rgf_subsong_name`); o worker troca a subfaixa antes de gravar e o
  player toca a mesma. Nomes do FamiTracker (Latin-1) decodificados certo.
- Conserto no leitor de VGM: o comando 0x95 (início rápido de stream do DAC) usava `var sid` e apagava o SID
  (erro "reading '24'" em VGMs com stream do DAC, ex.: Obvious Hut).
- Testado: as 71 músicas de módulo do acervo convertem (só o Kaminari, Snoozetracker, o Furnace não abre).

## VGM Music Maker (.vge) e BambooTracker (.btm) no Furnace (27/11) — PRONTOS
Pedido: "dois formatos a mais para entrar no tracker: BTM (BambooTracker) e VGE (VGM Music Maker)".
- Mesmo caminho do Dn: o tocador do próprio programa toca; o Furnace mostra os padrões e manda as escritas nos chips.
- VGE: núcleo do VGMMM 1.1 (reconstrução do Drozerix, com permissão do Shiru) em extern/vgmmm (namespace rgvgmmm).
  Importador fileOps/vge.cpp (YM2612 + SN76489, relógios, velocidade par/ímpar, instrumentos, amostras já convertidas);
  opção rgVGMMM; rgVge.cpp remonta o módulo do VGMMM a partir dos padrões do Furnace ao tocar (edições valem; efeitos
  com tabela de ida e volta em rgVgeMap.h, tamanho do padrão = 0D00 na 5ª coluna). DAC pelo Furnace (rgVgeDac),
  mudo pelo pan/volume. Escritas idênticas ao VGM do próprio VGMMM nos 7 .vge do acervo (ida e volta pelo Furnace);
  áudio: nível 0,94–0,98, bandas ±1 dB (agudos −2 a −4 dB: núcleo YM2612 diferente), correlação 0,83–0,96.
- BTM: núcleo do BambooTracker (GPL2) em extern/bambootracker (namespace rgbtcore), com um OPNA de mentira que só
  guarda as escritas e a memória do ADPCM. Importador fileOps/btm.cpp (YM2608 ou YM2608 com FM3 estendido, subfaixas,
  padrões e instrumentos para ver); o .btm original fica em rgBTData (base64) e o BambooTracker toca a partir dele
  (rgBT.cpp; edições nos padrões não mudam o som). Tempos pelo próprio BambooTracker (tocado em silêncio, com cache).
  Mixer do módulo (PC-9801-86 etc.) aplicado: nível por pista 0,98–1,01 do WAV do BambooTracker, FM corr 0,994.
- Studio (FUR_RE), Chiptune Player (rg-player.js, AUDIO, duplicados), índices (Actions e tracker) aceitam .vge/.btm.
- CONVERSÃO NATIVA (pedido: "o Furnace aplicar suas configurações", com opção de voltar ao tocador original):
  .vge e .btm abrem como música do Furnace (padrões/instrumentos/efeitos traduzidos); o original continua em
  rgVgeData/rgBTData. Caixa "Tocar com o programa original" em Informações da música e em Compatibilidade
  (DivEngine::rgSetOriginalPlayer liga rgVGMMM/rgBT e reinicia o chip). rgplayer: RGF_ORIG=1 toca o original.
  VGE (fileOps/vge.cpp): PSG do VGMMM = teto(envelope*volume) → instrumento por (instrumento, volume) com ADSR
  fino (bit 16 em open: frações do topo/sustain/fundo em val[9..11], macroInt.cpp) + volume fino no SN76489
  (flag de sistema rgFineVol, sms.cpp, DivEngine::rgChanVolume); ruído taxa 3 = período do tom 3 (20 1x);
  estéreo do PSG (Game Gear, chipType 3, 19xx → 08xy); systemVol 1,77 / 0,27. Registradores iguais ao tocador
  original (PSG tique a tique); espectro vs WAV do VGMMM: mediana 0,8–1,3 dB (o tocador original dá 0,7–1,1).
  BTM (fileOps/btm.cpp + Player::instrumentDetails em rgbt_unity.cpp: sequências tocadas pelo iterador do BT,
  laço e soltura detectados): flag rgBTNative (tempo do TickCounter do BT em float = rgBTRowLen, vibrato 04xy
  em triângulo 4x período, E1/E2 = 0Q/0R (y semitons em x tiques, não anda no 1º tique)); operadores S1 S2 S3 S4
  → op[] {0,2,1,3}; SSG +12 (tabela do BT uma oitava acima) e E5 7D (tabela de 8 MHz); ruído na macro duty =
  31-período; volMacroLinger desligado; ADPCM centerRate = deltaN da raiz na nota raiz (+60). Espectro vs WAV do
  BT: mediana 0,88 dB / p90 3,6 (original 0,62 / 2,5); por pista 0,1–0,5 dB (FM3 op2/op4 p90 ~8 dB no solo).
  Ainda não convertidos (avisa no log): envelope de hardware/ondas não quadradas do SSG, sequências de
  operador, arpejo/altura por operador, bateria de ADPCM, eco (^n) usa a 1ª ocorrência do padrão.
- Referências: tools/ref-vgmmm, tools/ref-bt.

## Skins (2026-11-28)
- src/gui/rgSkins.cpp: skins = cores (sobre a base do Furnace ou o verde do blog) + fontes + cantos/bordas;
  menu configurações → skin; a página chama rg_web_skin(id) e o Furnace avisa a página (Module.rgOnSkin).
  Skins: registro (verde, padrão no Tracker), studio (azul-roxo), furnace, famitracker (janela do Windows +
  editor preto/verde/amarelo, fonte DejaVu Sans Mono Bold em res/web/fonts), openmpt (editor branco, colunas
  coloridas, Proggy Clean).
- chiptune-player/rg-skins.js: lista e escolha guardada em localStorage "rgSkin" (só o nome), vale no Studio
  (CSS por html[data-skin]) e no Tracker (barra de cima + Furnace).

## OpenMPT, próximos passos
- Ferramentas de sample: PRONTAS e publicadas (ver a seção de 24/11; o "erro" da afinação automática no navegador
  não existia — 263 Hz → 8233 bate com o nativo).
- OPL4 (YMF278B): precisa da ROM yrw801 da Yamaha (direitos autorais) → o player avisa e pula (pedido do usuário).
- Soundfont gmgsx-plus.sf2: origem duvidosa; sugerido trocar por GeneralUser GS / FluidR3 (aguardando o usuário).
- Mais chips no modo fiel (ondas de PCE/SCC/Game Boy, pulsos, ruído) gerando samples.

## Próximos passos
1. Exportadores ainda não feitos: GSF/2SF (mais difíceis). SAP já existe (SAP-R).
2. SPC: as músicas que ainda não cabem são as de samples grandes (o limite é a RAM do próprio console).
   → Plano: SNSF (pedido pelo usuário, "SNSF no tracker e player"): ROM de SNES com driver 65816 que manda samples
   pela porta do APU (protocolo IPL) e toca o registro direto da ROM; e tocador de SNSF (snsf9x/snes9x) no
   Chiptune Player. Formato: PSF versão 0x23; programa = [u32 deslocamento][u32 tamanho][ROM]; reservado = blocos
   [u32 tipo][u32 tamanho] (tipo 0 = SRAM [u32 deslocamento][dados]). Fonte do snsf9x: github.com/loveemu/snsf9x.
3. Publicar o fork no GitHub (LucNiemann/furnace) — GPL: o código do Tracker precisa estar disponível.

Fontes dos importadores do Studio: `tools/vgm-timbres.js`, `vgm-fur.js`, `fmt-import.js`, `sid-rip.js`, `estudio.src.html`, `build.py`;
rg-rip.js: `tools/rip-src/` (gme + aopsf + vio2sf + VBA/playgsf com ganchos).

## Chiptune → Áudio (conversor, 2026-11-28)
- `chiptune-player/audio.html`: converte chiptunes e módulos em MP3 (CBR 64–320 / VBR V0–V8), WAV (16/24/32 float), OGG Vorbis (q2–q10), FLAC (0/5/8, 16/24 bits), Opus (WebCodecs + Ogg próprio) e AIFF. Frequência 22–96 kHz, estéreo/mono, voltas do loop, fade, limite, normalizar (−1 dB), todas as subfaixas, vários arquivos de uma vez, .zip.
- O som vem do motor do Chiptune Player (`rg-player.js`, comando `render`: toca a faixa sem som, o mais rápido possível, com a mesma duração/loop/fade do player). Não passa pelo Tracker.
- Codificadores em `chiptune-player/enc/` (wasm-media-encoders e libflac.js, MIT).
- Botão "🔊 Chiptune → Áudio" na barra do Tracker; "⬇ Áudio" no Studio (já com a música escolhida, inclusive arquivo local).
- Testado: NSF, FUR, VGZ em todos os formatos (ffprobe confere taxa, bits, duração e pico −1 dB).

## Exportar GSF e 2SF (2026-11-28)
- **GSF (Game Boy Advance)** — `src/engine/export/gsf.cpp` + `gsfdrv.s` (ARM). Chips: GBA DMA, GBA MinMod e Game Boy. A música é mixada enquanto toca (acquire de cada chip + blip_buf) em áudio de 8 bits com sinal, como o mixer de software dos jogos de GBA, e tocada pelos canais de som direto (DMA 1 → FIFO A esquerda, DMA 2 → FIFO B direita; uma trilha só se for mono). Timer 0 = taxa (32768 Hz; menor se a música não couber em 32 MB), timer 1 em cascata conta as amostras; no fim o driver esvazia as FIFOs e volta os DMA para o ponto de loop (erro ≤ 2 amostras, o DMA lê de 4 em 4 bytes). Testado no motor GSF do Chiptune Player: correlação 0,99 com a trilha gravada.
- **2SF (Nintendo DS)** — `nds2sf.cpp` + `ndsdrv.s` (ARM7). Imagem de cartucho: ARM9 (laço parado + samples + registro em 02000000h) e ARM7 (driver em 03800000h) que repete as escritas do chip NDS a cada tique (timer 0, 33,5 MHz/64, fração acumulada). Frequência/loop/tamanho vão como escritas de 16/32 bits (o vio2sf ignora escritas de 8 bits nesses registradores). Volume geral pela metade: o mixer do DS (e o vio2sf) é 2× mais alto que o núcleo do Furnace e satura. Testado no vio2sf nativo (2sftowav) e no Chiptune Player.
- Driver ARM: `scripts/rg-mkdrv-arm.sh fonte.s endereço nome saída.inc "comentário"` (llvm-mc + ld.lld).
- Depuração: `RG_CHANGE_SYS=índice:fileID` (só nativo) troca um chip depois de abrir (ex.: `0:214` = Nintendo DS).

## BambooTracker: o que faltava (2026-11-28)
- **Bateria de ADPCM**: mapa de notas do instrumento (tecla → amostra e nota que dá deltaN = raiz × 2^(altura/12)); amostra com outra calibração ganha cópia; panorama de cada tecla vira 08xx junto da nota. Conferido: o chip recebe os mesmos deltaN do player original (±1).
- **Sequências de operador do FM**: AL, FB e AR/DR/SR/RR/SL/TL/KS/ML/DT/SSGEG por operador viram macros.
- **SSG**: envelope de hardware na sequência de envelope (forma ex2, período fixo ex5 ou proporcional ao tom ex3/alg) e as formas de onda triângulo/serra/serra invertida (com e sem máscara quadrada) pelo envelope automático. Nenhuma música de exemplo usa; feito pelas fórmulas do BambooTracker, sem comparação com o original.
- Falta: arpejo/altura por operador.

## Aviso de privacidade (2026-11-28)
- `chiptune-player/privacidade.html` (PT/EN): o que o contador guarda, 400 dias, Cloudflare, terceiros, direitos da LGPD. Só avisa: não há opção de deixar de ser contado (pedido do usuário: o contador existe para ver a movimentação do blog).
- Página do Blogger: `tools/blog/pagina-privacidade.html` (moldura com altura automática). Mobile: link "🔒 Aviso de privacidade" no fim da aba Blog.

## Piano roll (2026-11-29) — etapa 1
- `src/gui/rgPianoRoll.cpp` (peça separada): janela "Piano Roll" (botão no lado direito da barra do menu, menu do botão direito do padrão, ou janela → música → piano roll). O botão saiu da barra de ferramentas do alto (lá é só para ferramentas). Mostra e edita o padrão do canal do cursor, na ordem atual; só mexe nas colunas de nota, instrumento e volume, com o desfazer normal (GUI_UNDO_PATTERN_EDIT).
- Monofônico como o chip: nota nova corta a que tocava; clicar no começo de uma nota troca a altura; fim da nota = OFF (ou a próxima nota). Aviso de que as notas não se empilham (some com "entendi", guardado na configuração). Não citar outros programas nos textos.
- Lápis (clique cria, arrastar move, borda direita estica), borracha, botão direito apaga, grade 1/2/4/8/16 linhas, faixa de volume (arrastar; botão direito = padrão), teclado toca a nota, linha da posição tocando, zoom Ctrl+roda.
- Ponto de volta: tag `antes-piano-roll` no fork e no repositório.
- Próximas etapas (com imagem antes): seleção/copiar/transpor, notas fantasma, quantizar, slide (03xx) e arpejo (00xy), acordes em vários canais, escala, versão de toque (celular); depois playlist, step sequencer e automação.

- 2026-11-29: skins renomeadas: "Registro Gamer (verde)" → "Chiptune Player" (onde a cor começou) e "Chiptune Studio (azul-roxo)" → "Chiptune Studio".

## Piano roll — etapa 2 (2026-11-30)
- Ferramenta "selecionar": caixa (Shift soma), arrastar a seleção move (Ctrl copia); com o lápis, arrastar uma nota que faz parte de uma seleção maior também move o grupo.
- Barra: -12/-1/+1/+12 (transpor a seleção ou tudo), quantizar (começo no passo da grade), duplicar (logo depois), apagar; fantasma = notas de outro canal por trás.
- Teclado com a janela em foco: Delete/Backspace apaga, setas transpõem (Shift: oitava), Ctrl+A tudo, Ctrl+D duplica, Esc limpa.
- Efeitos do padrão nas notas: etiqueta com o código (cor do tipo de efeito; passar o mouse mostra nome e valor), 03xx desenha o deslize da nota anterior, 04xy desenha a ondinha até o próximo 04 (atravessa as notas, como no Tracker).
- Botões "duplicar"/"apagar" com textos próprios (duplicate##pr / delete##pr) para não pegar traduções de outras partes do Tracker.

## Chiptune Studio — funções de teclado (2026-11-30)
- Botão "🎛 Funções" na barra do teclado (estudio.src.html, bloco "funções de teclado"). Tudo fica só na memória da página.
- Split (ponto escolhido na lista ou "escolher tocando"; timbre e oitava da mão esquerda), camada/layer (segundo timbre e oitava), transpor (−24…+24), sustain, acordes com um dedo (maior, menor, 7, m7, maj7, sus4, quinta, diminuto; opção só na mão esquerda), harmonia (terça, quinta, oitava…), arpejador (subindo, descendo, sobe e desce, na ordem, aleatório; 1/4 a 1/32 com tercinas; BPM, oitavas, duração da nota; com split só a mão direita).
- Troca de timbre programada: lista de tempo → timbre (principal, esquerda ou camada); com a música tocando, troca sozinho ao passar do tempo (posição do player).
- Sintetizador (tools/synth-worklet.js): até 3 timbres ao mesmo tempo (0 escolhido, 1 esquerda, 2 camada); mensagens 'patch'/'on'/'off' ganharam o campo s (timbre).
- Testado com as mensagens enviadas ao sintetizador: acorde na esquerda no timbre 1, harmonia + camada na direita, arpejador na ordem.

## Piano roll — efeitos desenhados e janela da nota (2026-11-30)
- Altura de verdade: o piano roll simula tick a tick os efeitos de altura do padrão (00xy/E0xx arpejo, 01xx/02xx slides, 03xx portamento, 04xy vibrato, E1xy/E2xy slide de nota, E5xx afinação, ECxx corte, EDxx atraso; velocidade 09/0F). Nota com efeito: a nota escrita fica apagada e por cima vai a faixa na altura real com uma linha no meio (como no piano roll do Studio). Substitui o desenho antigo (curva do 03 e ondinha do 04); as etiquetas com o código continuam.
- Duplo clique numa nota (ou botão "efeitos..."): nota, instrumento, volume e efeitos (arpejo com acordes prontos, vibrato, deslizar para cima/baixo, escorregar da nota anterior, subir/descer até uma nota, afinação fina, volume subindo/descendo, cortar, atrasar) com controles deslizantes; efeitos que continuam ganham o "desliga" onde a nota acaba. Parte "todos os efeitos da linha (à mão)" edita qualquer coluna em hexa e cria colunas. Com várias notas selecionadas, vale para todas. Um desfazer só ao fechar.
- Grade visível: com passo > 1, faixas alternadas a cada passo e linhas do passo mais fortes; com o lápis num lugar vazio aparece o contorno da nota nova (no passo, com o tamanho que vai ter). Escolher a grade também define o tamanho da nota nova (um passo).

## Chiptune Studio — troca programada com mais opções e loop (2026-11-30)
- Cada marcação pode mudar timbre (principal/esquerda/camada, ou manter), volume, oitava do teclado, transpor, sustain e arpejador; "(mantém)" não mexe.
- O estado num ponto da música = como estava antes da primeira marcação + todas as marcações até ali; voltar a música (ou tocar de novo) deixa tudo como estava naquele trecho.
- Loop: o player continua tocando a música duas vezes (pedido do usuário: manter). O tempo depois do fim é levado para dentro do trecho que repete (mesma conta do piano roll), então as marcações do trecho do loop valem de novo em cada volta; o painel mostra de onde para onde a música volta e marca com 🔁 as que repetem. "agora" já dá o tempo de dentro da música. Marquinhas amarelas na barra de progresso (mais fracas nas voltas).
- Trocar de música limpa as marcações (eram da anterior).
- Marcações editáveis: ✎ carrega a marcação no formulário (fica destacada), "✓ salvar" troca no lugar, "cancelar" volta ao modo de marcar.
- "Silenciar canais do timbre" virou um modo que fica ligado (botão aceso: fundo roxo com brilho pulsando enquanto ligado): quando o timbre troca — na mão, pela troca programada ou ao ligar mão esquerda/camada — devolve o som dos canais que ele calou e cala os do timbre novo (principal + esquerda + camada em uso). Clicar de novo desliga e devolve só esses canais; "Todos" também desliga. Mutes feitos à mão nos outros canais ficam como estão.
- Funções salvas por música (pedido do usuário: cache do navegador + arquivo no PC): chave `rgStudioFuncoes` no localStorage, uma entrada por música (caminho; arquivo local pelo nome; faixa de NSF/GBS junto) com as funções do teclado, a troca programada, timbre de partida, volume, oitava e o silenciar canais do timbre. Salva sozinho a cada mudança no painel; ao escolher a música, volta tudo. Painel "Salvar": "Salvar no PC" (biblioteca inteira em chiptune-studio-funcoes.json), "Abrir arquivo" (junta com o cache) e "Esquecer esta música". Só opções, nenhuma música vai para o navegador. Aviso de privacidade atualizado.
- Troca na hora certa: o player renderiza ~1 s adiantado e o 'position' vem a cada ~240 ms. Agora (1) o Studio manda as máscaras de canal dos próximos 4 s para o player com o tempo marcado (mensagem nova `voicemasks {list:[{at,mask}]}` em rg-player.js; entra quando a renderização chega no ponto, erro de até meio bloco ≈ 46 ms; motores em tempo real usam timer) e (2) a troca de timbre do teclado sai por timer no milissegundo previsto. Teste: trocas marcadas em 0:04 e 0:07 aconteceram em 4001 e 7005 ms. Mutar à mão no botão de canal continua com o atraso do buffer (~1 s).

## Ícone do Chiptune Studio (2026-11-30)
- Ícone novo: azulejo roxo (cores do Studio) com uma onda quadrada verde-água saindo da tecla apertada de um teclado de 3 teclas. Arquivos em chiptune-player/icones/ (studio.svg, studio-512/192/180/32.png, studio.ico).
- Usado no link curto lucniemann.github.io/chiptune-studio/ (repo LucNiemann/chiptune-studio, cópia em tools/chiptune-studio-link/: favicon, apple-touch-icon, manifest, og:image), no estudio.html e no tracker.html, no gadget Studio (no lugar do 🎹) e, em versão de linha, no botão Studio da barra do gadget Mobile.

## Skins FamiTracker e OpenMPT refeitas (2026-12-01)
Pedido: o visual inteiro igual ao programa (janelas, botões, cantos, fontes), não só as cores. Backup: tag `antes-skins-classicas` no fork.
- ImGui (extern/imgui_patched): `GImRgLook` (0 normal, 1 Windows clássico, 2 Windows 10). RenderFrame desenha bordas do Windows: no clássico, 2 linhas 3D (botão alto, campo afundado, botão apertado); no 10, borda fina (azul no mouse). Abas do Windows (a escolhida mais alta, emendada), legenda de janela solta em degradê azul-marinho, barra de rolagem com setas nas pontas e polegar 3D, item destacado/menus com fundo azul-marinho e letra branca (clássico), cabeçalhos que abrem/fecham viram barra de botão. Cantos sempre retos.
- FamiTracker (Windows clássico, face D4D0C8): fontes Tahoma -> DejaVu Sans Condensed (RGUIClassic) e Verdana -> DejaVu Sans monoespaçada (RGPatternFT, como o FT desenha letra por letra). Padrão com as cores do ColorScheme.h (COLORREF convertido para RGB), casas vazias como tracinhos (30% da cor do texto), linha do cursor em degradê azul (vermelho no modo de edição, cinza fora de foco), linha tocando roxa, cursor cinza em degradê com borda 3D, seleção lilás com contorno, 1 px cinza-escuro entre canais, efeito em vermelho-claro e valor na cor do texto. Cabeçalho do canal: degradê face->branco->cinza (avermelhado editando), moldura 3D, nome com sombra (vermelho se mudo) e medidor de 15 quadradinhos verde->amarelo. Lista de frames preta com texto verde e barra azul no frame atual.
- OpenMPT (Windows 10, face F0F0F0): Segoe UI -> Selawik (RGUIWin10, substituta aberta da Microsoft) e a própria fonte de bitmap do padrão do OpenMPT (view_pat.bmp, BSD) convertida em TTF (RGPatternMPT). Padrão branco com destaque E0E8E0, linha do cursor cinza C0C0C0, linha tocando amarela, seleção e cursor pretos com letra branca, separador de 4 px (realce/face/sombra), números das linhas como botõezinhos, cabeçalho-botão com o nome centralizado e LEDs verde/amarelo/vermelho.
- Fontes novas em res/web/fonts (licenças: DejaVu, Selawik OFL, OpenMPT BSD; nomes trocados nas cópias modificadas).
- Ao escolher essas skins, a fileira de botões extras e as dicas de canal embaixo do cabeçalho somem (voltam pelo menu "++" do padrão).
- Ajuste pelos prints que o usuário mandou (os dois rodando no Windows 7): as duas skins passaram a usar as janelas do Windows 7 (botões em degradê com cantinho arredondado e azul no mouse, campos brancos de borda cinza-azulada, abas brancas/cinza, barra de rolagem com polegar em degradê e risquinhos, menus com destaque azul-claro e letra preta, seleção de lista azul #3399FF com letra branca). OpenMPT também com a fonte de diálogo (Tahoma -> RGUIClassic).
- FamiTracker: cabeçalho F0F0F0->branco->cinza claro com a seta ◄/► (clicável: tira/põe coluna de efeito) e os nomes fx2, fx3... em cima das colunas, medidor de quadradinhos pequenos; separador entre canais cinza 70; corte de nota como barra grossa; lista de frames com número amarelo, padrões verdes e frame atual em barra cinza; lista de instrumentos preta com nomes verdes.
- OpenMPT: LEDs só acesos, da esquerda para a direita (verde, amarelo, vermelho); números das linhas simples, à esquerda (cinza no padrão vizinho); lista de ordens em preto/cinza.
- 2ª comparação lado a lado (print anotado pelo usuário: menu, abas, barra de ícones, fonte das ordens, medidor, fonte): menus com inicial maiúscula (Arquivo, Editar...), botões só de ícone sem moldura (azul-claro com o mouse, como barra de ferramentas do Windows 7), linha cinza embaixo das abas e abas mais altas, lista de ordens do OpenMPT na fonte normal com grade, LEDs do OpenMPT maiores (blocos de 4x8), notas do OpenMPT em preto, coluna dos números das linhas cinza-clara.

## Exportar de volta para os formatos de PC (2026-12-01)
Problema: XM, S3M e IT entram no Furnace como ES5506 (MOD entra como Amiga, MIDI como Dummy), e a exportação para módulo só aceitava Amiga e PCM genérico; MIDI não tinha exportação; MOD/S3M longos não cabiam no modo fiel.
- Exportação para MOD/S3M/XM/IT/MPTM aceita ES5506 (modo fiel lê o canal: sample, freq = FC·clock/(16·2048·canais), volume·pan; modo editável usa os padrões).
- Modo padrão: editável para música com ES5506 ou sem macros (veio de módulo), fiel para o resto; se o fiel não couber no formato, sai editável sozinho.
- IT/MPTM editável: C-5 do módulo = C-5 do Furnace (C5 Speed = taxa do C-5), igual à importação. Teste de ida e volta (importar -> exportar -> importar): mesmas notas em XM->XM, XM->IT, XM->MPTM, IT->IT, S3M->S3M e MOD->MOD; espectro do som 0,90 parecido.
- Nova exportação MIDI (export/midiexp.cpp, DIV_ROM_MIDI, qualquer música): toca uma vez e grava os comandos (nota, legato, instrumento, volume, pan) por tique; uma trilha por canal; tique MIDI = tique do Furnace, semínima = linhas por batida × velocidade. Instrumento com nome de programa/bateria GM (como a importação de MIDI nomeia) volta para o programa/tecla; outros viram Lead 1 (square). Marcadores loopStart/loopEnd. Ida e volta de um .mid: 1967 -> 1971 notas, mesmos programas.
- MIDI com efeitos (pedido: "se não forem iguais, deixe semelhante"): vibrato, afinação fina (comando PITCH), slides e portamento (NOTE_PORTA simulado em 1/128 de semitom; sem linear pitch, aproximado), arpejo do efeito (LEGATO) e do macro de arpejo viram pitch bend com faixa ±24 (RPN 0 no começo de cada canal MIDI); passa da faixa num slide -> nota nova. Macro de volume (com loop e soltar) e mudanças de volume durante a nota -> expressão CC 11; ao soltar, a nota só acaba quando o macro de soltar termina. Pan -> CC 10. Timbre (duty/onda/FM) não tem equivalente. Teste: Genesis 6344 notas = 6344 nos padrões, 12.613 bends, 13.545 expressões; NES 22.145 bends.

## Troca de chip sem chiado: .it -> SNES (2026-12-01)
Problema: IT do SNESMod trocado para SNES em "gerenciar chips" ficava quase mudo, só ruído.
Causa: o IT entra como ES5506; ao trocar de chip os instrumentos continuavam tipo ES5506 com o macro ex1 (filtro, 65535), que no SNES é o macro especial (ruído/modulação/inversão ligados).
- `DivEngine::rgAdaptToChip` (chamado por changeSystem): instrumentos usados só pelo chip trocado e do tipo do chip antigo viram o tipo do chip novo (mantém mapa de samples, volume, arpejo, afinação) e perdem os macros sem sentido no chip novo (duty, onda, ex1-ex10, FM, pan, reinício de fase).
- Volumes não são reescalados (testado: 0-64 -> 0-127 deixava o SNES 4x mais alto e estourando).
- Teste (CLI, IT do SNESMod): parecido com o original 0,52 -> 0,93; volume igual (RMS 3625 x 3512), sem estouro.
- 2ª rodada (rumo aos 100%): pan do ES5506 de módulo (lei linear: centro = metade de cada lado) convertido de 80xx para 81xx+82xx com os níveis do chip antigo; volumes da coluna e do macro reescalados 64 -> 127 (nota sem volume já era o máximo); SNES vindo de ES5506 com volume geral pela metade (volScaleL/R=64, fica nas vozes, vale no SPC); loops de sample fora dos blocos de 16 do BRR (ex.: ciclo de serra de 21 amostras) desenrolados até múltiplo de 16 (altura exata) ou reamostrados com taxa corrigida; pingue-pongue/reverso viram loop normal. Teste: 0,93 -> 0,95, mesmo volume, largura do estéreo 0,12 -> 0,24 (orig 0,30). O que sobra é do próprio SNES (32 kHz corta agudos acima de ~12 kHz, BRR com perdas).

## Ritmo dos ripados: taxa de quadros detectada (2026-12-01)
Problema: Warp Room (Crash 3, PSF) importado com ritmo errado. Causa: todo ripado (PSF, SPC, GSF...) e todo VGM sem taxa no
cabeçalho virava música a 60 Hz; o sequenciador do Crash roda a 50 Hz (notas a 100/120/200/220 ms = 5/6/10/11 quadros) e a
60 Hz cada nota tremia até 8 ms (o balanço/swing virava bagunça).
- `vgm-fur.js` (build): `detectHz` procura a taxa em que os ataques das notas caem em quadros inteiros (força do encaixe pela
  média circular da fase; busca grossa 40–260 Hz com o começo, fina com tudo; a mais baixa que encaixa; arredonda a 0,01 se não
  piorar). Só troca se 60 (ou 50 do cabeçalho) não encaixa (< 0,9) e a nova encaixa ≥ 0,85 e 0,1 melhor; a fase de sub-quadro
  é descontada de todos os eventos.
- Linha fracionária (velocidades alternadas/groove, `mkGroove`): só entra se deixar quase todas as notas no começo da linha
  (< 30% das que precisavam de atraso e < 5% do total); no Warp Room não compensa (o tempo do jogo oscila meio quadro), fica 10.
- Teste: Warp Room 50 Hz, atraso constante na música inteira (antes oscilava), encaixe do som 0,43 -> 0,60. Crash 2/3 todos a 50 Hz.
- Regressão (60 VGMs do acervo, antes x depois): 55 idênticos byte a byte; 5 mudaram só pela taxa real achada (Doom 140 Hz,
  Wonder Boy III 59,99, Opening 125 Hz, Crystal's Theme 46,39, Seashore SFX 59,05).
- Testes de regressão: tools/testes/ (LEIAME.md) — a ideia de ida e volta do usuário.
- 2026-12-01: build web interrompido por tempo publicou .wasm incompleto com .js velho ("O Tracker parou com um erro").
  Voltado o motor anterior e depois publicado o build completo testado no navegador. Daqui em diante copiar o motor só com
  `sh tools/furnace-fork/publicar-web.sh` (confere se js e wasm são do mesmo build e se o wasm está inteiro).
- Envelope ADSR do PlayStation (mesmo dia, depois do usuário dizer que o Warp Room ainda soava igual): o chip PlayStation do
  Furnace usava um ADSR fixo (soltura de ~12 ms) e o conversor ignorava o ADSR do jogo (soltura de 90–370 ms no Warp Room):
  notas cortadas secas, frases picotadas. Agora `psx.cpp` usa os macros EX1/EX2 do instrumento como ADSR1/ADSR2 (sem macro =
  o padrão de antes, músicas antigas iguais); o import (`vgm-timbres.js`) guarda o ADSR da voz no KEY ON como parte do timbre e
  `vgm-fur.js` grava os dois macros (16 bits). Volume das vozes 1,4 -> 0,8 (o ADSR padrão caía à metade no decaimento).
  Warp Room contra o aopsf: ritmo (envelope) 0,16 (60 Hz) -> 0,50 (50 Hz) -> 0,51; espectro 0,61 -> 0,81; volume 1,06.
  60 VGMs da regressão: idênticos.
- O usuário ouviu: "o original é extremamente diferente". Causa real (achada comparando voz por voz com o aopsf, que ganhou
  máscara de vozes só para teste em /tmp/ripm): samples sem altura reconhecida ("bateria") eram sempre tocados na taxa natural,
  mas o jogo toca o bumbo/baixo e outros em outras alturas (uma oitava abaixo, etc.) — saíam uma oitava ou mais acima.
  Agora o import guarda o desvio em semitons (`ev.dn`) e o conversor escreve a nota certa (C-4 = altura natural).
  Warp Room: espectro 0,81 -> 0,95, graves iguais ao original; voz 1 0,47 -> 0,93. Regressão: 9 de 60 VGMs mudaram
  (os que tocam samples de bateria fora da altura natural); comparados com o libvgm: iguais ou melhores (ex.: Super Monaco GP 0,585 -> 0,611).

## Exportar: aba única "Chip" (2026-12-01)
Pedido: VGM, S98 e ROM eram redundantes (são todos formatos de chip/plataforma). Agora uma aba "Chip" (e "exportar chip..."
nos outros modos de menu) com uma lista "formato" que só mostra o que aceita os chips da música: VGM se algum chip existe no
VGM, S98 idem, e as exportações de ROM/formato viáveis (PSF, NSF, SPC, MOD/S3M/XM/IT/MPTM, MIDI...). Abre no primeiro da lista
(o do próprio chip). `drawExportChip` em exportOptions.cpp reaproveita drawExportVGM/S98/ROM (ROM ganhou `showTarget`);
textos em pt_BR.po. Mega Drive: VGM, S98, MIDI.

## PSF com som mais nítido (2026-12-01)
Usuário notou no Winamp: o PSF original (precisa do .psflib) soa mais limpo que o convertido (toca sozinho). Resposta: o
original é o programa de som do próprio jogo + os samples na biblioteca; o exportado pelo Tracker traz um tocador próprio e
os samples dentro do arquivo, por isso dispensa o psflib. A perda de nitidez vinha da importação: samples acima de 32 kHz
(o SPU é 44,1 kHz) caíam para 22 kHz pegando uma amostra a cada duas, sem filtro. Agora o teto é 48 kHz e a redução faz média.
Warp Room: 10–16 kHz 0,055% -> 0,366% (original 0,464%); 5–10 kHz 1,26% -> 2,05% (2,54%); espectro 0,952 -> 0,957.
Regressão: 4 de 60 VGMs mudaram, iguais ou melhores contra o libvgm (Extend Sound 0,152 -> 0,306).

## Loop das músicas ripadas (2026-12-01)
Usuário: PSF convertido "cortado" no fim; o original tem loop e apaga (fade). PSF/NSF/SPC/GSF não marcam o loop (só
length + fade nas tags); a importação gravava a duração inteira e terminava com FFxx (para seco).
- `vgm-fur.js` `detectLoop`: 1ª passada rápida (conjuntos de ataques por quadro iguais em f e f+P, ±1 quadro) escolhe 12
  candidatos; 2ª passada evento por evento de trás para frente acha o começo T0 mais cedo com ≤2% de diferença. Chave do
  evento = instrumento + nota, SEM o canal (o driver do jogo escolhe a voz livre: a mesma nota cai noutra voz na volta).
  Exige ≥ metade do ciclo confirmada e ≥30 notas; escolhe o fim de ciclo mais cedo.
- Só para ripados sem loop (formato ≠ VGM/S98); o começo do loop vai para um começo de linha (trecho periódico) e a última
  linha ganha 0Fxx com os quadros que faltam (0F com a velocidade normal na linha do loop) para o ciclo ter o tamanho exato.
- Warp Room: loop 0–78,14 s; com 1 volta dá 156,3 s = a duração da tag do original (2:36.3); o PSF exportado sai com
  length = 2 voltas e fade=10 como o original. Crash 3 título 6,64–42,68 s; SPC e NSF também (< 1 s de cálculo).

## SPC/SNSF: samples acima de 64 KB (2026-12-01)
Pergunta do usuário: o Tracker avisa quando passa de 64 KB? Conferido: a música grande demais já era recusada no SPC (com a
dica do SNSF), mas samples que não cabem eram deixados de fora pelo Furnace ao carregar (só um logW) e o SPC e o SNSF saíam
com esses timbres mudos, sem aviso. Agora os dois param e listam os samples que faltam, quanto precisam e quanto há livre
(o limite dos samples é o mesmo nos dois: o SNES só toca o que está na RAM de som). Teste: XM de 315 KB de samples -> recusado
nos dois; IT com samples de 39 KB e música longa -> SPC recusa e sugere SNSF, SNSF exporta (88 KB).
CLI: falha de exportação agora mostra o motivo do registro da exportação (antes mostrava um erro velho do motor).

## SPC: eco, envelope e efeitos mais finos (2026-12-01, Torchkas - Introducing)
Usuário: "importando bem estranho os efeitos". Comparado voz por voz com o game-music-emu (mudo por voz, só teste):
- o jogo usa eco (atraso 7 = 112 ms, retorno, filtro FIR, volume do eco, quase todas as vozes no eco) e envelopes ADSR
  diferentes por instrumento; a importação ignorava os dois.
- `vgm-timbres.js`: no KEY ON guarda ADSR1/ADSR2/GAIN e o bit EON da voz como parte do timbre; guarda a configuração do eco
  (`res.snesEcho`). `vgm-fur.js`: instrumento SNES com bloco SN (ADSR/ganho) e macro EX1=2 (eco) quando a voz ecoa;
  flags do chip SNES echo/echoVol/echoDelay/echoFeedback/echoFilter0-7.
- vibrato, slides e fades feitos tique a tique: numa linha só cabe uma mudança; a escolha do tamanho da linha agora também
  conta quantas mudanças de altura/volume se perderiam (só canais de sample; até 20% a mais do que com 1 quadro por linha).
  Torchkas: linha 6 -> 2 quadros.
- Resultado: mistura 0,773 -> 0,819 (voz 1 0,76 -> 0,87, voz 7 0,50 -> 0,80); SPC exportado tocado no gme 0,756.
- Regressão 60 VGMs: só 2 mudaram, iguais ou melhores (Game Over 0,304 -> 0,328). Tentativa de estender aos canais de FM/PSG
  melhorou 14 mas piorou 2 (Spidey Loses no SN76489 0,925 -> 0,782; Crystal's Theme no YM2151) — ficou só para sample.

## SPC importado volta a ser SPC (2026-12-01, Torchkas - Introducing)
Usuário: o original é SPC, o exportado só saía como SNSF ("a música não cabe"). Faltavam 1,3 KB (32.436 de 31.143 livres).
- O SNES do Furnace reservava 1152 bytes para wavetables mesmo sem nenhum instrumento de wavetable: agora só reserva se
  algum instrumento usa wavetable (`snes.cpp` renderSamples).
- Compressão do registro do SPC com mais tentativas (`SPC_PACK_TRIES` 32 -> 128): ~2% menor.
- Taxa: o relógio do SNES só dá 8000/n Hz; importado a 60,00 Hz, o SPC exportado tocava a 60,15 e se adiantava 0,25%.
  SPC importado agora usa 8000/round(8000/hz) (60,15 Hz). Atraso original x SPC exportado constante (~30 ms) na música toda.
- Resultado: Introducing inteiro (2:18) exporta em SPC (66.048 bytes, igual ao original); espectro 0,83 contra o original,
  estável do começo ao fim. A música não se repete exatamente (o tempo do driver oscila), então não há loop para economizar.

## Ícones e nome (2026-12-01)
- Gadget Chiptune -> "Chiptune Player", subtítulo só "REGISTRO GAMER" (normal e expandido); ícone novo verde: chip com
  botão de play e onda quadrada (icones/player.svg); também no botão Chiptune da barra do mobile.
- Ícone do Tracker (icones/tracker.svg + png): janela de tracker roxa com osciloscópio de onda quadrada no cabeçalho, três
  canais de notas e a linha tocando em ciano (família do ícone do Studio). Usado no logo e na tela de carregamento do
  Tracker, na aba do navegador do Tracker e no botão "Acessar Tracker" do Studio.
- Studio: o logo do cabeçalho (era o emoji 🎹) agora é o ícone do Studio (chip DIP + onda + teclas).
- Desafinação (usuário: "parece vibrato o tempo todo, desafinando"): comparando a altura (registrador de pitch) de cada voz
  do SPC original e do exportado, tique a tique: as vozes saíam ±5 cents. Causas: `splitPitch` zerava afinação fina abaixo
  de 8/128 de semitom (vozes em uníssono a 10 cents uma da outra batiam); samples de bateria tocados até 25 cents fora da
  altura natural viravam altura natural; e o E5 de uma nota melódica continuava valendo nas baterias seguintes do canal.
  Agora: afinação fina exata, limiar 0,01 semitom, E580 antes de bateria. Vozes com 0 cents: 78–98% (antes 16–64%).
  O vibrato contínuo da voz 6 (22 mil mudanças por minuto no original) fica com degraus de 2 tiques: com 1 tique por
  linha ficaria perfeito, mas o SPC não cabe (39,5 KB de 32 KB) — fica para estudar.
  Regressão: a afinação exata em todos os canais piorou 3 VGMs (SN76489 e YM2151: lá os poucos cents são arredondamento do
  próprio chip); ficou só nos canais de sample. Resultado final: 6 de 60 mudaram, iguais ou melhores.

## SPC: notas falsas "entre notas" (2026-12-02)
Usuário: "ainda bem estranho, já dentro do Furnace; canal 5 bem perceptível a desafinação". Canal 5 = arpejo rápido feito só
mudando a altura (sem KEY ON), uma nota a cada ~53 ms. O driver escreve a altura em 2 registradores (byte baixo, depois o
alto); entre as duas escritas o valor é meio velho meio novo (0x10B7 -> 0x1052 -> 0x1652) e a importação tratava esse
instante como nota (B-4 +50 cents, C-5 -45 cents...), além de empurrar a nota certa para a linha seguinte.
`vgm-timbres.js` S-DSP: altura e volume esquerda/direita só mudam depois do par (`sdspFlush`, até 1 ms; antes de KEY ON/OFF).
Canal 5: 0 cents 52% -> 87% (o resto é o arredondamento de 2 tiques por linha); mesma quantidade de mudanças que o original.
- Vibrato do driver vira o vibrato do Furnace (2026-12-02): `findVib` (vgm-fur.js) acha, por nota nos canais de sample,
  picos e vales alternados da altura (≥2 ciclos, meio-período e amplitude regulares) e troca essas mudanças por um evento
  'vib': nota no centro + 04xy (velocidade = 64/período em tiques) + E4 (fino da profundidade: pico = depth*fine*128/240)
  + E3 (forma: triângulo, ou seno se os passos encolhem perto dos picos). Para (0400) a cada nota nova e religa no ponto em
  que o vibrato começa (o driver espera ~0,45 s). Torchkas canal 6: triângulo de -654..-594 cents no original, -648..-594 no
  SPC exportado, liso a cada tique (antes degraus de 2 tiques, ±25). E cabe no SPC (o vibrato periódico comprime bem).
  Regressão: 60 VGMs idênticos; Warp Room 0,957 -> 0,959.

## SPC: volume desnivelado (2026-12-02)
Usuário: "o original soa um pouquinho maior; o convertido dá uma aumentada, de repente diminui". Medido voz a voz (RMS a
cada 4 s, original x exportado). Causas, nas duas etapas:
- Importação (`vgm-timbres.js` / `vgm-fur.js`):
  - volume na escala 0-74 e pan em nibble: volume agora é o do registrador (0-127, lado maior) e o pan é esquerda/direita
    exato (81xx/82xx), com o valor escolhido para que as contas inteiras do Furnace (vol*pan/127 truncado) deem o volume
    original (antes 3 virava 2 nos volumes baixos);
  - o limiar de 2% em `setVol` jogava fora o último degrau dos crescendos do driver (parava em 11/17 em vez de 12/18):
    S-DSP usa o passo exato; os degraus pequenos no meio do crescendo saem, o valor em que ele para fica (para caber no SPC);
  - o volume L/R também muda durante a nota (`setLR`);
  - samples BRR eram decodificados e recomprimidos (agudos subiam, um sample saía 2,6x mais alto): agora o BRR original
    vai direto (profundidade 9);
  - eco do instrumento é escrito sempre (o bit do Furnace ficava ligado de uma nota para a outra);
  - vozes que tocam o gerador de ruído (NON) agora ligam o ruído no instrumento (voz 8 estava em 0,44 aos 30–56 s);
  - vibrato que começa na linha da nota punha legato (EAFF) na própria nota: depois de um OFF ela não disparava e a voz 2
    ficava muda de 71 a 78 s.
- Exportação: nenhuma causa encontrada (as diferenças vinham do que a importação entregava).
Resultado: vozes 0,97–1,00 do volume original (antes 0,44–1,0); espectro 0,81 -> 0,874. 60 VGMs e Warp Room idênticos.
- Portamento (2026-12-02): usuário ouviu "som estranho" aos 26–27 s. Espectrograma: no original as vozes 7 e 8 deslizam
  2 semitons em ~100 ms (portamento do driver); no exportado saíam 3 degraus de 50 ms (uma linha cada). `vgm-fur.js`:
  corrida de ≥3 mudanças de altura no mesmo sentido (1–2 tiques entre elas, ≥0,4 semitom) vira nota de destino + 03xx
  (1/32 de semitom por tique) e 0300 depois que chega (ou na nota/altura seguinte). Só S-DSP por enquanto.
  Altura tique a tique igual ao original; espectro 0,874 -> 0,886. Tempo das notas: 1145 KON, ±5 ms do original.
  60 VGMs e Warp Room idênticos.
- Vibrato com troca de nota (2026-12-02): usuário: "em 01:13 uma nota fica parada no canal 2, no original ela alterna". A voz 2
  muda de altura sem novo ataque (~70 -> 63 -> 73) com vibrato o tempo todo; `findVib` via a nota inteira como um vibrato
  só (centro único). Agora divide a nota nos saltos > 1,5 semitom e acha o vibrato de cada trecho (cada um com o seu centro;
  trecho sem vibrato depois de um com recebe 0400). Altura igual ao original; espectro 0,886 -> 0,908.
  60 VGMs e Warp Room idênticos.
- Portamento, 2ª rodada (2026-12-02): usuário: "canal 2 em 00:15 parece slide não reconhecido; canal 4 em 00:20 som estranho".
  Canal 2: o deslize começa junto com a nota (69 -> 57 em 0,2 s) e era descartado (03 não pode ir na linha da nota). Agora
  vira E1xy/E2xy na própria linha (toca e desliza y semitons, x/8 de semitom por tique) quando o destino é inteiro; senão o
  03 vai para a linha seguinte, mais rápido. Canal 4: o 0300 cortava o deslize antes de chegar (parava 1,3 semitom acima);
  agora o fim crava a nota de destino (legato). Baixo aos 20 s: um salto grande no fim (nota nova) entrava no deslize;
  fica de fora. Varredura da altura de todas as vozes na música inteira (passo de 10 ms): só sobra a fase do vibrato da
  voz 2 aos 72 s (o do Furnace sempre começa subindo). Espectro 0,909. 60 VGMs e Warp Room idênticos.

## SPC rumo ao 1,00 (2026-12-02)
- Afinação de TODOS os samples: o módulo sai na versão 228 e o Furnace liga para ela a "taxa central antiga" (C-4 = 8363 Hz);
  o conversor gravava a taxa como se fosse 8372 e tudo tocava 1,86 cent agudo (medido: +1,6 a +2,1 cents em todas as vozes
  do Torchkas). `sampleBlock` grava c4*8363/8372. Vale para todos os chips de sample: Torchkas voz 7 0,924 -> 0,989;
  Warp Room (PSF) 0,960 -> 0,983; 16 VGMs com PCM mudaram, nenhum pior (um melhor).
- Bateria afinada pelo driver depois do KEY ON (voz 2 aos 78 s: 5–7 cents + vibrato): no SNES a altura de sample de bateria
  agora é seguida (`drumPitch`), relativa ao C-4; o vibrato dela vira 04xy.
- Anti-clique do SNES desligado nas conversões de SPC (`antiClick=false`): o jogo só manda KEY OFF; o Furnace zerava o ADSR
  e forçava GAIN de queda a cada fim de nota (som diferente e 4 escritas a mais por nota). Registro 32,3 KB -> 30,8 KB.
- `export/spc.cpp`: as trilhas vão para as áreas livres testando as combinações (antes: maior primeiro na 1ª área), e o
  registro mostra o tamanho de cada trilha e área. CLI: `RG_EXPORT_LOG=1` mostra o registro da exportação também no sucesso.
- Vibrato: período pela média dos meios-ciclos (não a mediana). Testados e desfeitos: velocidade fracionária (alternar 5/6
  a cada linha) — a fase fica certa mas o registro deixa de repetir e o SPC passa 1,2 KB do limite; e começar o vibrato no
  1º pico (fase) — não melhorou a voz 6 e piorou a voz 2.
- Onde ficou: vozes 0,97–0,99 (voz 6 0,915: vibrato contínuo com ciclo de 0,186 s; o 04xy do Furnace só faz 0,177 ou 0,213,
  e a fase escorrega nas notas longas). Mistura 0,914.

## Teste de ida e volta com projeto sintético (ideia do usuário, 2026-12-02) — SNES: 34/34
Ideia: em vez de músicas prontas, um projeto do Furnace com TODOS os efeitos nos extremos; exporta para o formato do chip,
importa de volta, exporta de novo e compara seção por seção; cada diferença é um conserto.
Ferramentas: `tools/testes/ida-e-volta/` (fonte em /home/claude/work/testgen/)
- `mkfur.js`: escreve .fur (formato 228, o mesmo do conversor) a partir de uma especificação.
- `snes.js`: projeto de teste do SNES — 34 seções (notas, volume, arpejo, 01/02/03/04/E3/E4/07/0A/08/80/81/82/E1/E2/E5/
  EC/ED/0C, OFF/===, ADSR e GAIN extremos, 15/16/20-23, macros, ruído 11/1D, 14 inversão, 13 modulação, eco 12/18/19/
  1A/1B/1C/30-37, 1E/1F, 8 vozes, 0F velocidades, bateria). Cada seção zera os efeitos contínuos no fim.
- `cmpspc.js A.spc B.spc secoes.json`: compara registros do S-DSP por seção/voz (KEY ON/OFF, tempo, envelope, altura,
  volume, inversão, ruído/eco/modulação, eco global, volume geral). Ignora ±20 ms em volta de cada mudança; seções no
  relógio do SPC (8000/133 Hz).
- `rodar-snes.sh`: gera, exporta A.spc, importa (spcfull.js), exporta B.spc e compara (pasta /tmp/tg).
Placar: 3/34 -> 34/34 seções idênticas no registro do chip. Consertos (todos gerais do SNES, não da música):
1. fase da grade de tempo do SPC (60,15 Hz) não era recalculada; e o corte entre quadros vai no vão vazio do histograma
   das escritas (acorde de 8 vozes: o driver escreve o KEY ON até +0,55 quadro depois do tique);
2. mudanças do S-DSP no meio da música viram efeitos (`sdspWatch`/`sdspFx`/`sdspGfx`, evento 'fx'): 11/12/13/14 por voz,
   18/19/1A/1B/1C/1D/1E/1F/30-37 globais; instrumento ganha modulação (4) e inversão (8/16) no EX1;
3. altura/volume escritos até 12 ms antes do KEY ON pertencem à nota nova (viravam blip na nota anterior);
4. deslize que começa com a nota: a altura lida no KEY ON já tem o 1º passo; recua um passo para achar a nota (E1/E2 exato);
5. fim de sample sem loop não vira OFF (o jogo não mandou); o KEY OFF real depois dele continua valendo;
6. degraus pequenos de volume ficam se estáveis por 4 tiques (fade lento 0A01 perdia degraus; 3 tiques estourava a
   Torchkas no SPC, 4 cabe: 31,7 de 32,4 KB);
7. altura exata do registrador: a importação reproduz a tabela do Furnace (DivPitchTable init/get, taxa central 8363) e
   escolhe a afinação fina que dá o mesmo valor (antes até 1 unidade fora nas notas graves, 2,5 cents).
Regressão: 60 VGMs e Warp Room idênticos; Torchkas cabe no SPC, alturas das notas 0,0–0,2 cent do original.
Próximo: repetir o método para os outros chips — PlayStation (PSF), GBA, NDS, e os de VGM (YM2612, SN76489, YM2151...).

## Vibrato exato e SPC menor (2026-12-02)
Pedido do usuário: tirar as limitações "vibrato da voz 6" e "resolução de tempo".
1. Furnace (playback.cpp): **D5xx** = fração da velocidade do vibrato (xx/256 somado ao 04xy, acumulador por canal) e
   **D6xx** = posição (fase) do vibrato 00-3F (vale também na linha com nota). Textos em pt_BR.
2. Importação (`findVib`): velocidade com fração e fase pelo melhor encaixe na nota inteira, simulando o vibrato do
   Furnace tique a tique (triângulo/seno, conta inteira da profundidade); escreve 04xy + D5xx + D6xx.
3. Exportador SPC: **vibrato feito pelo driver**. Trechos em que a altura segue o vibrato (mesma velocidade, posição
   andando como o driver anda, cada posição sempre a mesma altura) viram `$86 tabela vel fração pos acum` + `$87`; tabelas
   de 64 alturas no pool, reaproveitadas quando concordam nas posições usadas (Torchkas: 160 trechos, 42 tabelas).
   Driver: `spcdrv.asm` ($0200, ganchos) + `spcdrv2.asm` ($F808, rotinas; estado em $0100+voz*8); montagem por
   `scripts/rg-mkspcdrv.py` (as constantes do driver agora estão no .asm — conferidas byte a byte com o binário antigo).
   Conferido: projeto de teste exportado com e sem o vibrato no driver = mesmas alturas (2 amostras de 4 ms em 180 mil, no
   meio da escrita do par baixo/alto). `RG_SPC_NOVIB=1` desliga (para comparar).
   Resultado Torchkas: voz 6 0,910 -> 0,976; voz 6 no registro 13,5 KB -> 2,1 KB; música 23,0 KB de 26,9 KB livres (antes
   31,7 de 32,4). Vozes 0,97–0,99; mistura 0,922.
4. Tique na velocidade do driver: o driver da Torchkas roda a 500 Hz (timer 0 = 16) e trabalha por tempo acumulado (as
   escritas não caem numa grade). Importando a 500 Hz: o som melhora ~1% e o registro vai de 23 para 41 KB (não cabe no
   SPC). Mantido 60,15 Hz; a importação já aceita velocidade de vibrato < 1 (tique rápido).
Regressão: ida e volta 34/34, 60 VGMs e Warp Room idênticos.

## SNES: troca de sample sem ataque, envelope no meio da nota e loop (2026-12-02)
- Troca de sample sem KEY ON (o jogo escreve o SRCN com a voz soando; o chip passa para o sample novo no fim do loop):
  - extrator (`tools/rip-src/rgrip.cpp`): registra a troca e captura o sample novo (chip 13: voz, sample);
    `fmt-import` vira o comando 0xF1; `vgm-timbres` `sdspSwap` -> evento 'swap' (timbre novo, nota soando);
  - `vgm-fur`: 'swap' = legato (EAFF) + instrumento novo;
  - Furnace `snes.cpp`: legato com outro instrumento troca o sample reescrevendo só o diretório (sem KEY ON), como o chip.
  Torchkas: voz 4 0,972 -> 0,984 (9 trocas nas vozes 1, 4 e 7, que eram os piores trechos).
- ADSR/GAIN mudados no meio da nota: viram efeitos 15/16 e 20-23 (20 vezes na Torchkas). Escritas de sample/envelope até
  12 ms antes de um KEY ON são da nota nova (não viram troca na nota velha).
- Loop: a Torchkas tem introdução de ~95 s e loop de 124,6 s; nunca era achado porque (1) o site gravava só a duração do
  rótulo (137 s) e (2) o tempo dela escorrega até 2 quadros entre as voltas. Agora:
  - Tracker/Studio gravam 2,5x a duração (até 6 min; `res.cutSeconds` = duração original) e, sem loop achado, o conversor
    corta na duração original (como antes);
  - `detectLoop` roda com ±1 e ±2 quadros; a de ±2 só vale se termina pelo menos 1 s antes (Warp Room igual).
  Torchkas: loop 109,8 -> 234,5 s.
- SPC com loop que não cabe nos 64 KB: o exportador corta (sem loop) no maior trecho que cabe e põe fade de 10 s no
  rótulo, como os SPC ripados; avisa que o SNSF leva a música inteira com loop. Torchkas: SPC de 150 s (140 + fade).
Regressão: ida e volta 34/34, 60 VGMs e Warp Room idênticos; Torchkas 0,97–0,99 por voz.

## Turtles in Time — Sewer Surfin' (SPC), achado pelo usuário (2026-12-02)
Usuário: "00:18 canal 1 e canal 2 algo errado; achei que depois dos testes extremos não aconteceria". Por que o teste não
pegou: o projeto de teste é do próprio Furnace (60 Hz); o driver do Turtles roda a 250 Hz (timer 0 = 32) e muda a altura
a cada 4 ms — só música real mostra isso. Consertos (gerais):
- loop falso: `detectLoop` aceitava 2% de ataques diferentes na música toda e um trecho diferente logo depois do início
  (variação da 1ª passagem) passava; agora o início precisa de ≤5% diferentes nos 4 s seguintes e 0% no 1º segundo.
  Sewer Surfin': loop 5,3–42,7 s (errado: 42,7–46 s diferente) -> 9,4–46,8 s. Warp Room: início 0 -> 0,12 s (as notas
  do 1º décimo não se repetem), mesma qualidade (0,9827).
- vibrato curto (1,5 ciclo antes do fim da nota) virava portamentos: com driver rápido (≥30 pontos) aceita 3 picos/vales.
- deslize rápido (1–2 tiques, ≥1 semitom) agora vira portamento (antes degraus de linha).
Sewer Surfin': vozes 0,89–0,94 -> 0,95–0,97. Ida e volta 34/34, 60 VGMs idênticos, Torchkas igual.
Lição: o projeto de teste garante o que o Furnace faz; músicas reais de drivers rápidos completam (guardar como teste).

## Ida e volta em velocidades extremas de tique (ideia do usuário, 2026-12-02)
`tools/testes/ida-e-volta/rodar-snes-hz.sh <Hz>`: o mesmo projeto de teste com HZ=60/120/250/500/1000 (a linha dura sempre
0,1 s; SPEED = HZ/10). Resultado final: 60 Hz 34/34, 120 Hz 34/34, 250 Hz 33/34; 500/1000 Hz: limite do driver.
Achados e consertos:
- importação: SPC com tique > 60 Hz era importado a 60 (as notas caem nas linhas, só os efeitos usam os tiques do meio).
  Agora: SPC feito pelo exportador (rótulo "Registro Gamer") usa o timer do driver ($0204) direto; outros: a menor taxa
  8000/n em que todas as escritas encaixam ≥0,75 (SPC do Furnace 0,81–0,90; drivers de jogo ≤0,55 -> ficam em 60).
- exportação: a 250 Hz o SPC tocava na METADE da velocidade (o driver copiava o estado das 9 trilhas a cada tique, ~6000
  ciclos, mais que os 4096 de um tique). Driver novo (`spcdrv.asm`): trilha em espera só desconta a espera. Mas ele muda
  o instante das escritas dentro do tique e a Torchkas perdia um pouco (voz 8 0,972 -> 0,964): até 120 Hz o exportador
  usa o driver de sempre (`spcdrv60.asm`), acima o rápido. `rg-mkspcdrv.py` monta as duas variantes.
- 500/1000 Hz: mesmo o driver rápido estoura nos tiques cheios (arpejo a cada tique de 2 ms) e perde tiques; o exportador
  avisa acima de 300 Hz. Para ir além: reescrever o driver sem cópia de estado (endereçamento indexado). Não feito.
- 250 Hz, slide 02xx com velocidade FF: o deslize importado começa 1 tique depois (regra do "passo recuado" do E1/E2);
  pendente.
Regressão: 60 VGMs e Warp Room idênticos; Torchkas e Sewer Surfin' iguais.
- Sewer Surfin' aos 17 s (usuário: "ainda persiste", canais 1 e 2): altura, volume e envelope já iguais; a diferença eram
  notas curtas ~10% mais curtas (112 ms -> 100 ms) pelo tique de 60 Hz. O driver do Turtles roda a 250 Hz (timer 0 = 32)
  e as escritas caem nessa grade com encaixe 0,52: a importação agora usa o timer do jogo (lido de $F1/$FA-$FC do SPC)
  quando ele é de até 300 Hz e o encaixe ≥ 0,45. Turtles importado a 250 Hz (exporta com o driver rápido; 15 KB):
  vozes 0,947–0,978 -> 0,952–0,985. Torchkas (500 Hz, encaixe 0,03) fica em 60. Sobra ~8 ms de nota mais curta na
  exportação (o KEY ON depois de um OFF sai 2 tiques depois no SPC do Furnace) — investigar.

## Janela de importação + modo "Para editar" (pedido do usuário, 2026-12-02)
Usuário: Sewer Surfin' a 250 Hz "cristalino, mas quase ineditável" (977 linhas de 48 ms, 21 linhas por segundo).
Correção do que eu tinha dito: a escolha automática já era 12 tiques (não 2); 6 tiques dava MAIS linhas.
- `vgm-fur.js` opção `rowMode`: 'fiel' (padrão, igual a antes) ou 'editar'.
  'editar' acha a grade musical da peça: a maior linha (fracionária, até 8 velocidades alternadas; 40–120 ms) em que
  ≥90% das notas caem a até ~10 ms de um começo de linha, pontuando pela posição ABSOLUTA (pelos intervalos, 18,5 em
  vez de 18,29 escorregava pela música e as notas iam para o meio das linhas). Depois encosta cada nota (e o que vem com
  ela), cada fim de nota e começo de deslize no começo da linha mais próxima, se estiver a até ~10 ms e sem passar por
  cima do vizinho. Lista de velocidades girada para começar na linha certa (sem até 0,5 s de silêncio no início).
  Sem grade achada: aceita perder 30% das mudanças contínuas em vez de 20% (40% ou sem limite: Torchkas voz 5 0,98->0,56).
  Sewer Surfin': fiel 977 linhas, vozes 0,943–0,985, 2131 notas com EDxx; editar 651 linhas (18,29 tiques = 73 ms,
  velocidades 18 19 18 18 18 19 18), vozes 0,943–0,990, 71 notas com EDxx (fins de nota curtos ficam com EDxx:
  encostar até meia linha piorava 1,5%). Torchkas: tempo da peça varia (não há grade), editar = linha de 4 (era 3).
- fiel: a perda de mudanças contínuas é medida contra a linha de ~1/60 s (a 60 Hz continua 1 quadro: nada muda).
- Tracker: janela de importação para todos os formatos — etapas com tempo (leitor, tocar/gravar o chip, notas e
  timbres, montar o projeto), barra, erro com a etapa onde parou, e antes de abrir: sistema, Hz do tique, linha em
  tiques/ms/linhas por segundo, tamanho, duração e loop, instrumentos, arquivo, tempo; escolha Fiel/Para editar
  (remonta na hora; trocar de volta é instantâneo). Vários arquivos: fila, um de cada vez.
- Chiptune Studio: a mesma escolha no diálogo do .fur, com Hz, ms por linha, duração e loop. (E "SNES" não mostra
  mais NSF como formato de exportação.)
Regressão: 70 VGMs idênticos (fiel), ida e volta 60/120/250 Hz iguais (34/34, 34/34, 33/34).

## SPC: a 1ª nota de vozes que já começam ligadas sumia (usuário, 2026-12-02)
Sewer Surfin': a 1ª linha da importação vinha vazia e o baixo da entrada só entrava ~2 s depois. O SPC é salvo logo
depois de o jogo escrever KEY ON ($4C = 3D no arquivo): o emulador liga essas vozes na partida (`new_kon = REG(kon)`),
mas a escrita nunca passa pelo registro do rgrip, então a importação não via a nota. Agora `rg_spc_dump` registra um
KEY ON no tempo 0 para cada voz do $4C, com o sample lido da RAM do próprio arquivo (= RAM na partida).
900 de 1044 SPCs do acervo começam assim. Sewer Surfin' voz 3 (baixo): 0,948 -> 0,984 (fiel), 0,989 (editar).
Torchkas ($4C = 0) e idas e voltas 60/250 Hz iguais. rg-rip.js?v=6.

## Ida e volta do PlayStation (PSF) com todos os efeitos (ideia do usuário, 2026-12-02)
`tools/testes/ida-e-volta/rodar-psx.sh [Hz]`: projeto de teste com 28 seções (notas C-1..C-7, volume, arpejo, slides,
portamento, vibrato e formas, tremolo, volume slide, pan 08/80/81/82, E1/E2, E5, EC/ED, retrigger, OFF/===, ADSR do SPU
pelos macros EX1/EX2 — ataque linear/exp, decaimento, sustentação subindo/descendo, soltura —, macros de volume/arpejo/
altura/pan, 24 vozes, velocidade, bateria sem loop) -> PSF -> importa -> PSF -> compara registradores do SPU.
Primeira passada a 60 Hz: 26 de 28 seções diferentes. Consertos:
- volume e pan: a importação usava a média dos dois lados x 0,8 e pan 0-127: a ida e volta saía com 63% do volume e o
  pan arredondado. Agora esquerda/direita exatas de 14 bits (como o S-DSP): o maior lado é o volume (0-127) e o outro
  vira 81/82 com a conta do Furnace ((vol*3FFFh/127)*pan/255). Volume da família SPU 100 -> 127.
- altura: a mesma tabela exata do SNES (DivPitchTable), com relógio 44100*32 e base 44100 Hz (até 5 cents antes).
- sample sem loop que acaba: o OFF virava KEY OFF escrito (agora "automático", como no S-DSP); KEY OFF do jogo depois
  disso vira um OFF de verdade.
- degraus pequenos de volume não são mais jogados fora no PSF (isso era para caber no SPC; o PSF tem 2 MB).
- 120 Hz: OFF no mesmo instante do fim de um deslize sumia (a nota de destino do deslize ocupava a célula). Agora o
  fim do deslize não é escrito se a nota acaba antes, e um OFF ganha de uma nota de destino/legato na mesma célula
  (também nos outros chips: 6 de 70 VGMs mudaram só nisso — o OFF que faltava).
- velocidade do tique: a importação de PSF ficava sempre em 60 Hz (120/250/500 Hz saíam errados). O exportador agora
  grava a etiqueta `rgtick=` e a importação usa. PSF de jogos: todos os 9 do acervo escrevem no SPU exatamente a 60 ou
  50 Hz (VSync, encaixe 0,99–1,00; o emulador resolve 250 Hz, conferido com o PSF de teste) — não precisam da busca de
  tique rápido que o SNES precisou; a detecção 50/60 que já existia basta.
Resultado: 60 Hz 28/28, 120 Hz 28/28, 250 Hz 28/28, 500 Hz 28/28. 1000 Hz: o projeto de teste não cabe (65536 linhas
com linha de 1 tique, por causa do retrigger a cada tique) e o slide 02 rápido começa adiantado — limite conhecido.
Jogos (original x importado -> exportado, 50 s): volume 0,45–0,63 -> 0,86–1,00 do original; semelhança igual ou maior
(Resident Evil 3 0,932 -> 0,976; Tomba 0,891 -> 0,936; Yu-Gi-Oh 0,923 -> 0,956; Warp Room 0,986 -> 0,991).
O que ainda falta e explica o resto: o reverb do SPU (o chip do Furnace não tem reverb) — candidato a próximo passo.
Regressão SNES: idas e voltas iguais (34/34, 34/34, 33/34); Sewer Surfin' e Torchkas iguais ou um pouco melhores.

## Reverb do PlayStation (pedido do usuário, 2026-12-02)
- Chip PSX do Furnace ganhou o reverb do SPU (fórmula do psx-spx, a 22050 Hz, área de trabalho no fim da RAM: ESA*8 até
  7FFFFh; escrita no buffer só com o bit 7 do controle, a leitura sempre). Configuração no gerenciador de chips: liga,
  tipo (os 10 exemplos da Sony: sala, estúdio P/M/G, salão, meio eco, eco espacial, eco caótico, atraso, desligado; ou
  "próprio", vindo de uma importação), escrita no buffer e volume de saída E/D. Os samples não entram na área do reverb.
- Efeitos: 12xx reverb na voz; 18xx escrita no buffer; 19xx tipo; 1Axx/1Bxx volume de saída (com sinal). Macro EX3 do
  instrumento também liga/desliga (a importação usa o 12xx, que aparece na pauta).
- Exportação PSF: os registradores do reverb saem no registro (comando E1 para 1C0h-1FEh). A área não vai zerada na
  imagem (512KB pela transferência manual atrasavam o começo ~0,5 s; os players começam com a RAM zerada).
- Importação: a configuração exata da música (ESA, 32 registradores, volumes) vira a configuração do chip quando a 1ª
  voz vai para o reverb; voz que entra/sai do reverb (EON no KEY ON ou depois, muitos drivers escrevem a cada quadro)
  vira 12xx; volume de saída mudando vira 1A/1B; configuração trocada para um dos 10 tipos vira 19xx.
- Ida e volta do reverb (`REV=1 sh rodar-psx.sh`): 5/5 a 60, 120 e 250 Hz; a de sempre continua 28/28.
- Jogos (original x importado -> exportado): 102 Dálmatas 0,970 -> 0,990, Hercules 0,928 -> 0,966, Tomba 0,936 -> 0,969,
  Yu-Gi-Oh 0,956 -> 0,962; volume 0,86–0,94 -> 1,00–1,01 do original. Crash e Resident Evil (sem reverb) iguais.
- `_refresh` do PSF: o leitor (aopsf) só olhava a região escrita no executável; agora a etiqueta da faixa manda.
- Crash Team Racing: os arquivos estão como chegaram (só a etiqueta _refresh=60 foi acrescentada para o player). O
  leitor da importação (aopsf) não roda o driver do jogo (HOWL, da Naughty Dog): ele inicializa, toca as primeiras
  notas e fica parado escrevendo KEY ON vazio a cada quadro — a música nunca começa. O player usa o Highly
  Experimental, que roda. Caminho: trocar o leitor de PSF da importação pelo Highly Experimental (pendente).

## Leitor de PSF da importação: Highly Experimental (pedido do usuário, 2026-12-02)
- Pesquisa: o padrão para tocar PSF continua sendo o Highly Experimental (Neill Corlett, mantido por kode54; foo_psf /
  foo_input_psf 2.5.0 de 2026, player Cog). DuckStation/Mednafen são mais precisos como console, mas pedem a BIOS da
  Sony; o HE traz a própria (hebios). Fonte usada: a cópia do HE dentro do Cog (losnoco/cog, atualizado em 12/2026),
  em `tools/rip-src/he/` (GPLv3), com 2 ganchos: cada escrita na SPU vai para o registro (spu.c sh1) e o relógio das
  escritas conta as amostras geradas (iop.c flush_sound). BIOS do HE comprimida com zlib (116 KB) no rg-rip.js.
- Modo de compatibilidade: normal (o "rígido" do foo_psf calava o Warp Room do Crash 2 e parava o Crash Team Racing com
  erro); se o emulador parar com erro, recomeça sozinho no "amigável".
- Crash Team Racing: o aopsf travava o driver (HOWL) depois das primeiras notas; com o HE todas as 15 faixas tocam.
  Original x importado -> exportado: Title Theme 0,984, Crash Cove 0,999, Mystery Caves 0,997.
- Os outros jogos iguais ou melhores (Warp Room do Crash 2 0,991 -> 0,999). Idas e volta 28/28 e reverb 5/5 a 60, 120 e
  250 Hz com o leitor novo.
- Cuidado nas medições: o áudio de referência precisa respeitar o _refresh (CTR: lib europeia + _refresh=60); sem isso
  a referência sai a 50 Hz e a comparação cai para 0,47 sem a importação ter nada de errado.
- rg-rip.js?v=7.

## PSF: aba PlayStation, envelope no meio da nota e conferência do acervo (pedido do usuário, 2026-12-03)
- Aba "PlayStation" no editor de instrumentos (aparece quando o projeto tem o chip do PS1): envelope próprio (ADSR) com
  5 controles verticais (A, D, SL, S, R), desenho da curva simulada, modos de ataque/sustentação/soltura, os valores
  ADSR1/ADSR2 em hexadecimal e o reverb por instrumento (o canal decide / ligado / desligado, macro EX3).
- Efeitos 20xx-23xx: envelope (ADSR1/ADSR2, byte alto e baixo) trocado com a nota tocando. Correção honesta: a varredura
  que dizia "47% das faixas" contava a escrita do envelope da PRÓXIMA nota logo antes do KEY ON; de verdade, 1 de 417
  faixas muda o envelope no meio da nota (Crash 3, Warp Room, aos 20 s). Ida e volta 29/29 (seção nova incluída).
- Conferência (42 faixas de 8 jogos, original x importado -> exportado, nos dois modos). Três problemas reais achados:
  1. Glissando sumia: a altura que muda depois do ataque só era seguida em sample tonal; em percussão (RE3 MAIN20) e
     durante a soltura (depois do KEY OFF a altura continua deslizando) se perdia. Agora a SPU segue os dois (até 2 s
     de soltura; não entra na escolha da linha). MAIN20 0,916 -> 0,959.
  2. Loop falso: a detecção só conferia se a 1ª volta reaparecia na 2ª; a 2ª volta do RE3 MAIN2A acrescenta vozes aos
     16-20 s e o loop aos 15 s cortava tudo. Agora confere também ao contrário (2ª volta sem ataques que a 1ª não tem,
     até 5% + 2). MAIN2A 0,917 -> 0,990. As 156 músicas de outros formatos (SPC, NSF, GBS, HES, KSS...) do teste de
     loop deram o mesmo loop de antes.
  3. "Para editar" a 60 Hz: o encaixe das notas na grade (1 quadro = 16,7 ms) deslocava demais; agora só encaixa com
     folga de até 10 ms (a 120 Hz ou mais continua igual). Tiny Tiger 0,923 -> 0,997, Chinese Wall 0,928 -> 0,997,
     Toystore 0,947 -> 0,993.
- Medição corrigida: a comparação usava 30 s do original, mas a importação para na duração da etiqueta (Yu-Gi-Oh: 12 s +
  10 s de fade); o "0,79" do Yu-Gi-Oh 34 era isso (0,975 na janela certa).
- Média das 42: fiel 0,978 -> 0,983, "para editar" 0,961 -> 0,982 (parte da subida do fiel é a medição corrigida).
- Limites que ficam: CTR "N.Oxide Leaves" (0,873; frase repetida com final diferente aos 27 s e tempo que escorrega
  ~12 ms por volta), CTR Menu no "para editar" (0,913), RE3 MAIN16 (0,943).
- Regressões: ida e volta PSX 29/29 a 60/120/250 Hz, reverb 5/5, SNES 34/34, 34/34, 33/34 (como antes), Sewer Surfin' e
  Torchkas byte a byte iguais nos dois modos, 60 VGMs idênticos.

## VGM do Mega Drive (YM2612 + SN76489): ida e volta com todos os efeitos (pedido do usuário, 2026-12-06)
- Projeto de teste `tools/testes/ida-e-volta/genesis.js` (47 seções: notas, volume, arpejo, slides, portamento, vibrato,
  tremolo, pan, E1/E2/E5/EC/ED/0C, OFF/release/legato, todos os efeitos de FM 10-63, macros, DAC, SN com ruído) →
  VGM → importação (`vgmfull.js`, o conversor do Tracker) → VGM → comparação de registradores (`cmpvgm.js`).
  `sh rodar-genesis.sh [Hz]`. Resultado: 47/47 a 60, 120 e 250 Hz (no começo eram 35 seções diferentes).
- Consertado no conversor:
  - FM: o instrumento era uma "foto" do KEY ON; feedback, algoritmo, MULT, DT, TL de moduladores, AR/DR/D2R/SL/RR,
    AM, RS, SSG-EG, FMS/AMS trocados no meio da nota se perdiam. Agora viram 11/12-15/16/19-1D/50-5F/61-63 (com 1
    quadro de espera: escrita logo antes de um KEY ON é do instrumento da nota seguinte), e na nota seguinte com o
    mesmo instrumento os valores voltam (o Furnace só recarrega o instrumento quando o número muda).
  - LFO (0x22) vira 10xy global; o Furnace começa com o LFO ligado (0x22 = 8).
  - Volume do FM em passos de TL (antes amplitude > 0,01: abaixo de ~-35 dB o volume travava).
  - Tudo que muda no meio da nota (FM e SN) ia 1 quadro atrasado: agora vale a hora da última escrita no quadro.
  - Altura exata: SN (tabela do Furnace com interpolação e "easy noise") e YM2612 (fnum com arredondamento e bloco)
    calculados ao contrário; antes 1-3 cents fora em toda música e período do SN 1 abaixo.
  - SN: macro de volume em passos de 2 dB (era linear); ruído na frequência do canal 3 (o macro apagava o 20 1x);
    período 0 = mudo no PSG da Sega (cabeçalho 0x2B); a regra "adianta 1 quadro" do PSG estava errada (notas 1 tique antes).
  - DAC: taxa do stream vira a altura da nota, sample em loop e 0x94 (parar) vira OFF.
  - VGM do Furnace em tique rápido: o campo "rate" do cabeçalho (até 300 Hz) é o tique da importação e da leitura dos
    envelopes; envelopes reamostrados para o tique da música (Gauntlet IV: detectado a 120 Hz, o envelope tocava 2x mais
    rápido); depois do fim do macro o volume volta a valer pela coluna.
  - Modo fiel: nenhuma colisão de notas (antes 0,4% das notas podiam sumir; Thunder Force IV). Música longa demais para 1
    quadro por linha continua com a regra antiga. Sewer Surfin' fiel: 977 -> 1065 linhas; "Para editar" idêntico.
- Consertado no fork: efeito de TL (12-15xx) em todos os FM (YM2612, YM2151, YM2203, YM2608, YM2610/B, TX81Z, canal 3
  estendido) aplicava o volume do canal conferindo o operador errado (no algoritmo 4 a portadora S2 ficava com o valor cru).
- Músicas reais (16 do acervo, registradores comparados em trechos de 10 s, original x importado -> exportado):
  1056 -> 217 diferenças; Columns, Dangerous Seed e Golden Axe II ficaram iguais; After Burner II 360 -> 1.
  O que sobra é principalmente driver que escreve fora da grade de 60 Hz (Thunder Force IV, Gauntlet IV).
- "Para editar" no projeto de teste: 12 seções (por desenho: retrigger de 1 tique, velocidade 1, vibrato tique a tique
  não cabem em linha de vários quadros); avaliar esse modo com músicas reais.
- Regressões: PSX 29/29 (60/250 Hz), reverb 5/5, SNES 34/34, 34/34, 33/34 (como antes), Torchkas igual nos dois modos,
  Sewer igual no "Para editar". As 60 VGMs convertem sem erro; 37 mudaram (FM/PSG): os outros chips ficam para as
  próximas famílias (AY, OPL, OPM com OKI, NES, GB...).

## Mega Drive: mais fidelidade nas músicas reais (pedido do usuário, 2026-12-06)
- Medição: 16 VGMs do acervo (registradores em trechos de 10 s, original x importado -> exportado) e, para conferir que
  não é ajuste a um grupo só, um lote novo de 20. Lote novo: 311 diferenças (versão publicada antes) -> 25; 12 de 20
  iguais. Lote antigo: 217 -> 6 (só o Thunder Force IV, que escreve fora da grade de 60 Hz, e 1 nota no Columns).
- Consertado no conversor (as regras novas valem só para VGM; SPC/PSF ficam como estavam):
  - FM com L e R desligados (pan 0) = canal mudo: vira 0800 (antes virava centro e o canal tocava; Robocop 3).
  - OFF que cai no mesmo quadro do ataque (nota de 15 ms com soltura longa, Thunder Force IV) vai para a linha seguinte;
    antes sumia e a nota ficava presa. Notas de duração zero (inicialização dos canais, Comix Zone) saem.
  - Pausa curta entre notas: no fiel, OFF e ataque seguinte na mesma linha contam como colisão; OFF e ataque que o
    arredondamento juntou no mesmo quadro são separados (adianta o OFF ou atrasa o ataque 1 quadro); o PSG guarda a
    hora do silêncio que começa e acaba dentro de um quadro (Gauntlet IV).
  - Altura que sobrou da linha anterior não vira nota por cima de um OFF.
  - Efeitos globais (LFO): repetidos saem na ordem do tempo (antes, canal a canal, trocas reais sumiam); várias trocas
    no mesmo quadro viram a última; troca desfeita em menos de meio quadro sai (Comix Zone).
  - Fiel: mudanças contínuas do FM (altura, volume) e do PSG (altura) contam na escolha da linha, com no máximo 2% de
    perda (deslize rápido do Mortal Kombat saía em degraus de 3 quadros). A maioria das músicas fica com 1 quadro por linha.
  - Ajuste de parâmetro logo após o ataque (< 1/2 quadro) e volume gravado junto com o ataque (< 2 ms) vão na linha da
    nota (Thunder Force IV zera o FMS 4 ms depois; World Series grava o TL logo após o KEY ON).
- Tentado e desfeito: mudar o corte do quadro da música inteira (ajudava umas, piorava outras) e carimbar com a última
  escrita de cada canal (piorava o Thunder Force IV).
- Comparador (cmpvgm.js): bits que o YM2612 ignora, notas que não soam (AR 0, TL 127, duração zero), período do SN
  acima de 22 kHz, canal 6 com DAC ligado, divisa entre trechos, atraso por melhor pareamento, loop "girado" no fim.
- Regressões: Mega Drive 47/47 a 60/120/250 Hz; PSX 29/29, reverb 5/5; SNES 34/34, 34/34, 33/34; Sewer e Torchkas
  idênticos nos dois modos; 60 VGMs convertem.

## Mega Drive: DAC e PSG nas músicas que o usuário ouviu (2026-12-06)
- Ferramentas novas: dacsim.js (simula o DAC do YM2612 das escritas 2A/8n/E0 e dos streams 90-95 e compara o volume em
  janelas de 20 ms) e dachits.js (lista as batidas: seek, tamanho, taxa medida, streams).
- Alien 3 (Main Title Part 2): o DAC herdava o volume da última nota de FM do canal 6 (o Furnace multiplica o sample
  pelo volume do canal) e ficava 12 dB mais baixo a partir dos 6 s. Batida do DAC agora sai com volume 7F.
- Bubble and Squeak (Neon City): bumbo e caixa ficam juntos no banco e o driver só religa o DAC, sem seek. DAC desligado
  (2B) encerra a batida; escrita depois de pausa (DAC religado ou > 10 ms parado) é batida nova a partir do ponteiro.
  Diferença de volume: 84,5% das janelas -> 35% (o resto é o arredondamento de 1/60 s em batidas de 43 ms).
- Sonic 1 (Green Hill): cada disparo com a taxa em que tocou (o mesmo sample a 7,9 e 23 kHz) e OFF onde o jogo parou;
  DAC religado no meio da batida com mudança de taxa > 10% vira batida nova (o VGM otimizado tira o E0 redundante);
  batida de menos de 8 bytes sai (o driver escreve 1 byte no seek e só toca na nota seguinte); OFF não é gravado quando
  outra batida começa logo em seguida (no mesmo quadro ele matava a nova). 38% -> 0,6%. Streets of Rage: 16% -> 3,9%.
- Chimbal do Sonic 1 cortando cedo: o driver escreve a rajada do tique 0,6 ms antes da fronteira de 1/60 s do VGM e o
  envelope perdia o 2º quadro. O leitor mede onde as escritas de registrador se juntam e põe a fronteira logo antes da
  rajada (só VGM de 60/s; o do Furnace e os rips ficam como estavam). Lotes de 16 e 20 músicas: sem mudança no comparador.
- Golden Axe (arcade, YM2151): registradores conferidos nota a nota (altura em cents com o clock de 4 MHz, operadores,
  LFO) nos 8 canais: iguais no modo fiel; diferenças só inaudíveis (DT1 "-0", KC 0 por 8 ms antes da nota no canal 1).
- Regressões: Mega Drive 47/47 a 60/120/250 Hz; PSX 29/29, reverb 5/5; SNES 34/34; Sewer e Torchkas idênticos;
  58/60 VGMs convertem (as 2 do Legacy of the Wizard não têm notas, como na versão publicada).

## Golden Axe (YM2151) e Mystic Cave do Sonic 2 (2026-12-07)
- Comparação de áudio: libvgm (vgm2wav) renderiza o original e o exportado, um canal por vez (opmsolo.js tira os KEY ON
  dos outros canais), e mede a diferença de espectro em bandas de 1/3 de oitava por segundo.
- YM2151 do Golden Axe (canais 1 e 5):
  - Relógio: o arcade usa 4 MHz e o .fur ficava em 3,58 MHz; os envelopes, o LFO e o DT1 andam no ritmo do relógio.
    O sistema agora sai com clockSel=2 (4 MHz), PAL (1) ou customClock.
  - Afinação: o E5 do Furnace no OPM anda 1/64 de semitom; todas as notas saíam 8 cents abaixo, e com DT2 o timbre do
    canal 1 mudava. Fino pela metade no OPM: KC/KF iguais ao original nos 8 canais (Golden Axe, Altered Beast, Turtles in Time).
  - Troca de timbre na soltura: o jogo grava o próximo instrumento com a nota anterior ainda soando (RR 0 congela a
    cauda). OPM agora segue parâmetros no meio da nota e na soltura (como o OPN); instrumento inteiro trocado sem nota
    vira troca de instrumento com legato (EA + nota + instrumento), que regrava o timbre todo no Furnace.
- Mystic Cave (DAC): escrita de 476 bytes de uma vez no começo (sem tempo entre eles) não soa e saía como bumbo; batida
  cortada por pausa (bumbo e caixa juntos no banco) agora tem OFF onde as escritas pararam (antes o bumbo seguia na caixa).
- Mystic Cave, canal 1 no "Para editar": vibrato do driver (degraus de quadro) vira 04xy também no FM do OPN; trecho
  dividido nos saltos de nota em legato (limite pelo tamanho do passo do vibrato) e o vibrato começa no quadro certo
  (o driver segura a nota 0,33 s antes). Só no FM e só no modo para editar; SNES/PSX ficam como estavam.
- Regressões: Mega Drive 47/47 a 60/120/250 Hz; lotes reais sem mudança; PSX 29/29, reverb 5/5, SNES 34/34; Sewer e
  Torchkas idênticos nos dois modos; 58/60 VGMs convertem.

## Arcade Sega: YM2151 + SegaPCM, ida e volta com todos os efeitos (2026-12-07)
- Projeto de teste novo (arcade.js, 49 seções: FM do YM2151 com DT2, LFO 17/18/1E/1F, ruído 10xx, PMS/AMS; SegaPCM com
  notas, volume, pan L/R, 20xx, slides, vibrato, 90xx, macros, 16 canais), comparador próprio (cmparc.js: registradores
  do YM2151 e do SegaPCM, conteúdo do sample pela ROM) e rodar-arcade.sh.
- Resultado: 0 de 49 seções diferentes a 60, 120 e 250 Hz (e com o YM2151 a 4 MHz). Antes: LFO, ruído e todo o SegaPCM.
- Consertos:
  - YM2151: LFO (velocidade, forma, profundidade AM e PM) e ruído do canal 8 saem como efeitos na ordem do tempo;
    afinação fina exata em 1/64 de semitom (o passo do KF; antes o fino abaixo de 6 cents caía: OutRun/After Burner
    com canais desafinados de propósito ficavam 2-3 cents fora).
  - SegaPCM: a taxa era o dobro (o endereço anda em 8.8: delta/256, não /128) e tudo tocava uma oitava acima; L e R
    exatos (pan 81/82); sample de 8 bits na escala exata (antes bytes saíam 1 abaixo); no modo fiel o delta cru vai
    também em 20xx; no "Para editar" a nota e o E5 saem da tabela do próprio Furnace (delta exato); delta dando a volta
    e delta 0 não travam mais o conversor (laço infinito com altura -Infinity).
  - "Para editar": entre fases da grade quase empatadas, a que tem mais notas no começo exato da linha (antes tudo saía
    com atraso ED05); só VGM.
- Músicas reais de arcade (16, cmparc): 118 de 118 trechos diferentes -> 5 (rufos do SegaPCM a cada 15,9 ms no
  Super Hang-On, sem tique fixo, e o fim girado do loop).
- Regressões: Mega Drive 47/47 a 60/120/250 Hz e "Para editar" como antes; lotes reais sem mudança; PSX 29/29, reverb
  5/5, SNES 34/34; Sewer e Torchkas idênticos nos dois modos; 58/60 VGMs convertem.

## Família OPN e AY: YM2203, YM2608, YM2610, YM2610B e AY-3-8910, ida e volta com todos os efeitos (2026-12-07)
- Projeto de teste novo (opn.js: FM com todos os parâmetros, SSG com tom/ruído/envelope 20-24xx, bateria do YM2608,
  ADPCM-A e ADPCM-B com pan, volume e volume geral 1Fxx), comparador próprio (cmpopn.js: FM nos 6 canais, SSG,
  bateria, ADPCM-A/B pelo conteúdo do sample) e rodar-opn.sh / rodar-opn-reais.sh. regs.js lista escritas para depurar.
- Resultado: 0 diferenças a 60, 120 e 250 Hz nos 5 chips (YM2203 26 seções, YM2608/2610/2610B 35, AY 12).
- 14 músicas reais (Ys II do PC-88, PC-98, Neo Geo, Atari ST): todas idênticas.
- Consertos no leitor/conversor:
  - SSG: relógio certo (YM2203 = clock/2, os outros /4; tocava uma oitava abaixo); modo tom/ruído/envelope, ruído,
    período e forma do envelope em 20-24xx exatos (22xy só quando o registrador 13 é escrito: é o que reinicia);
    volume em degraus de 1,5 dB (antes linear); tabela de altura exata do Furnace; tom acima de 20 kHz conta como
    desligado (período 0 no PC-98 virava uma nota de 15 kHz audível); timbres do SSG agrupados pelo degrau de 1,5 dB.
  - FM: tabela exata de F-num do Furnace também no YM2203/2608/2610 (antes só no YM2612; 2-3 cents fora); relógio
    próprio do VGM em customClock sempre que difere (o PC-98 usa 7,9872 MHz: 0,16% fora mexia em tudo).
  - Bateria e ADPCM-A: volume do canal na nota e o geral em 1Fxx; pan liga/desliga por lado (08xy); o volume geral e
    o LFO vão na hora da escrita (antes só no 1º ataque); efeito global num canal que nunca toca vai para outro do grupo.
  - ADPCM-A/B: os bytes originais vão direto no .fur (profundidade ADPCM-A/B; recomprimir mudava os trechos que
    estouram o limite do chip); sample longo (5 s no YM2610) não é mais cortado em 4 s; o começo sem taxa escrita
    espera a taxa (YM2610 manda 10=80 antes de 19/1A); cada passo do volume conta (0 → 5 sumia).
  - Tique: VGM gravado numa grade própria (PC-98 a 100/s) ou com o tique do driver fora de 60 (PC-88 a 143,35/s,
    Atari ST a 49,665/s) é lido e convertido nesse tique (antes o SSG ia para a grade de 60 e o FM ficava na dele: notas
    até 20 ms fora). Volume do PSG depois do fim do macro conta na escolha da linha (saía até 57 ms cedo).
  - Mais de 8 efeitos numa linha: atraso, legato e fim/pulo ficam primeiro (o legato era cortado e a troca de altura
    virava nota nova).
- Regressões: Mega Drive 47/47 e arcade 49/49 a 60/120/250 Hz; PSX 29/29 (60/120/250), reverb 5/5, SNES 34/34; lotes
  reais do Mega Drive sem mudança (6 e 38); arcade reais 18 → 16; 60/60 VGMs convertem. Dos 60 VGMs da lista, os que
  mudaram (tique novo achado em arcade, PC-98 e Atari ST) soam igual ou melhor (libvgm, espectro por semitom); o Game
  Boy ficou de fora da detecção de tique (a 119,4/s soava um pouco pior).
- Hang-On (arcade, YM2203 + SegaPCM), timbre diferente do player:
  - O FM 3 fica no modo especial (cada operador numa altura: acorde de 4 notas num canal só). O YM2203 agora vai para
    o sistema "Extended Channel 3" do Furnace (FM 3 OP1-OP4), cada operador com a sua nota e o volume certo.
    Antes ficava só uma voz e os outros operadores iam junto na mesma altura.
  - SegaPCM a 8 MHz: o .fur saía com 4 MHz e o delta cru tocava uma oitava abaixo. Agora sai com customClock. Os
    samples ficam na taxa do chip (62,5 kHz; antes eram reduzidos para menos de 48 kHz e tocavam no dobro da velocidade).
  - Resultado: SegaPCM 0/9 seções diferentes; YM2203 1/9. Falta a 1ª nota depois que a música sai do modo especial
    (aos 34 s), que o Furnace não toca. Áudio pela libvgm: semelhança 0,96 → 0,99.

## Tracker soando como o Chiptune Player (2026-12-08)
- Medição: cada música (24 VGMs: arcade Sega/Capcom, Mega Drive, PC-88, PC-98, Neo Geo, Atari ST) tocada no player
  (libvgm) e no Furnace, parte por parte (cada chip ou parte do chip sozinha, os outros calados no próprio VGM).
  Trocar o núcleo do Furnace (ymfm/Nuked/MAME) mudava pouco (menos de 0,2 dB no espectro); o que mudava o som era o
  equilíbrio entre as partes e o volume.
- Núcleos do libvgm dentro do Furnace (extern/libvgm, ponte em src/engine/platform/sound/rgvgm): YM2151 (MAME) e
  YM2612 (Genesis Plus GX), os mesmos do player, padrão para tocar e exportar (opção nova na lista de núcleos;
  configuração antiga passa uma vez para eles). O osciloscópio de cada canal vem de um ymfm que anda junto.
- Conversor: volume de cada chip remedido com esses núcleos (YM2151, SegaPCM, OKIM6295, AY, YM2203/2608/2610);
  SSG dos OPN em relação ao FM pelo ssgVol/fmVol do Furnace, como no libvgm (YM2203: SSG a metade); volumes do
  cabeçalho extra do VGM 1.70 (Ys II do PC-88 baixa o FM e o SSG fica na frente: antes saía 8 dB atrás); o
  cabeçalho 1.70 era lido como relógios de chips que não existem (normalização errada: PC-98 saía 14 dB baixo).
  O AY do libvgm sai todo positivo (nível contínuo): a medida é sem ele.
- Resultado: cada parte a ±1 dB do player (a maioria a ±0,3 dB) e o volume geral a ±0,6 dB nas músicas medidas.
  Ida e volta sem mudança (OPN/AY 0, Mega Drive 0/47, arcade 0/49, PSX 0/29, SNES 0/34, 60/60 VGMs convertem).

## Sega Saturn: SSF no Chiptune Player, chip SCSP no Tracker e exportação SSF (2026-12-08)
- **Chiptune Player** toca .ssf/.minissf (+ .ssflib): Highly Theoretical (Neill Corlett, GPLv3) em WebAssembly
  (`tools/ssf-player`, `rg-ssf.js/.wasm`), 32 vozes com mudo por voz. No wasm o switch de 65536 opcodes do C68K
  despachava errado: virou dois níveis (4 bits de cima primeiro).
- **Chip novo "Sega Saturn SCSP"** (ID 0x53, `platform/scsp.cpp`, núcleo yam do Highly Theoretical em `extern/ht-yam`):
  32 slots, samples de 16 e 8 bits, loops para frente/para trás/vai e volta, 512 KB de RAM (0-FFFh reservados ao
  player). Volume = 255 - TL (0,375 dB por passo). Envelope no instrumento (aba "Saturn": AR/D1R/DL/D2R/RR/KRS,
  EGHOLD, LPSLNK → macros EX1/EX2). Efeitos 10-2C para todos os campos do slot (envelope, LFO, FM entre slots,
  DISDL/DIPAN, envio ao DSP, LPCTL/SSCTL/SBCTL/STWINH/SDIR) e MVOL. O DSP de efeitos vem da música importada
  (configuração do sistema: programa, coeficientes, tamanho do buffer no fim da RAM).
- **Exportar SSF** (ROM → "Sega Saturn SSF"): player 68000 próprio (`export/ssfdrv.s`, m68k-linux-gnu-as), tique
  contado em amostras pelo Timer A com acumulador 16.16, log comprimido com referências aninhadas (`DivExportRG::pack`).
  Armadilhas: `tst` com endereço relativo ao PC não existe no 68000; `stop` com interrupção pendente travava o HT.
- **Importar SSF** (Tracker e Studio): rgrip roda o HT e grava as escritas no SCSP + os samples copiados no key on;
  `vgm-timbres.js` (sat*) transforma em notas, volume, envelope do instrumento e efeitos 10-2C; família 'SCSP' no
  `vgm-fur.js` (nota abaixo do MIDI 0 continua sendo nota: o slide até o fundo parava antes).
- **Ida e volta com todos os efeitos** (`tools/testes/ida-e-volta/rodar-ssf.sh`, `scsp.js` + `cmpssf.js`):
  60, 120, 250 e 500 Hz: 0 diferenças em 37 seções. 1000 Hz: o retrigger 0C01 precisa de 1 linha por tique
  (113 mil linhas) e passa do limite de 65536 linhas do Furnace.
- Falta: testar com SSF de jogos de verdade (o modland não abre daqui; esperando os arquivos no GitHub).

## Modo especial do FM 3 no Mega Drive, YM2608 e YM2610 (2026-12-08)
- O modo especial do canal 3 (cada operador com a sua altura: acordes de até 4 notas num canal) só ia para o Furnace
  no YM2203. Agora YM2612 (Mega Drive), YM2608 e YM2610/YM2610B também vão para os sistemas "Extended Channel 3"
  do Furnace (FM 3 OP1-OP4), com a troca de modo em 18xx.
- O sistema estendido do Furnace começa com o modo especial ligado: se a música toca o FM 3 no modo normal antes de
  ligar o especial, o importador desliga no começo (18 00).
- Furnace (fork): operador do canal estendido que nunca recebeu instrumento usava o instrumento padrão (o Tracker só
  manda o instrumento quando ele muda, e o 18xx com o modo desligado passa pelo canal normal). Agora usa o do canal 3.
- Músicas reais (parecido com o original no libvgm, espectro): Kid Chameleon Woods Area 0,864 → 0,944, Space Harrier
  Lake Side Memory 0,630 → 0,805; Cool Spot, Comix Zone e Kid Chameleon Opening iguais. Acorde sintético de 4 notas no
  YM2612, YM2608 e YM2610: as 4 notas no volume do original (antes só uma). Hang-On (YM2203) igual.
- Regressões: Mega Drive 0/47, OPN 0/26, arcade 0/49.

## As três pendências do VGM (2026-12-08)
- **Hang-On (YM2203): a 1ª nota depois de sair do modo especial do FM 3** — eram dois problemas no Furnace (fork):
  - o 18xx era um efeito "post" (roda depois da nota da linha): a nota entrava no modo antigo. Agora 18xx (canal 3
    estendido e bateria do OPL) vale antes da nota.
  - no modo normal os 4 canais de operador tocam o canal 3 inteiro, e o fim de nota dos operadores soltos na linha
    seguinte cortava a nota nova. Agora só o canal que tocou a nota a termina.
  - E um no conversor: parâmetro trocado até 15 ms depois do KEY ON (Name Entry: MUL do operador 3, 3 ms depois) vai
    para o instrumento da nota; como efeito ele caía na linha da nota e o Furnace o aplica antes da nota (perdia).
    Comparadores (cmpopn/cmpvgm) aceitam o instrumento como ficou até 20 ms depois do KEY ON.
  - Hang-On: as 4 músicas sem diferença (antes Main Theme 1/9 e Name Entry 2/5).
- **YM2151 mais alto no player (Hard Road, Splash Wave, Super Monaco GP 04)**:
  - Hard Road e Monaco 04: era medida. O libvgm deixa passar um nível contínuo que muda nota a nota (abaixo de 5 Hz,
    inaudível); o Furnace tira. Acima de 20 Hz: 0,0 dB.
  - Splash Wave (+1,9 dB): cada canal sozinho bate (±0,1 dB). O jogo liga o canal 3 1 ms depois do canal 1 (44-58
    amostras), e a fase entre os dois muda a soma. O Furnace liga os dois no mesmo tique, e um tique não chega a 1 ms.
    Fica como limite do tracker. YM2151 do libvgm no Furnace: as escritas do tique entram todas na mesma amostra
    (antes uma por amostra).
- **Thunder Force IV e Gauntlet IV (driver fora da grade de 60 Hz)**: Gauntlet IV sem diferença. Thunder Force IV
  (driver no Timer B do YM2612, ~51 Hz, escritas espalhadas no quadro): de 30 problemas em 4 músicas para 7. O resto é
  nota do PSG mais curta que um quadro. A 120 Hz some, mas dobrar o tique sozinho piorou outras músicas (Elemental
  Master), então ficou de fora.
- Regressões: Mega Drive 0/47, OPN 0/26 + 35/35/35 + AY 0/12, arcade 0/49; lote de 20 VGMs do Mega Drive igual ou
  melhor que a versão publicada.

## Família OPL: YM2413 (OPLL), YM3812 (OPL2) e YMF262 (OPL3), ida e volta com todos os efeitos (2026-12-09)
- Testes novos (tools/testes/ida-e-volta): `opl.js` (projeto com todos os efeitos ao extremo, 6 variantes: opll,
  opll-d, opl2, opl2-d, opl3, opl3-d — "-d" = modo bateria), `cmpopl.js` (compara os VGM canal por canal do chip, com
  as 5 peças da bateria), `rodar-opl.sh` e `rodar-opl-reais.sh`. `mkfur.js` escreve instrumentos OPL/OPLL (2 ou 4
  operadores, KSR, sustentar, vibrato, KSL, forma de onda, instrumento de fábrica).
- Leitor do OPL (vgm-timbres.js) refeito no nível do OPN:
  - parâmetros no meio da nota viram efeitos do Furnace (11, 12-15, 16, 1A-1D, 50-55, 57-5A, 5B, 2A; OPLL: 10 =
    instrumento de fábrica); o que não tem efeito (algoritmo, 4 operadores; no OPLL meia onda e sustentar) troca o
    instrumento sem ataque; parâmetro logo depois do KEY ON vai para o instrumento; troca na soltura também.
  - volume seguido pelo TL inteiro (antes os passos abaixo de -40 dB se perdiam); 10xx/17xx (AM/vibrato do chip);
    pan do OPL3.
  - bateria: uma peça por canal (BD, SD, TOM, TC, HH) com o timbre, a altura e o volume dela e o fim de nota real
    (antes notas fixas de 50 ms); modo ritmo ligado/desligado vira 18xx (só quando os canais 7-9 tocam nota com o
    modo desligado: Double Dragon desliga o modo entre as batidas).
  - OPLL: portadora com TL 0 (o volume do canal é à parte: antes as notas com volume baixo saíam mudas); sustentar e
    meia onda no instrumento; altura/volume escritos logo depois do KEY ON (o OPLL liga a nota antes do F-num) e nota
    que começa muda e ganha volume no quadro seguinte (Columns) ficam na nota.
  - deslize abaixo do MIDI 0 continua (bateria descendo até o fim, a 250 Hz).
- Conversor (vgm-fur.js):
  - OPL3 na ordem de canais do Furnace (pares de 4 operadores; a bateria nos 5 últimos — antes no meio).
  - relógio do chip (customClock) e altura exata: a nota e o E5 saem da conta do Furnace ao contrário (tabela em modo
    frequência + escolha do bloco). F-num original que o bloco automático não alcança (acima de 685 no OPL / 342 no
    OPLL e ímpar) usa um instrumento com o bloco fixo (campo "block"): antes até 5 cents fora.
  - EC (corte) numa linha com ED (atraso): o Furnace conta o corte depois do atraso (vale para todos os chips; Doom
    tinha notas curtas 43 ms mais longas).
- Resultado: as 6 variantes sem diferença a 60, 120 e 250 Hz. A 500 Hz ficam as mesmas 3 seções do OPN (o leitor
  limita o quadro a 300 Hz; o IMF do DOS fica em 60).
- Músicas reais (40: Master System FM, Columns do MSX, Wolfenstein 3-D, Doom, OPL3 demos, Ygor G...): de 2706
  problemas para 0 (as 40 sem nenhum). O que faltava para zerar:
  - a altura e o volume do OPL não entravam na conta da perda das mudanças contínuas ao escolher o tamanho da linha
    (o FM do OPN entrava): linhas de 13-16 tiques engoliam curvas (pitch bend do Doom, envelopes do Columns). E no
    modo fiel a perda agora conta também em música curta (abaixo de 200 mudanças; Doom Title Screen). Vale para
    todo VGM.
  - nota cuja altura sai do alcance do bloco fixo (o jogo trocou de bloco no meio dela; Phantasy Star "Cave") troca
    para a variante do instrumento com o bloco certo, sem ataque.
  - driver rápido sem a taxa no cabeçalho (IMF do DOS, Wolfenstein a 700 Hz): se mais de 2% das notas cabem dentro
    de um quadro, procura a grade fina (até 1000 Hz) onde caem KEY ON e KEY OFF; a taxa do cabeçalho vale até 1000 Hz.
  - comparador: altura abaixo de 25 Hz (inaudível) também na bateria; nota que começa muda e sobe o volume nos
    primeiros 50 ms conta como nota.
- Lote de 24 VGMs reais do Mega Drive (rodar-md-reais.sh): igual antes e depois (234 nos dois; nenhuma piora).
- Regressões: Mega Drive 0/47, arcade 0/49, OPN 0/26 + 35/35/35 + AY 0/12, PSX 0/29, SNES 0/34, Saturn 0/37.

## OPM com OKI: YM2151 + OKIM6295 (arcade da Capcom e outros) e YM2151 + OKIM6258 (Sharp X68000) (2026-12-09)
- Testes (tools/testes/ida-e-volta): `arcade.js` ganhou `PCM=6295` e `PCM=6258` (no lugar do SegaPCM: batida, caixa e
  um tom longo a 8000 Hz, com todos os efeitos do OKI ao extremo — taxa 20xx/21xx, pan, corte, troca de amostra no meio);
  `cmparc.js` lê o OKI (comandos B8/B7, ROM 0x8B do 6295, blocos tipo 4 e streams 0x90-0x95 do 6258), modela as 4 vozes
  do 6295 (voz ocupada ignora o comando, fim natural da frase) e compara o som decodificado do 6258 quadro a quadro;
  `rodar-oki-reais.sh` para o lote real.
- Leitor (vgm-timbres.js):
  - 6295: a amostra vai em bytes ADPCM originais (sem recomprimir nem reamostrar; o Furnace toca um byte a mais no fim,
    então tira um); pino 7 (divisor 132/165) vira 20xx; voz ainda tocando ignora o novo comando, como o chip faz.
  - 6258: a taxa (divisor + relógio) vira 20xx/21xx e é lida antes do começo da amostra (o Furnace escreve a taxa depois
    do 0x95); troca de taxa no meio da nota; pan; amostras separadas pela forma inteira (antes pelos 40 primeiros
    bytes: tocava a amostra errada) e com a cauda até o silêncio real (um vale curto não corta mais).
  - relógios do 6295 e do 6258 passam para o conversor.
  - OPM/OPN/OPL: parâmetros logo depois do KEY ON entram no instrumento só dentro de 90% de um quadro (a 120/250 Hz o
    algoritmo do quadro seguinte entrava no instrumento); carga de instrumento no meio da nota (mais de 8 parâmetros)
    troca o instrumento sem ataque.
- Conversor (vgm-fur.js): customClock do 6295 e do 6258; sem reamostrar; grade com tremor (MDX do X68000 a 125 Hz:
  encaixa 0,77) aceita quando a de 60 Hz não serve; na escolha do tamanho da linha (modo fiel), mudança deslocada mais
  de 18 ms do começo da linha conta como perda, e música curta não tem folga; a busca da grade fina (IMF) só é pulada
  quando o tique do cabeçalho foi usado.
- Comparadores: o tempo da nota é a distância até a nota mais perto do outro lado (o pareamento em ordem se perdia
  em notas de 16 em 16 ms e acusava 1000 ms).
- Resultado: 6295 e 6258 sem diferença a 60, 120 e 250 Hz (0/44 cada). Músicas reais (35: Street Fighter II,
  Final Fight, Mortal Kombat, X68000 SSF2/MDX...): de 651 problemas para 0.
- Regressões: arcade 0/49, Mega Drive 0/47, OPN 0, OPL 0 (sintético e as 40 reais), PSX 0/29, SNES 0/34, Saturn 0/37.
  Lote real do Mega Drive: de 234 para 222.

## NES: 2A03 (VGM e NSF) (2026-12-22)
- Testes (tools/testes/ida-e-volta): `cmpnes.js` imita o APU (envelope, sweep, contadores, DPCM) a partir das escritas e
  confere volume, altura, timbre e sample de cada canal a cada 5 ms; `rodar-nes-reais.sh` para o lote; `nsffull.js` faz o
  caminho do NSF (rg-rip -> VGM -> .fur). O DPCM é lido quando o tempo anda, porque o Furnace grava a troca de banco
  depois do disparo, no mesmo instante. Driver acima de 200 Hz acusa diferença que é só da grade de 5 ms (hopeless).
- Leitor (vgm-timbres.js, fmt-import.js):
  - canais ligados no começo (vários VGMs não escrevem o $4015): 82 músicas não abriam.
  - sequenciador de quadros do 2A03 no tempo certo (quartos e meios, sweep, contador linear e de duração).
  - `nesGrid`: acha a velocidade e a fase reais do driver (60,0988 Hz e não 60); NSF com velocidade própria usa a do
    cabeçalho (70, 224, 400 Hz).
  - período exato na tabela de altura; ruído com troca de taxa/modo no meio da nota; envelope do próprio chip vira 15xx/16xx.
  - DPCM com os bytes originais e a taxa na nota; o bloco que vem depois do disparo no mesmo instante é lido antes (a 1ª
    batida saía muda); no NSF, sample que cobre parte de outro por troca de banco é reenviado.
- Conversor (vgm-fur.js): volume exato (macro arredonda para cima, pico na coluna); fim de nota do triângulo; NSF segue
  as mesmas regras exatas do VGM; no NES o período do loop automático é o que tem mais ataques no quadro exato (sobrava
  ou faltava 1 quadro) e a volta é conferida quadro a quadro.
- Resultado nos 634 VGMs do acervo: não abrem 82 -> 1; sem diferença 26 -> 586; problemas 194195 -> 480; tempo diferente
  23,9% -> 0,08%.
- Regressão: 55 músicas de outros chips nos dois modos, .fur idêntico byte a byte (110/110).

## Mega Drive: músicas reais (2026-12-22)
- Lista nova: `lista-md.txt`, 84 músicas (uma por jogo do acervo + Thunder Force IV); `rodar-md-lista.sh`. `cmpdac.js` é novo:
  compara a onda do canal digital (DAC) por trechos de 0,1 s. O `cmpvgm.js` só contava os disparos.
- Leitor (vgm-timbres.js):
  - `mdGrid`: velocidade do driver pelas rajadas de escrita, sem as do DAC. Muitos jogos usam o temporizador do YM2612 e não
    andam a 60 (Thunder Force IV a 85/79/66, Lotus II a 50,3, Columns a 61,25, Intruder Excluder a 64,2); antes iam a 60 ou a
    uma taxa errada (SF II Turbo a 40, Lotus a 41,7).
  - modo especial do FM 3: os 4 operadores ganham nota (só as portadoras tinham, e o timbre saía sem modulação: Super Hang-On,
    Big Boss, Fantasy Area). Os que só modulam vão com `mod: 1` e não viram nota no MIDI nem no piano. Modo especial ligado por
    menos de 3 ms a cada tique (Little Money Avenue) é ignorado.
  - KEY ON com o canal em TL 127 e o volume logo depois, no mesmo tique: é o volume da nota (Lotus II começava muda).
  - DAC em blocos seguidos (`dacBlocos`) quando o recorte não serve: mais de 100 pedaços diferentes (Langrisser II mistura duas
    vozes por programa e não abria: 615 samples), ou uma gravação só para a música toda (Super Monaco GP II deslizava 25 ms).
    Quem já saía em batidas separadas continua assim.
  - bloco de dados 0x40 (amostras compactadas): Mortal Kombat de arcade ganhou a percussão do DAC, que ficava muda.
- Conversor: Mega Drive PAL com o relógio certo (clockSel=1; 16 cents).
- Comparador: LFO desligado não compara velocidade; PSG calado por menos de 1 ms é a mesma nota; não compara depois do fim da
  mais curta; nota de menos de 4 ms no original vira 1 tique.
- Resultado (mesmo comparador nos dois): 369 -> 100 problemas; sem diferença 56 -> 66; nenhuma música piorou.
- Regressões: sintéticos Mega Drive 0/47 (60, 120, 250), YM2203 0/26, YM2608/2610/2610B 0/35, arcade 0/49; 21 músicas de outros
  chips com o .fur idêntico (só o Mortal Kombat mudou, pela percussão); NES igual.

## Mega Drive: FM 6 por baixo do DAC (2026-12-22)
- No chip o DAC só cobre o canal 6: a tecla do FM continua presa e a nota volta a soar quando o DAC desliga. No Furnace a
  batida soltava a tecla e a nota sumia até o próximo ataque (Lotus II: 60% do tempo; Creepy Clock, de Wiz 'n' Liz: 44%).
- Fork (genesis.cpp): com nota de FM ativa, a batida não solta a tecla (`fmUnder`); legato (EAxx) para um instrumento de FM
  desliga o DAC e a nota volta sem ataque. No Furnace oficial o projeto abre, só que essa nota não volta.
- Leitor: evento `volta` quando o DAC desliga por mais de um quadro com a tecla presa. Nota atacada durante a batida entra com
  ataque quando o DAC desliga. Conversor: o que acontece com o FM 6 durante a batida não vai para o canal (um OFF ali
  calava a batida); a `volta` conta na escolha do tamanho da linha; os blocos do DAC não passam por cima dela.
- `cmpfm6.js`: o que se ouve no canal 6 a cada 5 ms. Nas 84: tudo dentro de 0,2% do tempo. O cmpvgm usa isso para os OFF do FM 6.
- Totais com este comparador: 372 (conversor antigo) -> 103 -> 73. Sintéticos em zero, outros chips idênticos (44/44).

## Mega Drive: acervo inteiro (2026-12-22)
- `rodar-md-acervo.sh`: as 1.663 músicas (uns 35 min), uma linha cada; `resultado-md-acervo.txt` é o último resultado.
- Efeito 2Fxx (fork): nota de FM no canal 6 por baixo da batida, sem mexer no DAC (sample, taxa e volume guardados). O leitor
  manda `sob` para a tecla apertada com o DAC ligado; o conversor só usa se a nota chega a ser ouvida, num tique livre. No
  Furnace oficial o 2Fxx não existe: a nota cortaria a batida.
- `mdGrid`: aceita pico isolado (Sunset Riders, 116,1 Hz: trêmulos de altura saíam pela média em 25-55% do tempo), driver que
  escreve quase sem parar (Verytex, 138/123 Hz) e encaixe de 0,8 para cima; abaixo disso o Thunder Force IV piorava.
- Percussão do DAC com pan (Alien 3): o B6 escrito com o DAC ligado vira 08xx mesmo sem nota de FM.
- Fim de sample com nota presa por baixo não solta a tecla (Puggsy); reapertar tecla já presa não é nota nova.
- Thunder Force IV: o Timer B não muda dentro da música; o que resta lá são notas isoladas, não troca de tempo.
- Medidores: cmpfm6 e cmpdac descontam o atraso constante do começo.
- Android: a barra da notificação voltava ao começo (a capa animada reenviava a posição gravada no início da música) e não
  existia nos formatos do motor web (`rgUltPos`).

## Mega Drive e arcade: 2ª rodada (2026-12-22)
- Ruído do SN76489 afinado pelo canal 3 (modo 3): o leitor só mandava a altura no ataque. Evento novo `nzf` (só o Tracker usa).
- L e R desligados (B4 = 0): no Furnace 0800 no YM2612/2608/2610 quer dizer os dois lados, e a nota calada soava (TMNT Hyperstone
  Heist, Top Gear 2). Agora vai com volume 0 enquanto durar.
- FM 3: ao trocar entre o modo especial e o normal o lado é escrito de novo; a nota do modo especial não manda mais o LFO do
  instrumento por cima das trocas na hora certa (Kid Chameleon).
- Blocos do DAC: a sobra de menos de um tique fica no bloco anterior (o disparo dela calava o FM 6; Alien 3, Stage Five).
- YM2151: troca com mais de 6 parâmetros vira troca de instrumento (8 colunas de efeito não cabiam: envelope errado em 8 notas da
  Battle Field do Golden Axe de arcade); troca de timbre na mesma linha do OFF vai para a linha seguinte (apagava o fim da nota:
  até 1 s a mais na Death Adder).
- Régua (cmpvgm.js), o que deixou de contar: até 2 cents de média (arredondamento da tabela de notas), FMS/AMS que entra até 45 ms
  depois do ataque, nota de até 10 ms trocada por outra na mesma rajada, nota do FM 6 inteira debaixo da batida, silêncio dos dois lados.

## Altura parcial: .dmf e .fur antigos desafinados no Furnace novo (2026-12-22)
- Achado pelo Luciano (BlueElectric05): o Furnace oficial novo tem o mesmo defeito. O commit 29929beea (2025-10-22, "remove partial
  pitch linearity") tirou o modo 1 de linearidade, usado por todo .dmf e pelos .fur gravados nele; o valor 1 passou a ser o modo linear
  e os deslizes (01/02/03/E1/E2) andam em semitons em vez de unidades do chip. Acid Rain: FM 5 fora em 173 de 208 s.
- Fork: `rgPartialPitch` (compatFlags), com `linearPitch` = 0. Ligado no .dmf e no .fur de versão < 237 com linearPitch = 1. A conta é a
  da 0.6.8.3 (`DivPitchTable::rgPartialGet`), inclusive o EFxx (afinação geral). Aparece em Compatibilidade > Altura > Parcial.
- Modo de sample antigo (17xx) no YM2612: vira 2F10/2F11 (DAC desliga/liga na hora); a batida "Legacy Samples" toca na taxa do sample
  e não mexe na altura do FM 6. Constante de afinação 9440540 nas músicas desse modo.
- Conferência contra o programa oficial 0.6.8.3: BlueElectric.dmf com todos os registradores iguais; nas outras do acervo sobra só
  arredondamento de 1 unidade. O TL da Acid Rain difere do 0.6.8.3 porque o nosso segue o VGM do DefleMask (f93d05633).
- Um .fur antigo que já foi aberto e SALVO no Furnace novo perdeu essa informação: ligar "Parcial" à mão.

## Auto volume (2026-12-22)
- Faixa sem ganho no ganhos.json: o player media só 30 s. Lights of are Minds começa baixa: ganho 14,5 dB em vez de 11,2 e o som
  saturava. Mede até 4 min de música (no máximo 4 s de espera) e, se não couber, deixa folga. Chave do ganho guardado: rgAgcR.
- medir_volume.py mede também os módulos de tracker. O som do Dn-FamiTracker não mudou (idêntico ao de novembro).

## Mega Drive do DefleMask: canal 3 expandido e o resto (2026-12-22)
- Achado pelo Luciano: "chimbal" na Acid Rain (ordem 2, linha 48) e notas estranhas no canal 3 da Blue Electric. O Furnace, inclusive o
  0.6.8.3, nunca tocou o .dmf igual ao DefleMask. Gabarito: os .vgm que o DefleMask exportou na época (mesma pasta do acervo).
- Vale só para Mega Drive (YM2612 / YM2612_EXT + SN76489) vindo de .dmf, ou .fur salvo de um .dmf: `compatFlags.rgDefle()`. É decidido ao
  abrir, não vai no arquivo. Conferido: 178 de 190 projetos do acervo byte a byte iguais; os 12 que mudam são .dmf de Mega Drive.
- Regras medidas nos .vgm:
  - 12..-15.. sem valor não faz nada (o Furnace punha TL 0: o chimbal). Valor acima do limite vai para o limite (1126 = 7, 1D33 = 1F).
  - 12xx-15xx numa portadora grava o nível cru, sem o volume; mudança de volume e nota depois de OFF voltam ao nível do instrumento;
    repetir o mesmo volume não regrava nada (`rgTLfx`). Volume arredonda para cima (`ceilVolumeScaling`).
  - 0A11 (dois lados) para o deslize de volume. O Furnace seguia baixando até o canal sumir.
  - Deslize no FM: o dó é o limite da oitava. Chegar nele (<=) já troca; nota dó descendo troca na hora, subindo espera um tick; no
    fundo e no topo da escala o deslize acaba sem gravar. No SN76489 também espera um tick em cada dó.
  - Notas: 644 682 723 766 811 859 911 965 1022 1083 1147 1215 (arredonda; o Furnace corta).
  - Vibrato: fase 0,1 rad x velocidade por tick, do zero na nota (0400 e 03xx não recomeçam); amplitude no FM 4,56 unidades de F-Num por
    ponto, no SN 6,65/128 de semitom por ponto até 77/128; com ele ligado o dó desce para a oitava de baixo.
  - Arpejo: contador que anda desde o começo da música e só espera no tick de cada nota.
  - Feedback do canal 3: o do último operador que trocou de instrumento. 0Cxx no legato não ataca no tick da linha.
- Resultado contra o .vgm: Acid Rain, nível e timbre 128 s -> 0; Blue Electric 1.242 s -> 16 s (10 s são o LFO do FM 6 com o DAC por cima,
  que não se ouve). Altura do FM: zero diferença nas duas, menos 0,5 s no FM 2 da Acid Rain (arpejo durante o 03xx).
- Medidores: tools/testes/deflemask (nivel.py, altura.py, quadrados.py). `furnace -furout x.fur y.dmf` salva .fur pela linha de comando.
- O player pedia rg-furnace.wasm com número de versão separado do .js, e ele não subiu na publicação anterior: agora é um só (FUR_V).

## Mega Drive no "Para editar": efeitos como um músico escreveria (2026-12-22)
- Ideia do Luciano: usar os projetos do BlueElectric05 (com o VGM exportado na época) como gabarito. Só YM2612 com ou sem SN76489 e só no
  "Para editar"; no fiel e nos outros chips o .fur sai igual (50 e 69 músicas conferidas byte a byte).
- `edFM` em tools/vgm-fur.js: grade escolhida pelas notas e pelo resto (OFF, volume, lado, começo de deslize); altura parcial no .fur
  (01/02/03 andam em unidades do chip); `edEscreve` simula o Furnace linha a linha e fica com o mais barato entre manter o deslize, mudar a
  velocidade, parar, 03xx até a nota ou nota em legato; `edVolume` (0Axy); `edTimbres` (instrumentos quase iguais viram um, com 12xx etc.).
- `edAcerta`: a grade encosta notas no começo da linha depois do edPrepara; sem isso saía uma nota a mais (Kids in Battle, Not Much Time).
- 84 músicas: tempo com altura fora >20 cents 1.962 -> 1.738 s, efeitos 215 mil -> 183 mil, diferenças 1.468 -> 1.337. Acid Rain: 145 -> 43
  instrumentos, som 1,57 -> 0,75 dB por faixa; Blue Electric: 130 -> 58, 1,23 -> 0,80 dB, mesma linha do autor (3/2 tiques).
- Ainda fracas: Fuze, Little Money Avenue e Boss Theme 1 (motores rápidos).

## XGM, XGM2 e XGC (SGDK, Mega Drive) (2026-12-22)
- 24/12: `.xgc` do XGM 1 guarda os samples 3 quadros antes (2 em PAL; memória de PCM do driver): `alinha()` junta de novo. 36 músicas pelos
  conversores oficiais: laço, duração e estado do chip iguais entre .xgm, .xgc e VGM. Aceita também `.xgm2` e compilado dentro de `.xgz`.
- 24/12: `.xg2` = XGM2 compilado (sem a marca "XGM2"), aceito em tudo. O laço do XGM2 compactado se perdia (a conversão do endereço tinha caído
  dentro de um comentário no `fecha`); 14 músicas pelo xgm2tool: laço igual com e sem compactação e igual ao do VGM.
- `tools/xgm.js` (vira chiptune-player/rg-xgm.js e entra no vgm-midi.js): refaz o driver do Z80 e entrega um VGM ao libvgm e ao Tracker.
  Tipos: .xgm, .xgc (compilado), .xgz (gzip), XGM2 (.xgm) e XGM2 compilado (.xgc, com LZ), com várias faixas e textos GD3/XD3.
- PCM: XGM mistura 4 canais a 14 kHz, XGM2 3 a 13,3 kHz (ou metade). A soma satura a cada canal, como no driver; com um sample só o VGM
  aponta para o sample original (0xE0), com mais de um a mistura vai para o banco. Prioridade: maior ou igual troca.
- O xgm2.txt do SGDK diz que o deslocamento do LZ vem antes dos literais; o empacotador grava depois, e negativo. Segue o empacotador.
- Sample atravessando a volta do laço: o laço é escrito duas vezes (senão, uma).
- Conferência (tools/testes/xgm, músicas do acervo passadas pelo xgmtool/xgm2tool): XGM e XGC com zero registrador diferente do conversor
  oficial; XGM2 só com escritas 1 quadro antes ou depois (o próprio conversor adianta). Volume no player a 0,2 dB do VGM.
- **Tracker: sistemas `YM2612 with 4 PCM (XGM)` (0xFA) e `... Extended Channel 3 ...` (0xFB)**: FM 1 a 6 e PCM 1 a 4 em colunas próprias; o de canal 3
  expandido tem também a coluna CSM. No genesis.cpp: `rgXgm`, `rgPcm0/rgPcm1` (faixa dos canais de sample; DualPCM = 5 e 6, XGM = 6 a 9) e `rgPcmRate`
  (14000; com a opção XGM2, clock/576). Satura a cada canal somado; sem sample tocando o DAC desliga e o FM 6 soa, como no driver. CSM e XGM convivem
  no console (o driver não usa o Timer A); o XGM2 usa o Timer A para os samples.
- VGM desses sistemas: a mistura sai pronta no DAC (o VGM só tem um). `.xgm` (export/xgm.cpp): cada canal separado; o driver não tem volume, altura nem
  laço de sample, então cada combinação usada vira um sample pronto (até 63); também aceita o Mega Drive comum. 50/60 Hz: outros tiques vão ao quadro
  mais próximo, com aviso.
- Importação: `RGXGM.pcm()` entrega os toques por canal, sem a mistura (`parse` com `pcm4: true`, só o Tracker usa).
- Conferência (tools/testes/xgm: faz4.py espalha os toques pelos 4 canais; pcmcmp.js compara os toques e os samples; dac.py compara a mistura):
  XGM -> Tracker -> .xgm: todos os toques no mesmo canal e quadro e samples iguais no modo fiel; mistura do VGM com correlação de 0,998 a 0,9999.
  O .xgm nosso compila no xgmtool oficial. 190 projetos .fur/.dmf idênticos ao motor anterior; importação de VGM: 111/111 (fiel) e 79/79 (editar)
  idênticas fora as de laço desde o começo.
- Música que se repete desde o começo (laço = duração) entrava no Tracker sem repetição (FFxx no fim); agora volta ao começo. Vale para todo VGM.
- Não testado: .xgm de jogo de verdade e o console real.

## Voz gravada → CSM (YM2612, canal 3) (2026-12-22)
- `tools/voz-csm.js` (vira chiptune-player/rg-voz.js; no Tracker roda num Worker, botão 🎙 Voz): microfone ou arquivo → projeto .fur.
- Altura: autocorrelação + melhor caminho (vira a nota da coluna CSM, Timer A). Formantes: análise-pela-síntese, com o espectro exato de 4 senoides
  que decaem e recomeçam a cada período; o decaimento é a soltura do envelope (RR 7, KS 3: taxa = 4·RR+2+keycode). Sopro: ruído do SN76489 afinado pelo canal 3.
- Os 4 operadores e o CSM ficam ligados o tempo todo (EAFF); silêncio é volume 0. Sistema comum: YM2612 CSM (0xC1); com a opção XGM, 0xFB.
- Conferência (tools/testes/voz, 3 gravações reais em inglês): prévia e motor dão a mesma diferença para a gravação (5,1 a 5,3 dB por banda; nas vogais
  3,6 a 4,6 dB). VGM e .xgm com registros idênticos. Um reconhecedor simples (PocketSphinx) acerta só palavras soltas: soa como robô, não como gravação.
- Não testado: voz em português e o console real.

## SnoozeTracker: SN76489 com amostras e wavetables nos 4 canais (2026-12-28)
- Fonte: https://github.com/tEFFx/SnoozeTracker (MIT, Erik Thomasson Forsberg). Opção `rgDac` no sistema SN76489 ("Amostras e wavetables em todos os
  canais"), desligada por padrão: com instrumento Amostra Genérica (amostra ou wavetable de 32x16) o canal de tom fica no período 1 e o volume vira o DAC.
- Canal de ruído: o registro é reescrito antes de sair o primeiro 1, então a saída fica parada em 0. Só soa nos emuladores de saída bipolar (libvgm e
  quase todo player de VGM); no MAME, no Nuked e no console fica mudo. O nosso motor soma meio volume para soar igual ao VGM. O SnoozeTracker reescreve
  o registro a cada amostra (6,6 milhões de escritas); aqui é a cada ~4,6 ms, com o mesmo som e VGM 7 vezes menor.
- VGM: fillStream também fora do modo direto (vgmOps.cpp), 44100 Hz. `.tfm`: fileOps/snooze.cpp lê o NRBF do .NET; separado do TFM Music Maker pelo conteúdo.
  Nas amostras o SnoozeTracker pula o primeiro valor das tabelas e um ciclo da nota no começo da amostra (repetido na importação).
- Studio: rgf_vgm devolve XM (tipo 2) quando a música é toda de amostras.
- Conferência (Kaminari, .tfm x .vgz do autor): mesma duração, atraso fixo de 14 ms, correlação média de 0,974 / 0,987 / 0,980 / 0,986 nos 4 canais, volume
  a 0,1 dB no player. .fur salvo e reaberto: VGM idêntico. 325 projetos .fur/.dmf com VGM idêntico ao motor anterior. 120 .tfm estragados de propósito: nenhuma queda.
- Ondas (pulso com PWM, serra, triângulo, seno) testadas só trocando os instrumentos da Kaminari. Deslizes e vibrato são em Hz no original: aproximados.
  Ficam de fora os efeitos 40 (velocidade do PWM) e FF (escrita direta). Abrir o VGM com esse truque não recupera as amostras.

## SN76489 com amostras, segunda parte (28/12/2026)
- rgDac liga sozinho quando se cria, escolhe ou toca um instrumento de amostra e só o SN76489 poderia tocá-lo (DivEngine::rgEnableSmsSamples); sistemas prontos do Master System e do Game Gear com a opção ligada. Com a opção desligada, o canal deixa de se oferecer para instrumento de amostra (antes a nota do Mega Drive podia cair no PSG).
- VGM: amostra (com o volume aplicado) uma vez só num bloco de dados (banco 0x3E) e tocada por stream (0x90-0x95); o reset do ruído também. Kaminari: 4,8 MB -> 219 KB, mesma energia por faixa de frequência. "Direct stream" ligado mantém o jeito antigo, escrita por escrita (para player de hardware sem stream).
- Editor de samples: a onda saía preta no WebGL 1 (textura fora de potência de dois sem CLAMP_TO_EDGE).
- Abrir de volta no Tracker/Studio o VGM com esse truque ainda não recupera as amostras.

## SN76489 com amostras no Mega Drive (28/12/2026)
- 26 sistemas prontos novos: YM2612 normal, canal 3, CSM, DualPCM, XGM e XGM2 (com e sem canal 3/CSM), com e sem Mega CD, com o PSG normal ou com rgDac.
- rgEnableSmsSamples(ins, chan): no modo de edição, a nota de amostra escrita num canal do SN76489 liga o rgDac daquele chip, mesmo com o YM2612 na música.
- VGM: o modo direto que o XGM exige não vale mais para o SN76489 com rgDac, que sai em streams (Kaminari + XGM: 7,2 MB -> 2,7 MB).
- Conferência: Kaminari no PSG + FM/canal 3/CSM/PCM nas 9 variantes, escritas do PSG idênticas às da música sozinha. 235 projetos com VGM idêntico ao anterior.
- O formato .xgm não leva essas amostras (a exportação avisa).

## Volume do PSG ao lado do YM2612 (29/12/2026)
- Medida: um tom de cada chip no maximo. Genesis Plus GX -9,1 dB (PSG em relacao ao FM), libvgm -9,1 dB, Tracker com 0,5 -12,0 dB, VGM que o Tracker exportava -4,6 a -7 dB.
- Sistemas prontos do Mega Drive e projeto inicial: SN76489 em 0,68 (era 0,5). Projetos ja salvos guardam o volume deles.
- VGM: com YM2612 na musica, o cabecalho leva o SN76489 com 1,6/0,68 em vez de 4,0: o VGM soa como o Tracker. Sem YM2612 (Master System) nada muda.
- Importador (vgm-fur.js): SN76489 ao lado do YM2612 x1,25 (0,544 -> 0,68); conferido em musicas de jogos.
- Falta: rg-furnace.wasm do player web (so o "baixar VGM" de projeto) ainda e' o anterior. DMF continua em 0,5, como no DefleMask.
- Wavetable no PSG (rgDac) soa 2 oitavas acima da nota escrita; e' assim desde a importacao do SnoozeTracker.

## 29/12 - Volume do VGM de Mega Drive igual ao do projeto
- O volume geral (byte 0x7C) agora sai da conta do libvgm ao contrario (soma dos chips, faixa 0x180-0x300, ganho 1,25), so quando
  o projeto tem um YM2612 e no maximo um SN76489. Antes o VGM saia de 1 a 6 dB baixo. Medido: 10 combinacoes de volume, ate 0,11 dB;
  10 projetos, ate 0,8 dB; o resto do arquivo nao muda.

## 29/12 - Osciloscopio por canal dos projetos no player
- rgf_scope_render/out/seek (rgplayer.cpp) e DivEngine::rgPlayScope: onda de cada canal a partir dos osciloscopios dos chips, numa
  passada, com a escala e o sinal acertados pelo som do chip. Worker (web) e --rg-canais (programa) usam. Ate 1 dB do canal sozinho
  no Mega (ruido: 4 dB). O auto volume do player ficou so para o acervo (Chiptunes/ do repositorio).
