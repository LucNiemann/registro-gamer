// Registro Gamer — Beepola (.bbsong): beepolix, de Tomaz Stih (GPL 3). A música é compilada para o tocador original do
// motor escolhido no Beepola (código do Z80) e tocada num Z80 emulado, com o bipe do ZX Spectrum.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rg_beep.h"
#include <algorithm>
#include <memory>
#include <utility>
#include "bbsong/bbsong.h"
#include "z80gen/registry.h"
#include "z80gen/compile_options.h"
#include "z80play/beeper_renderer.h"
// quanto o motor soa acima da nota escrita (medido: o F#1 do Beepola)
static int acima(bbsong::engine e) { return e == bbsong::engine::sfx ? 8 : e == bbsong::engine::msd ? 16 : 0; }
struct RgBeep { bbsong::song s; int taxa = 44100, tons = 2; std::unique_ptr<z80play::beeper_renderer> r; std::vector<double> marca; double total = 0, volta = 0; };
static int tons(const bbsong::song& s) { size_t n = 2; for (auto& p : s) if (p.has_extended_fx()) n = std::max<size_t>(n, p.extended_fx().channel_count()); return (int)std::min<size_t>(n, 15); }
static z80gen::compile_result compila(const bbsong::song& s) { static z80gen::registry R = z80gen::make_standard_registry(); return R.get(s.song_engine()).compile(s, z80gen::compile_options()); }
RgBeep* rg_beep_abrir(const uint8_t* d, int n, int taxa, std::string& erro) {
  if (n < 20 || std::string((const char*)d, 6) != "BBSONG") return nullptr;
  try {
    std::unique_ptr<RgBeep> b(new RgBeep); b->taxa = taxa; b->s = bbsong::song::load(std::string((const char*)d, (size_t)n)); b->tons = tons(b->s);
    if (b->s.layout().size() == 0) { erro = "música vazia"; return nullptr; } if (b->s.song_engine() == bbsong::engine::rmb) { erro = "o motor ROMBeep usa a ROM do ZX Spectrum"; return nullptr; }
    // toca uma volta para saber quando cada padrão começa
    auto c = compila(b->s); size_t pas = b->s.layout().size(); const int T = 11025; z80play::beeper_renderer r(c, T); long q = 0; bool tem = c.new_pattern_address.has_value(); double ult = -1;
    r.on_position_event([&](z80play::position_event e) { double t = (double)q / T; if (e == z80play::position_event::new_pattern && t > ult + .002) { b->marca.push_back(t); ult = t; } });
    int16_t x[16]; while (tem && b->marca.size() <= pas && q < (long)T * 1200) { r.render(x, 16); q += 16; if (b->marca.empty() && q > T * 5) break; }
    if (b->marca.size() > pas) { b->total = b->marca[pas]; b->volta = b->marca[std::min<size_t>(b->s.loop_start(), pas - 1)]; }
    if (!rg_beep_monta(b.get(), 0)) { erro = "não montou"; return nullptr; } return b.release();
  } catch (const std::exception& e) { erro = e.what(); return nullptr; }
}
void rg_beep_fechar(RgBeep* b) { delete b; }
bool rg_beep_monta(RgBeep* b, uint32_t m) {
  try {
    if (!m) { b->r.reset(new z80play::beeper_renderer(compila(b->s), (uint32_t)b->taxa)); return true; }
    bbsong::song s = b->s; using namespace bbsong;
    for (auto& p : s) for (size_t l = 0; l < p.row_count(); l++) {
      if (m & 1) { p.channel1_note(l, note::rest()); p.channel1_sustain(l, sustain::none()); } if (m & 2) { p.channel2_note(l, note::rest()); p.channel2_sustain(l, sustain::none()); }
      if (p.has_extended_fx()) for (int c = 2; c < p.extended_fx().channel_count(); c++) if (m >> c & 1) p.extended_fx().extra_note((uint8_t)c, l, note::rest());
      if (m >> b->tons & 1) p.percussion(l, percussion_hit::none());
    }
    b->r.reset(new z80play::beeper_renderer(compila(s), (uint32_t)b->taxa)); return true;
  } catch (const std::exception&) { return false; }
}
void rg_beep_som(RgBeep* b, int16_t* o, int n) { b->r->render(o, (size_t)n); }
int rg_beep_vozes(RgBeep* b) { return b->tons + 1; }
std::string rg_beep_texto(RgBeep* b, int k) { return k == 0 ? b->s.title() : k == 1 ? b->s.author() : bbsong::to_string(b->s.song_engine()); }
void rg_beep_tempo(RgBeep* b, double& t, double& v) { t = b->total; v = b->volta; }
void rg_beep_notas(RgBeep* b, std::vector<RgBeepLinha>& L) {
  size_t pas = b->s.layout().size(); if (b->marca.size() <= pas) return;
  for (size_t k = 0; k < pas; k++) {
    size_t i = b->s.layout()[k]; if (i >= b->s.pattern_count()) continue; const auto& p = std::as_const(b->s)[i]; size_t n = p.row_count(); double a = b->marca[k], z = b->marca[k + 1];
    for (size_t l = 0; l < n; l++) {
      double t = a + (z - a) * (double)l / (double)n;
      auto poe = [&](int v, bbsong::note x) { if (x.is_none()) return; if (x.is_rest()) { L.push_back({ t, v, -1, 0 }); return; } int s = x.value(); if (s >= 0x65 && s <= 0x6A) s -= 0x6B; L.push_back({ t, v, 30 + acima(b->s.song_engine()) + s, v }); };
      poe(0, p.channel1_note(l)); poe(1, p.channel2_note(l)); if (p.has_extended_fx()) for (int c = 2; c < p.extended_fx().channel_count(); c++) poe(c, p.extended_fx().extra_note((uint8_t)c, l));
      auto h = p.percussion(l); if (h.is_hit()) L.push_back({ t, b->tons, 60, 16 + (h.value() & 63) });
    }
  }
}
