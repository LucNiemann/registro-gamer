# Lista de tarefas — Registro Gamer / Chiptune Player / Chiptune Studio

Anotado em 2026-12-14 a pedido do Luciano, para voltar depois sem perder o fio.
Detalhe técnico de cada passo do Tracker: `tools/furnace-fork/PROGRESSO.md`.

---

## 1. Tracker / Chiptune Studio — importação dos formatos originais (ida e volta)

Princípio: todo formato passa pelo Furnace. 1º importar com perfeição, 2º exportar com perfeição.
Cada família é testada com um projeto sintético com todos os efeitos ao extremo (importar → exportar → importar
de novo e comparar), depois com músicas reais do acervo. Os testes ficam em `tools/testes/ida-e-volta/`.

### Ordem combinada (2026-12-22, noite)
1. [x] XGM com 4 canais de PCM no Tracker (importar, VGM e .xgm).
2. [x] Conversor "gravação → voz CSM" dentro do Tracker (botão 🎙 Voz). Falta o Luciano testar com a voz dele.
   - [x] Também nos outros Yamaha com CSM que o Tracker tem: YM2203, YM2608, YM2610 e YM2610B (escolha do chip na janela).
   - [ ] YM2151 (OPM) e OPL (YM3526/Y8950/YM3812) também têm CSM, mas o motor do Furnace não: precisa mexer no motor.
   - VU: papel verde na skin Chiptune Player e azul-arroxeado na skin Chiptune Studio, só no player (não no Studio).
3. [ ] Voltar ao modo "Para editar" das trilhas em VGM do Mega Drive, com os projetos do BlueElectric05 como gabarito: menos efeitos, mais precisos.
   Mais fracas: Fuze, Little Money Avenue e Boss Theme 1. (Acid Rain e Blue Electric em .dmf: aprovadas pelo Luciano, sem defeito.)

### Feito em 2026-12-26
- [x] PlayStation 1 com a OpenBIOS (BIOS livre, MIT) no lugar da original: site, programa, Android, Play Store, importação do Tracker e do Studio.
  417 de 417 PSF do acervo com a mesma energia da versão antiga (correlação >= 0,98). Fonte: `programa/motor/openbios` no chiptune-player. O PS2 (PSF2) continua com a do IOP: não há livre.
  O PSF saiu do rg-rip.js (a BIOS foi zerada lá dentro) e passou para o rg-rip2.js; saíram backend_psx.js/psx.wasm.
- [ ] Osciloscópio por canal do PSF no site (no programa já tem).
- [x] `.dmf`/`.fur` estragado por FTP em modo texto (os 0D antes de 0A ou de outro 0D sumiram; achado em 4 arquivos do Solomonster no Modland):
  o motor conserta ao abrir, no player e no Tracker (`rgConserta` em `fileOpsCommon.cpp`). 1 byte perdido: acha sozinho pelo adler32; mais de um: tabela
  `rgConsertos` com as posições (achadas aqui pela estrutura do DMF, pela suavidade dos samples e pelo adler32).
- [x] DOWNLOAD baixa qualquer formato, com ou sem tag; editor de tags à parte (`tags.html` + `rg-tags.js`): vários arquivos de uma vez, capa, grava no próprio
  arquivo (programa e Chrome/Edge) ou baixa a cópia (celular e Firefox).
- [x] Pacotes 7z/zip do Online Archive por partes (pedido de faixa HTTP): só a lista e a música que vai tocar, no programa (`Faixas` em online.rs) e no site
  (rg-online.js + Worker, parâmetro `r`). Em 7z sólido a faixa precisa do que vem antes dela no bloco. lha e servidor sem faixas: pacote inteiro.
- [x] Online Archive : 14 acervos lidos direto do site de cada um, no programa (PC e Android).
  `player/rg-online.js` lê as páginas; `programa/src-tauri/src/online.rs` baixa, guarda (até 2 GB) e abre 7z/zip/lha.
  A Busca avançada procura em todos (Modland e HVSC pela lista completa; JoshW pela letra da primeira palavra).
  Conferido só com páginas de exemplo: falta o usuário testar com os sites de verdade.
