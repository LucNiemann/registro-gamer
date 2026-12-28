// Registro Gamer — rg-mais.wasm: Flash Tracker (ZX Spectrum) → VGM (AY-3-8910)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#define private public
#define protected public
#include "bbmp/ay/fls_engine.cpp"
#undef private
#undef protected
#include "rgm.h"
extern VgmW* RGM_W;
bool conv_fls(const Bytes& d, std::string& err) {
  ay::Fls e; ay::Info i; try { e.open("", d, 0, 44100, i); } catch (const std::exception& x) { err = x.what(); return false; }
  VgmW w; RGM_W = &w; while (((ay::FrameEngine&)e).tick()) w.espera(0.02); RGM_W = nullptr; w.relogio(0x74, 1773400); rgm_vgm(w, i.title, i.author, i.type); return true; }
