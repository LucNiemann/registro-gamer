// Registro Gamer — motor de chiptune: MIDI (.mid / .midi / .smf / .rmi)
// Leitor de arquivo MIDI e sequenciador próprios do Registro Gamer; o som sai do
// FluidLite (Robin Lobel, a partir do FluidSynth de Peter Hanappe e colaboradores)
// com um banco de sons SoundFont (.sf2) gravado na memória do motor pelo player.
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <emscripten.h>
#include "fluidlite.h"
#include "fluid_synth.h"   // (interno: as vozes que estão soando, para o volume de cada canal)
#include "fluid_voice.h"
#include "fluid_chan.h"

typedef struct { double ms; unsigned char st, d1, d2; int sx, sxLen; } Ev;

static fluid_settings_t* settings = NULL;
static fluid_synth_t* synth = NULL;
static int sfId = -1;
static int rate = 44100;

static Ev* evs = NULL; static int nEv = 0, capEv = 0;
static unsigned char* sx = NULL; static int sxLen = 0, sxCap = 0;   // dados de SysEx
static int cur = 0;            // próximo evento
static double nowMs = 0;       // tempo do arquivo
static double startMs = 0;     // silêncio inicial pulado
static double endMs = 0;       // último evento
static double speed = 1.0;
static int ended = 0;
static unsigned int muteMask = 0, usedMask = 0;
static float bufL[64], bufR[64];
static float ganho[16] = { 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1 };   // volume de cada canal no player (1 = normal)
static unsigned int ganhos = 0;   // canais que já tiveram volume próprio
static void aplicaGanhos(void) {
  if (!ganhos || !synth) return;
  for (int i = 0; i < synth->polyphony; i++) {
    fluid_voice_t* v = synth->voice[i];
    if (!v || !_PLAYING(v) || !v->channel) continue;
    int c = fluid_channel_get_num(v->channel); if (c < 0 || c > 15 || !(ganhos >> c & 1)) continue;
    double g = synth->gain * ganho[c];
    if (fabs(v->synth_gain - g) > 1e-6) fluid_voice_set_gain(v, g);
  }
}
EMSCRIPTEN_KEEPALIVE void rgm_midi_gain(int c, float g) { if (c < 0 || c > 15) return; ganho[c] = g; if (g != 1.0f) ganhos |= 1u << c; }

// ───── leitura do arquivo ─────
typedef struct { const unsigned char* p; const unsigned char* end; } Rd;
static unsigned int be32(const unsigned char* p) { return ((unsigned)p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]; }
static unsigned int be16(const unsigned char* p) { return (p[0] << 8) | p[1]; }
static unsigned int varlen(Rd* r) {
  unsigned int v = 0; int k = 0;
  while (r->p < r->end && k++ < 4) { unsigned char c = *r->p++; v = (v << 7) | (c & 0x7F); if (!(c & 0x80)) break; }
  return v;
}
static void pushEv(double tick, unsigned char st, unsigned char d1, unsigned char d2, int sxOff, int sxN) {
  if (nEv == capEv) { capEv = capEv ? capEv * 2 : 4096; evs = (Ev*)realloc(evs, capEv * sizeof(Ev)); }
  Ev* e = &evs[nEv++]; e->ms = tick; e->st = st; e->d1 = d1; e->d2 = d2; e->sx = sxOff; e->sxLen = sxN;
}
static int pushSx(const unsigned char* d, int n) {
  if (sxLen + n + 1 > sxCap) { sxCap = (sxLen + n + 1) * 2; sx = (unsigned char*)realloc(sx, sxCap); }
  int off = sxLen; sx[sxLen++] = 0xF0; memcpy(sx + sxLen, d, n); sxLen += n; return off;
}
// ordena por tique, mantendo a ordem do arquivo nos empates (merge sort estável)
static void sortEv(Ev* a, Ev* tmp, int n) {
  if (n < 2) return;
  int h = n / 2; sortEv(a, tmp, h); sortEv(a + h, tmp, n - h);
  int i = 0, j = h, k = 0;
  while (i < h && j < n) tmp[k++] = (a[j].ms < a[i].ms) ? a[j++] : a[i++];
  while (i < h) tmp[k++] = a[i++];
  while (j < n) tmp[k++] = a[j++];
  memcpy(a, tmp, n * sizeof(Ev));
}

