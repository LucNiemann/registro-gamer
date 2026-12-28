// Registro Gamer — rg-mais.wasm: BeRoTracker (bbmp/berotracker)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#define main bbmp_brt_main
#include "bbmp/berotracker/bbmp-berotracker.cpp"
#undef main
#include "rgm.h"
struct WBrt : MEng { std::unique_ptr<Song> s; std::unique_ptr<Engine> e; std::unique_ptr<Player> p; std::unique_ptr<Resampler> r; long long falta = 0; bool open(const Bytes& d, const std::string&, int, int rate, MInfo& i, std::string& err) override { constants(); s.reset(new Song()); err = load(d, *s); if (err.empty()) err = prepare(*s); if (!err.empty()) return false; long long t = measure(*s); if (t < 0) { err = "sem fim"; return false; } makeFir(); i.type = "BeRoTracker"; i.title = trim(latin1(s->title)); i.dur = (double)t / RATE; e.reset(new Engine(*s, false)); p.reset(new Player{ e.get() }); r.reset(new Resampler(RATE, rate, source, p.get())); falta = t * rate / RATE; return true; }
  size_t render(int16_t* o, size_t n) override { size_t k = 0; while (k < n && falta > 0) { r->frame(o + 2 * k++); falta--; } return k; } };
MEng* rgm_brt() { return new WBrt; }
