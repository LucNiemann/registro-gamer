// Registro Gamer — rg-mais.wasm: Synder SNG-Player (bbmp/synder)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#define main bbmp_synder_main
#include "bbmp/synder/bbmp-synder.cpp"
#undef main
#include "rgm.h"
struct WSyn : MEng { Song s; std::unique_ptr<Synth> e; std::unique_ptr<Resampler> r; long long falta = 0; bool open(const Bytes& d, const std::string&, int, int rate, MInfo& i, std::string& err) override { s = Song(); err = load(d, s); if (!err.empty()) return false; makeTables(); e.reset(new Synth(s, false)); size_t t = e->total(); i.type = "Synder SNG"; const std::string x = latin1(s.text); size_t b = x.compare(0, 3, "by ") == 0 ? 0 : x.find(" - by "); if (b != std::string::npos) { if (b) i.title = trim(x.substr(0, b)); size_t f = x.find("by ", b) + 3, c = x.find(" :", f); i.author = trim(x.substr(f, c == std::string::npos ? c : c - f)); } i.dur = (double)t / SYNTH_RATE; r.reset(new Resampler(SYNTH_RATE, rate, source, e.get())); falta = (long long)((double)t * rate / SYNTH_RATE); return t > 0; }
  size_t render(int16_t* o, size_t n) override { size_t k = 0; while (k < n && falta > 0) { r->frame(o + 2 * k++); falta--; } return k; } };
MEng* rgm_synder() { return new WSyn; }
