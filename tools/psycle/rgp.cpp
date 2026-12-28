// Registro Gamer — rg-psycle.wasm: Psycle (.psy) com o cpsycle (Psycle em C puro, GPL 2+) e as máquinas nativas de código aberto
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgx_eng.h"
#include <algorithm>
#include <cmath>
extern "C" { int psyx_abre(const char*); void psyx_fecha(void); void psyx_toca(void); float* psyx_som(int); double psyx_dur(void); const char* psyx_texto(int); int psyx_maquinas(int*, int); const char* psyx_nome(int); void psyx_cala(int, int);
static std::vector<double>* NOT = nullptr; static double AGORA = 0; static int VOZ[64];
void rg_psy_evento(int slot, int faixa, int nota, int ins, double quadro) {   // importação: a hora de cada nota
  if (!NOT || slot < 0 || slot > 63 || VOZ[slot] < 0 || nota > 120) return; double t = AGORA + quadro / 44100.0; int ch = VOZ[slot] * 8 + (faixa & 7);
  if (nota == 120) NOT->insert(NOT->end(), { t, (double)ch, -1, 0 }); else NOT->insert(NOT->end(), { t, (double)ch, (double)std::max(0, nota - 12), (double)(512 + slot * 256 + (ins < 255 ? ins : 0)) }); }
void* rg_psy_plugin(const char* nome, const char* fn);
char* rg_psy_acha(const char* nome, char* o) {   // "Arguru Compressor.dll", "arguru-compressor:0" → o nome da máquina que temos
  std::string s; for (const char* p = nome ? nome : ""; *p && *p != ':'; p++) { if (*p == '/' || *p == '\\') { s.clear(); continue; } char c = (char)tolower((unsigned char)*p); s += c == ' ' || c == '_' ? '-' : c; }
  size_t k = s.rfind('.'); if (k != std::string::npos && (s.substr(k) == ".dll" || s.substr(k) == ".so")) s.resize(k);
  static const char* A[][2] = { { "blitz", "blitz12" }, { "blitz16", "blitzn" }, { "gamefx", "gamefx13" }, { "gamefx16", "gamefxn" }, { "jm-drums", "jmdrum" }, { "yezar-freeverb", "arguru-freeverb" }, { "arguru-synth-2-final", "arguru-synth-2f" }, { "surround", "karlkox-surround" }, { "vpp-nu-tron-phaser", "audacity-phaser" }, { "pooplog-fm-laboratory", "pooplog-synth" }, { "pooplog-fm-light", "pooplog-fm-light" }, { "gverb", "ladspa-gverb" }, { "arguru-bass", "arguru-synth-2f" }, { "arguru-synth", "arguru-synth-2f" }, { "arguru-synth-2", "arguru-synth-2f" }, { "synth21", "arguru-synth-2f" }, { "synth22", "arguru-synth-2f" }, { "schorus", "s-chorus" }, { "legasynth", "legasynth-303" } };
  if (!rg_psy_plugin(s.c_str(), "GetInfo")) for (auto& a : A) if (s == a[0]) { s = a[1]; break; }
  snprintf(o, 200, "%s", s.c_str()); return o; }
}
static std::string FALTOU;
class PsyEng : public Eng {
  int m[31], nm = 0; uint32_t mudo = 0; double dur = -1, fase = 1; int16_t h[2][2] = {}; const float* b = nullptr; int bp = 0, bn = 0; std::string t0, t1;
  void quadro(double* o) { if (bp >= bn) { b = psyx_som(256); bn = 256; bp = 0; AGORA += 256 / 44100.0; } o[0] = b[bp * 2]; o[1] = b[bp * 2 + 1]; bp++; }
  void aplica() { for (int i = 0; i < nm; i++) psyx_cala(m[i], mudo >> i & 1); }
public:
  bool abrir() { if (!psyx_abre("/m.psy")) return false; nm = psyx_maquinas(m, 31); t0 = psyx_texto(0); t1 = psyx_texto(1); dur = psyx_dur(); if (!(dur > 0 && dur < 7200)) dur = -1; for (auto& v : VOZ) v = -1; for (int i = 0; i < nm; i++) VOZ[m[i]] = i; return true; }
  ~PsyEng() { psyx_fecha(); }
  bool start(int) override { if (!psyx_abre("/m.psy")) return false; aplica(); psyx_toca(); bp = bn = 0; fase = 1; AGORA = -256 / 44100.0; memset(h, 0, sizeof h); return true; }
  void render(int16_t* st, int n) override { double p = 44100.0 / RATE, x[2]; for (int i = 0; i < n; i++) { while (fase >= 1) { h[0][0] = h[1][0]; h[0][1] = h[1][1]; quadro(x); for (int c = 0; c < 2; c++) { double v = x[c]; h[1][c] = (int16_t)(v > 32767 ? 32767 : v < -32768 ? -32768 : v); } fase -= 1; } for (int c = 0; c < 2; c++) st[i * 2 + c] = p == 1 ? h[1][c] : (int16_t)(h[0][c] + (h[1][c] - h[0][c]) * fase); fase += p; } }
  Info info(int) override { Info i; if (dur > 0) { i.dur = dur * 1000; i.loop = i.dur; i.hasLoop = true; } return i; }
  int voices() override { return nm; } std::string voiceName(int i) override { return i < nm ? psyx_nome(m[i]) : ""; } std::string group() override { return "Psycle"; }
  void mute(uint32_t x) override { mudo = x; aplica(); } std::string title() override { return t0; } std::string author() override { return t1; } std::string system() override { return "Psycle"; }
  int notas(double seg) { NOT = nullptr; start(0); extern std::vector<double> RGY_NOTAS; RGY_NOTAS.clear(); AGORA = 0; NOT = &RGY_NOTAS; for (long q = (long)(seg * 44100); q > 0; q -= 256) { psyx_som(256); AGORA += 256 / 44100.0; } NOT = nullptr; start(0); return (int)(RGY_NOTAS.size() / 4); }
};
int rgy_tipo(const std::string&) { return 5; }
bool rgy_pacote(const uint8_t*& d, int& n, bool& fim) { fim = true; if (n < 13 || memcmp(d, "RGPK", 4)) return false; auto u = [](const uint8_t* p) { return (uint32_t)p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24; }; uint32_t a = u(d + 5), b = u(d + 9); if (a > (uint32_t)n || b > (uint32_t)n || 13ull + a + b > (uint32_t)n) return false; d += 13 + a; n = (int)b; return true; }
PaulaRip PR; std::vector<uint8_t> RGY_MOD; std::vector<double> RGY_NOTAS; int rgy_notas(Eng* e, double seg) { return ((PsyEng*)e)->notas(seg); }
Eng* rgy_abrir(const std::string&, const std::string&, const uint8_t* d, int n, std::string&) {
  if (n < 16 || (memcmp(d, "PSY3SONG", 8) && memcmp(d, "PSY2SONG", 8))) return nullptr; FILE* f = fopen("/m.psy", "wb"); if (!f) return nullptr; fwrite(d, 1, (size_t)n, f); fclose(f); auto* e = new PsyEng(); if (e->abrir()) return e; delete e; return nullptr;
}
