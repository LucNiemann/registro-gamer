// Registro Gamer — rg-mais.wasm: AXS (bbmp/axs)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#define AXS_NO_MAIN 1
#include "bbmp/axs/bbmp-axs.cpp"
#include "rgm.h"
struct WAxs : MEng { Song s; std::unique_ptr<Engine> e; std::unique_ptr<Resampler> r; long long falta = 0; bool open(const Bytes& d, const std::string&, int, int rate, MInfo& i, std::string& err) override { s = Song(); err = load(d, s); if (!err.empty()) return false; bool f = true; long long t = measure(s, f); i.type = "AXS"; i.dur = (double)t / RATE; e.reset(new Engine(s, false, false)); r.reset(new Resampler(RATE, rate, source, e.get())); falta = t * rate / RATE; return true; }
  size_t render(int16_t* o, size_t n) override { size_t k = 0; while (k < n && falta > 0) { r->frame(o + 2 * k++); falta--; } return k; } };
MEng* rgm_axs() { return new WAxs; }
