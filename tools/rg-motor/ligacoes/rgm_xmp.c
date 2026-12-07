// Registro Gamer — motor de chiptune: módulos MOD, S3M, XM, IT
// Ligação própria do Registro Gamer em cima do libxmp
// (Claudio Matsuoka, Hipolito Carraro Jr., Alice Rowan e colaboradores).
#include <stdlib.h>
#include <string.h>
#include <emscripten.h>
#include "xmp.h"

static xmp_context ctx = NULL;
static int loaded = 0, playing = 0, ended = 0;
static short* buf = NULL;
static int bufLen = 0;
static int loops = 1;

EMSCRIPTEN_KEEPALIVE void rgm_xmp_close(void) {
  if (!ctx) return;
  if (playing) xmp_end_player(ctx);
  if (loaded) xmp_release_module(ctx);
  playing = loaded = 0;
}

EMSCRIPTEN_KEEPALIVE int rgm_xmp_open(void* data, long len, int rate) {
  if (!ctx) ctx = xmp_create_context();
  rgm_xmp_close();
  if (xmp_load_module_from_memory(ctx, data, len)) return 1;
  loaded = 1;
  if (xmp_start_player(ctx, rate > 0 ? rate : 44100, 0)) return 2;
  playing = 1; ended = 0; loops = 1;
  xmp_set_player(ctx, XMP_PLAYER_INTERP, XMP_INTERP_SPLINE);
  return 0;
}

// quantas vezes a música repete antes de acabar (0 = para sempre)
EMSCRIPTEN_KEEPALIVE void rgm_xmp_set_loops(int n) { loops = n; }

EMSCRIPTEN_KEEPALIVE int rgm_xmp_render(float* outL, float* outR, int frames) {
  if (!playing || ended) { memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
  if (bufLen < frames) { free(buf); buf = (short*)malloc(frames * 4); bufLen = frames; }
  if (xmp_play_buffer(ctx, buf, frames * 4, loops) != 0) { ended = 1; memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
  for (int i = 0; i < frames; i++) { outL[i] = buf[i * 2] / 32768.0f; outR[i] = buf[i * 2 + 1] / 32768.0f; }
  return frames;
}

EMSCRIPTEN_KEEPALIVE int rgm_xmp_ended(void) { return ended; }
EMSCRIPTEN_KEEPALIVE int rgm_xmp_pos_ms(void) { struct xmp_frame_info fi; if (!playing) return 0; xmp_get_frame_info(ctx, &fi); return fi.time; }
EMSCRIPTEN_KEEPALIVE int rgm_xmp_length_ms(void) { struct xmp_frame_info fi; if (!playing) return 0; xmp_get_frame_info(ctx, &fi); return fi.total_time; }
EMSCRIPTEN_KEEPALIVE void rgm_xmp_seek_ms(int ms) { if (playing) { xmp_seek_time(ctx, ms < 0 ? 0 : ms); ended = 0; } }
EMSCRIPTEN_KEEPALIVE void rgm_xmp_set_tempo(double t) { if (playing) xmp_set_tempo_factor(ctx, t > 0 ? 1.0 / t : 1.0); }
EMSCRIPTEN_KEEPALIVE int rgm_xmp_channels(void) { struct xmp_module_info mi; if (!loaded) return 0; xmp_get_module_info(ctx, &mi); return mi.mod ? mi.mod->chn : 0; }
EMSCRIPTEN_KEEPALIVE void rgm_xmp_mute(int ch, int on) { if (playing) xmp_channel_mute(ctx, ch, on ? 1 : 0); }
EMSCRIPTEN_KEEPALIVE void rgm_xmp_set_interp(int v) { if (playing) xmp_set_player(ctx, XMP_PLAYER_INTERP, v); }
EMSCRIPTEN_KEEPALIVE const char* rgm_xmp_title(void) { struct xmp_module_info mi; if (!loaded) return ""; xmp_get_module_info(ctx, &mi); return mi.mod ? mi.mod->name : ""; }
