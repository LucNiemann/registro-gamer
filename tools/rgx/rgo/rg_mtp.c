/* Registro Gamer — SoundSmith, MegaTracker e NoiseTracker GS (Apple IIgs): os leitores do MegaTracker Player de Ian Schmidt
   (GPL 2 ou posterior); os arquivos vêm da memória e a mistura é daqui (volume por voz e registro das notas)
   Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later */
#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include "mtp/mtptypes.h"
#include "mtp/file.h"
#include "mtp/oss.h"
#include "mtp/ssmt.h"
#include "mtp/ntgs.h"
int rg_mtp_acha(const char *nome, const unsigned char **d, size_t *n);   /* rgo.cpp: o arquivo ao lado */
static const unsigned char *FD; static size_t FN, FP;
int8 FILE_Open(char *n) { FP = 0; return rg_mtp_acha(n, &FD, &FN) ? 1 : 0; }
uint32 FILE_GetLength(void) { return FN; }
void FILE_Seek(uint32 p) { FP = p; }
void FILE_Seekrel(uint32 p) { FP += p; }
uint32 FILE_GetPos(void) { return FP; }
uint32 FILE_Read(uint32 n, uint8 *o) { uint32 k = FP < FN ? (n < FN - FP ? n : FN - FP) : 0; memset(o, 0, n); if (k) memcpy(o, FD + FP, k); FP += n; return k; }
uint8 FILE_Readbyte(void) { uint8 b; FILE_Read(1, &b); return b; }
uint16 FILE_Readword(void) { uint8 b[2]; FILE_Read(2, b); return b[0] | b[1] << 8; }
uint32 FILE_Readlong(void) { uint8 b[4]; FILE_Read(4, b); return b[0] | b[1] << 8 | b[2] << 16 | (uint32)b[3] << 24; }
void FILE_Close(void) {}
int8 FILE_FindCaseInsensitive(int8 *dir, int8 *f, int8 *o) { const unsigned char *d; size_t n; (void)dir; if (!rg_mtp_acha((char *)f, &d, &n)) return 0; strncpy((char *)o, (char *)f, 31); ((char *)o)[31] = 0; return 1; }
struct rg_mtp_voz { const signed char *d; uint32 n, li, lf; int laco, toca, vol, pan, nova; double pos, hz; } rg_mtp_v[32];
double rg_mtp_hz = 50; void (*GUS_Sequencer)(void); static uint16 bpm = 125; static SampHandT H[MAXSAMPLEHANDLES];
void GUS_SetBPM(uint16 b) { bpm = b; rg_mtp_hz = (int)(b / 2.5) + 1; if (rg_mtp_hz < 5) rg_mtp_hz = 5; }
uint16 GUS_GetBPM(void) { return bpm; }
int16 GUS_Load(char *s, uint32 n, uint32 li, uint32 lf, uint16 fl, uint8 vol) {
  int16 h = 0; while (h < MAXSAMPLEHANDLES - 1 && H[h].inuse) h++; H[h].data = calloc(n + 4, 1); memcpy(H[h].data, s, n); H[h].length = n; H[h].loopstart = li; H[h].loopend = lf; H[h].flags = fl & 3; H[h].inuse = 1; H[h].volume = vol; return h; }
void GUS_SetSampleVolume(int16 h, uint8 v) { if (h >= 0 && h < MAXSAMPLEHANDLES) H[h].volume = v; }
uint8 GUS_GetSampleVolume(int16 h) { return h >= 0 && h < MAXSAMPLEHANDLES ? H[h].volume : 0; }
void GUS_UnLoad(int16 h) { free(H[h].data); memset(&H[h], 0, sizeof H[h]); }
uint16 GUS_IsInstValid(int16 h) { return h >= 0 && h < MAXSAMPLEHANDLES && H[h].inuse; }
void GUS_VoiceSetVolume(uint8 v, uint8 x) { rg_mtp_v[v & 31].vol = x; }
uint8 GUS_VoiceGetVolume(uint8 v) { return rg_mtp_v[v & 31].vol; }
void GUS_VoiceSetFrequency(uint8 v, uint32 f) { rg_mtp_v[v & 31].hz = f; }
void GUS_VoiceSetPanning(uint8 v, uint8 p) { rg_mtp_v[v & 31].pan = p; }
void GUS_VoicePlay(uint8 v, int16 h) { struct rg_mtp_voz *c = &rg_mtp_v[v & 31]; if (!GUS_IsInstValid(h)) return; c->d = (signed char *)H[h].data; c->n = H[h].length; c->li = H[h].loopstart; c->lf = H[h].loopend; c->laco = H[h].flags & SF_LOOP; c->pos = 0; c->toca = c->n > 0; c->nova = 1; }
static MTPInputT *P;
void rg_mtp_fecha(void) { if (P) P->Close(); P = 0; for (int i = 0; i < MAXSAMPLEHANDLES; i++) if (H[i].inuse) GUS_UnLoad(i); }
int rg_mtp_abre(char *nome) { MTPInputT *l[] = { &ssmt_plugin, &ntgs_plugin }; rg_mtp_fecha(); for (int i = 0; i < 2; i++) if (l[i]->IsFile(nome)) { l[i]->LoadFile(nome); P = l[i]; P->SetScroll(0); return i + 1; } return 0; }
void rg_mtp_inicio(void) { memset(rg_mtp_v, 0, sizeof rg_mtp_v); for (int i = 0; i < 32; i++) rg_mtp_v[i].pan = i & 1 ? 0 : 255; P->PlayStart(); }
int rg_mtp_tique(void) { if (!P->GetSongStat()) return 0; GUS_Sequencer(); return P->GetSongStat(); }
void rg_mtp_volta(void) { P->ResetSongStat(); }
int rg_mtp_canais(void) { return P->GetNumChannels(); }
