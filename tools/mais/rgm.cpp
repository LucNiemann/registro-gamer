// Registro Gamer — rg-mais.wasm: os formatos que faltavam. Os tocadores são do bbmp, de Tobias Karlsson (GPL 3 ou posterior,
// https://github.com/creep-ltx/bbmp), sem mudança; aqui ficam a escolha do tocador e a ligação com o player.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgm.h"
#include "../rgx/rgx_eng.h"
#include <dirent.h>
#include <emscripten.h>
#include <functional>
#include <sys/stat.h>
#include <unistd.h>
static void grava(const std::string& p, const uint8_t* d, size_t n) { if (FILE* f = fopen(p.c_str(), "wb")) { fwrite(d, 1, n, f); fclose(f); } }
static std::string prepara(const std::string& nome, const uint8_t* d, int n) {   // a música e os arquivos de apoio numa pasta só
  for (const char* p : { "/m", "/m/bin", "/m/share", "/m/song" }) mkdir(p, 0777);
  if (DIR* x = opendir("/m/song")) { std::vector<std::string> l; while (dirent* e = readdir(x)) if (e->d_name[0] != '.') l.push_back(e->d_name); closedir(x); for (auto& s : l) unlink((RGM_DIR + s).c_str()); }
  for (auto& a : ARQ) grava((a.first.compare(0, 9, "nt2replay") ? RGM_DIR : "/m/share/") + a.first, a.second.data(), a.second.size());
  std::string p = RGM_DIR + (nome.empty() ? std::string("musica") : nome); grava(p, d, (size_t)n); return p; }
std::vector<uint8_t> sons_shroom();
static bool tem(const uint8_t* d, int n, const char* s, int de = 0) { int k = (int)strlen(s); return n >= de + k && !memcmp(d + de, s, (size_t)k); }
typedef std::function<MEng*()> Faz;
static std::vector<Faz> quais(const std::string& e, const uint8_t* d, int n) {
  auto R = [](const char* x) { return Faz([x] { return rgm_retro(x); }); }; auto S = [](const char* x) { return Faz([x] { return rgm_synth(x); }); };
  if (e == "bsf") return { R("boyscout") }; if (e == "sho") return { R("shroom") }; if (e == "smufi") return { R("picatune") }; if (e == "tss" || e == "tsd") return { R("tss") }; if (e == "vt") return { R("victracker") }; if (e == "snd") return { R("wwsnd") };
  if (e == "kdm" || e == "kwv") return { S("kdm") }; if (e == "buz" || e == "buz2") return { S("buz") }; if (e == "jxs") return { S("jxs") }; if (e == "bmx" || e == "bmw") return { S("buzz") };
  if (e == "mxtx") return { rgm_maxtrax }; if (e == "axs") return { rgm_axs }; if (e == "brt") return { rgm_brt }; if (e == "sng") return { rgm_synder }; if (e == "t0ast") return { rgm_t0ast }; if (e == "pmd") return { rgm_piece }; if (e == "ixs") return { rgm_ixs }; if (e == "dtm") return { rgm_digi }; if (e == "sn" || e == "sn2") return { rgm_sclub }; if (e == "mix" || e == "ym") return { rgm_ym };
  return {}; }
static bool cym(const uint8_t* d, int n) { VgmW w; int i = 0, e = 0; while (i < n && w.t < 3600) { if (!d[i]) { w.espera(1 / 60.0); i++; } else if (i + 1 < n) { w.cmd(0x54, d[i], d[i + 1]); e++; i += 2; } else break; } if (!e || w.t <= 0) return false; w.relogio(0x30, 3579545); rgm_vgm(w, "", "", "CYM (YM2151)"); return true; }
static bool converte(const std::string& nome, const std::string& e, const uint8_t* d, int n, int t, std::string& err, int& nt) {
  CONV = MConv(); nt = 1; std::string p = prepara(nome, d, n); Bytes b(d, d + n); MInfo i;
  auto cap = [&](MEng* m) { m->open(b, p, 0, 44100, i, err); delete m; CONV.title = i.title; CONV.author = i.author; if (CONV.type.empty()) CONV.type = i.type; return !CONV.d.empty(); };
  if (e == "ned") return cap(rgm_retro("ned")); if (e == "mgb") return cap(rgm_retro("mgb")); if (e == "omf") return cap(rgm_retro("onyx")); if (e == "mxm") return cap(rgm_synth("mxm")); if (e == "dsm") return cap(rgm_synth("dsm"));
  if (e == "cym") return cym(d, n); if (e == "strc") return conv_strc(b, t, err, nt); if (e == "fls") return conv_fls(b, err); if (e == "edl") return conv_edl(p, err);
  if (e == "fmf" || e == "ftf" || e == "d01" || e == "s01" || e == "sig" || e == "lem" || e == "cal" || e == "vib" || e == "fmt") return conv_adlib(e == "s01" ? "d01" : e, p, t, err, nt);
  if (e == "sng") return conv_smx(b, err); if (e == "mus") return conv_fac(p, err) || conv_adlib("mus", p, t, err, nt);
  if (e == "mgs" || e == "mbm" || e == "mpk" || e == "bgm" || e == "opx") return conv_kss(p, t, err, nt);
  return false; }