// tipo 0xFF / 0x51 (tempo) fica guardado como evento com st = 0xFF e o tempo em sx
static int parse(const unsigned char* d, int len) {
  nEv = 0; sxLen = 0; usedMask = 0;
  if (len >= 20 && !memcmp(d, "RIFF", 4)) {           // .rmi: o MIDI vem dentro de um RIFF
    for (int i = 12; i + 8 <= len; ) {
      unsigned int n = d[i + 4] | (d[i + 5] << 8) | (d[i + 6] << 16) | ((unsigned)d[i + 7] << 24);
      if (!memcmp(d + i, "data", 4)) { d += i + 8; len = n; break; }
      i += 8 + n + (n & 1);
    }
  }
  if (len < 14 || memcmp(d, "MThd", 4)) return 1;
  unsigned int hl = be32(d + 4), fmt = be16(d + 8), ntr = be16(d + 10), div = be16(d + 12);
  if (div & 0x8000) return 2;                          // SMPTE: raro, não suportado
  const unsigned char* p = d + 8 + hl; const unsigned char* end = d + len;
  double base = 0, lastEnd = 0;
  for (unsigned int t = 0; t < ntr && p + 8 <= end; t++) {
    if (memcmp(p, "MTrk", 4)) { p += 8 + be32(p + 4); t--; continue; }
    unsigned int tl = be32(p + 4);
    Rd r = { p + 8, (p + 8 + tl <= end) ? p + 8 + tl : end };
    p = r.end;
    double tick = (fmt == 2) ? base : 0; unsigned char run = 0;
    while (r.p < r.end) {
      tick += varlen(&r);
      if (r.p >= r.end) break;
      unsigned char c = *r.p;
      if (c == 0xFF) {
        r.p++; if (r.p >= r.end) break;
        unsigned char type = *r.p++; unsigned int n = varlen(&r);
        if (type == 0x51 && n >= 3 && r.p + 3 <= r.end) {
          unsigned int us = (r.p[0] << 16) | (r.p[1] << 8) | r.p[2];
          pushEv(tick, 0xFF, 0x51, 0, (int)us, 0);
        }
        if (type == 0x2F) { r.p += n; break; }
        r.p += n; continue;
      }
      if (c == 0xF0 || c == 0xF7) {
        r.p++; unsigned int n = varlen(&r);
        if (r.p + n <= r.end && c == 0xF0) pushEv(tick, 0xF0, 0, 0, pushSx(r.p, n), n);
        r.p += n; continue;
      }
      unsigned char st;
      if (c & 0x80) { st = c; r.p++; run = st; } else { st = run; if (!st) { r.p++; continue; } }
      unsigned char hi = st & 0xF0, d1 = 0, d2 = 0;
      if (r.p < r.end) d1 = *r.p++;
      if (hi != 0xC0 && hi != 0xD0 && r.p < r.end) d2 = *r.p++;
      pushEv(tick, st, d1, d2, 0, 0);
      if (hi == 0x90 && d2) usedMask |= 1u << (st & 15);
    }
    if (tick > lastEnd) lastEnd = tick;
    if (fmt == 2) base = tick;
  }
  if (!nEv) return 3;
  Ev* tmp = (Ev*)malloc(nEv * sizeof(Ev)); sortEv(evs, tmp, nEv); free(tmp);
  // tiques → milissegundos seguindo o mapa de tempo
  double us = 500000, lastTick = 0, ms = 0;
  for (int i = 0; i < nEv; i++) {
    double tk = evs[i].ms;
    ms += (tk - lastTick) * us / div / 1000.0; lastTick = tk;
    evs[i].ms = ms;
    if (evs[i].st == 0xFF) us = evs[i].sx ? evs[i].sx : 500000;
  }
  endMs = ms;
  return 0;
}

// ───── envio para o sintetizador ─────
static void send(const Ev* e, int notes) {
  if (e->st == 0xFF) return;   // mudança de tempo: já entrou no cálculo dos tempos
  int ch = e->st & 15, hi = e->st & 0xF0;
  switch (e->st == 0xF0 ? 0xF0 : hi) {
    case 0x80: if (notes) fluid_synth_noteoff(synth, ch, e->d1); break;
    case 0x90:
      if (!notes) break;
      if (e->d2 == 0) fluid_synth_noteoff(synth, ch, e->d1);
      else if (!((muteMask >> ch) & 1)) fluid_synth_noteon(synth, ch, e->d1, e->d2);
      break;
    case 0xA0: fluid_synth_key_pressure(synth, ch, e->d1, e->d2); break;
    case 0xB0: fluid_synth_cc(synth, ch, e->d1, e->d2); break;
    case 0xC0: fluid_synth_program_change(synth, ch, e->d1); break;
    case 0xD0: fluid_synth_channel_pressure(synth, ch, e->d1); break;
    case 0xE0: fluid_synth_pitch_bend(synth, ch, e->d1 | (e->d2 << 7)); break;
    case 0xF0: {
      int n = e->sxLen; const unsigned char* d = sx + e->sx + 1;
      if (n > 0 && d[n - 1] == 0xF7) n--;
      if (n > 0) fluid_synth_sysex(synth, (const char*)d, n, NULL, NULL, NULL, 0);
      break;
    }
  }
}

