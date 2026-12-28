// Registro Gamer — rg-zx.wasm: músicas de tracker do ZX Spectrum e do Sam Coupé viram VGM (com o laço e as etiquetas)
// Quem lê os arquivos é o ZXTune (Vitamin/CAIG, LGPL 3): cada quadro da música vira as escritas no chip.
//   AY-3-8910: ASC, AYC, FTC, GTR, PSC, PSM, PT1, PT2, SQT, ST1, ST3, STC, STP, TS (dois chips: TurboSound), VT2 (rgzx_vt2.cpp)
//   2x YM2203 (TurboFM): TFC, TFD, TF0, TFE        SAA1099: COP (E-Tracker)
// O VGM toca e é importado pelo Tracker/Studio pelos caminhos que já existem.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "module/players/aym/all.h"
#include "rgzx_vt2.h"
#include "module/players/aym/aym_properties_helper.h"
#include "module/players/tfm/all.h"
#include "module/players/saa/etracker.h"
#include "module/players/saa/saa_base.h"
#include "module/players/properties_helper.h"
#include "module/attributes.h"
#include "core/parameters.h"
#include "binary/container_factories.h"
#include "parameters/container.h"
#include "make_ptr.h"
#include "error_tools.h"
#include <emscripten.h>
#include <cstring>
#include <string>
#include <vector>
using namespace Module;
namespace Debug { bool IsEnabledFor(StringView) { return false; } void Message(StringView, StringView) {} }   // sem mensagens de depuração
typedef std::vector<uint8_t> Bytes;
static Bytes S; static std::string ERRO;
static void w32(Bytes& b, uint32_t v) { for (int i = 0; i < 4; i++) b.push_back(v >> (8 * i)); }
static void p32(Bytes& b, size_t o, uint32_t v) { for (int i = 0; i < 4; i++) b[o + i] = v >> (8 * i); }

struct Vgm {
  Bytes d; double t = 0; uint64_t am = 0, amLaco = 0; double qd = 0; size_t laco = 0;
  void espera(double seg) { if (qd == 0) qd = seg; t += seg * 44100; uint64_t alvo = (uint64_t)(t + .5); while (am < alvo) { uint32_t k = (uint32_t)std::min<uint64_t>(65535, alvo - am);
      if (k == 882) d.push_back(0x63); else if (k == 735) d.push_back(0x62); else { d.push_back(0x61); d.push_back(k); d.push_back(k >> 8); } am += k; } }
  void marca() { laco = d.size(); amLaco = am; temLaco = true; } bool temLaco = false;
  void fecha(uint32_t clkAy, bool ym, uint32_t clkOpn, uint32_t clkSaa, const std::string& tit, const std::string& aut, const std::string& sis, const std::string& prog) {
    Bytes h(0x100, 0); memcpy(h.data(), "Vgm ", 4); p32(h, 8, 0x171); p32(h, 0x18, (uint32_t)am); p32(h, 0x34, 0x100 - 0x34); p32(h, 0x24, qd > 0.005 && qd < 0.05 ? (uint32_t)(1 / qd + .5) : 50);
    if (temLaco && am > amLaco) { p32(h, 0x1C, (uint32_t)(0x100 + laco - 0x1C)); p32(h, 0x20, (uint32_t)(am - amLaco)); }
    p32(h, 0x74, clkAy); h[0x78] = ym ? 0x10 : 0; h[0x79] = 1; p32(h, 0x44, clkOpn); p32(h, 0xC8, clkSaa);
    S = h; S.insert(S.end(), d.begin(), d.end()); S.push_back(0x66);
    p32(S, 0x14, (uint32_t)(S.size() - 0x14)); Bytes g; auto str = [&](const std::string& s) { for (size_t i = 0; i < s.size();) { unsigned c = (uint8_t)s[i]; int k = c < 0x80 ? 1 : c < 0xE0 ? 2 : c < 0xF0 ? 3 : 4;
        uint32_t u = k == 1 ? c : c & (0xFF >> (k + 1)); for (int j = 1; j < k && i + j < s.size(); j++) u = u << 6 | ((uint8_t)s[i + j] & 63); i += k; if (u > 0xFFFF) u = '?'; g.push_back(u); g.push_back(u >> 8); } g.push_back(0); g.push_back(0); };
    str(tit); str(""); str(""); str(""); str(sis); str(""); str(aut); str(""); str(""); str(""); str(prog);
    for (char c : std::string("Gd3 ")) S.push_back(c); w32(S, 0x100); w32(S, (uint32_t)g.size()); S.insert(S.end(), g.begin(), g.end());
    p32(S, 4, (uint32_t)(S.size() - 4));
  }
};
static std::string txt(const Parameters::Accessor& p, StringView n) { String v; Parameters::FindValue(p, n, v); std::string o; for (unsigned char c : v) if (c >= 0x20 || c == 0) o += c ? (char)c : ' '; size_t a = o.find_first_not_of(' '), b = o.find_last_not_of(' '); return a == std::string::npos ? "" : o.substr(a, b - a + 1); }

