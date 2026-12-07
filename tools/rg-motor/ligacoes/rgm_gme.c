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
EMSCRIPTEN_KEEPALIVE const char* rgm_gme_type(void) {
  gme_type_t t = emu ? gme_type(emu) : 0;
  return t ? gme_type_system(t) : "";
}
