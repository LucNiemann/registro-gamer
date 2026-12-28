// Registro Gamer — rg-mais.wasm: The 0ok Amazing Synth Tracker (bbmp/t0ast)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#define main bbmp_t0ast_main
#include "t0ast.inc"   // bbmp/t0ast/bbmp-t0ast.cpp com double (build.sh)
#undef main
#include "rgm.h"
struct WT0 : MEng { Song s; std::unique_ptr<Player> e; std::unique_ptr<Resampler> r; long long falta = 0; bool open(const Bytes& d, const std::string&, int, int rate, MInfo& i, std::string& err) override { constants(); s = Song(); err = load(d, s); if (!err.empty()) return false; long long t = measure(s); if (t <= 0) { err = "sem fim"; return false; } i.type = "T0AST"; i.title = trim(latin1(s.title)); i.author = trim(latin1(s.author)); i.dur = (double)t / RATE; e.reset(new Player{ makeEngine(s, true), t }); r.reset(new Resampler(RATE, rate, source, e.get())); falta = t * rate / RATE; return true; }
  size_t render(int16_t* o, size_t n) override { size_t k = 0; while (k < n && falta > 0) { r->frame(o + 2 * k++); falta--; } return k; } };
MEng* rgm_t0ast() { return new WT0; }
