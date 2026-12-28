// Registro Gamer — rg-mais.wasm: MaxTrax (o tocador do ScummVM, GPL 3; bbmp/amiga)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "bbmp/amiga/maxtrax_engine.cpp"
#include "rgm.h"
EngineEntry::EngineEntry(const char* n, Engine* (*m)()) : name(n), make(m), next(nullptr) {}
std::string to_utf8(const std::string& s) { return s; } bool debug_on() { return false; }
struct WMx : MEng { std::unique_ptr<Engine> e; bool open(const Bytes& d, const std::string& p, int t, int r, MInfo& i, std::string& err) override { e.reset(make_maxtrax()); SongInfo s; if (!e->open(p, d, t, r, s, err)) return false; i.tracks = s.tracks; i.title = s.title; i.type = "MaxTrax"; i.dur = s.duration_ms / 1000.0; return true; } size_t render(int16_t* o, size_t n) override { return e->render(o, n); } };
MEng* rgm_maxtrax() { return new WMx; }
