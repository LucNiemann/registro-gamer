/* Registro Gamer — Psycle (.psy): cola em C entre o cpsycle (Psycle em C puro, GPL 2+) e o motor do player (rgp.cpp)
   Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later */
#include "../../detail/prefix.h"
#include "player.h"
#include "songio.h"
#include "machinefactory.h"
#include "exclusivelock.h"
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
static psy_audio_MachineCallback CB; static psy_audio_Player* PL; static psy_audio_Song* SG; static int INI;
extern float* psy_audio_player_work(psy_audio_Player*, int*, int*);
void psyx_fecha(void) {
  if (PL) { psy_audio_player_stop(PL); psy_audio_player_setemptysong(PL); } if (SG) { psy_audio_song_deallocate(SG); SG = NULL; }
}
int psyx_abre(const char* caminho) {
  psy_audio_SongFile f; int ok;
  if (!INI) { INI = 1; psy_audio_init(); psy_audio_machinecallback_init(&CB); PL = (psy_audio_Player*)calloc(1, sizeof(psy_audio_Player)); psy_audio_player_init(PL, &CB, NULL); }
  psyx_fecha(); SG = psy_audio_song_allocinit(&PL->machinefactory); if (!SG) return 0; psy_audio_machinecallback_set_song(&CB, SG);
  psy_audio_songfile_init(&f); f.song = SG; f.file = 0; ok = psy_audio_songfile_load(&f, caminho) == PSY_OK; psy_audio_songfile_dispose(&f);
  if (!ok) { psy_audio_machinecallback_set_song(&CB, &PL->emptysong); psy_audio_song_deallocate(SG); SG = NULL; return 0; }
  psy_audio_player_set_song(PL, SG); psy_audio_player_setbpm(PL, SG->properties.bpm); psy_audio_player_set_lpb(PL, SG->properties.lpb); return 1;
}
void psyx_toca(void) { psy_audio_player_stop(PL); psy_audio_sequencer_loop(&PL->sequencer); psy_audio_player_setposition(PL, 0.0); psy_audio_player_start(PL); }
float* psyx_som(int n) { int t = 0; return psy_audio_player_work(PL, &n, &t); }
double psyx_dur(void) { int k = 0; psy_audio_sequence_startcalcdurationinms(&SG->sequence); while (psy_audio_sequence_calcdurationinms(&SG->sequence) && ++k < 40000) ; return psy_audio_sequence_endcalcdurationinmsresult(&SG->sequence); }
const char* psyx_texto(int k) { const char* s = k ? SG->properties.credits : SG->properties.title; return s ? s : ""; }
/* máquinas geradoras (as vozes): devolve quantas; o[i] = posição */
int psyx_maquinas(int* o, int max) { int n = 0, i; for (i = 0; i < 64 && n < max; i++) { psy_audio_Machine* m = psy_audio_machines_at(&SG->machines, i); if (m && psy_audio_machine_mode(m) == psy_audio_MACHMODE_GENERATOR) o[n++] = i; } return n; }
const char* psyx_nome(int i) { psy_audio_Machine* m = psy_audio_machines_at(&SG->machines, i); const char* s = m ? psy_audio_machine_editname(m) : 0; return s ? s : ""; }
void psyx_cala(int i, int c) { psy_audio_Machine* m = psy_audio_machines_at(&SG->machines, i); if (!m) return; if (c) psy_audio_machine_mute(m); else psy_audio_machine_unmute(m); }
