// Registro Gamer — rg-mais.wasm: P/ECE (bbmp/piece) e iXalance (bbmp/ixs)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "bbmp/piece/piece.h"
#include "bbmp/ixs/ixs_engine.h"
#include "rgm.h"
#include <algorithm>
#include <cmath>
#include <iconv.h>
static std::string sjis(const std::string& s) { if (s.empty()) return s; iconv_t c = iconv_open("UTF-8", "SHIFT_JIS"); if (c == (iconv_t)-1) return ""; std::string in = s, o(s.size() * 4 + 4, 0); char *a = &in[0], *b = &o[0]; size_t x = in.size(), y = o.size(); bool ok = iconv(c, &a, &x, &b, &y) != (size_t)-1; iconv_close(c); if (!ok) return ""; o.resize(o.size() - y); return o; }
// de uma taxa para outra em linha reta
template <class F> struct Taxa { double fase = 1, p = 1; int16_t h[2][2] = {}; F f; bool fim = false; size_t faz(int16_t* o, size_t n) { for (size_t i = 0; i < n; i++) { while (fase >= 1) { h[0][0] = h[1][0]; h[0][1] = h[1][1]; if (!f(h[1])) { fim = true; return i; } fase -= 1; } for (int c = 0; c < 2; c++) o[2 * i + c] = p == 1 ? h[1][c] : (int16_t)(h[0][c] + (h[1][c] - h[0][c]) * fase); fase += p; } return n; } };
struct WPiece : MEng { piece::Song* s = nullptr; float b[1024]; int bn = 0, bp = 0; struct G { WPiece* w; bool operator()(int16_t* o) { if (w->bp >= w->bn) { w->bn = piece::render16k(w->s, w->b, 1024); w->bp = 0; if (w->bn <= 0) return false; } float v = std::max(-1.0f, std::min(1.0f, w->b[w->bp++])); o[0] = o[1] = (int16_t)lrintf(v * 32767); return true; } }; Taxa<G> x{ 1, 1, {}, G{ this }, false }; ~WPiece() { if (s) piece::destroy(s); }
  bool open(const Bytes& d, const std::string&, int, int rate, MInfo& i, std::string& err) override { if (s) piece::destroy(s); s = piece::load(d, err); if (!s) return false; auto l = piece::measure(d); i.type = "P/ECE"; i.title = sjis(piece::title(s)); i.author = sjis(piece::title2(s)); i.dur = l.seconds; bn = bp = 0; x.p = 16000.0 / rate; x.fase = 1; return true; }
  size_t render(int16_t* o, size_t n) override { return x.faz(o, n); } };
MEng* rgm_piece() { return new WPiece; }
struct WIxs : MEng { std::unique_ptr<ixs::Player> s; std::vector<int16_t> b; size_t bp = 0; struct G { WIxs* w; bool operator()(int16_t* o) { if (w->bp >= w->b.size()) { w->bp = 0; if (!w->s->next(w->b) || w->b.empty()) { w->b.clear(); return false; } } o[0] = w->b[w->bp++]; o[1] = w->b[w->bp++]; return true; } }; Taxa<G> x{ 1, 1, {}, G{ this }, false };
  bool open(const Bytes& d, const std::string&, int, int rate, MInfo& i, std::string& err) override { ixs::Options o; o.library_dir = "/m/song"; s = ixs::open(d, o, err); if (!s) return false; i.type = "iXalance"; i.title = ixs::title(d); b.clear(); bp = 0; x.p = 44100.0 / rate; x.fase = 1; return true; }
  size_t render(int16_t* o, size_t n) override { return x.faz(o, n); } };
MEng* rgm_ixs() { return new WIxs; }
