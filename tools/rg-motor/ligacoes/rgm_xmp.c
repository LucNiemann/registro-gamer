// Registro Gamer — motor de chiptune: módulos MOD, S3M, XM, IT
// Ligação própria do Registro Gamer em cima do libxmp
// (Claudio Matsuoka, Hipolito Carraro Jr., Alice Rowan e colaboradores).
// No programa (RGM_COM_OPENMPT), o que o libxmp não abre vai para o libopenmpt (OpenMPT Devs, BSD): MO3 e os módulos
// raros que o site toca pelo libopenmpt (AMS, C67, M15, MMS, NST, PLM, SFX, STP...). Mesmas funções, por dentro.
#include <stdlib.h>
#include <string.h>
#include <emscripten.h>
#include "xmp.h"
#ifdef RGM_COM_OPENMPT
#include "libopenmpt/libopenmpt.h"
#include "libopenmpt/libopenmpt_ext.h"
static openmpt_module_ext* mx = NULL;
static openmpt_module* mm = NULL;
static openmpt_module_ext_interface_interactive ia;
static int mRate = 44100;
static char mTitulo[256];
#endif

static xmp_context ctx = NULL;
static int loaded = 0, playing = 0, ended = 0;
static short* buf = NULL;
static int bufLen = 0;
static int loops = 1;
#ifdef RGM_COM_OPENMPT
void rgm_mpt_gain(int ch, float g);   // rgm_mpt.cpp: volume dos canais no OpenMPT
#endif

EMSCRIPTEN_KEEPALIVE void rgm_xmp_close(void) {
#ifdef RGM_COM_OPENMPT
  if (mx) { openmpt_module_ext_destroy(mx); mx = NULL; mm = NULL; playing = loaded = 0; }
#endif
  if (!ctx) return;
  if (playing) xmp_end_player(ctx);
  if (loaded) xmp_release_module(ctx);
  playing = loaded = 0;
}

EMSCRIPTEN_KEEPALIVE int rgm_xmp_open(void* data, long len, int rate) {
  if (!ctx) ctx = xmp_create_context();
  rgm_xmp_close();
  if (xmp_load_module_from_memory(ctx, data, len)) {
#ifdef RGM_COM_OPENMPT
    int erro = 0;
    mx = openmpt_module_ext_create_from_memory(data, (size_t)len, NULL, NULL, NULL, NULL, &erro, NULL, NULL);
    if (!mx) return 1;
    mm = openmpt_module_ext_get_module(mx);
    memset(&ia, 0, sizeof ia);
    openmpt_module_ext_get_interface(mx, LIBOPENMPT_EXT_C_INTERFACE_INTERACTIVE, &ia, sizeof ia);
    rgm_mpt_gain(-1, 1);
    mRate = rate > 0 ? rate : 44100; loaded = playing = 1; ended = 0; loops = 1;
    openmpt_module_set_repeat_count(mm, 0);
    openmpt_module_set_render_param(mm, OPENMPT_MODULE_RENDER_MASTERGAIN_MILLIBEL, 230);   // ~ o mesmo nível do libxmp (medido com o mesmo módulo em MO3 e IT)
    const char* t = openmpt_module_get_metadata(mm, "title"); mTitulo[0] = 0;
    if (t) { strncpy(mTitulo, t, sizeof mTitulo - 1); mTitulo[sizeof mTitulo - 1] = 0; openmpt_free_string(t); }
    return 0;
#else
    return 1;
#endif
  }
  loaded = 1;
  if (xmp_start_player(ctx, rate > 0 ? rate : 44100, 0)) return 2;
  playing = 1; ended = 0; loops = 1;
  xmp_set_player(ctx, XMP_PLAYER_INTERP, XMP_INTERP_SPLINE);
  return 0;
}

// quantas vezes a música repete antes de acabar (0 = para sempre)
EMSCRIPTEN_KEEPALIVE void rgm_xmp_set_loops(int n) {
  loops = n;
#ifdef RGM_COM_OPENMPT
  if (mm) openmpt_module_set_repeat_count(mm, n <= 0 ? -1 : n - 1);
#endif
}

