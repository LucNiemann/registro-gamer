/* Registro Gamer — SBStudio (.pac): a libpac de Thomas Pfaff (ISC) lê e toca; a mistura é daqui (volume por voz e registro das notas)
   Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later */
#include <errno.h>
#include <stdio.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
static const void *D; static size_t N;
static FILE *rg_abre(const char *n, const char *m) { (void)n; (void)m; return fmemopen((void *)D, N, "rb"); }
#define fopen rg_abre
#define assert(x) ((void)0)
#include "pac/load.c"
#undef assert
#define assert(x) ((void)0)
#include "pac/gus.c"
float rg_pac_ganho[32];
void (*rg_pac_voz)(int c, const void *som, int nova, long de, double hz, double vol, int pan);   /* a cada tique, cada voz */
static long espera[32]; static const void *esperaS[32];
void rg_pac_zera(void) { for (int i = 0; i < 32; i++) { espera[i] = -1; esperaS[i] = 0; } }
struct pac_module *rg_pac_abre(const void *d, size_t n, long taxa) { D = d; N = n; pac_exit(); pac_init(taxa, 16, 2); pac_mode_flags = PAC_MODE_DEFAULT & ~PAC_VOLUME_REDUCTION; rg_pac_zera(); return pac_open("x"); }
void rg_pac_som(const void *s, const void **a, long *n, int *bits, long *li, long *lf) { const struct pac_sound *p = s; *a = p->sample; *n = p->length; *bits = p->bits; *li = p->loopstart; *lf = p->loopend; }
int rg_pac_canais(struct pac_module *m) { return m->channelcnt; }
void rg_pac_inicio(struct pac_module *m) { pac_reset(m); rg_pac_zera(); }
void pac_mix_tick(struct pac_module *m) {
  const long total = m->ticksize * pac_channels; if (!m->seeking) memset(m->tickbuf, 0, (size_t)total * sizeof *m->tickbuf);
  for (int k = 0; k < m->channelcnt; k++) {
    struct pac_channel *c = &m->channel[k]; const struct pac_sound *s = &m->sound[m->soundmap[c->instr]]; if (!c->playing || !s->sample) { espera[k] = -1; if (rg_pac_voz && !m->seeking) rg_pac_voz(k, 0, 0, 0, 0, 0, 127); continue; }
    long p = c->period + c->dperiod; if (p > m->period_max) p = m->period_max; else if (p < m->period_min) p = m->period_min;
    double hz = 7159090.5 / (p * 2.0) * s->middlec / 8363.0; int nova = espera[k] != c->offset || esperaS[k] != s;
    int v = c->volume + c->dvolume; v = v > 64 ? 64 : v < 0 ? 0 : v; double vol = v * m->volume / 4096.0;
    if (rg_pac_voz && !m->seeking) rg_pac_voz(k, s, nova, c->offset, hz, vol, c->pan);
    double g = k < 32 ? rg_pac_ganho[k] : 1, l = vol * g * (c->pan > 127 ? (255 - c->pan) / 127.0 : 1), r = vol * g * (c->pan > 127 ? 1 : c->pan / 127.0);
    long passo = (long)(hz * 32768.0 / pac_rate), laco = s->loopend - s->loopstart > 1, fim = laco ? s->loopend : s->length;
    for (long i = 0; i < m->ticksize; i++) {
      if (c->offset >= fim) { if (!laco) { c->playing = 0; break; } c->offset = s->loopstart + (c->offset - fim) % (fim - s->loopstart); }
      if (c->gus_step != 0 && pac_update_gus_ramp(c, 1)) { v = c->volume + c->dvolume; v = v > 64 ? 64 : v < 0 ? 0 : v; vol = v * m->volume / 4096.0; l = vol * g * (c->pan > 127 ? (255 - c->pan) / 127.0 : 1); r = vol * g * (c->pan > 127 ? 1 : c->pan / 127.0); }
      if (!m->seeking) {
        long q = c->offset + 1; if (q >= fim) q = laco ? s->loopstart : c->offset; double a, b;
        if (s->bits == 16) { a = ((const short *)s->sample)[c->offset]; b = ((const short *)s->sample)[q]; } else { a = ((const signed char *)s->sample)[c->offset] * 256.0; b = ((const signed char *)s->sample)[q] * 256.0; }
        a += (b - a) * c->frac / 32768.0; m->tickbuf[i * 2] += (long)(a * l * 0.6); m->tickbuf[i * 2 + 1] += (long)(a * r * 0.6);
      }
      c->frac += passo; c->offset += c->frac >> 15; c->frac &= 32767;
    }
    espera[k] = c->playing ? c->offset : -1; esperaS[k] = s;
  }
}
