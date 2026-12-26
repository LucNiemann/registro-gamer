// Registro Gamer — motor de chiptune: SPC, NSF, NSFE, GBS, AY, HES
// Ligação própria do Registro Gamer em cima do Game Music Emu
// (Shay Green "blargg", Michael Pyne e colaboradores).
#include <stdlib.h>
#include <string.h>
#include <emscripten.h>
#include "gme.h"

static Music_Emu* emu = NULL;
static short* buf = NULL;
static int bufLen = 0;
static int track = 0;
static char text[1024];
static int lens[4];          // duração, intro, loop, duração "de tocar"

EMSCRIPTEN_KEEPALIVE void rgm_gme_close(void) {
  if (emu) gme_delete(emu);
  emu = NULL;
}

EMSCRIPTEN_KEEPALIVE int rgm_gme_open(const void* data, long len, int rate) {
  rgm_gme_close();
  if (gme_open_data(data, len, &emu, rate > 0 ? rate : 44100)) { emu = NULL; return 1; }
  gme_enable_accuracy(emu, 1);
  gme_set_stereo_depth(emu, 0.0);
  return 0;
}

EMSCRIPTEN_KEEPALIVE int rgm_gme_track_count(void) { return emu ? gme_track_count(emu) : 0; }

EMSCRIPTEN_KEEPALIVE int rgm_gme_start(int t) {
  if (!emu) return 1;
  track = t;
  lens[0] = lens[1] = lens[2] = lens[3] = -1;
  gme_info_t* inf = NULL;
  if (!gme_track_info(emu, &inf, t) && inf) {
    lens[0] = inf->length; lens[1] = inf->intro_length; lens[2] = inf->loop_length; lens[3] = inf->play_length;
    gme_free_info(inf);
  }
  if (gme_start_track(emu, t)) return 2;
  gme_set_fade_msecs(emu, -1, 0);   // sem fade próprio: o player do Registro Gamer faz o fim
  return 0;
}

// 0 = duração, 1 = intro, 2 = loop, 3 = duração para tocar (ms; -1 = não informado)
EMSCRIPTEN_KEEPALIVE int rgm_gme_len(int i) { return (i >= 0 && i < 4) ? lens[i] : -1; }

// textos da faixa: 0 = sistema, 1 = jogo, 2 = música, 3 = autor
EMSCRIPTEN_KEEPALIVE const char* rgm_gme_text(int t, int i) {
  text[0] = 0;
  gme_info_t* inf = NULL;
  if (emu && !gme_track_info(emu, &inf, t) && inf) {
    const char* s = i == 0 ? inf->system : i == 1 ? inf->game : i == 2 ? inf->song : inf->author;
    if (s) { strncpy(text, s, sizeof(text) - 1); text[sizeof(text) - 1] = 0; }
    gme_free_info(inf);
  }
  return text;
}