- [x] Online Archive no site, pela ponte do Worker (`tools/rg-stats/rg-stats-worker.js`, rota `/on`; `/on?diag=1` mostra quem responde).
  Pacotes 7z/lha no navegador: `tools/pacote` (rg-pacote.wasm). Depende de o usuário colar o Worker novo no Cloudflare.
- O acervo do chiptune.app (Matt Montag) saiu de vez, a pedido: o servidor dele recusa os pedidos.
- [ ] Do ZXTune, o que ainda falta aqui: vgmstream (som gravado dos jogos: PS2, GameCube, Wii, PC...), formatos do ZX Spectrum
  (STC, STP, PSC, ASC, SQT, FTC, GTR, PT1, PT2, AYC, TurboSound, TFC/TFD), capas de disco, toque de celular.
- [x] Volume de cada canal (0 a 200%) no player, além do mudo, em todos os formatos com canais separados, inclusive SSF e USF:
  site, celular e programa. Um controle embaixo de cada canal, com setinha própria (VOLUMES) para abrir e fechar, separada da de CANAIS; começa fechado; duplo clique volta a 100%; vai junto na exportação em WAV.
  Alterações nas bibliotecas: `tools/rg-motor/alteracoes/*-volumes.patch`; no Furnace: `rgf_gain` em `src/rgplayer.cpp`.
- Não conferido com música de verdade: Organya, klystrack e PMD; o SNSF de teste era silencioso.
- Ideia: pan por canal.

### Feito em 2026-12-23
- [x] VU meter (ponteiros L/R, luz de pico e nível de cada canal) ao lado de BARRAS e NOTAS: site, celular, programa de PC e Android.
- [x] Android (APK do site): "Abrir arquivo" abre o seletor de arquivos do sistema, não a lista de pastas.
- [x] Windows: MSI também em português.
- Motor nativo que falta: só bytebeat (XGM feito em 24/12: vira VGM no rg-nativo.js) e FamiStudio (.fms, não toca em lugar nenhum).
- Estudo do ZXTune (código aberto, LGPL 3): 14 catálogos online de terceiros + servidor de cópia próprio. Ideias para nós: rádio
  (faixas sorteadas), usar a música como toque do celular, ler dentro de .zip/.7z/.rar, pausar quando o fone sai (Android) e ligar ao equalizador do Android.

### Onde paramos

**OPM com OKI ficou pronto em 2026-12-09** (é o "PCM da OKI" que ficou na memória):
YM2151 + OKIM6295 (arcade da Capcom e outros) e YM2151 + OKIM6258 (Sharp X68000).
- Sintético: 0 diferenças em 44 a 60, 120 e 250 Hz, nos dois chips.
- 35 músicas reais (Street Fighter II, Final Fight, Mortal Kombat, X68000…): de 651 problemas para 0.

**NES (2A03) ficou pronto em 2026-12-22**, com os 634 VGMs do acervo:
- Antes: 82 nem abriam, 26 sem diferença, 23,9% do tempo diferente em média.
- Agora: 1 não abre, 586 sem nenhuma diferença, 0,08% em média.

**Mega Drive, músicas reais, em 2026-12-22**: lista nova com 84 músicas (uma por jogo do acervo mais Thunder Force IV,
`lista-md.txt`): de 372 para 73 problemas, 68 das 84 sem nenhuma diferença (antes 56). Falta o que está em Pendências.

**2ª rodada (2026-12-22, noite)**: acervo inteiro (1.663): 1.547 sem nenhuma diferença (antes 1.437). Parte disso é a régua, que deixou
de contar o que não se ouve (ver PROGRESSO.md). O que era erro de verdade e foi corrigido: ruído afinado pelo canal 3, canal calado
(L/R desligados) que soava, lado e LFO no FM 3 especial, FM 6 da Stage Five (Alien 3), envelope e fim de nota no YM2151.

