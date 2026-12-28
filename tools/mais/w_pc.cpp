// Registro Gamer — rg-mais.wasm: DigiTrekker (bbmp/pcmusic)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "bbmp/pcmusic/digitrekker.cpp"
#include "rgm.h"
namespace pcmusic { std::string fromCp437(const std::string& s) { return s; } std::string field(const void* p, size_t n) { const char* c = (const char*)p; size_t k = 0; while (k < n && c[k]) k++; while (k && c[k - 1] == ' ') k--; return std::string(c, k); } void header(const Info&) {} int fail(const std::string&) { return 1; } bool emit(const int16_t*, size_t) { return false; } std::vector<uint8_t> readFile(const char*) { return {}; } }
struct WDig : MEng { std::unique_ptr<pcmusic::Digitrekker> s; bool open(const Bytes& d, const std::string&, int, int rate, MInfo& i, std::string& err) override { s.reset(new pcmusic::Digitrekker); if (!s->load(d, err)) return false; std::vector<int16_t> b(8192); s->start(8000); long long f = 0; while (f < 8000LL * 3600) { int g = s->render(b.data(), 4096); f += g; if (g < 4096) break; } i.dur = f / 8000.0; i.type = "DigiTrekker"; i.title = s->title_; s->start(rate); return true; } size_t render(int16_t* o, size_t n) override { return (size_t)s->render(o, (int)n); } };
MEng* rgm_digi() { return new WDig; }
