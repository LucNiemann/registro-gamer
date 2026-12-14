// Registro Gamer — motor de chiptune: SID e MUS (Commodore 64)
// Ligação própria do Registro Gamer em cima do libsidplayfp e do reSIDfp
// (Simon White, Antti Lankila, Leandro Nini e colaboradores).
#include <stdlib.h>
#include <string.h>
#include <emscripten.h>
#include "sidplayfp/sidplayfp.h"
#include "sidplayfp/SidTune.h"
#include "sidplayfp/SidTuneInfo.h"
#include "sidplayfp/SidConfig.h"
#include "sidplayfp/SidInfo.h"
#include "builders/residfp-builder/residfp.h"
#include <exception>
#include <string>

static std::string lastError;

static sidplayfp* engine = NULL;
static ReSIDfpBuilder* builder = NULL;
static SidTune* tune = NULL;
static unsigned int rate = 44100;
static short* buf = NULL;
static unsigned int bufLen = 0;
static double posSamples = 0;
static unsigned int muteMask = 0;
static int speedPct = 100;

static void applyMutes() {
  if (!engine) return;
  unsigned int n = engine->installedSIDs();
  for (unsigned int s = 0; s < n && s < 3; s++)
    for (unsigned int v = 0; v < 3; v++) engine->mute(s, v, (muteMask >> (s * 3 + v)) & 1);
}

static bool restart(unsigned int song) {
  if (!engine || !tune) return false;
  tune->selectSong(song);
  if (!engine->load(tune)) return false;
  posSamples = 0;
  applyMutes();
  engine->fastForward(speedPct);
  return true;
}

