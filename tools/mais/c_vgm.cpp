// Registro Gamer — rg-mais.wasm: conversões guardadas em CONV e o gravador de VGM
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgm.h"
MConv CONV; VgmW* RGM_W = nullptr;
void rgm_guarda(const void* d, long n, const char* ext) { if (!CONV.d.empty() || n <= 0) return; CONV.d.assign((const uint8_t*)d, (const uint8_t*)d + n); CONV.ext = ext; }
Bytes VgmW::fecha(const std::string& tit, const std::string& aut) {
  sinc(); b.push_back(0x66); Bytes o(0x100, 0); auto d = [&](size_t p, uint32_t v) { for (int i = 0; i < 4; i++) o[p + i] = (uint8_t)(v >> 8 * i); };
  memcpy(&o[0], "Vgm ", 4); d(8, (uint32_t)ver); d(0x18, (uint32_t)at); for (int i = 0; i < 0x40; i++) if (clk[i]) d((size_t)i * 4, clk[i]); d(0x34, 0x100 - 0x34); o.insert(o.end(), b.begin(), b.end());
  Bytes g; auto w = [&](const std::string& s) { for (size_t i = 0; i < s.size();) { uint32_t c = (uint8_t)s[i++]; if (c >= 0xE0 && i + 1 < s.size()) { c = (c & 15) << 12 | ((uint8_t)s[i] & 63) << 6 | ((uint8_t)s[i + 1] & 63); i += 2; } else if (c >= 0xC0 && i < s.size()) { c = (c & 31) << 6 | ((uint8_t)s[i] & 63); i++; } g.push_back((uint8_t)c); g.push_back((uint8_t)(c >> 8)); } g.push_back(0); g.push_back(0); };
  w(tit); w(""); w(""); w(""); w(""); w(""); w(aut); w(""); w(""); w(""); w("");
  d(0x14, (uint32_t)(o.size() - 0x14)); const uint8_t h[8] = { 'G', 'd', '3', ' ', 0, 1, 0, 0 }; o.insert(o.end(), h, h + 8); for (int i = 0; i < 4; i++) o.push_back((uint8_t)(g.size() >> 8 * i)); o.insert(o.end(), g.begin(), g.end());
  d(4, (uint32_t)(o.size() - 4)); return o; }
void rgm_vgm(VgmW& w, const std::string& tit, const std::string& aut, const std::string& tipo) { CONV.d = w.fecha(tit, aut); CONV.ext = "vgm"; CONV.title = tit; CONV.author = aut; CONV.type = tipo; }
