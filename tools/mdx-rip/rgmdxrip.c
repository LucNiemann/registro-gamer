// Registro Gamer — extrator de MDX (Sharp X68000) do rg-rip2.js: roda o mdxmini sem som e grava
//   70 escrita no YM2151 (a = registrador, d = valor) · 71 PCM liga (a = canal, d = número do sample no PDX)
//   72 PCM desliga (a = canal) · 73 taxa do PCM (a = canal, d = índice: 0 3,9 kHz ... 4 15,6 kHz) · 74 pan do PCM (d)
// O ADPCM em si vem do próprio arquivo PDX (quem chama lê a tabela dele).
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include <emscripten.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include "mdxmini/mdxmini.h"

extern void rip2_lg(double t, int c, double a, double d);
extern void rip2_limpa(void);
extern int rip2_n(void);

static double agora = 0;   // segundos (a cada pedacinho renderizado)
static int ligado = 0;
int rg_mdx_tom = 0;
void rg_mdx_opm(int adr, int val) { if (ligado) rip2_lg(agora, 70, adr, val); }
void rg_mdx_pcm_on(int ch, int tom) { if (ligado) rip2_lg(agora, 71, ch, tom); }
void rg_mdx_pcm_off(int ch) { if (ligado) rip2_lg(agora, 72, ch, 0); }
void rg_mdx_pcm_freq(int ch, int hz) { if (ligado) rip2_lg(agora, 73, ch, hz); }
void rg_mdx_pcm_pan(int val) { if (ligado) rip2_lg(agora, 74, 0, val); }
// (o mdxmini do player traz o "calar faixas"; aqui nada é calado)
int rgm_mdx_mute_mask = 0;

static t_mdxmini song;
static int aberto = 0;

// grava um arquivo na memória do extrator (o .mdx e o .pdx, com o nome que o MDX pede)
EMSCRIPTEN_KEEPALIVE int mrip_file(const char* nome, const unsigned char* d, int n) {
  char cam[600]; snprintf(cam, sizeof cam, "/%s", nome);
  FILE* f = fopen(cam, "wb"); if (!f) return -1;
  fwrite(d, 1, n, f); fclose(f); return 0;
}
EMSCRIPTEN_KEEPALIVE int mrip_open(const char* nome) {
  char cam[600]; snprintf(cam, sizeof cam, "/%s", nome);
  if (aberto) { mdx_close(&song); aberto = 0; }
  mdx_set_rate(44100);
  memset(&song, 0, sizeof song);
  // (sem mdx_set_dir: antes do mdx_open o song.mdx ainda é NULL; o mdx_open já recebe a pasta)
  rip2_limpa(); agora = 0; ligado = 1;   // (as escritas da abertura também contam: o estado inicial do chip)
  int r = mdx_open(&song, cam, (char*)"/");
  ligado = 0;
  if (r) return -1;
  aberto = 1;
  return 0;
}
EMSCRIPTEN_KEEPALIVE double mrip_len_ms(void) { return aberto ? mdx_get_length(&song) * 1000.0 : 0; }
EMSCRIPTEN_KEEPALIVE int mrip_run(double segundos) {
  if (!aberto) return -1;
  static short buf[2 * 64];
  long total = (long)(segundos * 44100), feito = 0;
  agora = 0; ligado = 1;
  while (feito < total) {
    agora = feito / 44100.0;
    if (!mdx_calc_sample(&song, buf, 64)) break;
    feito += 64;
  }
  ligado = 0;
  mdx_close(&song); aberto = 0;
  return rip2_n();
}