typedef Module::AYM::ChiptuneResult (*CriaAy)(const Binary::Container&, Module::AYM::PropertiesHelper&);
struct Tipo { const char* ext; CriaAy cria; };
static const Tipo AYS[] = {
  { "asc", AYM::CreateASCSoundMasterChiptune }, { "as0", AYM::CreateASCSoundMaster0Chiptune }, { "ayc", AYM::CreateAYCChiptune }, { "ftc", AYM::CreateFastTrackerChiptune },
  { "gtr", AYM::CreateGlobalTrackerChiptune }, { "psc", AYM::CreateProSoundCreatorChiptune }, { "psm", AYM::CreateProSoundMakerChiptune }, { "pt1", AYM::CreateProTracker1Chiptune },
  { "pt2", AYM::CreateProTracker2Chiptune }, { "sqt", AYM::CreateSQTrackerChiptune }, { "stc", AYM::CreateSoundTrackerCompiledChiptune }, { "st1", AYM::CreateSoundTrackerChiptune },
  { "st3", AYM::CreateSoundTracker3Chiptune }, { "stp", AYM::CreateSoundTrackerProChiptune } };
struct Ay { AYM::Chiptune::Ptr c; Parameters::Container::Ptr p; };
static Ay abreAy(const uint8_t* d, size_t n, const std::string& ext) {
  auto raw = Binary::CreateContainer(Binary::View(d, n));
  for (int passe = 0; passe < 2; passe++) for (auto& t : AYS) if ((ext == t.ext) == (passe == 0)) {
    try { auto p = Parameters::Container::Create(); AYM::PropertiesHelper h(*p); auto r = t.cria(*raw, h); if (r.first) return { std::move(r.first), p }; } catch (...) {}
  }
  return {};
}
// etiquetas com os nomes do ZXTune
static const char* T_TIT = "Title"; static const char* T_AUT = "Author"; static const char* T_PRG = "Program";

