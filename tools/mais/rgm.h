// Registro Gamer — rg-mais.wasm: o que os tocadores daqui oferecem
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#define RGM_DIR "/m/song/"
typedef std::vector<uint8_t> Bytes;
struct MInfo { int tracks = 1; std::string title, author, type; double dur = 0; };   // dur em segundos
struct MEng { virtual ~MEng() {} virtual bool open(const Bytes& d, const std::string& path, int track, int rate, MInfo& i, std::string& err) = 0; virtual size_t render(int16_t* o, size_t n) = 0; };
// música convertida para um formato que o player já toca com os canais separados (e que o Tracker importa)
struct MConv { Bytes d; std::string ext, title, author, type; };
extern MConv CONV;
// gravador de VGM
struct VgmW { Bytes b; double t = 0; long at = 0; uint32_t clk[0x40] = {}; int ver = 0x171;
  void relogio(int off, uint32_t hz) { clk[off / 4] = hz; }
  void espera(double seg) { t += seg; }
  void sinc() { long q = (long)(t * 44100 + 0.5) - at; at += q; while (q > 0) { int k = q > 65535 ? 65535 : (int)q; b.push_back(0x61); b.push_back((uint8_t)k); b.push_back((uint8_t)(k >> 8)); q -= k; } }
  void cmd(int a, int r, int v) { sinc(); b.push_back((uint8_t)a); b.push_back((uint8_t)r); b.push_back((uint8_t)v); }
  void cmd4(int a, int p, int r, int v) { sinc(); b.push_back((uint8_t)a); b.push_back((uint8_t)p); b.push_back((uint8_t)r); b.push_back((uint8_t)v); }
  Bytes fecha(const std::string& tit, const std::string& aut); };
void rgm_vgm(VgmW& w, const std::string& tit, const std::string& aut, const std::string& tipo);
MEng* rgm_retro(const char* nome); MEng* rgm_synth(const char* nome); MEng* rgm_axs(); MEng* rgm_brt(); MEng* rgm_synder(); MEng* rgm_t0ast(); MEng* rgm_piece(); MEng* rgm_ixs(); MEng* rgm_digi(); MEng* rgm_sclub(); MEng* rgm_maxtrax(); MEng* rgm_ym();
bool conv_adlib(const std::string& motor, const std::string& path, int track, std::string& err, int& tracks);
bool conv_fac(const std::string& path, std::string& err);
bool conv_smx(const Bytes& d, std::string& err);
bool conv_strc(const Bytes& d, int track, std::string& err, int& tracks);
bool conv_edl(const std::string& path, std::string& err);
bool conv_kss(const std::string& path, int track, std::string& err, int& tracks);
bool conv_fls(const Bytes& d, std::string& err);