extern "C" {

EMSCRIPTEN_KEEPALIVE void rgm_sid_close(void) {
  if (engine) { engine->stop(); engine->load(NULL); }
  if (tune) { delete tune; tune = NULL; }
  posSamples = 0;
}

// song: 0 = música inicial do arquivo; 1..N = música escolhida
static int openImpl(const unsigned char* data, unsigned int len, unsigned int sampleRate, unsigned int song) {
  rgm_sid_close();
  rate = sampleRate > 0 ? sampleRate : 44100;
  if (!engine) {
    engine = new sidplayfp();
    builder = new ReSIDfpBuilder("rg");
    builder->create(engine->info().maxsids());
    if (!builder->getStatus()) return 1;
  }
  SidConfig cfg = engine->config();
  cfg.frequency = rate;
  cfg.playback = SidConfig::STEREO;
  cfg.samplingMethod = SidConfig::INTERPOLATE;
  cfg.fastSampling = false;
  cfg.powerOnDelay = 0x800;   // fixo (o padrão é sorteado): o osciloscópio por canal precisa do mesmo tempo que o som
  cfg.sidEmulation = builder;
  if (!engine->config(cfg)) return 2;
  tune = new SidTune(data, len);
  if (!tune->getStatus()) { delete tune; tune = NULL; return 3; }
  muteMask = 0;
  if (!restart(song)) return 4;
  return 0;
}

EMSCRIPTEN_KEEPALIVE int rgm_sid_open(const unsigned char* data, unsigned int len, unsigned int sampleRate, unsigned int song) {
  try { return openImpl(data, len, sampleRate, song); }
  catch (std::exception& e) { lastError = e.what(); return 90; }
  catch (...) { lastError = "erro desconhecido"; return 91; }
}
EMSCRIPTEN_KEEPALIVE const char* rgm_sid_error(void) {
  if (!lastError.empty()) return lastError.c_str();
  if (engine && engine->error()) return engine->error();
  return tune && !tune->getStatus() ? tune->statusString() : "";
}

EMSCRIPTEN_KEEPALIVE int rgm_sid_render(float* outL, float* outR, unsigned int frames) {
  if (!engine || !tune) { memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
  if (bufLen < frames) { free(buf); buf = (short*)malloc(frames * 4); bufLen = frames; }
  unsigned int got = engine->play(buf, frames * 2) / 2;
  for (unsigned int i = 0; i < got; i++) { outL[i] = buf[i * 2] / 32768.0f; outR[i] = buf[i * 2 + 1] / 32768.0f; }
  for (unsigned int i = got; i < frames; i++) { outL[i] = 0; outR[i] = 0; }
  posSamples += got * speedPct / 100.0;
  return got;
}

EMSCRIPTEN_KEEPALIVE double rgm_sid_pos_ms(void) { return posSamples * 1000.0 / rate; }
EMSCRIPTEN_KEEPALIVE int rgm_sid_songs(void) { return tune ? (int)tune->getInfo()->songs() : 0; }
EMSCRIPTEN_KEEPALIVE int rgm_sid_current(void) { return tune ? (int)tune->getInfo()->currentSong() : 0; }
EMSCRIPTEN_KEEPALIVE int rgm_sid_start_song(void) { return tune ? (int)tune->getInfo()->startSong() : 0; }
EMSCRIPTEN_KEEPALIVE int rgm_sid_select(unsigned int song) { return restart(song) ? 0 : 1; }
EMSCRIPTEN_KEEPALIVE int rgm_sid_chips(void) { return engine ? (int)engine->installedSIDs() : 0; }
EMSCRIPTEN_KEEPALIVE void rgm_sid_set_mute_mask(unsigned int m) { muteMask = m; applyMutes(); }

EMSCRIPTEN_KEEPALIVE void rgm_sid_set_speed(double s) {
  speedPct = (int)(s * 100 + 0.5);
  if (speedPct < 100) speedPct = 100;   // o libsidplayfp só acelera
  if (engine) engine->fastForward(speedPct);
}

// textos do cabeçalho: 0 = título, 1 = autor, 2 = lançamento
EMSCRIPTEN_KEEPALIVE const char* rgm_sid_info(unsigned int i) {
  if (!tune) return "";
  const SidTuneInfo* inf = tune->getInfo();
  return i < inf->numberOfInfoStrings() ? inf->infoString(i) : "";
}

// Pular para um ponto: o SID não tem como pular direto, então avança sem som até lá
EMSCRIPTEN_KEEPALIVE void rgm_sid_skip_to_ms(double ms) {
  if (!engine || !tune) return;
  double target = ms * rate / 1000.0;
  if (target < posSamples) restart(tune->getInfo()->currentSong());
  const unsigned int CH = 8192;
  if (bufLen < CH) { free(buf); buf = (short*)malloc(CH * 4); bufLen = CH; }
  int sp = speedPct;
  engine->fastForward(3200);   // 32x mais rápido enquanto avança
  while (posSamples < target) {
    unsigned int got = engine->play(buf, CH * 2) / 2;
    if (!got) break;
    posSamples += got * 32.0;
  }
  engine->fastForward(sp);
}


// ───────────── osciloscópio por canal ─────────────
// Uma cópia do C64 para cada voz, tocando só aquela voz (ver rgm_vgm.cpp).
struct SidScope { sidplayfp* e; ReSIDfpBuilder* b; SidTune* t; };
static SidScope sc[9];
static int scN = 0;
static float* scOut = NULL;
static unsigned int scOutLen = 0;
static short* scBuf = NULL;
static unsigned int scBufLen = 0;

EMSCRIPTEN_KEEPALIVE void rgm_sid_scope_close(void) {
  for (int i = 0; i < scN; i++) {
    if (sc[i].e) { sc[i].e->stop(); sc[i].e->load(NULL); delete sc[i].e; }
    if (sc[i].b) delete sc[i].b;
    if (sc[i].t) delete sc[i].t;
    sc[i].e = NULL; sc[i].b = NULL; sc[i].t = NULL;
  }
  scN = 0;
}
// song: 1..N; devolve o número de vozes (0 = falhou). O Worker abre o arquivo com rgm_sid_open antes.
static int scopeOpenImpl(const unsigned char* data, unsigned int len, unsigned int sampleRate, unsigned int song) {
  rgm_sid_scope_close();
  if (!engine) return 0;
  int n = (int)engine->installedSIDs() * 3;
  if (n <= 0) n = 3;
  if (n > 9) n = 9;
  for (int i = 0; i < n; i++) {
    SidScope& s = sc[i]; scN = i + 1;
    s.e = new sidplayfp(); s.b = new ReSIDfpBuilder("rgsc"); s.t = NULL;
    s.b->create(s.e->info().maxsids());
    if (!s.b->getStatus()) { rgm_sid_scope_close(); return 0; }
    SidConfig cfg = s.e->config();
    cfg.frequency = sampleRate > 0 ? sampleRate : 44100;
    cfg.playback = SidConfig::STEREO; cfg.samplingMethod = SidConfig::INTERPOLATE; cfg.fastSampling = false;
    cfg.powerOnDelay = 0x800;
    cfg.sidEmulation = s.b;
    if (!s.e->config(cfg)) { rgm_sid_scope_close(); return 0; }
    s.t = new SidTune(data, len);
    if (!s.t->getStatus()) { rgm_sid_scope_close(); return 0; }
    s.t->selectSong(song);
    if (!s.e->load(s.t)) { rgm_sid_scope_close(); return 0; }
    for (unsigned int c = 0; c < 3; c++) for (unsigned int v = 0; v < 3; v++) s.e->mute(c, v, (int)(c * 3 + v) != i);
    s.e->fastForward(speedPct);
  }
  return scN;
}
EMSCRIPTEN_KEEPALIVE int rgm_sid_scope_open(const unsigned char* data, unsigned int len, unsigned int sampleRate, unsigned int song) {
  try { return scopeOpenImpl(data, len, sampleRate, song); } catch (...) { rgm_sid_scope_close(); return 0; }
}
EMSCRIPTEN_KEEPALIVE int rgm_sid_scope_render(unsigned int frames) {
  if (scOutLen < scN * frames) { free(scOut); scOut = (float*)malloc(scN * frames * 4); scOutLen = scN * frames; }
  if (scBufLen < frames) { free(scBuf); scBuf = (short*)malloc(frames * 4); scBufLen = frames; }
  for (int i = 0; i < scN; i++) {
    float* o = scOut + i * frames;
    unsigned int got = sc[i].e->play(scBuf, frames * 2) / 2;
    for (unsigned int k = 0; k < got; k++) o[k] = (scBuf[k * 2] + scBuf[k * 2 + 1]) / 65536.0f;
    for (unsigned int k = got; k < frames; k++) o[k] = 0;
  }
  return scN;
}
EMSCRIPTEN_KEEPALIVE float* rgm_sid_scope_out(void) { return scOut; }
EMSCRIPTEN_KEEPALIVE void rgm_sid_scope_set_speed(int pct) { for (int i = 0; i < scN; i++) sc[i].e->fastForward(pct < 100 ? 100 : pct); }
// avança sem som até `frames` quadros (na taxa de saída) — o SID não pula direto
EMSCRIPTEN_KEEPALIVE void rgm_sid_scope_skip(unsigned int frames) {
  const unsigned int CH = 8192;
  if (scBufLen < CH) { free(scBuf); scBuf = (short*)malloc(CH * 4); scBufLen = CH; }
  for (int i = 0; i < scN; i++) {
    unsigned int left = frames / 32 + 1;
    sc[i].e->fastForward(3200);
    while (left > 0) { unsigned int n = left < CH ? left : CH; unsigned int got = sc[i].e->play(scBuf, n * 2) / 2; if (!got) break; left -= got < left ? got : left; }
    sc[i].e->fastForward(speedPct);
  }
}

}
