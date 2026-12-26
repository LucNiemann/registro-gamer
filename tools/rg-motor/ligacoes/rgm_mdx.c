// Registro Gamer — motor de chiptune: MDX (Sharp X68000)
// Ligação própria do Registro Gamer em cima do mdxmini (Daisuke Nagano, BouKiCHi e colaboradores).
// O arquivo .mdx e o .pdx (samples) são gravados na memória do motor pelo player (rg-player.js)
// antes de abrir; nada vai para o armazenamento do navegador.
#include <stdlib.h>
#include <string.h>
#include <emscripten.h>
#include "mdxmini.h"

// Vozes silenciadas (bit por faixa). Lido pelo mdxmini na hora de tocar uma nota nova
// (alteração do Registro Gamer em mdxmml_ym2151.c).
int rgm_mdx_mute_mask = 0;

static t_mdxmini song;
static int isOpen = 0;
static short* buf = NULL;
static int bufLen = 0;
static double posSamples = 0;
static int rate = 44100;
static int ended = 0;
static char title[512];

EMSCRIPTEN_KEEPALIVE void rgm_mdx_close(void) {
  if (isOpen) mdx_close(&song);
  isOpen = 0; ended = 0; posSamples = 0;
}

// path: arquivo .mdx na memória do motor; pcmdir: pasta onde está o .pdx (ou "")
EMSCRIPTEN_KEEPALIVE int rgm_mdx_open(char* path, char* pcmdir, int sampleRate) {
  rgm_mdx_close();
  rate = sampleRate > 0 ? sampleRate : 44100;
  mdx_set_rate(rate);
  memset(&song, 0, sizeof(song));
  // (sem mdx_set_dir aqui: antes do mdx_open o song.mdx ainda é NULL; quem grava a pasta do .pdx é o próprio mdx_open)
  if (mdx_open(&song, path, pcmdir && pcmdir[0] ? pcmdir : NULL)) return 1;
  isOpen = 1;
  rgm_mdx_mute_mask = 0;
  return 0;
}

EMSCRIPTEN_KEEPALIVE int rgm_mdx_render(float* outL, float* outR, int frames) {
  if (!isOpen || ended) { memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
  if (bufLen < frames) { free(buf); buf = (short*)malloc(frames * 4); bufLen = frames; }
  int next = mdx_calc_sample(&song, buf, frames);
  for (int i = 0; i < frames; i++) { outL[i] = buf[i * 2] / 32768.0f; outR[i] = buf[i * 2 + 1] / 32768.0f; }
  posSamples += frames;
  if (!next) ended = 1;
  return frames;
}

EMSCRIPTEN_KEEPALIVE int rgm_mdx_ended(void) { return ended; }
EMSCRIPTEN_KEEPALIVE double rgm_mdx_pos_ms(void) { return posSamples * 1000.0 / rate; }
EMSCRIPTEN_KEEPALIVE double rgm_mdx_length_ms(void) { return isOpen ? mdx_get_length(&song) * 1000.0 : 0; }
EMSCRIPTEN_KEEPALIVE int rgm_mdx_tracks(void) { return isOpen ? mdx_get_tracks(&song) : 0; }
EMSCRIPTEN_KEEPALIVE void rgm_mdx_set_mute_mask(int m) { rgm_mdx_mute_mask = m; }

// título em Shift-JIS (o player converte)
EMSCRIPTEN_KEEPALIVE const char* rgm_mdx_title(void) {
  title[0] = 0;
  if (isOpen) mdx_get_title(&song, title);
  title[sizeof(title) - 1] = 0;
  return title;
}

// Pular para um ponto: o MDX não tem como pular direto, então a música avança sem som até lá
// (para trás, recomeça do início).
EMSCRIPTEN_KEEPALIVE void rgm_mdx_skip_to_ms(double ms, char* path, char* pcmdir) {
  double target = ms * rate / 1000.0;
  if (target < posSamples) { int m = rgm_mdx_mute_mask; rgm_mdx_open(path, pcmdir, rate); rgm_mdx_mute_mask = m; }
  if (!isOpen) return;
  const int CH = 4096;
  if (bufLen < CH) { free(buf); buf = (short*)malloc(CH * 4); bufLen = CH; }
  while (posSamples + CH <= target && !ended) {
    if (!mdx_calc_sample(&song, buf, CH)) ended = 1;
    posSamples += CH;
  }
}

// volume de cada voz (1 = normal; 0-7 FM, 8-15 PCM): ym2151.c e pcm8.c (alteracoes/mdxmini-volumes.patch)
extern float rgm_mdx_ganho[16]; extern unsigned rgm_mdx_ganhos;
EMSCRIPTEN_KEEPALIVE void rgm_mdx_gain(int i, float g) { if (i < 0 || i > 15) return; rgm_mdx_ganho[i] = g; if (g == 1.0f) rgm_mdx_ganhos &= ~(1u << i); else rgm_mdx_ganhos |= 1u << i; }
