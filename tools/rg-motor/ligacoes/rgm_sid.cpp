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

// volume de cada voz (1 = normal): alteração nossa no libsidplayfp (alteracoes/sid-volumes.patch): o mute com a voz + 16
float rg_sid_ganho = 1;
static float sidG[9] = { 1, 1, 1, 1, 1, 1, 1, 1, 1 };
static void applyGains() {
  if (!engine) return;
  unsigned int n = engine->installedSIDs();
  for (unsigned int s = 0; s < n && s < 3; s++)
    for (unsigned int v = 0; v < 3; v++) { rg_sid_ganho = sidG[s * 3 + v]; engine->mute(s, v + 16, false); }
}

static bool restart(unsigned int song) {
  if (!engine || !tune) return false;
  tune->selectSong(song);
  if (!engine->load(tune)) return false;
  posSamples = 0;
  applyMutes(); applyGains();
  engine->fastForward(speedPct);
  return true;
}

// avanço rápido e contador de mudanças do SID (libsidplayfp/src/builders/residfp-builder/residfp-emu.cpp, alteração
// nossa). Declarados fora do extern "C": lá eles são variáveis de C++, e no Windows (MSVC) o nome muda com isso.
// No WebAssembly sem threads o thread_local não funciona direito: lá é uma variável comum.
#ifdef __EMSCRIPTEN__
#define RG_POR_THREAD
#else
#define RG_POR_THREAD thread_local
#endif
#ifndef __EMSCRIPTEN__
#include <thread>
#include <vector>
#endif
// cópias do osciloscópio: são independentes. No programa, uma linha de execução para cada; no site, uma depois da outra
template <class F> static void cadaVoz(int n, F f) {
#ifndef __EMSCRIPTEN__
  std::vector<std::thread> t;
  for (int i = 1; i < n; i++) t.emplace_back(f, i);
  if (n > 0) f(0);
  for (auto& x : t) x.join();
#else
  for (int i = 0; i < n; i++) f(i);
#endif
}
extern RG_POR_THREAD int rg_sid_avanco;
extern RG_POR_THREAD unsigned long rg_sid_mudancas;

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
  muteMask = 0; for (int i = 0; i < 9; i++) sidG[i] = 1;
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

EMSCRIPTEN_KEEPALIVE void rgm_sid_gain(int i, float g) { if (i < 0 || i > 8) return; sidG[i] = g; applyGains(); }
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
  // MUS (Sidplayer): o libsidplayfp guarda os créditos (título, autor...) como comentários, não no cabeçalho
  if (inf->numberOfInfoStrings() == 0) return i < inf->numberOfCommentStrings() ? inf->commentString(i) : "";
  return i < inf->numberOfInfoStrings() ? inf->infoString(i) : "";
}

// Fim de um MUS (Sidplayer): quando a música termina (HLT nas 3 vozes), o player para de mexer no SID. varre a música
// no modo de avanço (só o 6510) até maxMs e devolve o momento da última escrita que mudou algo no chip, mais 1,5 s para
// o som soltar; 0 = não achou o fim (continua mexendo até maxMs: repete ou é longa demais). volta ao começo depois

EMSCRIPTEN_KEEPALIVE double rgm_sid_fim_ms(double maxMs) {
  if (!engine || !tune) return 0;
  const unsigned int song = tune->getInfo()->currentSong();
  restart(song);
  const unsigned int CH = 8192;
  if (bufLen < CH) { free(buf); buf = (short*)malloc(CH * 4); bufLen = CH; }
  int sp = speedPct;
  engine->fastForward(3200);
  rg_sid_avanco = 1;
  unsigned long vistas = rg_sid_mudancas;
  double fim = 0, ult = 0;
  for (int guarda = 0; guarda < 1000000; guarda++) {
    const double t = (double)engine->timeMs();
    if (rg_sid_mudancas != vistas) { vistas = rg_sid_mudancas; ult = t; }
    if (t > 3000 && t - ult > 8000) { fim = ult + 1500; break; }   // 8 s sem nada: acabou
    if (t >= maxMs) break;
    if (!engine->play(buf, 256 * 2)) break;   // ~0,2 s por passo (32x)
  }
  rg_sid_avanco = 0;
  engine->fastForward(sp);
  restart(song);
  return fim;
}