EMSCRIPTEN_KEEPALIVE int rgm_gme_render(float* outL, float* outR, int frames) {
  if (!emu) { memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
  if (bufLen < frames) { free(buf); buf = (short*)malloc(frames * 4); bufLen = frames; }
  if (gme_play(emu, frames * 2, buf)) { memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
  for (int i = 0; i < frames; i++) { outL[i] = buf[i * 2] / 32768.0f; outR[i] = buf[i * 2 + 1] / 32768.0f; }
  return frames;
}

// fade no fim (início e duração em ms; início -1 = sem fim próprio)
EMSCRIPTEN_KEEPALIVE void rgm_gme_set_fade(int startMs, int lenMs) { if (emu) gme_set_fade_msecs(emu, startMs, lenMs); }

EMSCRIPTEN_KEEPALIVE int rgm_gme_ended(void) { return emu ? gme_track_ended(emu) : 1; }
EMSCRIPTEN_KEEPALIVE int rgm_gme_pos_ms(void) { return emu ? gme_tell_scaled(emu) : 0; }
// Avança (ou volta) até o ponto; em SPC pode demorar, então o player chama em passos
EMSCRIPTEN_KEEPALIVE int rgm_gme_seek_ms(int ms) { return emu ? (gme_seek_scaled(emu, ms) ? 1 : 0) : 1; }
EMSCRIPTEN_KEEPALIVE void rgm_gme_set_tempo(double t) { if (emu) gme_set_tempo(emu, t > 0 ? t : 1.0); }
EMSCRIPTEN_KEEPALIVE int rgm_gme_voice_count(void) { return emu ? gme_voice_count(emu) : 0; }
EMSCRIPTEN_KEEPALIVE const char* rgm_gme_voice_name(int i) { const char* s = emu ? gme_voice_name(emu, i) : 0; return s ? s : ""; }
EMSCRIPTEN_KEEPALIVE void rgm_gme_set_mute_mask(int m) { if (emu) gme_mute_voices(emu, m); }
// volume da voz (1 = normal): alteração nossa no Game Music Emu (alteracoes/gme-volumes.patch)
void gme_rg_volume(Music_Emu*, int, float);
EMSCRIPTEN_KEEPALIVE void rgm_gme_gain(int i, float g) { if (emu) gme_rg_volume(emu, i, g); }
EMSCRIPTEN_KEEPALIVE const char* rgm_gme_type(void) {
  gme_type_t t = emu ? gme_type(emu) : 0;
  return t ? gme_type_system(t) : "";
}

// ───────────── osciloscópio por canal ─────────────
// Uma cópia do emulador para cada voz, tocando só aquela voz (ver rgm_vgm.cpp).
// O Game Music Emu pula o silêncio do começo da faixa, e o tanto que ele pula depende do som: uma voz
// sozinha pularia outro tanto. Então as cópias não pulam nada (gme_ignore_silence) e avançam exatamente o
// que o player principal pulou (scSkip, em amostras), medido comparando o começo das duas formas.
#define SC_MAX 32
static Music_Emu* sc[SC_MAX];
static void* scMem[SC_MAX];
static int scN = 0, scRate = 44100;
static long scSkip = 0;
static float* scOut = NULL;
static int scOutLen = 0;
static short* scBuf = NULL;
static int scBufLen = 0;

EMSCRIPTEN_KEEPALIVE void rgm_gme_scope_close(void) {
  for (int i = 0; i < scN; i++) { if (sc[i]) gme_delete(sc[i]); free(scMem[i]); sc[i] = NULL; scMem[i] = NULL; }
  scN = 0;
}
// quantas amostras (contando os dois lados) o player principal pula no começo da faixa t
static long medirPulo(const void* data, long len, int rate, int t) {
  enum { A = 2048, LIM = 3 * 44100 * 2 };
  Music_Emu *pa = NULL, *pb = NULL;
  long pulo = 0;
  if (gme_open_data(data, len, &pa, rate) || gme_open_data(data, len, &pb, rate)) { if (pa) gme_delete(pa); return 0; }
  gme_enable_accuracy(pa, 1); gme_set_stereo_depth(pa, 0.0);
  gme_enable_accuracy(pb, 1); gme_set_stereo_depth(pb, 0.0); gme_ignore_silence(pb, 1);
  short* a = (short*)malloc(A * 2); short* b = (short*)malloc((LIM + A) * 2);
  if (a && b && !gme_start_track(pa, t) && !gme_start_track(pb, t) && !gme_play(pa, A, a) && !gme_play(pb, LIM + A, b)) {
    int som = 0; for (int i = 0; i < A; i++) if (a[i]) { som = 1; break; }
    if (som) for (long k = 0; k <= LIM; k += 2) { if (!memcmp(a, b + k, A * 2)) { pulo = k; break; } }
  }
  free(a); free(b); gme_delete(pa); gme_delete(pb);
  return pulo;
}
// Devolve o número de vozes (0 = falhou)
EMSCRIPTEN_KEEPALIVE int rgm_gme_scope_open(const void* data, long len, int rate, int t) {
  rgm_gme_scope_close();
  scRate = rate > 0 ? rate : 44100;
  Music_Emu* probe = NULL;
  if (gme_open_data(data, len, &probe, scRate)) return 0;
  int n = gme_voice_count(probe);
  gme_delete(probe);
  if (n > SC_MAX) n = SC_MAX;
  scSkip = medirPulo(data, len, scRate, t);
  for (int i = 0; i < n; i++) {
    scMem[i] = malloc(len); memcpy(scMem[i], data, len);
    scN = i + 1;
    if (gme_open_data(scMem[i], len, &sc[i], scRate)) { sc[i] = NULL; rgm_gme_scope_close(); return 0; }
    gme_enable_accuracy(sc[i], 1);
    gme_set_stereo_depth(sc[i], 0.0);
    gme_ignore_silence(sc[i], 1);
    gme_mute_voices(sc[i], ~(1 << i));
    gme_start_track(sc[i], t);
    gme_set_fade_msecs(sc[i], -1, 0);
    if (scSkip) gme_seek_samples(sc[i], (int)scSkip);
  }
  return scN;
}
EMSCRIPTEN_KEEPALIVE int rgm_gme_scope_render(int frames) {
  if (scOutLen < scN * frames) { free(scOut); scOut = (float*)malloc(scN * frames * 4); scOutLen = scN * frames; }
  if (scBufLen < frames) { free(scBuf); scBuf = (short*)malloc(frames * 4); scBufLen = frames; }
  for (int i = 0; i < scN; i++) {
    float* o = scOut + i * frames;
    if (!sc[i] || gme_play(sc[i], frames * 2, scBuf)) { memset(o, 0, frames * 4); continue; }
    for (int k = 0; k < frames; k++) o[k] = (scBuf[k * 2] + scBuf[k * 2 + 1]) / 65536.0f;
  }
  return scN;
}
EMSCRIPTEN_KEEPALIVE float* rgm_gme_scope_out(void) { return scOut; }
// ms contado como no player principal (depois do silêncio pulado)
EMSCRIPTEN_KEEPALIVE void rgm_gme_scope_seek_ms(int ms) {
  long alvo = (long)((double)ms * scRate / 1000.0) * 2 + scSkip;
  for (int i = 0; i < scN; i++) if (sc[i]) gme_seek_samples(sc[i], (int)alvo);
}
EMSCRIPTEN_KEEPALIVE void rgm_gme_scope_set_tempo(double t) { for (int i = 0; i < scN; i++) if (sc[i]) gme_set_tempo(sc[i], t > 0 ? t : 1.0); }
