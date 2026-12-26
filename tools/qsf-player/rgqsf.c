// Chiptune Player (programa) — tocador de QSF (Capcom QSound: CPS1/CPS2/ZN) sobre o Highly Quixotic
// (Neill Corlett / kode54; fontes/hq). Ordem de carga do psflib (quem chama): _lib primeiro, a faixa depois...
// O programa do QSF vem em blocos: "KEY" (chave da criptografia Kabuki), "Z80" (código) e "SMP" (amostras).
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
#include <zlib.h>
#include "hq/emuconfig.h"
#include "hq/qsound.h"

static void* st = 0;
static uint8_t *z80 = 0, *smp = 0;
static uint32_t z80n = 0, smpn = 0, k1 = 0, k2 = 0;
static uint16_t ka = 0; static uint8_t kx = 0; static int temChave = 0, iniciado = 0;
static int outRate = 44100;
static int16_t src[2 * 1024];
static uint32_t srcN = 0, srcPos = 0;
static double frac = 0;
static int16_t last[2];

static uint32_t le32(const uint8_t* p) { return p[0] | (p[1] << 8) | (p[2] << 16) | ((uint32_t)p[3] << 24); }
static uint32_t be32(const uint8_t* p) { return ((uint32_t)p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]; }

void qsf_begin(void) {
  if (!iniciado) { qsound_init(); iniciado = 1; }
  free(st); st = 0; free(z80); z80 = 0; free(smp); smp = 0;
  z80n = smpn = 0; temChave = 0; srcN = srcPos = 0; frac = 0; last[0] = last[1] = 0;
}

static int poe(uint8_t** buf, uint32_t* n, uint32_t ofs, const uint8_t* d, uint32_t tam) {
  if ((uint64_t)ofs + tam > 0x4000000) return -1;
  if (ofs + tam > *n) { uint8_t* nb = (uint8_t*)realloc(*buf, ofs + tam); if (!nb) return -1; memset(nb + *n, 0, ofs + tam - *n); *buf = nb; *n = ofs + tam; }
  memcpy(*buf + ofs, d, tam);
  return 0;
}

int qsf_add_exe(const uint8_t* d, uint32_t cap);

// um arquivo .qsf/.miniqsf/.qsflib inteiro (PSF versão 0x41); devolve 0 se deu certo
int qsf_add_psf(const uint8_t* f, int len) {
  if (len < 16 || memcmp(f, "PSF", 3) != 0 || f[3] != 0x41) return -1;
  uint32_t rsv = le32(f + 4), prg = le32(f + 8);
  if (16ULL + rsv + prg > (unsigned)len) return -2;
  if (!prg) return 0;
  uLongf cap = 0x4000000;
  uint8_t* d = (uint8_t*)malloc(cap);
  if (!d || uncompress(d, &cap, f + 16 + rsv, prg) != Z_OK) { free(d); return -3; }
  int r = qsf_add_exe(d, (uint32_t)cap);
  free(d);
  return r;
}

// o programa já descomprimido (blocos KEY/Z80/SMP); a importação do Tracker chama direto
int qsf_add_exe(const uint8_t* d, uint32_t cap) {
  uint32_t i = 0;
  while (i + 11 <= cap) {
    const uint8_t* b = d + i;
    uint32_t ofs = le32(b + 3), tam = le32(b + 7);
    if (i + 11 + tam > cap) break;
    if (!memcmp(b, "KEY", 3) && tam >= 11) {
      k1 = be32(b + 11); k2 = be32(b + 15); ka = (uint16_t)((b[19] << 8) | b[20]); kx = b[21]; temChave = 1;
    } else if (!memcmp(b, "Z80", 3)) { if (poe(&z80, &z80n, ofs, b + 11, tam)) return -4; }
    else if (!memcmp(b, "SMP", 3)) { if (poe(&smp, &smpn, ofs, b + 11, tam)) return -5; }
    i += 11 + tam;
  }
  return 0;
}

int qsf_start(int rate) {
  if (!z80n) return -1;
  outRate = rate > 0 ? rate : 44100;
  st = malloc(qsound_get_state_size());
  qsound_clear_state(st);
  if (temChave) qsound_set_kabuki_key(st, k1, k2, ka, kx);
  qsound_set_z80_rom(st, z80, z80n);
  qsound_set_sample_rom(st, smp, smpn);
  srcN = srcPos = 0; frac = 0;
  return 0;
}

static int enche(void) {
  uint32_t n = 1024;
  if (qsound_execute(st, 0x7FFFFFFF, src, &n) < 0 || !n) return -1;
  srcN = n; srcPos = 0;
  return (int)n;
}

// quadros estéreo 16 bits na taxa de qsf_start (o QSound sai a 24038 Hz: aqui reamostra)
int qsf_render(int16_t* buf, int frames) {
  if (!st) return 0;
  double step = 24038.0 / outRate;
  for (int i = 0; i < frames; i++) {
    while (frac >= 1.0) {
      if (srcPos >= srcN && enche() < 0) { memset(buf + i * 2, 0, (frames - i) * 4); return i; }
      last[0] = src[srcPos * 2]; last[1] = src[srcPos * 2 + 1]; srcPos++; frac -= 1.0;
    }
    if (srcPos >= srcN && enche() < 0) { memset(buf + i * 2, 0, (frames - i) * 4); return i; }
    buf[i * 2] = (int16_t)(last[0] + (src[srcPos * 2] - last[0]) * frac);
    buf[i * 2 + 1] = (int16_t)(last[1] + (src[srcPos * 2 + 1] - last[1]) * frac);
    frac += step;
  }
  return frames;
}
// canais: 0-15 = PCM, 16-18 = ADPCM. Volume (1 = normal) e calar (volume 0: a voz continua andando e volta no ponto certo)
extern float rg_qs_ganho[19]; extern uint32_t rg_qs_ganhos;
static float qg[19] = {1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1}; static uint32_t qm = 0;
static void qAplica(void) { rg_qs_ganhos = 0; for (int i = 0; i < 19; i++) { float g = (qm >> i & 1) ? 0 : qg[i]; rg_qs_ganho[i] = g; if (g != 1.0f) rg_qs_ganhos |= 1u << i; } }
void qsf_mute(uint32_t m) { qm = m; qAplica(); }
void qsf_ganho(int i, float g) { if (i < 0 || i > 18) return; qg[i] = g; qAplica(); }