// O mesmo, em passos e numa cópia separada do motor (na página: a música já toca enquanto a cópia procura o fim,
// e a página não para). abrir: 0 = ok; passo: -1 = ainda procurando, 0 = não achou o fim, > 0 = fim em ms
static sidplayfp* fimEng = NULL;
static ReSIDfpBuilder* fimB = NULL;
static SidTune* fimTune = NULL;
static double fimUlt = 0, fimMax = 0;
static unsigned long fimVistas = 0;
static short fimBuf[512 * 2];
EMSCRIPTEN_KEEPALIVE void rgm_sid_fim_fechar(void) {
  if (fimEng) { fimEng->stop(); fimEng->load(NULL); }
  if (fimTune) { delete fimTune; fimTune = NULL; }
}
EMSCRIPTEN_KEEPALIVE int rgm_sid_fim_abrir(const unsigned char* data, unsigned int len, unsigned int song, double maxMs) {
  try {
    rgm_sid_fim_fechar();
    if (!fimEng) {
      fimEng = new sidplayfp(); fimB = new ReSIDfpBuilder("rgfim");
      fimB->create(fimEng->info().maxsids());
      if (!fimB->getStatus()) return 1;
    }
    SidConfig cfg = fimEng->config();
    cfg.frequency = 44100; cfg.playback = SidConfig::MONO; cfg.samplingMethod = SidConfig::INTERPOLATE;
    cfg.fastSampling = true; cfg.powerOnDelay = 0x800; cfg.sidEmulation = fimB;
    if (!fimEng->config(cfg)) return 2;
    fimTune = new SidTune(data, len);
    if (!fimTune->getStatus()) { delete fimTune; fimTune = NULL; return 3; }
    fimTune->selectSong(song);
    if (!fimEng->load(fimTune)) return 4;
    fimEng->fastForward(3200);
    fimUlt = 0; fimMax = maxMs; fimVistas = rg_sid_mudancas;
    return 0;
  } catch (...) { return 91; }
}
EMSCRIPTEN_KEEPALIVE double rgm_sid_fim_passo(int passos) {
  if (!fimEng || !fimTune) return 0;
  double r = -1;
  rg_sid_avanco = 1;
  try {
    fimVistas = rg_sid_mudancas;   // o contador é o mesmo do motor que está tocando: só conta o que esta cópia mudar
    for (int i = 0; i < passos; i++) {
      if (!fimEng->play(fimBuf, 512)) { r = 0; break; }
      const double t = (double)fimEng->timeMs();
      if (rg_sid_mudancas != fimVistas) { fimVistas = rg_sid_mudancas; fimUlt = t; }
      if (t > 3000 && t - fimUlt > 8000) { r = fimUlt + 1500; break; }   // 8 s sem nada: acabou
      if (t >= fimMax) { r = 0; break; }
    }
  } catch (...) { r = 0; }
  rg_sid_avanco = 0;
  if (r >= 0) rgm_sid_fim_fechar();
  return r;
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
  rg_sid_avanco = 1;           // e o SID não é emulado ciclo a ciclo (só o 6510 roda): ver residfp-emu.cpp
  // a posição vem do relógio do C64 (timeMs), não da conta das amostras; perto do alvo, pedaços menores
  const double base = (double)engine->timeMs() - posSamples * 1000.0 / rate;
  for (int guarda = 0; guarda < 100000; guarda++) {
    const double falta = ms - ((double)engine->timeMs() - base);
    if (falta <= 0) break;
    unsigned int n = (unsigned int)(falta * rate / 1000.0 / 32.0);
    if (n > CH) n = CH;
    if (n < 64) n = 64;
    if (!engine->play(buf, n * 2)) break;
  }
  posSamples = ((double)engine->timeMs() - base) * rate / 1000.0;
  rg_sid_avanco = 0;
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
  if (scBufLen < frames * 9) { free(scBuf); scBuf = (short*)malloc(frames * 4 * 9); scBufLen = frames * 9; }
  cadaVoz(scN, [frames](int i) {
    float* o = scOut + i * frames; short* bf = scBuf + i * frames * 2;
    unsigned int got = sc[i].e->play(bf, frames * 2) / 2;
    for (unsigned int k = 0; k < got; k++) o[k] = (bf[k * 2] + bf[k * 2 + 1]) / 65536.0f;
    for (unsigned int k = got; k < frames; k++) o[k] = 0;
  });
  return scN;
}
EMSCRIPTEN_KEEPALIVE float* rgm_sid_scope_out(void) { return scOut; }
EMSCRIPTEN_KEEPALIVE void rgm_sid_scope_set_speed(int pct) { for (int i = 0; i < scN; i++) sc[i].e->fastForward(pct < 100 ? 100 : pct); }
// avança sem som até `frames` quadros (na taxa de saída) — o SID não pula direto
EMSCRIPTEN_KEEPALIVE void rgm_sid_scope_skip(unsigned int frames) {
  // a mesma conta do rgm_sid_skip_to_ms (o SID não é emulado ciclo a ciclo): cai no mesmo ponto do player principal
  const unsigned int CH = 2048;
  const double sr = rate, ms = frames * 1000.0 / sr;
  cadaVoz(scN, [=](int i) {
    short bf[CH * 2];
    rg_sid_avanco = 1;
    sc[i].e->fastForward(3200);
    const double base = (double)sc[i].e->timeMs();
    for (int guarda = 0; guarda < 400000; guarda++) {
      const double falta = ms - ((double)sc[i].e->timeMs() - base);
      if (falta <= 0) break;
      unsigned int n = (unsigned int)(falta * sr / 1000.0 / 32.0);
      if (n > CH) n = CH;
      if (n < 64) n = 64;
      if (!sc[i].e->play(bf, n * 2)) break;
    }
    sc[i].e->fastForward(speedPct);
    rg_sid_avanco = 0;
  });
}

}
