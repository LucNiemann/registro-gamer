// Registro Gamer — rg-mais.wasm: BoyScout, Gameboy Tracker, Onyx, NerdTracker 2, Shroom, Picatune, TSS, VIC-TRACKER e Westwood SND (bbmp/retro)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#define main bbmp_retro_main
#include "bbmp/retro/bbmp-retro.cpp"
#undef main
#include "rgm.h"
struct WRetro : MEng { std::unique_ptr<retro::Engine> e; std::string n; bool open(const Bytes& d, const std::string& p, int t, int r, MInfo& i, std::string& err) override { auto m = retro::engines().find(n); if (m == retro::engines().end()) return false; e.reset(m->second()); retro::SongInfo s; bool ok = e->open(d, p, t, r, s, err); i.tracks = s.tracks; i.title = s.title; i.author = s.author; i.type = s.type; i.dur = s.duration_ms / 1000.0; return ok; } size_t render(int16_t* o, size_t k) override { return e->render(o, k); } };
MEng* rgm_retro(const char* n) { auto* w = new WRetro; w->n = n; return w; }
