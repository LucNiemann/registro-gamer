// Registro Gamer — tocador de PSF2 (PlayStation 2) do Chiptune Player web: rg-psf2.js/.wasm = Highly Experimental
// (Neill Corlett / Christopher Snowhill, ../rip-src/he, GPLv3) + rgpsx.c, o mesmo do motor nativo do programa
// (chiptune-player/programa/motor/fontes). Funções no formato dos outros tocadores da família PSF do player
// (<formato>_begin/_add_psf/_start/_render): a _lib primeiro, a faixa depois.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include <stdint.h>
int psx_rg_begin(void); int psx_rg_add_psf(const uint8_t* f, int len); int psx_rg_start(int rate); int psx_rg_render(int16_t* buf, int frames);
void psx_rg_mute2(unsigned c0, unsigned c1);
int psf2_begin(void) { return psx_rg_begin(); }
int psf2_add_psf(const uint8_t* f, int len) { return psx_rg_add_psf(f, len); }
int psf2_start(int rate) { return psx_rg_start(rate); }
int psf2_render(int16_t* buf, int frames) { return psx_rg_render(buf, frames); }
// vozes caladas: núcleo 0 (vozes 1-24) e núcleo 1 (25-48)
void psf2_mute(unsigned c0, unsigned c1) { psx_rg_mute2(c0, c1); }