Próxima: SN76489 sozinho (Master System), PC Engine e Game Boy.

### Formatos novos na importação (2026-12-16)
- [x] GYM (Mega Drive, também GYMX e GYMX comprimido) e DRO (DOSBox, v0/v1/v2): viram VGM. Testados (DRO do AdPlug; GYM feito de um VGM do acervo).
- [x] MDX (X68000): mdxmini no rg-rip2.js (ganchos em tools/mdx-rip), YM2151 + ADPCM do PDX no OKIM6258. Testado com Xevious, Dracula, Sonic (mdxtools).
- [x] MO3: rg-mo3.js (libopenmpt 0.7.22 com o SaveIT ligado) → IT. Testado com dannyelf_ll.mo3 (unmo3).
- [x] SNSF: extrator pronto (Snes9x com gancho no S-DSP, mesmo registro do SPC); testado com SNSF de verdade.
- [x] MUS (Sidplayer do C64): vira PSID com o player do Sidplayer; o player roda e escreve no SID; testado com músicas de verdade.

### Famílias já checadas na ida e volta (sem diferença)

| Família | Chips | Sintético | Músicas reais |
|---|---|---|---|
| SNES | SPC700/S-DSP (SPC, SNSF) | 34/34 | Torchkas, Sewer Surfin' etc. |
| PlayStation | SPU (PSF), com reverb | 29/29, reverb 5/5 | conferido no acervo |
| Sega Saturn | SCSP (SSF) | 0 diferenças / 37 | falta testar SSF de jogos de verdade |
| Mega Drive | YM2612 + SN76489, DAC, FM 3 especial | 0/47 | 84 reais: 372 → 73, 68 sem diferença |
| Arcade Sega | YM2151 + SegaPCM | 0/49 | Golden Axe, Hang-On, After Burner II |
| OPN e AY | YM2203, YM2608, YM2610, YM2610B, AY-3-8910 | 0 (AY 0/12) | 35/35/35 |
| OPL | YM2413 (OPLL), YM3812 (OPL2), YMF262 (OPL3) | 0 | as 40 reais sem diferença |
| OPM com OKI | YM2151 + OKIM6295 / OKIM6258 | 0/44 | 35 reais: 651 → 0 |
| NES | 2A03 (VGM e NSF) | não foi feito | 634 reais: 586 sem diferença; NSF: 15 arquivos quase todos em 0 |

### Pendências dessas famílias
- Mega Drive, lote real (73 problemas em 16 músicas):
  - **Acervo inteiro (1.663 músicas, 2026-12-22): 1.437 sem nenhuma diferença; 1.200 → 1.001 diferenças; FM 6 errado em mais de
    1,5% do tempo: 123 → 76 músicas.** Resultado por música em `resultado-md-acervo.txt` (`rodar-md-acervo.sh`). Onde mais sobra:
    Batman and Robin, TMNT Hyperstone Heist (LFO, ruído), Kid Chameleon, Lotus II, Top Gear 2, El Viento, Mega Man Wily Wars.
  - Fantasy Area: pan e algumas trocas do modo especial do FM 3. Big Boss e Beach Music: LFO trocado no meio.
  - Title Theme (ruído pela frequência do canal 3), Batman Forever, Elemental Master, Kids in Battle, Mortal Kombat.
- Thunder Force IV: o tempo é o do Timer B e muda de música para música (85, 79, 66 Hz): agora é achado sozinho. Ficam 5 problemas
  (Fighting Back e Metal Squad), onde o tempo não encaixa numa grade só.
- Splash Wave (YM2151): +1,9 dB. Ficou como limite do tracker (fase de 1 ms entre canais).
- Modo "Para editar": avaliar com músicas reais.
- NES: PCM direto pelo $4011 não é importado (Battletoads "Title"/"Level Complete", "20 Pause Beat"); sweep do hardware
  anda a 120 Hz e o tracker a 60 (jingles curtos); limite de 255 instrumentos ("36 Ending (OST Edit)"); sequenciador de
  5 passos não é imitado; falta o projeto sintético e conferir a exportação para NSF.

