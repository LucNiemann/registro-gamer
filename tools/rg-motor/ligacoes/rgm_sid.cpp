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

}
