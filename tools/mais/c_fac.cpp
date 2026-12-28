// Registro Gamer — rg-mais.wasm: FAC SoundTracker (MSX) → VGM (Y8950 ou YM2413)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#define FAC_NO_MAIN 1
#include "bbmp/fac/fac_cr.cpp"
#include "rgm.h"
extern VgmW* RGM_W; static int ESC2 = 0;
extern "C" void rgm_esc(int c, int r, int v) { if (!RGM_W) return; if (c == 0) RGM_W->cmd(0x5C, r, v); else if (c == 1) RGM_W->cmd(0x51, r, v);
  else { int a = r & 255; if (!ESC2) { ESC2 = 1; RGM_W->cmd4(0xD2, 3, 0, 0x1F); } if (r == 0x9000 || (r >> 8) == 0x90) { ESC2 = 1; return; } if (a < 0x80) RGM_W->cmd4(0xD2, 0, a, v); else if (a < 0x8A) RGM_W->cmd4(0xD2, 1, a - 0x80, v); else if (a < 0x8F) RGM_W->cmd4(0xD2, 2, a - 0x8A, v); else if (a == 0x8F) RGM_W->cmd4(0xD2, 3, 0, v); } }
void rgm_esc_zera() { ESC2 = 0; }
bool conv_fac(const std::string& path, std::string& err) {
  const Bytes f = readUpTo(path, 65536); if (f.empty()) { err = "vazio"; return false; } Song s; const std::string why = load(f, s, 0); if (!why.empty()) { err = why; return false; }
  Kit k; if (!s.music && s.samples) k = findKit(path, s.kit); const Length len = measure(s, false, k.halves); VgmW w; RGM_W = &w; OPL opl; OPLL opll; Sink sk; if (s.music) sk.opll = &opll; else sk.opl = &opl;
  if (!s.music && k.halves) { static const uint8_t B[15] = { 0x67, 0x66, 0x88, 8, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0 }; w.b.insert(w.b.end(), B, B + 15); }   // 256 KB de memória de amostras
  Player p(s, false, &sk); if (!s.music) p.uploadKit(k); p.start(); const double d = 1 / tickHz(false); for (long long i = 0; i < len.ticks + 2 && p.playing(); i++) { p.tick(); w.espera(d); } w.espera(len.tail); RGM_W = nullptr;
  w.relogio(s.music ? 0x10 : 0x58, 3579545); rgm_vgm(w, s.title, s.author, "FAC SoundTracker"); return true; }
