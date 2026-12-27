// Registro Gamer — rg-raros.wasm: as funções rgx_* (as mesmas do rg-extra.wasm) para os motores de rgy.cpp
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgx_eng.h"
#include <algorithm>
#include <emscripten.h>
#define RGX_API extern "C" EMSCRIPTEN_KEEPALIVE
int RATE = 44100;
std::map<std::string, std::vector<uint8_t>> ARQ;
static std::unique_ptr<Eng> E; static std::string ERRO, S; static int TRK = 0;
RGX_API int rgx_kind(const char* ext) { return rgy_tipo(low(ext)); }
RGX_API void rgx_add_file(const char* nome, const uint8_t* d, int n) { ARQ[low(base(nome))] = std::vector<uint8_t>(d, d + n); }
RGX_API void rgx_clear_files() { ARQ.clear(); }
RGX_API int rgx_open(const char* nome, const uint8_t* d, int n, int rate) {
  E.reset(); ERRO.clear(); TRK = 0; RATE = rate > 0 ? rate : 44100; bool fim; rgy_pacote(d, n, fim);
  std::string nm = nome ? nome : "", e = low(nm.substr(nm.find_last_of('.') == std::string::npos ? nm.size() : nm.find_last_of('.') + 1));
  E.reset(rgy_abrir(base(nm), e, d, n, ERRO));
  if (!E) { if (ERRO.empty()) ERRO = "formato não suportado"; return -1; }
  if (!E->start(0)) { E.reset(); ERRO = "não iniciou"; return -2; }
  return 0;
}
RGX_API void rgx_close() { E.reset(); }
RGX_API int rgx_tracks() { return E ? E->tracks() : 0; }
RGX_API int rgx_track() { return TRK; }
RGX_API int rgx_set_track(int t) { if (!E) return -1; TRK = t; return E->start(t) ? 0 : -1; }
RGX_API void rgx_render(int16_t* st, int n) { if (E) E->render(st, n); else memset(st, 0, (size_t)n * 4); }
RGX_API int rgx_ended() { return E && E->ended() ? 1 : 0; }
static double INFO[4];
RGX_API double* rgx_info(int t) { Info i = E ? E->info(t) : Info(); if (E) E->start(TRK); INFO[0] = i.dur; INFO[1] = i.intro; INFO[2] = i.loop; INFO[3] = i.hasLoop ? 1 : 0; return INFO; }
RGX_API int rgx_voices() { return E ? E->voices() : 0; }
RGX_API const char* rgx_voice_name(int i) { S = E ? E->voiceName(i) : ""; return S.c_str(); }
RGX_API void rgx_mute(uint32_t m) { if (E) E->mute(m); }
RGX_API void rgx_gain(int i, float g) { if (E && i >= 0 && i < E->voices() && i < 32) E->ganho(i, g); }
RGX_API const char* rgx_str(int w) { S = !E ? (w == 4 ? ERRO : "") : w == 0 ? E->title() : w == 1 ? E->author() : w == 2 ? E->system() : w == 3 ? E->group() : ERRO; return S.c_str(); }
RGX_API void rgx_seek(double ms) {
  if (!E) return; E->start(TRK); long falta = (long)(ms * RATE / 1000); static int16_t b[2048 * 2];
  while (falta > 0 && !E->ended()) { int k = (int)std::min(falta, 2048L); E->render(b, k); falta -= k; }
}
// importação (Tracker/Studio): as notas da Paula e as amostras; o registro no formato do rg-extra: [t, 95..98, voz, valor]
RGX_API int rgx_rip(int t, double seg) { auto* r = dynamic_cast<RipEng*>(E.get()); if (!r || !r->rip(t, seg)) return -1; return (int)(PR.log.size() / 4); }
RGX_API double* rgx_rip_log() { return PR.log.data(); }
RGX_API const int8_t* rgx_rip_bloco() { return PR.bloco.data(); }
RGX_API int rgx_rip_bloco_n() { return (int)PR.bloco.size(); }
RGX_API double* rgx_rip_tab() { return PR.tab.data(); }
RGX_API int rgx_rip_tab_n() { return (int)(PR.tab.size() / 4); }
