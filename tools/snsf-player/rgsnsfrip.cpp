// Registro Gamer — extrator de SNSF (Super Nintendo) do rg-rip2.js: roda o Snes9x do tocador (rgsnsf.cpp) sem som
// e grava cada escrita no S-DSP no mesmo registro do SPC (o rg-rip.js): 9 escrita no DSP · 10 voz liga com o sample n
// · 11/12 sample BRR (posição no blob; tamanho e loop) · 13 troca de sample com a voz soando.
// O gancho fica no SPC_DSP::write (compilado com RG_SNSF_RIP).
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include <emscripten.h>
#include <stdint.h>
#include <vector>
#include "snes9x/apu/SPC_DSP.h"

extern "C" {
void rip2_lg(double t, int c, double a, double d);
void rip2_limpa();
void rip2_blob(const uint8_t* p, int n);
int rip2_blob_tam();
int rip2_n();
void snsf_begin(); int snsf_add_psf(const uint8_t* f, int len); int snsf_start(int rate); int snsf_render(int16_t* buf, int frames);
}

static double agora = 0;
static bool ligado = false;
struct Smp { int start, len; uint32_t hash; };
static std::vector<Smp> SMPS;

// sample BRR do SRCN (do jeito que está na RAM agora); devolve o número dele no blob
static int captura(const unsigned char* ram, const SPC_DSP* dsp, int srcn) {
  int dir = dsp->read(0x5D) * 0x100, e = (dir + srcn * 4) & 0xFFFF;
  int start = ram[e] | (ram[(e + 1) & 0xFFFF] << 8), loop = ram[(e + 2) & 0xFFFF] | (ram[(e + 3) & 0xFFFF] << 8);
  int len = 0; uint32_t h = 2166136261u;
  while (len < 0x10000) {
    int hb = ram[(start + len) & 0xFFFF];
    for (int k = 0; k < 9; k++) h = (h ^ ram[(start + len + k) & 0xFFFF]) * 16777619u;
    len += 9;
    if (hb & 1) break;
  }
  for (int k = (int)SMPS.size() - 1; k >= 0; k--) if (SMPS[k].start == start && SMPS[k].len == len && SMPS[k].hash == h) return k;
  Smp s = { start, len, h };
  int off = rip2_blob_tam();
  std::vector<uint8_t> tmp(len);
  for (int k = 0; k < len; k++) tmp[k] = ram[(start + k) & 0xFFFF];
  rip2_blob(tmp.data(), len);
  SMPS.push_back(s);
  int id = (int)SMPS.size() - 1;
  rip2_lg(agora, 11, id, off); rip2_lg(agora, 12, len, (loop - start) & 0xFFFF);
  return id;
}

extern "C" void rg_snsf_dsp(const unsigned char* ram, const void* dspv, int reg, int data) {
  if (!ligado) return;
  const SPC_DSP* dsp = (const SPC_DSP*)dspv;
  rip2_lg(agora, 9, reg, data);
  // troca de sample sem KEY ON (SRCN escrito com a voz soando)
  if ((reg & 15) == 4 && (reg >> 4) < 8) { rip2_lg(agora, 13, reg >> 4, captura(ram, dsp, data)); return; }
  if (reg != 0x4C || !data) return;
  for (int v = 0; v < 8; v++) if (data & (1 << v)) rip2_lg(agora, 10, v, captura(ram, dsp, dsp->read(v * 16 + 4)));
}

extern "C" {
EMSCRIPTEN_KEEPALIVE void srip_begin() { snsf_begin(); }
// um SNSF inteiro (cabeçalho + programa): a _lib primeiro, a faixa depois
EMSCRIPTEN_KEEPALIVE int srip_section(const uint8_t* d, int n) { return snsf_add_psf(d, n); }
EMSCRIPTEN_KEEPALIVE int srip_run(double segundos) {
  rip2_limpa(); SMPS.clear();
  if (snsf_start(32000)) return -1;
  static int16_t buf[2 * 64];
  long total = (long)(segundos * 32000), feito = 0;
  ligado = true;
  while (feito < total) {
    agora = feito / 32000.0;
    int r = snsf_render(buf, 64);
    if (r <= 0) break;
    feito += r;
  }
  ligado = false;
  return rip2_n();
}
}