### Famílias que ainda não passaram pela ida e volta completa (candidatas para a próxima)
- **Expansões do NES**: VRC6, VRC7, N163, MMC5, FDS e Sunsoft 5B. Importam; o VGM do Furnace não leva todas, então a
  comparação tem de ser pelo NSF exportado.
- **Game Boy**: GBS / VGM DMG.
- **SN76489 sozinho**: Master System, Game Gear.
- **PC Engine**: HuC6280 (HES).
- **MSX**: SCC (K051649) + PSG + OPLL (KSS).
- **Commodore 64**: SID.
- **Atari**: POKEY (SAP).
- **Game Boy Advance** (GSF) e **Nintendo DS** (2SF).
- **Outros PCM de arcade e Sega CD**: QSound (Capcom CPS2), RF5C68 (Sega CD), Namco C140/C352, K054539…
- OPL4 (YMF278B): fica de fora (ROM da Yamaha com direitos autorais).

### Outras pendências do Tracker
- Dn-FamiTracker: efeitos novos.
- OpenMPT: mais chips no modo fiel (ondas de PCE, SCC, Game Boy, pulsos e ruído virando samples).
- Soundfont dos MIDIs: trocar o gmgsx-plus.sf2 por GeneralUser GS ou FluidR3. Aguardando decisão do Luciano.

---

## 2. Chiptune Player — programa (Windows, Linux, Android)

Repositório: LucNiemann/chiptune-player, pasta `programa/`. Compila sozinho pelo GitHub Actions.

### Pronto
- Som nativo (C/C++) para VGM, NSF, SPC, GBS, HES, AY, SID, MOD/XM/S3M/IT, MDX, V2M e MIDI.
- Abrir música com duplo clique.
- Atualização automática pelo GitHub Releases (chaves cadastradas).
  Cada build sai como 0.1.<número>; `programa/publicar-versao.py` monta o latest.json; novidades em `programa/novidades.txt`
  (mudar antes de cada build). Teste real no Windows: Actions → Testar instalador (0.1.0 → 0.1.61 passou em 23/12).
- SID/GSF/2SF abriam devagar: a medida de volume rodava inteira antes de tocar, na linha da janela. Agora mede 0,25 s, toca, e o
  resto vai num processo à parte (`--rg-volume`). Osciloscópio por canal do PC: `programa/src-tauri/src/canais.rs` (`--rg-canais`).
  O Windows compilava os motores sem /O2 (corrigido no build.rs, 0.1.63): 3 a 5 vezes mais rápido. Teste: Actions → Testar instalador → tocar.
  Site e Android seguem com o Worker (sem a varredura da música inteira). Os canais aparecem quando tocam.
- Saída de áudio: na padrão, o programa segue a troca caixa de som ↔ fone do Windows/Mac (falta o Luciano confirmar no PC dele).
- APK assinado.
- Android: interface do celular, abaixo das barras do sistema; aviso "Tocando" para tocar com a tela apagada; a saída de som se reabre sozinha.
- Conversor MP3/FLAC etc. funcionando sem internet. Os downloads vão para Downloads/Chiptune Player.

### Feito em 2026-12-14 (pedido "fazer já")
- [x] Abrir pastas inteiras no Linux e no Android (seletor de pastas feito pelo programa; Android pede "acesso a todos os arquivos").
- [x] Teclas de mídia do teclado (PC) e controles anterior/tocar/próxima na notificação e na tela de bloqueio do celular.
- [x] Conversor MP3/FLAC sem internet; downloads gravados em Downloads/Chiptune Player.
- [x] Motor nativo: SSF (Saturn), SNSF (SNES), PSF (PlayStation 1) e SAP (Atari, ASAP).