static bool converteAy(std::vector<Ay> m, const Vt2* vt = nullptr) {
  Vgm v; int n = (int)m.size(); std::vector<AYM::DataIterator::Ptr> it; uint_t total = 0, laco = 0; double quadro = 0.02;
  for (auto& a : m) { it.push_back(a.c->CreateDataIterator(AYM::TrackParameters::Create(a.p, (uint_t)(it.size())))); auto i = a.c->GetInformation(); if (i.Total > total) { total = i.Total; laco = i.Loop; quadro = a.c->GetFrameDuration().Get() / 1e6; } }
  if (vt) quadro = 1 / vt->quadros;
  if (!total || total > 50 * 60 * 40) return false;
  Parameters::IntType clk = 1773400, tipo = 0; Parameters::FindValue(*m[0].p, Parameters::ZXTune::Core::AYM::Clockrate::Key, clk); Parameters::FindValue(*m[0].p, Parameters::ZXTune::Core::AYM::Chip::Key, tipo); if (vt) { clk = (Parameters::IntType)vt->relogio; tipo = 1; }
  std::vector<std::vector<int>> ult(n, std::vector<int>(16, -1));
  for (int c = 0; c < n; c++) { v.d.insert(v.d.end(), { 0xA0, (uint8_t)(7 | (c ? 0x80 : 0)), 0x3F }); ult[c][7] = 0x3F; }
  for (uint_t q = 0; q < total; q++) {
    if (q == laco) { v.marca(); if (q) for (int c = 0; c < n; c++) for (int k = 0; k < 13; k++) if (ult[c][k] >= 0) v.d.insert(v.d.end(), { 0xA0, (uint8_t)(k | (c ? 0x80 : 0)), (uint8_t)ult[c][k] }); }   // no laço, o estado todo de novo: a volta começa igual
    for (int c = 0; c < n; c++) {
      auto r = it[c]->Advance();
      for (int k = 0; k < 14; k++) { auto id = (Devices::AYM::Registers::Index)k; if (!r.Has(id)) continue; int x = r[id]; if (k != 13 && ult[c][k] == x) continue; ult[c][k] = x; v.d.insert(v.d.end(), { 0xA0, (uint8_t)(k | (c ? 0x80 : 0)), (uint8_t)x }); }
    }
    v.espera(quadro);
  }
  v.fecha((uint32_t)clk | (n > 1 ? 0x40000000u : 0), tipo != 0, 0, 0, vt ? vt->titulo : txt(*m[0].p, T_TIT), vt ? vt->autor : txt(*m[0].p, T_AUT), clk == 1000000 ? "Amstrad CPC" : "ZX Spectrum", txt(*m[0].p, T_PRG));
  return true;
}
static bool converteTfm(const uint8_t* d, size_t n) {
  auto raw = Binary::CreateContainer(Binary::View(d, n));
  TFM::ChiptuneResult (*CR[])(const Binary::Container&, Module::PropertiesHelper&) = { TFM::CreateTFCChiptune, TFM::CreateTFDChiptune, TFM::CreateTFMMusicMaker13Chiptune, TFM::CreateTFMMusicMaker05Chiptune };
  for (auto cria : CR) {
    try {
      auto p = Parameters::Container::Create(); Module::PropertiesHelper h(*p); auto r = cria(*raw, h); if (!r.first) continue;
      auto i = r.first->GetInformation(); if (!i.Total || i.Total > 50 * 60 * 40) continue; double quadro = r.first->GetFrameDuration().Get() / 1e6; auto it = r.first->CreateDataIterator(); Vgm v;
      // estado de cada registro: no ponto do laço ele é escrito de novo, para a volta começar igual
      std::vector<std::vector<int>> est(2, std::vector<int>(256, -1));
      for (uint_t q = 0; q < i.Total; q++) {
        if (q == i.Loop) { v.marca(); if (q) for (int c = 0; c < 2; c++) for (int k = 0; k < 0xC0; k++) if (est[c][k] >= 0 && k != 0x28 && k != 13 && (k < 0xA4 || k > 0xA6)) { if (k >= 0xA0 && k <= 0xA2 && est[c][k + 4] >= 0) v.d.insert(v.d.end(), { (uint8_t)(c ? 0xA5 : 0x55), (uint8_t)(k + 4), (uint8_t)est[c][k + 4] }); v.d.insert(v.d.end(), { (uint8_t)(c ? 0xA5 : 0x55), (uint8_t)k, (uint8_t)est[c][k] }); } }
        for (auto& w : it->Advance()) { int c = w.Chip() & 1; est[c][w.Index()] = w.Value(); v.d.insert(v.d.end(), { (uint8_t)(c ? 0xA5 : 0x55), (uint8_t)w.Index(), (uint8_t)w.Value() }); }
        v.espera(quadro);
      }
      Parameters::IntType clk = 3500000; v.fecha(0, false, (uint32_t)clk | 0x40000000u, 0, txt(*p, T_TIT), txt(*p, T_AUT), "ZX Spectrum (TurboFM)", txt(*p, T_PRG));
      return true;
    } catch (...) {}
  }
  return false;
}
// SAA1099: o módulo toca num "chip" que só anota (saa.cpp do ZXTune: rg_saa_log)
extern void (*rg_saa_log)(double us, int reg, int val);
static Vgm* VS = nullptr; static double SUS = 0;
static void saaLog(double us, int r, int x) { if (us > SUS) { VS->espera((us - SUS) / 1e6); SUS = us; } VS->d.insert(VS->d.end(), { 0xBD, (uint8_t)r, (uint8_t)x }); }
static bool converteCop(const uint8_t* d, size_t n) {
  auto raw = Binary::CreateContainer(Binary::View(d, n)); auto p = Parameters::Container::Create();
  try {
    auto f = ETracker::CreateFactory(); auto r = f->CreateModule(p, *raw, p); if (!r.first) return false;
    auto i = r.first->GetModuleInformation(); double total = i.Duration.Get() * 1000.0, laco = total - i.LoopDuration.Get() * 1000.0;
    Vgm v; VS = &v; SUS = 0; rg_saa_log = saaLog; auto rn = r.first->CreateRenderer(8000, p); bool marcou = false;
    v.d.insert(v.d.end(), { 0xBD, 0x1C, 0x02, 0xBD, 0x1C, 0x01 });
    for (;;) { auto s = rn->GetState(); double at = s.At.Get() * 1000.0; if (s.LoopCount || SUS > total) break; if (!marcou && at >= laco - 100) { v.marca(); marcou = true; } auto c = rn->Render(); if (c.empty()) break; }
    rg_saa_log = nullptr; v.espera(std::max(0.0, total - SUS) / 1e6);
    v.fecha(0, false, 0, 8000000, txt(*p, T_TIT), txt(*p, T_AUT), "Sam Coup\xC3\xA9", txt(*p, T_PRG)); return true;
  } catch (...) { rg_saa_log = nullptr; }
  return false;
}
static bool tenta(const uint8_t* d, size_t n, std::string e) {
  if (e == "cop") return converteCop(d, n);
  if (e == "tfc" || e == "tfd" || e == "tf0" || e == "tfe") return converteTfm(d, n);
  if (n > 8 && (e == "vt2" || !memcmp(d, "[Module]", 8))) { auto v = abreVt2(d, n); if (v.empty()) return false; std::vector<Ay> m; for (auto& x : v) m.push_back({ std::move(x.c), x.p }); return converteAy(std::move(m), &v[0]); }   // Vortex Tracker II em texto
  // os nomes do Modland
  if (e == "st11" || e == "st13") e = "st1"; else if (e == "stp2") e = "stp"; else if (e == "zxs") e = "stc";
  // TurboSound: dois módulos juntos, com o rodapé (tipo, tamanho, tipo, tamanho, "02TS")
  if (n > 16 && !memcmp(d + n - 4, "02TS", 4)) {
    const uint8_t* r = d + n - 16; uint32_t a = r[4] | r[5] << 8, b = r[10] | r[11] << 8;
    auto ex = [](const uint8_t* t) { std::string s; for (int i = 0; i < 3; i++) s += (char)tolower(t[i]); return s; };
    if (a && b && a + b + 16 <= n) { Ay x = abreAy(d, a, ex(r)), y = abreAy(d + a, b, ex(r + 6)); if (x.c && y.c) return converteAy({ x, y }); if (x.c) return converteAy({ x }); }
  }
  Ay x = abreAy(d, n, e); return x.c && converteAy({ x });
}
extern "C" {
EMSCRIPTEN_KEEPALIVE int zx_vgm(const uint8_t* d, int n, const char* ext) { S.clear(); try { return tenta(d, (size_t)n, ext) ? (int)S.size() : 0; } catch (const std::exception& e) { ERRO = e.what(); } catch (const Error& e) { ERRO = e.ToString(); } catch (...) { ERRO = "?"; } fprintf(stderr, "%s\n", ERRO.c_str()); return 0; }
EMSCRIPTEN_KEEPALIVE const uint8_t* zx_dados() { return S.data(); }
}
