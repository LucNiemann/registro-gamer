/* Registro Gamer — MikMod UNITRK (.uni): a libmikmod (LGPL 2.1), só com o leitor de UNI, com as funções que o rgo.cpp usa
   Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later */
#include <string.h>
#include <stdlib.h>
#include "mikmod_internals.h"
extern void (*rg_uni_toca)(int, const void*, unsigned long, unsigned long, unsigned long, unsigned long, int);
typedef struct { MREADER core; const unsigned char* d; long n, p; } LE;
static int L_seek(MREADER* r, long o, int w) { LE* l = (LE*)r; long q = w == SEEK_SET ? o : w == SEEK_CUR ? l->p + o : l->n + o; if (q < 0 || q > l->n) return -1; l->p = q; return 0; }
static long L_tell(MREADER* r) { return ((LE*)r)->p; }
static BOOL L_read(MREADER* r, void* o, size_t n) { LE* l = (LE*)r; size_t k = (size_t)(l->n - l->p); if (k > n) k = n; memcpy(o, l->d + l->p, k); l->p += (long)k; return k == n; }
static int L_get(MREADER* r) { LE* l = (LE*)r; return l->p < l->n ? l->d[l->p++] : EOF; }
static BOOL L_eof(MREADER* r) { LE* l = (LE*)r; return l->p >= l->n; }
static MODULE* M; static int INI;
void rg_uni_fecha(void) { if (M) { Player_Stop(); Player_Free(M); M = 0; } }
int rg_uni_abre(const unsigned char* d, int n, int taxa) {
  LE l; memset(&l, 0, sizeof l); l.core.Seek = L_seek; l.core.Tell = L_tell; l.core.Read = L_read; l.core.Get = L_get; l.core.Eof = L_eof; l.d = d; l.n = n;
  rg_uni_fecha(); if (INI) { MikMod_Exit(); INI = 0; } else { MikMod_RegisterDriver(&drv_nos); MikMod_RegisterLoader(&load_uni); }
  md_mode = DMODE_16BITS | DMODE_STEREO | DMODE_INTERP | DMODE_SOFT_MUSIC; md_mixfreq = (UWORD)taxa; md_device = 0; md_reverb = 0; md_pansep = 96; if (MikMod_Init("")) return 0; INI = 1;
  M = Player_LoadGeneric(&l.core, 64, 0); if (!M) return 0; M->wrap = 1; M->loop = 1; return 1;
}
void rg_uni_inicia(void) { Player_Stop(); Player_SetPosition(0); Player_Start(M); Player_SetPosition(0); }
void rg_uni_som(short* o, int n) { VC_WriteBytes((SBYTE*)o, (ULONG)n * 4); }
int rg_uni_canais(void) { return M->numchn; } const char* rg_uni_titulo(void) { return M->songname ? M->songname : ""; }
void rg_uni_cala(int c, int m) { if (m) Player_Mute(c); else Player_Unmute(c); }
int rg_uni_pos(int* linha) { *linha = M->patpos; return M->sngpos; }
void rg_uni_gancho(void (*f)(int, const void*, unsigned long, unsigned long, unsigned long, unsigned long, int)) { rg_uni_toca = f; }
int rg_uni_vozes(void) { return md_numchn; } void rg_uni_voz(int v, int* fr, int* vol, int* pan, int* fim) { *fr = (int)Voice_GetFrequency((SBYTE)v); *vol = Voice_GetVolume((SBYTE)v); *pan = (int)Voice_GetPanning((SBYTE)v); *fim = Voice_Stopped((SBYTE)v); }
/* quanto dura uma volta, em segundos: toca sem repetir, a 8000 Hz */
double rg_uni_dur(const unsigned char* d, int n) { short b[512]; long q = 0; if (!rg_uni_abre(d, n, 8000)) return -1; M->wrap = 0; M->loop = 0; Player_Start(M); while (Player_Active() && q < 8000L * 3600) { rg_uni_som(b, 256); q += 256; } return q < 8000L * 3600 ? q / 8000.0 : -1; }