### Ainda falta no motor nativo (continuam tocando pelo motor do site, dentro do programa)
- [x] GSF (Game Boy Advance) — viogsf (VBA-M).
- [x] Furnace (.fur e módulos de tracker) — fork compilado como biblioteca (rgfurnace).
- [x] 2SF nativo (vio2sf, aceita rips com estado salvo; testado com Phoenix Wright) — 2026-12-15.
- [x] QSF nativo (Highly Quixotic) — 2026-12-15; testado só com um QSF sintético (Z80 escrevendo no QSound).
- [x] NCSF nativo (SSEQPlayer do in_xsf) — 2026-12-15; testado só com um SDAT feito com o ndspy (não há NCSF no acervo).
- [x] QSF e NCSF também no site (rg-qsf/rg-ncsf.wasm) e na importação do Tracker/Studio (rg-rip2.js, tools/rip2-src) — 2026-12-15; testados com arquivos sintéticos.
- [x] Formatos do Battle of the Bits (2026-12-15), no site, no programa (PC/Android) e na importação do Tracker/Studio (só web):
  AdLib via AdPlug (RAD, A2M, HSC, D00, IMF, CMF, SA2...), YM e SNDH (AtariAudio), PT3/VTX/PSG (ayumi + pt3player), PMD (pmdmini),
  HVL/AHX (HivelyTracker), PxTone, Organya, klystrack — motor rgx (tools/rgx, rg-extra.wasm); módulos extras (MED, MTM, 669, OKT, STM,
  ULT, FAR, DBM, PSM, UMX...) pelo libopenmpt no site e libxmp no programa; bytebeat (.bytebeat, só pelo motor web, numa página isolada).
  Importação: AdLib → OPL3, AY/YM/SNDH → AY, PMD → YM2608.
- [x] Importação no Tracker/Studio (2026-12-15) também de: módulos do libxmp (MED, MTM, 669, OKT, STM, ULT, FAR, DBM, PSM, UMX...;
  amostras + padrões), Organya (ondas e baterias do banco), PxTone (eventos e vozes), HVL/AHX e klystrack (aproximado: cada
  instrumento é a amostra da 1ª vez que tocou). Bytebeat não importa (não tem notas).
  Sem arquivo de teste real: PMD e VTX. PMD sem a bateria do YM2608 (os WAV da ROM). ROL/SCI precisam dos bancos de apoio.
- [ ] FamiStudio (.fms): precisa ler o projeto e reimplementar o motor de som do FamiStudio (envelopes, efeitos, DPCM, expansões).
- [ ] Recompilar o rg-rip.js: faltam no repositório as fontes do gme/vio2sf/playgsf com os ganchos (obj/, obj2/, obj3/).
- [x] PSF2 e USF no motor nativo (2026-12-15; o lazyusf2 travava por um retorno faltando no HLE). PSF2 também no site (rg-psf2) e na importação do Tracker/Studio (rg-rip2).
- [ ] Importar USF no Tracker/Studio: o som do N64 sai das listas de áudio do RSP (ADPCM + reamostragem por quadro), sem notas; daria para reconstruir pelas chamadas ADPCM/RESAMPLE/ENVMIXER do HLE, trabalho grande.
- [ ] OpenMPT.

### Depois
- [ ] Luciano testar o Windows e o Android novo. Se estiver tudo certo, criar a versão pública `v0.1.0` (tag).
- [ ] Play Store: pacote com o Online Archive gerado em 26/12/2026 (Actions, Play Store); falta enviar no Play Console: teste fechado com 12 testadores por 14 dias, depois pedir a produção.

---

## 3. Chiptune Player — o que já estava na fila
- [x] **Loop automático** (2026-12-21): detector novo no lugar do antigo, todas as mudanças de tamanho conferidas pelo som
      (24 loops a mais, 20 com o tamanho corrigido, nenhum perdido). O que o som desmentiu fica em `tools/loops-corrigidos.json`.
- [x] Velocidade e tom (2026-12-15).
- [ ] Opções de emulação: núcleo do libvgm por chip, SID 6581/8580, eco/interpolação do SNES, filtro do NES.
- [ ] Volume e pan por canal, onde o motor deixar.

---

