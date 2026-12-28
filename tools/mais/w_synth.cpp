// Registro Gamer — rg-mais.wasm: Ken's Digital Music, Buzzic, JayTrax (bbmp/synth), Buzz, Cubic Tiny XM e DSIK (bbmp/pc)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "bbmp/synth/engine.h"
#include "bbmp/pc/engine.h"
#include "rgm.h"
#include <algorithm>
#include <cmath>
void rgm_guarda(const void*, long, const char*);
extern "C" int pcw_openmpt_open(const uint8_t* d, size_t n, int, const char*, pc_info*) { rgm_guarda(d, (long)n, memcmp(d, "RIFF", 4) ? "xm" : "dsm"); return 0; }
extern "C" int pcw_openmpt_render(float*, int) { return 0; } extern "C" void pcw_openmpt_close(void) {}
struct WS : MEng { std::string n; int (*r)(float*, int) = nullptr; void (*c)() = nullptr; int taxa = 44100, sai = 44100; std::vector<float> b; double fase = 0; int bn = 0, bp = 0; float h[2][2] = {}; bool fim = false; Bytes m; double restam = 1e18;
  ~WS() { if (c) c(); }
  template <class I> bool tenta(int (*o)(const char*, const uint8_t*, size_t, int, I*), int (*re)(float*, int), void (*cl)(), const std::string& p, int t, int rate, MInfo& i, std::string& err) { static I x; memset(&x, 0, sizeof x); x.rate = rate; x.tracks = 1; if (c) { c(); c = nullptr; } int ok = o(p.c_str(), m.data(), m.size(), t, &x); err = x.error; if (!ok) return false; r = re; c = cl; taxa = x.rate > 0 ? x.rate : rate; i.tracks = x.tracks; i.title = x.title; i.author = x.author; i.type = x.type; i.dur = x.duration_ms / 1000.0; return true; }
  bool open(const Bytes& d, const std::string& p, int t, int rate, MInfo& i, std::string& err) override { m = d; sai = rate; bool ok = false;
#define T(q, w) if (n == #q) ok = tenta(w##_##q##_open, w##_##q##_render, w##_##q##_close, p, t, rate, i, err)
    T(kdm, synthw); T(buz, synthw); T(jxs, synthw); T(buzz, pcw); T(mxm, pcw); T(dsm, pcw); fase = 1; bn = bp = 0; fim = false; memset(h, 0, sizeof h); return ok; }
  bool prox(float* o) { if (bp >= bn) { if (fim) return false; b.resize(2048); bn = r(b.data(), 1024); if (bn < 1024) fim = true; bp = 0; if (bn <= 0) return false; } o[0] = b[bp * 2]; o[1] = b[bp * 2 + 1]; bp++; return true; }
  size_t render(int16_t* o, size_t k) override { double p = (double)taxa / sai; for (size_t i = 0; i < k; i++) { while (fase >= 1) { h[0][0] = h[1][0]; h[0][1] = h[1][1]; if (!prox(h[1])) return i; fase -= 1; } for (int c = 0; c < 2; c++) { float v = p == 1 ? h[1][c] : (float)(h[0][c] + (h[1][c] - h[0][c]) * fase); o[2 * i + c] = (int16_t)lrintf(std::max(-1.0f, std::min(1.0f, v)) * 32767); } fase += p; } return k; } };
MEng* rgm_synth(const char* n) { auto* w = new WS; w->n = n; return w; }