static std::string CERR; static int CNT = 1;
extern "C" { 
EMSCRIPTEN_KEEPALIVE int rgm_conv(const char* nome, const uint8_t* d, int n, int t) { std::string nm = nome ? nome : ""; size_t k = nm.find_last_of('.'); CERR.clear(); return converte(base(nm), low(k == std::string::npos ? nm : nm.substr(k + 1)), d, n, t, CERR, CNT) ? (int)CONV.d.size() : 0; }
EMSCRIPTEN_KEEPALIVE const uint8_t* rgm_conv_dados() { return CONV.d.data(); } EMSCRIPTEN_KEEPALIVE int rgm_conv_faixas() { return CNT; }
EMSCRIPTEN_KEEPALIVE const char* rgm_conv_texto(int i) { return i == 0 ? CONV.ext.c_str() : i == 1 ? CONV.title.c_str() : i == 2 ? CONV.author.c_str() : i == 3 ? CONV.type.c_str() : CERR.c_str(); } }
class MaisEng : public Eng {
  std::unique_ptr<MEng> m; Bytes b; std::string p, err; MInfo in; bool fim = false; int at = -1;
public:
  bool abrir(Faz f, const uint8_t* d, int n, const std::string& path, std::string& e) { m.reset(f()); b.assign(d, d + n); p = path; bool ok = false; try { ok = m->open(b, p, 0, RATE, in, err); } catch (...) { ok = false; } e = err; if (ok) at = 0; return ok; }
  int tracks() override { return in.tracks > 0 ? in.tracks : 1; }
  bool start(int t) override { fim = false; if (at == t && novo) { novo = false; return true; } MInfo i; if (!m->open(b, p, t, RATE, i, err)) return false; i.tracks = in.tracks; in = i; at = t; return true; }
  void render(int16_t* st, int n) override { novo = false; size_t k = fim ? 0 : m->render(st, (size_t)n); if (k < (size_t)n) { memset(st + k * 2, 0, ((size_t)n - k) * 4); fim = true; } }
  Info info(int) override { Info i; if (in.dur > 0) i.dur = in.dur * 1000; return i; }
  bool ended() override { return fim; } std::string title() override { return in.title; } std::string author() override { return in.author; } std::string system() override { return in.type; } std::string group() override { return in.type; }
  bool novo = true; };
int rgy_tipo(const std::string&) { return 5; }
bool rgy_pacote(const uint8_t*& d, int& n, bool& fim) { fim = true; if (n < 13 || memcmp(d, "RGPK", 4)) return false; auto u = [](const uint8_t* p) { return (uint32_t)p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24; }; uint32_t a = u(d + 5), b = u(d + 9); if (a > (uint32_t)n || b > (uint32_t)n || 13ull + a + b > (uint32_t)n) return false; d += 13 + a; n = (int)b; return true; }
#include "../rgx/rgx_eng.h"
PaulaRip PR; std::vector<uint8_t> RGY_MOD; std::vector<double> RGY_NOTAS; int rgy_notas(Eng*, double) { return 0; }
Eng* rgy_abrir(const std::string& nome, const std::string& e, const uint8_t* d, int n, std::string& err) {
  std::string p = prepara(nome, d, n); if (e == "sho") { struct stat z; if (stat("/m/share/shroom-notes.bin", &z)) { auto v = sons_shroom(); grava("/m/share/shroom-notes.bin", v.data(), v.size()); } }
  for (auto& f : quais(e, d, n)) { auto* x = new MaisEng(); if (x->abrir(f, d, n, p, err)) return x; delete x; } return nullptr; }
