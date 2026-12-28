// Registro Gamer — rg-mais.wasm: os AdLib que o AdPlug não toca (bbmp/adlib) viram VGM: a música roda inteira, sem emular o chip
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgm.h"
#include "bbmp/adlib/common.h"
namespace adlib {
static std::string ERR; static int NT; static VgmW* W; static bool OPL3;
std::string fromCp437(const std::string& s) { std::string o; for (unsigned char c : s) { if (c < 0x80) o += (char)c; else { static const char* T = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»"; const char* p = T; int k = c - 0x80; if (k >= 48) { o += '?'; continue; } while (k-- > 0) { p++; while ((*p & 0xC0) == 0x80) p++; } o += *p++; while ((*p & 0xC0) == 0x80) o += *p++; } } return o; }
std::string field(const void* p, size_t n) { const char* c = (const char*)p; size_t k = 0; while (k < n && c[k]) k++; while (k && (unsigned char)c[k - 1] <= ' ') k--; return std::string(c, k); }
std::string baseName(const char* p) { std::string s = p; size_t k = s.rfind('/'); if (k != std::string::npos) s = s.substr(k + 1); k = s.rfind('.'); return k && k != std::string::npos ? s.substr(0, k) : s; }
void header(const Info&) {} std::string headerLine(const Info&) { return ""; } int fail(const std::string& w) { ERR = w; return 1; } bool emit(const int16_t*, size_t) { return false; }
std::vector<uint8_t> readFile(const char* p) { std::vector<uint8_t> d; if (FILE* f = fopen(p, "rb")) { uint8_t b[4096]; size_t n; while ((n = fread(b, 1, sizeof b, f)) > 0) d.insert(d.end(), b, b + n); fclose(f); } return d; }
Chip::Chip(int) { currType = TYPE_OPL3; } Chip::~Chip() {} void Chip::init() { currChip = 0; } void Chip::update(short*, int) {} void Chip::traceTick(long long) {} void Chip::traceText(const std::string&) {}
static std::vector<std::pair<int, int>> INI;   // o que foi escrito antes de tocar (o construtor da música)
void Chip::write(int r, int v) { if (W) { if (currChip) OPL3 = true; W->cmd(currChip ? 0x5F : OPL3 ? 0x5E : 0x5A, r, v); } else INI.push_back({ currChip << 8 | (r & 255), v }); }
OplLog::OplLog(const char*, const char*, int, const Info&, long long, double, int, long long) { INI.clear(); } OplLog::~OplLog() {} void OplLog::write(int, int) {} void OplLog::line(const std::string&) {} void OplLog::tickStart() {} void OplLog::tickEnd(bool) {}
int play(Song& s, Chip&, const Info& i, int, long long, long long tail, long long most) {
  VgmW w; W = &w; OPL3 = false; for (auto& e : INI) w.cmd(0x5A, e.first & 255, e.second); INI.clear(); double p = 1 / s.hz(); while (w.t * 1000 < most && s.tick()) w.espera(p); w.espera(tail / 1000.0); W = nullptr; NT = i.tracks;
  w.relogio(OPL3 ? 0x5C : 0x50, OPL3 ? 14318180 : 3579545); if (OPL3) for (auto& c : w.b) (void)c; rgm_vgm(w, i.title, i.author, i.type); return 0; }
}
bool conv_adlib(const std::string& m, const std::string& p, int t, std::string& err, int& nt) {
  using namespace adlib; ERR.clear(); NT = 1; const char* c = p.c_str(); int r = 1;
  if (m == "fmf" || m == "ftf") r = playPpfCr(c, t, 44100, 0); else if (m == "d01") r = playD01Cr(c, t, 44100, 0); else if (m == "sig") r = playSigCr(c, t, 44100, 0); else if (m == "lem") r = playLemCr(c, t, 44100, 0); else if (m == "fmt") r = playFmtCr(c, t, 44100, 0); else if (m == "mus") r = playMusCr(c, t, 44100, 0); else if (m == "cal") r = playCalCr(c, t, 44100, 0); else if (m == "vib") r = playVibCr(c, t, 44100, 0);
  err = ERR; nt = NT; return r == 0 && !CONV.d.empty(); }
