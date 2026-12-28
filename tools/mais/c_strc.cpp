// Registro Gamer — rg-mais.wasm: AY STRC (Sound Tracker compilado) → VGM (AY-3-8910)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#define private public
#define protected public
#include "bbmp/ay/stc_cr.cpp"
#undef private
#undef protected
#include "rgm.h"
extern VgmW* RGM_W; struct ayumi { int x; };
namespace ay { Psg::Psg() {} Psg::~Psg() {} void Psg::setup(int, double, Chip, Layout, int) {} void Psg::render(int16_t*, int) {}
void Psg::write(int, const Regs& r) { static uint8_t u[14]; if (RGM_W->at == 0 && RGM_W->b.empty()) memset(u, 0xAA, 14); for (int i = 0; i < 14; i++) if (r.r[i] != u[i] || (i == 13 && r.shape_written)) { if (i == 13 && !r.shape_written) continue; u[i] = r.r[i]; RGM_W->cmd(0xA0, i, r.r[i]); } }
void FrameEngine::setup(int, double, double, Chip, Layout, int) {} int FrameEngine::render(int16_t*, int) { return 0; } }
bool conv_strc(const Bytes& d, int t, std::string& err, int& nt) {
  ay::StrcEngine e; ay::Info i; try { e.open("", d, t, 44100, i); } catch (const std::exception& x) { err = x.what(); return false; }
  VgmW w; RGM_W = &w; while (((ay::FrameEngine&)e).tick()) w.espera(0.02); RGM_W = nullptr; w.relogio(0x74, 1750000); nt = i.tracks; rgm_vgm(w, i.title, i.author, i.type); return true; }
