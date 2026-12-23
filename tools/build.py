# Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
# SPDX-License-Identifier: GPL-3.0-or-later
# Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
# GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
import os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
OUT='../chiptune-player/'
s=open('estudio.src.html').read()
syn=open('synth-worklet.js').read(); vgm=open('sid-rip.js').read().replace("if (typeof module !== 'undefined') module.exports = RGSID;","")+'\n'+open('xgm.js').read()+'\n'+open('fmt-import.js').read()+'\n'+open('vgm-timbres.js').read().replace("if (typeof module !== 'undefined') module.exports = RGVGM;","")
assert '</script' not in syn and '</script' not in vgm
mid=open('vgm-midi.js').read().replace("if (typeof module !== 'undefined') module.exports = RGMIDI;","")
assert '</script' not in mid
fur=open('vgm-fur.js').read()
fur=fur[:fur.index("if (typeof module !== 'undefined') module.exports")]
assert '</script' not in fur
s=s.replace('/*@@SYNTH@@*/',syn).replace('/*@@VGM@@*/',vgm).replace('/*@@MIDI@@*/',mid).replace('/*@@FUR@@*/',fur)
open(OUT+'vgm-midi.js','w').write('// Leitor de VGM + conversores para MIDI e Furnace (Chiptune Studio · Registro Gamer)\n// Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer · SPDX-License-Identifier: GPL-3.0-or-later (com os termos de ADDITIONAL-TERMS.md)\n'+vgm+'\n'+mid+'\n'+fur)
open(OUT+'estudio.html','w').write(s)
open(OUT+'rg-xgm.js','w').write(open('xgm.js').read())   # leitor de XGM do player
open(OUT+'rg-voz.js','w').write(open('voz-csm.js').read())   # voz gravada -> CSM (Tracker)
print(len(s))