EMSCRIPTEN_KEEPALIVE int rgm_xmp_render(float* outL, float* outR, int frames) {
  if (!playing || ended) { memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
#ifdef RGM_COM_OPENMPT
  if (mm) {
    int f = (int)openmpt_module_read_float_stereo(mm, mRate, (size_t)frames, outL, outR);
    if (f < frames) { memset(outL + f, 0, (frames - f) * 4); memset(outR + f, 0, (frames - f) * 4); if (f == 0) ended = 1; }
    return f;
  }
#endif
  if (bufLen < frames) { free(buf); buf = (short*)malloc(frames * 4); bufLen = frames; }
  if (xmp_play_buffer(ctx, buf, frames * 4, loops) != 0) { ended = 1; memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
  for (int i = 0; i < frames; i++) { outL[i] = buf[i * 2] / 32768.0f; outR[i] = buf[i * 2 + 1] / 32768.0f; }
  return frames;
}

EMSCRIPTEN_KEEPALIVE int rgm_xmp_ended(void) { return ended; }
#ifdef RGM_COM_OPENMPT
#define SE_MPT(x) if (mm) { x; }
#else
#define SE_MPT(x)
#endif
EMSCRIPTEN_KEEPALIVE int rgm_xmp_pos_ms(void) { struct xmp_frame_info fi; if (!playing) return 0; SE_MPT(return (int)(openmpt_module_get_position_seconds(mm) * 1000)) xmp_get_frame_info(ctx, &fi); return fi.time; }
EMSCRIPTEN_KEEPALIVE int rgm_xmp_length_ms(void) { struct xmp_frame_info fi; if (!playing) return 0; SE_MPT(return (int)(openmpt_module_get_duration_seconds(mm) * 1000)) xmp_get_frame_info(ctx, &fi); return fi.total_time; }
EMSCRIPTEN_KEEPALIVE void rgm_xmp_seek_ms(int ms) { if (!playing) return; SE_MPT(openmpt_module_set_position_seconds(mm, ms < 0 ? 0 : ms / 1000.0); ended = 0; return) xmp_seek_time(ctx, ms < 0 ? 0 : ms); ended = 0; }
EMSCRIPTEN_KEEPALIVE void rgm_xmp_set_tempo(double t) { if (!playing) return; SE_MPT(if (ia.set_tempo_factor) ia.set_tempo_factor(mx, t > 0 ? t : 1.0); return) xmp_set_tempo_factor(ctx, t > 0 ? 1.0 / t : 1.0); }
EMSCRIPTEN_KEEPALIVE int rgm_xmp_channels(void) { struct xmp_module_info mi; if (!loaded) return 0; SE_MPT(return openmpt_module_get_num_channels(mm)) xmp_get_module_info(ctx, &mi); return mi.mod ? mi.mod->chn : 0; }
EMSCRIPTEN_KEEPALIVE void rgm_xmp_mute(int ch, int on) { if (!playing) return; SE_MPT(if (ia.set_channel_mute_status) ia.set_channel_mute_status(mx, ch, on ? 1 : 0); return) xmp_channel_mute(ctx, ch, on ? 1 : 0); }
// volume do canal (1 = normal), por cima do volume que a música manda
EMSCRIPTEN_KEEPALIVE void rgm_xmp_gain(int ch, float g) { if (!playing) return; SE_MPT(rgm_mpt_gain(ch, g); return) xmp_channel_vol(ctx, ch, (int)(g * 100 + 0.5f)); }
EMSCRIPTEN_KEEPALIVE void rgm_xmp_set_interp(int v) { if (!playing) return; SE_MPT(return) xmp_set_player(ctx, XMP_PLAYER_INTERP, v); }
EMSCRIPTEN_KEEPALIVE const char* rgm_xmp_title(void) { struct xmp_module_info mi; if (!loaded) return ""; SE_MPT(return mTitulo) xmp_get_module_info(ctx, &mi); return mi.mod ? mi.mod->name : ""; }

// ───────────── osciloscópio por canal ─────────────
// Uma cópia do player para cada canal do módulo, tocando só aquele canal (ver rgm_vgm.cpp).
#define SC_MAX 64
static xmp_context sc[SC_MAX];
static int scOk[SC_MAX];
static int scN = 0, scLoops = 1;
static float* scOut = NULL;
static int scOutLen = 0;
static short* scBuf = NULL;
static int scBufLen = 0;

EMSCRIPTEN_KEEPALIVE void rgm_xmp_scope_close(void) {
  for (int i = 0; i < scN; i++) if (sc[i]) { if (scOk[i]) { xmp_end_player(sc[i]); xmp_release_module(sc[i]); } xmp_free_context(sc[i]); sc[i] = NULL; scOk[i] = 0; }
  scN = 0;
}
EMSCRIPTEN_KEEPALIVE int rgm_xmp_scope_open(void* data, long len, int rate, int loops) {
  rgm_xmp_scope_close();
  xmp_context pr = xmp_create_context();
  if (xmp_load_module_from_memory(pr, data, len)) { xmp_free_context(pr); return 0; }
  struct xmp_module_info mi; xmp_get_module_info(pr, &mi);
  int n = mi.mod ? mi.mod->chn : 0;
  xmp_release_module(pr); xmp_free_context(pr);
  if (n > SC_MAX) n = SC_MAX;
  scLoops = loops;
  for (int i = 0; i < n; i++) {
    sc[i] = xmp_create_context(); scOk[i] = 0; scN = i + 1;
    if (xmp_load_module_from_memory(sc[i], data, len)) { rgm_xmp_scope_close(); return 0; }
    if (xmp_start_player(sc[i], rate > 0 ? rate : 44100, 0)) { xmp_release_module(sc[i]); rgm_xmp_scope_close(); return 0; }
    scOk[i] = 1;
    xmp_set_player(sc[i], XMP_PLAYER_INTERP, XMP_INTERP_SPLINE);
    for (int c = 0; c < n; c++) xmp_channel_mute(sc[i], c, c == i ? 0 : 1);
  }
  return scN;
}
EMSCRIPTEN_KEEPALIVE int rgm_xmp_scope_render(int frames) {
  if (scOutLen < scN * frames) { free(scOut); scOut = (float*)malloc(scN * frames * 4); scOutLen = scN * frames; }
  if (scBufLen < frames) { free(scBuf); scBuf = (short*)malloc(frames * 4); scBufLen = frames; }
  for (int i = 0; i < scN; i++) {
    float* o = scOut + i * frames;
    if (xmp_play_buffer(sc[i], scBuf, frames * 4, scLoops) != 0) { memset(o, 0, frames * 4); continue; }
    for (int k = 0; k < frames; k++) o[k] = (scBuf[k * 2] + scBuf[k * 2 + 1]) / 65536.0f;
  }
  return scN;
}
EMSCRIPTEN_KEEPALIVE float* rgm_xmp_scope_out(void) { return scOut; }
EMSCRIPTEN_KEEPALIVE void rgm_xmp_scope_seek_ms(int ms) { for (int i = 0; i < scN; i++) xmp_seek_time(sc[i], ms < 0 ? 0 : ms); }
EMSCRIPTEN_KEEPALIVE void rgm_xmp_scope_set_tempo(double t) { for (int i = 0; i < scN; i++) xmp_set_tempo_factor(sc[i], t > 0 ? 1.0 / t : 1.0); }
