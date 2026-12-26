// Registro Gamer — motor de chiptune: V2M (Farbrausch V2)
// Ligação própria do Registro Gamer em cima do sintetizador V2 da Farbrausch
// (porta de Jakob Gilje e colaboradores do player original da Farbrausch).
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <emscripten.h>
#include "v2mplayer.h"
#include "v2mconv.h"
#include "sounddef.h"

static V2MPlayer player;
static unsigned char* tune = NULL;
static bool isOpen = false, sdReady = false;
static uint32_t rate = 44100;
static double posSamples = 0, speed = 1.0;
static float* buf = NULL;
static uint32_t bufLen = 0;

// volume dos 16 canais (1 = normal) e quais já tocaram: synth_core.cpp (alteracoes/v2m-volumes.patch)
float rg_v2m_ganho[16] = { 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1 };
unsigned rg_v2m_usados = 0;
static float vg[16] = { 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1 };
static unsigned vMudo = 0;
static void aplicaG() { for (int i = 0; i < 16; i++) rg_v2m_ganho[i] = (vMudo >> i & 1) ? 0 : vg[i]; }

extern "C" {

EMSCRIPTEN_KEEPALIVE void rgm_v2m_set_mute_mask(unsigned m) { vMudo = m; aplicaG(); }
EMSCRIPTEN_KEEPALIVE void rgm_v2m_gain(int i, float g) { if (i < 0 || i > 15) return; vg[i] = g; aplicaG(); }
EMSCRIPTEN_KEEPALIVE unsigned rgm_v2m_used(void) { return rg_v2m_usados; }
EMSCRIPTEN_KEEPALIVE void rgm_v2m_close(void) {
  if (isOpen) { player.Stop(); player.Close(); }
  isOpen = false;
  if (tune) { free(tune); tune = NULL; }
  posSamples = 0;
}

EMSCRIPTEN_KEEPALIVE int rgm_v2m_open(const unsigned char* data, int len, int sampleRate) {
  rgm_v2m_close();
  if (len < 4 || data[2] != 0 || data[3] != 0) return 1;
  if (!sdReady) { sdInit(); sdReady = true; }
  ssbase base;
  if (CheckV2MVersion(data, len, base) < 0) return 2;
  int outLen = 0;
  ConvertV2M(data, len, &tune, &outLen);
  if (!tune) return 3;
  rate = sampleRate > 0 ? sampleRate : 44100;
  player.Init();
  if (!player.Open(tune, rate)) return 4;
  player.Play(0);
  for (int i = 0; i < 16; i++) vg[i] = 1; vMudo = 0; aplicaG(); rg_v2m_usados = 0;
  isOpen = true;
  return 0;
}

// Devolve quantos quadros saíram (0 = a música acabou)
EMSCRIPTEN_KEEPALIVE int rgm_v2m_render(float* outL, float* outR, uint32_t frames) {
  if (!isOpen || !player.IsPlaying()) { memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
  if (bufLen < frames) { free(buf); buf = (float*)malloc(frames * 8); bufLen = frames; }
  player.Render(buf, frames);
  for (uint32_t i = 0; i < frames; i++) { outL[i] = buf[i * 2]; outR[i] = buf[i * 2 + 1]; }
  posSamples += frames;
  return frames;
}

EMSCRIPTEN_KEEPALIVE double rgm_v2m_pos_ms(void) { return posSamples * 1000.0 / rate; }
EMSCRIPTEN_KEEPALIVE double rgm_v2m_length_ms(void) { return isOpen ? player.Length() * 1000.0 : 0; }

EMSCRIPTEN_KEEPALIVE void rgm_v2m_seek_ms(double ms) {
  if (!isOpen) return;
  if (ms < 0) ms = 0;
  player.Stop();
  player.Play((uint32_t)ms);
  posSamples = ms * rate / 1000.0;
}

}