static void resetSynth(void) {
  if (!synth) return;
  fluid_synth_system_reset(synth);
  for (int c = 0; c < 16; c++) fluid_synth_cc(synth, c, 91, 40);   // um pouco de reverb em todos os canais
}

EMSCRIPTEN_KEEPALIVE int rgm_midi_init(int sampleRate) {
  rate = sampleRate > 0 ? sampleRate : 44100;
  if (synth) return 0;
  settings = new_fluid_settings();
  fluid_settings_setnum(settings, "synth.sample-rate", rate);
  fluid_settings_setint(settings, "synth.polyphony", 128);
  fluid_settings_setint(settings, "synth.reverb.active", 1);
  fluid_settings_setint(settings, "synth.chorus.active", 1);
  synth = new_fluid_synth(settings);
  if (!synth) return 1;
  fluid_synth_set_gain(synth, 0.8f);
  fluid_synth_set_reverb(synth, 0.55, 0.25, 0.9, 0.8);
  return 0;
}

EMSCRIPTEN_KEEPALIVE int rgm_midi_soundfont(const char* path) {
  if (!synth) return 1;
  if (sfId >= 0) return 0;
  sfId = fluid_synth_sfload(synth, path, 1);
  return sfId >= 0 ? 0 : 2;
}
EMSCRIPTEN_KEEPALIVE int rgm_midi_has_soundfont(void) { return sfId >= 0; }

EMSCRIPTEN_KEEPALIVE int rgm_midi_open(const unsigned char* data, int len) {
  if (!synth) return 9;
  int err = parse(data, len);
  if (err) { nEv = 0; return err; }
  resetSynth();
  cur = 0; ended = 0; muteMask = 0; speed = 1.0;
  // pula o silêncio do começo (tempo antes da primeira nota), deixando 50 ms
  startMs = 0;
  for (int i = 0; i < nEv; i++) if ((evs[i].st & 0xF0) == 0x90 && evs[i].d2) { startMs = evs[i].ms > 50 ? evs[i].ms - 50 : 0; break; }
  while (cur < nEv && evs[cur].ms <= startMs) send(&evs[cur++], 0);
  nowMs = startMs;
  return 0;
}

EMSCRIPTEN_KEEPALIVE int rgm_midi_render(float* outL, float* outR, int frames) {
  if (!synth || !nEv || ended) { memset(outL, 0, frames * 4); memset(outR, 0, frames * 4); return 0; }
  double step = 1000.0 / rate * speed;
  int done = 0;
  while (done < frames) {
    int n = frames - done; if (n > 64) n = 64;
    while (cur < nEv && evs[cur].ms <= nowMs) send(&evs[cur++], 1);
    aplicaGanhos();
    fluid_synth_write_float(synth, n, bufL, 0, 1, bufR, 0, 1);
    memcpy(outL + done, bufL, n * 4); memcpy(outR + done, bufR, n * 4);
    nowMs += n * step; done += n;
  }
  if (cur >= nEv && nowMs > endMs + 2000) ended = 1;   // 2 s para a cauda do reverb
  return frames;
}

EMSCRIPTEN_KEEPALIVE int rgm_midi_ended(void) { return ended; }
EMSCRIPTEN_KEEPALIVE double rgm_midi_pos_ms(void) { return nowMs - startMs; }
EMSCRIPTEN_KEEPALIVE double rgm_midi_length_ms(void) { return endMs - startMs; }
EMSCRIPTEN_KEEPALIVE void rgm_midi_set_speed(double s) { speed = s > 0 ? s : 1.0; }
EMSCRIPTEN_KEEPALIVE unsigned int rgm_midi_used_channels(void) { return usedMask; }

EMSCRIPTEN_KEEPALIVE void rgm_midi_set_mute_mask(unsigned int m) {
  unsigned int newly = m & ~muteMask;
  muteMask = m;
  for (int c = 0; c < 16; c++) if ((newly >> c) & 1) fluid_synth_cc(synth, c, 123, 0);   // solta as notas que estavam soando
}

// Pular para um ponto: reaplica tudo o que não é nota até lá (instrumentos, controles, tempo)
EMSCRIPTEN_KEEPALIVE void rgm_midi_seek_ms(double ms) {
  if (!synth || !nEv) return;
  double target = startMs + (ms < 0 ? 0 : ms);
  resetSynth();
  for (int c = 0; c < 16; c++) fluid_synth_cc(synth, c, 120, 0);   // corta todo som
  cur = 0;
  while (cur < nEv && evs[cur].ms <= target) send(&evs[cur++], 0);
  nowMs = target; ended = 0;
}