## 4. Ideias vindas da comparação com o WACUP (2026-12-15)
- [x] Biblioteca local (PC): as pastas da aba LOCAL são lidas de novo ao abrir e ao voltar ao foco; a busca avançada acha tudo. Favoritas, mais tocadas e recentes nos três (2026-12-15).
- [ ] Biblioteca: ler as tags (compositor, sistema) para buscar e ordenar por elas.
- [x] Formatos nativos que o WACUP tem: USF e PSF2 (2026-12-15), além de 2SF, QSF e NCSF.
- [ ] Opções por formato, estilo in_vgm: núcleo de emulação por chip, pan por canal, número de voltas do loop por formato.
- [x] Playlists em .m3u (lê também o `arquivo.nsf::NSF,3` do Winamp), organizar e tirar duplicadas (2026-12-15).
- [ ] Playlists: .pls; fila "tocar em seguida".
- [x] Janela: modo mini, sempre no topo, fechar para a bandeja (2026-12-15). Site: mini pela janela flutuante do Chrome/Edge.
- [x] Barra de tarefas do Windows: botões anterior/tocar/próxima na miniatura (2026-12-15).
- [x] Atalhos de teclado e "pular para" (J) no site e no PC (2026-12-15).
- [x] Atalhos globais (com o programa em segundo plano) configuráveis (2026-12-15).
- [x] Saída de som: escolher o dispositivo (2026-12-15; PC/Android pelo motor nativo, site pelo setSinkId). Falta: escolher a taxa de amostragem.
- [x] Discord: feito no PC (2026-12-15); falta o Luciano criar o aplicativo no Discord e pôr o ID na variável RG_DISCORD_ID do repositório chiptune-player.
- [x] Também do WACUP (2026-12-15): continuar de onde parou, timer para desligar, barra com forma de onda (PC: faixa inteira; site/celular: enquanto toca, guardada), velocidade e tom, MilkDrop (Butterchurn).

## Formatos raros (levantamento e 1ª leva em 2026-12-26)
Base: a listagem do Modland (339 pastas de formato). Tocava 98; agora 237. Extensões numa lista só: tools/formatos/listas.py.
- [x] Player (site, celular, programa, Android), Tracker e Studio (133): Actionamics; Activision Pro; AM Composer; Anders Oland; AProSys; Archimedes Tracker; Art And Magic; Art Of Noise; Ashley Hogg; Astroidea XMF; Audio Sculpture; Beathoven Synthesizer; Ben Daglish; Ben Daglish SID; BP SoundMon 1; BP SoundMon 2; BP SoundMon 3; CBA; Coconizer; Composer 667; Core Design; CustomMade; Darius Zendeh; Dave Lowe; Dave Lowe New; David Whittaker; Delta Music; Delta Music 2; Desire; Digital Mugician; Digital Mugician 2; Digital Sonix And Chrome; Digital Sound Studio; Digital Symphony; Dirk Bialluch; Dynamic Synthesizer; EarAche; EasyTrax; Electronic Music System; Electronic Music System v6; Face The Music; Fashion Tracker; FM Tracker; Follin Player II; Forgotten Worlds; Fred Gray; FredMon; Funktracker; Future Composer BSI; Game Music Creator; GlueMon; Graoumf Tracker; Graoumf Tracker 2; Hippel; Hippel 7V; Hippel COSO; Howie Davies; IFF-SMUS; Images Music System; Infogrames; InStereo!; InStereo! 2.0; JamCracker; Janko Mrsic-Flogel; Jason Brooke; Jason Page; Jeroen Tel; Jesper Olsen; Kris Hatlelid; Leggless Music Editor; Liquid Tracker; Maniacs Of Noise; Mark Cooksey; Mark Cooksey Old; Mark II; Maximum Effect; MCMD; Medley; Megatracker; Mike Davies; Music Assembler; Musicline Editor; MusicMaker V8; MusicMaker V8 Old; OctaMED MMDC; Paul Robotham; Paul Shields; Paul Summers; Peter Verswyvelen; Pierre Adane Packer; Professional Sound Artists; Pumatracker; Quadra Composer; Quartet PSG; Real Tracker; Richard Joseph; Riff Raff; Rob Hubbard; Rob Hubbard ST; Ron Klaren; Sam Coupe COP; SCUMM; Sean Connolly; Sean Conran; SidMon 1; SidMon 2; Silmarils; Sonic Arranger; Sound Images; Sound Master; Sound Master II v1; Sound Master II v3; Sound Programming Language; SoundControl; SoundFactory; Special FX; Spectrum; Speedy A1 System; Speedy System; Steve Barrett; SunTronic; Symphonie; Synth Dream; Synth Pack; Synthesis; SynTracker; TFMX; The Musical Enlightenment; Thomas Hermann; Tomy Tracker; Voodoo Supreme Synthesizer; Wally Beben; Zoundmonitor.
  Motores: libopenmpt 0.8.11 (era 0.7.22), libxmp e nuade em rg-raros.wasm (tools/rgx/rgy.cpp), libtfmxaudiodecoder (TFMX), ZXTune em rg-zx.wasm (vira VGM, tools/zx).
  Importação: rg-import-raros.js. Amiga = registro do que a Paula tocou (kind 'paula' em fmt-import.js) → sistema Amiga do Furnace.
  Testado com arquivo de verdade ou de teste: AON, FC, ML, SA, MON, synmod, hipc, TFMX (3 tipos), emod, rtm, abk, fnk, liq, mgt, xmf, dsym, gmc, ims, pt36, unic, MOD compactados, e os 19 do ZX/Sam. Os outros tocadores do nuade: só compilados.
