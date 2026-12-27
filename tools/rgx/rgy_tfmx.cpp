// Registro Gamer — TFMX e parentes (Chris Huelsbeck: TFMX 1.x, Pro, 7 vozes; Jochen Hippel: TFMX, COSO, 7V) pelo
// libtfmxaudiodecoder (Michael Schwendt, GPL 2 ou posterior)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgx_eng.h"
#include "tfmxaudiodecoder.h"
#include <algorithm>
namespace tfmxaudiodecoder { extern float rg_tfmx_ganho[8]; extern bool (*rg_tfmx_arquivo)(const std::string&, const unsigned char*&, unsigned&);
  extern void (*rg_tfmx_voz)(int, bool, bool, const unsigned char*, unsigned, const unsigned char*, unsigned, int, int); }
using tfmxaudiodecoder::rg_tfmx_ganho;
const std::vector<uint8_t>* rgy_acha(const char* nome); void rgy_falta(const std::string& nome);
static bool arquivo(const std::string& nome, const unsigned char*& d, unsigned& n) {
  auto* v = rgy_acha(nome.c_str()); if (!v) { rgy_falta(base(nome)); return false; } d = v->data(); n = (unsigned)v->size(); return true;
}
static void voz(int v, bool nova, bool liga, const unsigned char* a, unsigned na, const unsigned char* r, unsigned nr, int per, int vol) {
  static bool lig[8]; if (v > 7) return;
  if (per > 0) PR.taxa(v, 3546895.0 / per);
  PR.volume(v, std::min(64, vol) / 64.0);
  if (nova && liga) { PR.toca(v, (const int8_t*)a, na, true); PR.fila(v, (const int8_t*)r, nr); lig[v] = true; }
  else if (liga && lig[v]) { PR.fila(v, (const int8_t*)r, nr); PR.troca(v); }
  else if (!liga && lig[v]) { PR.cala(v); lig[v] = false; }
}
class TfmxEng : public Eng, public RipEng {
  void* h; uint32_t mudo = 0; float gan[8] = { 1, 1, 1, 1, 1, 1, 1, 1 }; std::vector<uint8_t> dados; std::map<int, double> dur; int faixa = 0;
  void aplica() { for (int i = 0; i < 8; i++) rg_tfmx_ganho[i] = mudo >> i & 1 ? 0 : gan[i]; }
public:
  TfmxEng() { h = tfmxdec_new(); }
  ~TfmxEng() { tfmxdec_delete(h); }
  bool abrir(const uint8_t* d, int n, const std::string& nome) {
    tfmxaudiodecoder::rg_tfmx_arquivo = arquivo; dados.assign(d, d + n);
    tfmxdec_set_path(h, ("./" + nome).c_str());
    return tfmxdec_init(h, dados.data(), (uint32_t)n, 0) != 0;
  }
  int tracks() override { return std::max(1, tfmxdec_songs(h)); }
  bool start(int t) override {
    faixa = t; aplica(); if (!tfmxdec_reinit(h, t)) return false; dur[t] = tfmxdec_duration(h);
    tfmxdec_mixer_init(h, RATE, 16, 2, 0, 85); tfmxdec_set_loop_mode(h, 1); return true;
  }
  void render(int16_t* st, int n) override { aplica(); tfmxdec_buffer_fill(h, st, (uint32_t)n * 4); }
  Info info(int t) override { if (!dur.count(t)) start(t); Info i; i.dur = dur[t] > 0 ? dur[t] : -1; i.hasLoop = i.dur > 0; i.loop = i.dur; return i; }
  bool rip(int t, double seg) override {
    if (!start(t)) return false; PR.comeca(); tfmxaudiodecoder::rg_tfmx_voz = voz; int16_t b[64 * 2]; long q = 0, fim = (long)(seg * RATE);
    while (q < fim) { PR.t = (double)q / RATE; render(b, 64); q += 64; }
    tfmxaudiodecoder::rg_tfmx_voz = nullptr; PR.termina(); start(t); return true;
  }
  int voices() override { return std::min(8, std::max(4, tfmxdec_voices(h))); }
  std::string group() override { return "Paula"; }
  void mute(uint32_t m) override { mudo = m; aplica(); }
  void ganho(int i, float g) override { if (i >= 0 && i < 8) { gan[i] = g; aplica(); } }
  std::string title() override { const char* t = tfmxdec_get_title(h); return t ? t : ""; }
  std::string author() override { const char* t = tfmxdec_get_artist(h); return t ? t : ""; }
  std::string system() override { return std::string("Amiga (") + tfmxdec_format_name(h) + ")"; }
};
Eng* rgy_tfmx(const std::string& nome, const uint8_t* d, int n) { auto* e = new TfmxEng(); if (e->abrir(d, n, nome)) return e; delete e; return nullptr; }
