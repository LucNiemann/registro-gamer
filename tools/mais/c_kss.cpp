// Registro Gamer — rg-mais.wasm: música do MSX (MGSDRV, MoonBlaster, MuSICA, MPK, OPLLDRV) → VGM, pela libkss (ISC, Mitsutaka Okazaki)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgm.h"
extern "C" {
#include "kss/kss.h"
#include "kss2vgm.h"
#include "kssplay.h"
int KSS_autoload_mbk(const char*, const char*, const char*);
}
#include <cctype>
static Bytes le(const std::string& p) { Bytes d; if (FILE* f = fopen(p.c_str(), "rb")) { uint8_t b[4096]; size_t n; while ((n = fread(b, 1, sizeof b, f)) > 0) d.insert(d.end(), b, b + n); fclose(f); } return d; }
bool conv_kss(const std::string& path, int t, std::string& err, int& nt) {
  Bytes d = le(path); if (d.empty()) return false; int tp = KSS_check_type(d.data(), (uint32_t)d.size(), path.c_str()); if (tp == KSSDATA || tp == KSS_TYPE_UNKNOWN) { err = "não é música do MSX"; return false; }
  struct { int t; const char* n; int (*f)(const uint8_t*, uint32_t); } D[] = { { BGMDATA, "kinrou5.bin", KSS_set_kinrou }, { MPK106DATA, "mpk106.bin", KSS_set_mpk106 }, { MPK103DATA, "mpk103.bin", KSS_set_mpk103 }, { OPXDATA, "opx4kss.bin", KSS_set_opxdrv } };
  for (auto& x : D) if (x.t == tp) { static std::vector<Bytes> G; G.push_back(le(std::string(RGM_DIR) + x.n)); if (G.back().empty() || x.f(G.back().data(), (uint32_t)G.back().size())) { G.pop_back(); err = std::string("FALTA:") + x.n; return false; } }
  if (tp == MBMDATA && d.size() > 0x148) { std::string k; for (int i = 0; i < 8 && d[0x140 + i] > ' '; i++) k += (char)d[0x140 + i]; if (!k.empty()) { std::string b, m; for (char c : k) { b += (char)tolower(c); m += (char)toupper(c); } Bytes s = le(RGM_DIR + b + ".mbk"); if (s.empty()) CONV.type = "FALTA:" + b + ".mbk"; else { FILE* f = fopen((RGM_DIR + m + ".MBK").c_str(), "wb"); if (f) { fwrite(s.data(), 1, s.size(), f); fclose(f); } KSS_autoload_mbk(path.c_str(), "/m/song", ""); } } }
  KSS* k = KSS_load_file((char*)path.c_str()); if (!k) { err = "não abriu"; return false; }
  int mus = 0; nt = 1; if (k->info && k->info_num > 0) { nt = k->info_num; mus = k->info[t < nt ? t : 0].song; } else if (k->trk_max > k->trk_min) { nt = k->trk_max - k->trk_min + 1; mus = k->trk_min + t; }
  // onde repete: a 1ª e a 2ª volta
  double tv[2] = { 0, 0 }; bool fim = false; { KSSPLAY* p = KSSPLAY_new(44100, 1, 16); KSSPLAY_set_data(p, k); KSSPLAY_reset(p, (uint32_t)mus, 0); long q = 0, mx = 44100L * 900; int v = 0; while (q < mx && v < 2) { KSSPLAY_calc_silent(p, 64); q += 64; if (KSSPLAY_get_stop_flag(p)) { fim = true; break; } while (v < 2 && KSSPLAY_get_loop_count(p) > v) tv[v++] = q / 44100.0; } if (fim) tv[0] = q / 44100.0; KSSPLAY_delete(p); }
  double dur = tv[0] > 0.2 ? tv[0] : 180; KSS2VGM* g = KSS2VGM_new(); KSS2VGM_Result* r = KSS2VGM_kss2vgm(g, k, (int)(dur * 1000 + (fim ? 1500 : 0)), mus, 0, 0); CONV.d.assign(KSS2VGM_Result_vgm_ptr(r), KSS2VGM_Result_vgm_ptr(r) + KSS2VGM_Result_vgm_size(r)); KSS2VGM_Result_delete(r); KSS2VGM_delete(g);
  if (!fim && tv[1] > tv[0] + 0.5) { double L = tv[1] - tv[0]; if (L > tv[0]) L = tv[0]; long alvo = (long)((tv[0] - L) * 44100), at = 0; Bytes& v = CONV.d; size_t p = 0x100; while (p < v.size() && v[p] != 0x66) { if (at >= alvo) break; int c = v[p]; if (c == 0x61) { at += v[p + 1] | v[p + 2] << 8; p += 3; } else if (c == 0x67) p += 7 + (v[p + 3] | v[p + 4] << 8 | v[p + 5] << 16); else if (c == 0x50 || c == 0x4F) p += 2; else if (c == 0xD2) p += 4; else p += 3; }
    uint32_t tot = v[0x18] | v[0x19] << 8 | v[0x1A] << 16 | (uint32_t)v[0x1B] << 24, lo = (uint32_t)(p - 0x1C), ls = tot > (uint32_t)at ? tot - (uint32_t)at : 0; if (ls) for (int i = 0; i < 4; i++) { v[0x1C + i] = (uint8_t)(lo >> 8 * i); v[0x20 + i] = (uint8_t)(ls >> 8 * i); } }
  CONV.ext = "vgm"; const char* N[] = { "KSS", "MGSDRV", "MoonBlaster", "MPK", "MPK", "MuSICA", "OPLLDRV", "FM", "" }; if (CONV.type.empty()) CONV.type = N[tp < 8 ? tp : 8]; else CONV.type = CONV.type; CONV.title = (const char*)k->title; KSS_delete(k); return !CONV.d.empty(); }
