// Registro Gamer — rg-mais.wasm: SCC-Musixx (MSX) → VGM (SCC)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "bbmp/retro/smx_engine.cpp"
#include "rgm.h"
extern VgmW* RGM_W; void rgm_esc_zera();
bool conv_smx(const Bytes& d, std::string& err) {
  if (!check(d, err)) return false; std::vector<uint8_t> im(65536, 0); memcpy(im.data(), d.data(), d.size()); long long n = 0; { Replay r(im.data(), nullptr, nullptr); r.start(); while (n < kMostTicks && !r.tick()) n++; } if (n <= 0) { err = "sem duração"; return false; }
  VgmW w; RGM_W = &w; rgm_esc_zera(); static SCC c; Replay r(im.data(), &c, nullptr); r.start(); for (long long i = 0; i < n; i++) { r.tick(); w.espera(1.0 / kTickHz); } RGM_W = nullptr; w.relogio(0x9C, 1789773); rgm_vgm(w, "", "", "SCC-Musixx"); return true; }