- [x] GoatTracker (.sng): vira .sid pelo gt2reloc do próprio GoatTracker (rg-goat.wasm, tools/goat); toca no player e importa no Tracker e no Studio.
- [x] ProTrekkr e NoiseTrekker (.ptk, .ntk): tocam e importam (2026-12-27): rgy_ptk.cpp avisa as notas (e cada volta das TB-303) e parseSynth grava cada instrumento sozinho. Semelhança 0,91 a 0,99.
- [x] MusicLine e Art Of Noise de 8 vozes importam (0,95 a 0,99).
- [x] Leva de 2026-12-27 (tools/rgx/rgn.cpp; tocam e importam): FMP (98fmplayer), Euphony (próprio, com a libopna), SGC (próprio), PreTracker, SC68, TFMX ST e Hippel COSO (próprios, iguais ao tocador original em 68000), Quartet (próprio), Magnetic Fields Packer (libxmp → MOD), Gameboy Sound System GBR (vira GBS), Stereo Sidplayer (.mus + .str: dois SID; de quebra, os .sid de 2 e 3 SID importam com os chips separados).
- [x] SunVox: toca (rg-sunvox.wasm, tools/sunvox). Não importa: sintetizador modular.
  Só testados com arquivo montado aqui (falta música de verdade): Quartet, SGC, GBR, Stereo Sidplayer, FMP com PVI/PZI.
- [x] Online Archive no Tracker (Importar Chiptune → Biblioteca online) e no Studio (Acervo → Online Archive): rg-online-janela.js, sobre o rg-online.js do player. Sem KHInsider e OCRemix (só gravação).
- [x] Leva de 2026-12-28. Tocam e importam: Skale, SBStudio, SoundSmith e NoiseTracker GS (Apple IIgs; no Modland ganham .ssmith/.ntg pelo nome da pasta), Renoise (1.x a 3.x; plugins VST ficam mudos), PlayerPRO, MONOTONE, AY Amadeus, Beepola (menos o motor ROMBeep), UNI do MikMod (tools/rgx/rgo.cpp); Arkos 2/3 (rg-arkos.wasm), Psycle (rg-psycle.wasm, sem VST nem as máquinas STK) e Delitracker Custom (rg-uade.wasm). Só tocam: consoles mais novos pelo vgmstream (rg-vgmstream.wasm, 399 extensões).
  No programa e no Android estes tocam pelo motor do site (rg-nativo.js não os reclama). Só testados com arquivo montado aqui: SBStudio, SoundSmith, NoiseTracker GS, AY Amadeus e UNI.
- [x] SnoozeTracker no nosso tracker: SN76489 com amostras e wavetable nos 4 canais (volume como DAC), exportar em VGM e abrir o .tfm dele (formato .NET BinaryFormatter).
- [ ] Ida e volta (exportar e importar) dos formatos novos: o usuário pediu para depois.
- [x] Leva final de formatos (2026-12-28), para o player tocar todos os do Modland que dá:
  rg-mais.wasm (tools/mais, tocadores do bbmp, GPL 3), rg-at3.wasm (tools/at3, Arkos Tracker 3 com um pedaço do JUCE), rg-uade.wasm com o tocador do Amiga buscado no GitLab do UADE na hora de tocar, rg-zx.wasm com .vt2. O comum entre player, Tracker e Studio: rg-comum.js. Listas em tools/formatos/listas.py (UADE, AT3, CONV, PCM).
  Tocam e importam (viram VGM/NSF/GBS/D00/MOD/XM, ou o registro da Paula): Starkos, Arkos 1, SoundTrakker 128, ChipNSFX, WYZTracker, NerdTracker 2, Gameboy Tracker, Onyx, Cubic Tiny XM, DSIK 1, CYM, AY STRC, Flash Tracker, Vortex Tracker II, EdLib, FMF, FTF, D01, SIG2, LEM, CAL, Vibrants, MGSDRV, MoonBlaster, MPK, MuSICA, OPLLDRV, FAC, SCC-Musixx, e do Amiga/ST: YMST, Unique Development, Lionheart, Arpeggiator, Jason Page Old, Future Player, David Hanney, PokeyNoise, Special FX ST, CustomMade, Quartet ST, Delta Packer, Powertracker, Digital Mugician 3, NovoTrade.
  Só tocam: BoyScout, Shroom (sons nossos no lugar dos do Mario Paint), Picatune, TSS, VIC-TRACKER, Westwood SND, Ken's, Buzzic 1/2, JayTrax, Buzz (10 de 51: o resto pede plugin do Windows), MaxTrax, AXS, BeRoTracker, Synder, 0ok, P/ECE, iXalance (7 de 24 pedem 3 amostras do programa ao lado), DigiTrekker, Sound Club (3/4 pedem sclub.bnk/scwaves.bin ao lado), Atari Digi-Mix, Fuchs.
  Testados com música de verdade: Starkos, Arkos 1/3, SoundTrakker 128, ChipNSFX, WYZ, VT2, NED, VIC-TRACKER, Buzz, VIB, SIG, FMF, CAL, D01, EDL, First Samurai, DP, FP, CM, DNS, S98, DRO, Fuchs. Com música feita aqui ou pelos testes do bbmp: AXS, BeRoTracker, Buzzic, JayTrax, Ken's, DigiTrekker, P/ECE, Synder, 0ok, TSS, MGS, Shroom. Os outros só foram compilados (falta música para testar).
  O GitLab não dá para acessar daqui: a busca do tocador foi testada com cópia local.
- Não dá para tocar (sem código nem documentação; umas 400 músicas em 450 mil): Ace Tracker, Aero Studio, All Sound Tracker, AND XSynth, Athtune, Beaver Sweeper, Compoz, Cybertracker (Amiga e C64), DreamStation, GT Game Systems, MegaStation (e MIDI), MVS Tracker, MVX, Picatune 2, RamTracker, SVAr, Synder Tracker, Tunefish, Drum Traker, Renoise Old (.rns). Os .670 são a versão antiga dos .c67 que já tocam.
- Dá, mas com trabalho grande para poucas músicas: Stonetracker (30; a rotina está num pacote do Aminet e precisa do vasm) e DarkWave Studio (3).
- [ ] "Abstract 64 - Clipping Zone.fur" (acervo) não abre no player do site (já era assim); no programa abre.
