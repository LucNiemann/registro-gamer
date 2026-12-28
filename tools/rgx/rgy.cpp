// Registro Gamer — motores dos formatos raros, com a mesma interface do rgx (rgx_eng.h)
//   nuade (Daniel Collin, com tocadores portados do NostalgicPlayer de Thomas Neumann; MIT): os formatos do Amiga que o
//   UADE toca — cada tocador em C, sem emular o 68000
//   libxmp (Claudio Matsuoka, Hipolito Carraro Jr., Alice Rowan; MIT): os módulos que o libopenmpt do site não abre
//   (RGY_COM_XMP; no programa o libxmp já tem a ligação própria, rgm_xmp.c)
// No site isto é o rg-raros.wasm (com a rgy_api.cpp); no programa, entra na mesma biblioteca do rgx.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgx_eng.h"
#include <algorithm>
#include <cmath>
#include <set>
extern "C" {
#include "nuade/nuade.h"
#include "nuade_test.h"
extern void (*rg_ml_voz)(int, bool, const float*, unsigned, const float*, unsigned, int, float);   // musicline_render.c
extern float rg_nuade_ganho[32];   // nuade_mixer.c (alteracoes/nuade-volumes.patch)
}

// ───────────────────────── arquivos que acompanham a música ─────────────────────────
// Vários formatos do Amiga vêm em dois ou mais arquivos (mdat.x + smpl.x, música + pasta Instruments...). Quem sabe os
// nomes é o tocador: na primeira tentativa os que faltam viram o erro "FALTA:nome\nnome..."; o player busca na mesma
// pasta e manda tudo num bloco só ("RGPK", fim=1 quando não há mais o que buscar).
static std::set<std::string> FALTA; static std::string FALTA_TXT; static bool PACOTE_FIM = false;
static void falta(const std::string& url) {
  std::string u = url; while (u.compare(0, 2, "./") == 0) u = u.substr(2);
  if (u.empty() || u.size() > 200 || FALTA.size() > 90) return;
  if (FALTA.insert(low(u)).second) FALTA_TXT += (FALTA_TXT.empty() ? "" : "\n") + u;
}
bool rgy_pacote(const uint8_t*& d, int& n, bool& fim) {
  PACOTE_FIM = false; fim = false;
  if (n < 9 || memcmp(d, "RGPK", 4)) return false;
  fim = PACOTE_FIM = d[4] != 0; int p = 5; bool pri = true; const uint8_t* m = nullptr; int mn = 0;
  auto u32 = [&](int o) { return (int)(d[o] | d[o + 1] << 8 | d[o + 2] << 16 | (uint32_t)d[o + 3] << 24); };
  while (p + 8 <= n) {
    int a = u32(p), b = u32(p + 4); p += 8;
    if (a < 0 || b < 0 || a > n - p || b > n - p - a) break;
    std::string nome((const char*)d + p, a); p += a;
    if (pri) { m = d + p; mn = b; pri = false; } else ARQ[low(base(nome))] = std::vector<uint8_t>(d + p, d + p + b);
    p += b;
  }
  if (!m) return false;
  d = m; n = mn; return true;
}
static std::string ESTA;   // nome da própria música (alguns tocadores conferem se ela existe)
static std::vector<uint8_t> ESTA_D;
static const std::vector<uint8_t>* acha(const char* url) {
  if (*url == 1) return &ESTA_D; std::string b = low(base(url)); if (b == low(ESTA)) return &ESTA_D;
  auto it = ARQ.find(b); return it == ARQ.end() ? nullptr : &it->second;
}
const std::vector<uint8_t>* rgy_acha(const char* nome) { return acha(nome); }
void rgy_falta(const std::string& nome) { falta(nome); }
Eng* rgy_tfmx(const std::string& nome, const uint8_t* d, int n);   // rgy_tfmx.cpp
static bool io_existe(NuadeIoPrivate*, const char* u) { if (acha(u)) return true; falta(u); return false; }
static NuadeIoReadResult io_le(NuadeIoPrivate*, const char* u) {
  NuadeIoReadResult r = {}; auto* v = acha(u); if (!v) { falta(u); return r; }
  r.data = (uint8_t*)malloc(v->size() + 1); if (r.data) { memcpy(r.data, v->data(), v->size()); r.size = v->size(); } return r;
}
static void io_solta(NuadeIoPrivate*, void* p) { free(p); }
static bool io_lista(NuadeIoPrivate*, const char*, NuadeIoDirVisitor vis, void* ctx) {
  if (ARQ.empty()) return false; for (auto& a : ARQ) vis(a.first.c_str(), false, ctx); return true;
}
static const NuadeIo IO = { NUADE_IO_API_VERSION, nullptr, io_existe, io_le, io_solta, io_lista };

// ───────────────────────── importação: as notas da Paula ─────────────────────────
PaulaRip PR;
namespace { struct Voz { int ev = -1; const int8_t* d = nullptr; std::vector<int8_t> am; int laco = -1, fim = 0; bool resolvida = false, liga = false; std::vector<int8_t> fl; const int8_t* fd = nullptr; const int8_t* dl = nullptr; double hz = 0, vol = -1; }; Voz VZ[32]; std::map<std::string, int> JA; std::vector<std::pair<std::vector<int8_t>, std::pair<int, int>>> TD; }
void PaulaRip::comeca() { log.clear(); bloco.clear(); tab.clear(); JA.clear(); TD.clear(); for (auto& v : VZ) v = Voz(); t = 0; ativo = true; chipPcm = 0; }
static void fecha(Voz& v) {   // a amostra da nota só se conhece quando a fila diz onde é o laço
  if (v.ev < 0) return; std::string k((const char*)v.am.data(), v.am.size()); k += "|" + std::to_string(v.laco) + "|" + std::to_string(v.fim);
  auto it = JA.find(k); int id;
  if (it != JA.end()) id = it->second;
  else if (TD.size() >= 250) {   // o Tracker guarda até 256 amostras: passou disso, vale a mais parecida das que já existem
    double melhor = 1e30; id = 0; size_t n = v.am.size();
    for (size_t i = 0; i < TD.size(); i++) { auto& q = TD[i]; double e = 0; size_t m = std::min(n, q.first.size()); if (!m) continue; for (size_t j = 0; j < m; j++) { int x = v.am[j] - q.first[j]; e += x * x; }
      e = e / m + 4000.0 * std::fabs(std::log((double)n / q.first.size())) + ((v.laco < 0) != (q.second.first < 0) ? 1e5 : 0); if (e < melhor) { melhor = e; id = (int)i; } }
    JA[k] = id;
  }
  else { id = (int)TD.size(); JA[k] = id; TD.push_back({ v.am, { v.laco, v.fim } }); PR.tab.insert(PR.tab.end(), { (double)PR.bloco.size(), (double)v.am.size(), (double)v.laco, (double)v.fim }); PR.bloco.insert(PR.bloco.end(), v.am.begin(), v.am.end()); }
  PR.log[v.ev * 4 + 3] = id; v.ev = -1;
}
void PaulaRip::termina() { for (auto& v : VZ) fecha(v); ativo = false; }
static void grava(int c, int v, double x) { PR.log.insert(PR.log.end(), { PR.t, (double)c, (double)v, x }); }
void PaulaRip::reg(int cod, int a, int d) { if (log.size() < 24000000) log.insert(log.end(), { t, (double)cod, (double)a, (double)d }); }
void PaulaRip::pan(int v, int p) { grava(99, v, p); }
static bool mudo(const int8_t* d, unsigned n) { for (unsigned i = 0; i < n; i++) if (d[i]) return false; return true; }
void PaulaRip::toca(int v, const int8_t* d, unsigned n, bool repete) {
  if (v < 0 || v > 31 || !d || !n) return; Voz& z = VZ[v]; fecha(z); if (log.size() > 8000000) return;
  z.ev = (int)(log.size() / 4); grava(97, v, 0); z.d = d; z.am.assign(d, d + n); z.laco = repete ? 0 : -1; z.fim = repete ? (int)n : 0; z.resolvida = false; z.liga = true; z.fl.clear(); z.fd = nullptr; z.dl = repete ? d : nullptr;
}
void PaulaRip::fila(int v, const int8_t* d, unsigned n) {
  if (v < 0 || v > 31 || !d || !n) return; Voz& z = VZ[v]; if (!z.liga) { toca(v, d, n, true); return; }
  if (z.ev >= 0 && !z.resolvida) {
    int64_t o = (int64_t)(intptr_t)d - (int64_t)(intptr_t)z.d;   // (no Windows long tem 32 bits)
    if (n <= 4 || mudo(d, n)) { z.laco = -1; z.fim = 0; z.resolvida = true; z.fl.clear(); z.fd = d; return; }     // laço vazio: a nota acaba sozinha
    if (o >= 0 && o < (int64_t)z.am.size() + 2) {
      size_t f = (size_t)o + n; if (f > z.am.size()) { size_t a = z.am.size(); z.am.resize(f); memcpy(z.am.data() + a, z.d + a, f - a); }
      z.laco = (int)o; z.fim = (int)f; z.am.resize(f); z.resolvida = true; z.fl.clear(); z.fd = d; z.dl = d; return;
    }
    z.resolvida = true;
  }
  if (d == z.fd && n == z.fl.size() && !memcmp(d, z.fl.data(), n)) return;
  if (d == z.fd && z.fl.empty()) return;
  z.fl.assign(d, d + n); z.fd = d;
}
void PaulaRip::troca(int v) {
  if (v < 0 || v > 31) return; Voz& z = VZ[v]; if (z.fl.empty()) return;
  if (z.fl.size() <= 4 || mudo(z.fl.data(), z.fl.size())) { if (z.ev >= 0 && z.laco == 0 && z.fim == (int)z.am.size()) { z.laco = -1; z.fim = 0; } z.fl.clear(); return; }
  if (z.am == z.fl && z.laco == 0) { z.fl.clear(); return; }
  // o laço que só anda um pouco dentro da mesma amostra grande (varreduras do TFMX) não é nota nova
  { int64_t a = (int64_t)(intptr_t)z.fd - (int64_t)(intptr_t)z.dl, n = (int64_t)z.fl.size(); if (z.dl && n > 512 && (a < 0 ? -a : a) * 2 < n) { z.fl.clear(); return; } }
  if (JA.size() > 240 && z.fl.size() <= 512) { z.fl.clear(); return; }   // o Tracker guarda até 256 amostras
  if (z.ev >= 0 && z.laco == 0 && z.fim == (int)z.am.size()) { z.laco = -1; z.fim = 0; }   // a anterior tocou uma vez só
  std::vector<int8_t> x = z.fl; const int8_t* fd = z.fd; toca(v, x.data(), (unsigned)x.size(), true); z.resolvida = true; z.d = fd; z.fd = fd; z.dl = fd; z.fl.clear();
}
void PaulaRip::olha() {
  for (int v = 0; v < 32; v++) {
    Voz& z = VZ[v]; int n = z.fim - z.laco; if (!z.liga || !z.dl || z.laco < 0 || n < 4 || n > 512 || !z.fl.empty()) continue;
    if (!memcmp(z.am.data() + z.laco, z.dl, (size_t)n) || JA.size() > 240 || mudo(z.dl, (unsigned)n)) continue;
    const int8_t* d = z.dl; toca(v, d, (unsigned)n, true); z.resolvida = true; z.fd = d; z.dl = d;
  }
}
void PaulaRip::cala(int v) { if (v < 0 || v > 31 || !VZ[v].liga) return; grava(98, v, 0); VZ[v].liga = false; }
void PaulaRip::taxa(int v, double hz) { if (v < 0 || v > 31 || hz <= 0 || fabs(hz - VZ[v].hz) < hz * 1e-5) return; VZ[v].hz = hz; grava(95, v, floor(hz * 256 + .5)); }
void PaulaRip::volume(int v, double x) { if (v < 0 || v > 31) return; x = x < 0 ? 0 : x > 1 ? 1 : x; if (x == VZ[v].vol) return; VZ[v].vol = x; grava(96, v, floor(x * 65535 + .5)); }

// MusicLine e PreTracker: as ondas são float; aqui viram 8 bits num lugar fixo, e o resto é como na Paula
void rgy_voz_float(int v, bool nova, const float* a, unsigned na, const float* r, unsigned nr, double hz, float vol) {
  static std::vector<int8_t> A[8], B[8]; static const float *fa[8], *fr[8]; static bool noB[8]; const unsigned M = 300000;
  if (v < 0 || v > 7) return; if (A[v].empty()) { A[v].assign(M, 0); B[v].assign(M, 0); }
  auto conv = [&](int8_t* o, const float* f, unsigned n) { for (unsigned i = 0; i < n; i++) { float x = f[i] * 128.f; o[i] = (int8_t)(x > 127 ? 127 : x < -128 ? -128 : lrintf(x)); } };
  if (hz > 0) PR.taxa(v, hz);
  PR.volume(v, vol);
  if (na > M) na = M; if (nr > M / 2) nr = M / 2;
  if (nova && a && na) {
    fa[v] = a; int64_t o = r ? r - a : -1; bool dentro = r && o >= 0 && o <= (int64_t)na && o + nr <= M; unsigned t = dentro ? std::max(na, (unsigned)o + nr) : na;
    conv(A[v].data(), a, t); PR.toca(v, A[v].data(), na, false); fr[v] = r; noB[v] = !dentro;
    if (dentro) PR.fila(v, A[v].data() + o, nr); else if (r) { conv(B[v].data(), r, nr); PR.fila(v, B[v].data(), nr); PR.troca(v); }
  } else if (r && nr) {
    if (r == fr[v]) conv(noB[v] ? B[v].data() : A[v].data() + (r - fa[v]), r, nr);
    else { fr[v] = r; noB[v] = true; conv(B[v].data(), r, nr); PR.fila(v, B[v].data(), nr); PR.troca(v); }
  }
}

// ───────────────────────── nuade (formatos do Amiga) ─────────────────────────
// O misturador do nuade pega a amostra mais próxima, sem filtro: tocar 4x mais rápido e fazer a média tira os chiados
// que não existem no Amiga (o som sai como a média do que a Paula teria mandado naquele instante).
static const int SOBRE = 4;
class NuadeEng : public Eng, public RipEng {
public:
  NuadeSong* s = nullptr; const NuadeSongInfo* inf = nullptr; bool fim = false; std::vector<float> b; int sub0 = 0;
  std::map<int, Info> dur; uint32_t mudo = 0; float gan[32];
  NuadeEng() { for (auto& g : gan) g = 1; }
  ~NuadeEng() { if (s) nuade_close(s); }
  bool abrir(const uint8_t* d, int n, const std::string& nome) {
    ESTA = nome; ESTA_D.assign(d, d + n);
    NuadeOpenParams p = {}; p.path = ESTA.c_str(); p.data = d; p.size = (size_t)n; p.io = &IO;
    auto r = nuade_open_ex(&p); if (!r.song) return false;
    s = r.song; inf = nuade_info(s); sub0 = (int)std::min(inf->default_subsong, inf->subsong_count ? inf->subsong_count - 1 : 0);
    nuade_set_stereo_separation(s, 0.7f);   // o mesmo estéreo dos módulos (Amiga: canais 1 e 4 à esquerda, 2 e 3 à direita)
    return true;
  }
  int tracks() override { return std::max(1, (int)inf->subsong_count); }
  uint32_t faixa(int t) { int k = tracks(); return (uint32_t)(((t < 0 || t >= k ? 0 : t) + sub0) % k); }   // a principal primeiro
  void aplica() { for (int i = 0; i < 32; i++) rg_nuade_ganho[i] = mudo >> i & 1 ? 0 : gan[i]; }
  bool start(int t) override { fim = false; aplica(); return nuade_start(s, faixa(t), (uint32_t)(RATE * SOBRE)); }
  void render(int16_t* st, int n) override {
    b.resize((size_t)n * SOBRE * 2); std::fill(b.begin(), b.end(), 0.f); aplica();
    int f = 0;
    while (f < n * SOBRE && !fim) {
      auto r = nuade_render(s, b.data() + f * 2, nullptr, (uint32_t)(n * SOBRE - f)); f += (int)r.frames;
      if (r.flags & NuadeRenderFlags_Ended || !r.frames) fim = true;
    }
    for (int i = 0; i < n * 2; i++) {
      float x = 0; for (int k = 0; k < SOBRE; k++) x += b[(size_t)((i >> 1) * SOBRE + k) * 2 + (i & 1)];
      x *= 32767.f / SOBRE; st[i] = (int16_t)(x > 32767 ? 32767 : x < -32768 ? -32768 : x);
    }
  }
  // duração: até o primeiro laço e até o segundo (a diferença é o tamanho do laço)
  Info info(int t) override {
    auto it = dur.find(t); if (it != dur.end()) return it->second;
    Info i; const uint32_t R = 8000; float x[512 * 2]; uint64_t q = 0, p1 = 0; const uint64_t lim = (uint64_t)R * 60 * 30;
    if (nuade_start(s, faixa(t), R)) {
      while (q < lim) {
        // fatias curtas perto do laço dão a posição dele com folga de alguns ms
        memset(x, 0, sizeof x); auto r = nuade_render(s, x, nullptr, p1 ? 64 : 64); q += r.frames;
        if (r.flags & NuadeRenderFlags_Looped) {
          if (!p1) { p1 = q; if (r.flags & NuadeRenderFlags_Ended) break; }
          else { double l = (double)(q - p1) * 1000 / R, a = (double)p1 * 1000 / R; i.hasLoop = true; i.loop = std::min(l, a); i.intro = a - i.loop; i.dur = a; break; }
        }
        if (r.flags & NuadeRenderFlags_Ended || !r.frames) break;
      }
      if (i.dur < 0 && q < lim && q > R / 10) i.dur = (double)q * 1000 / R;
      else if (i.dur < 0 && p1) { i.dur = (double)p1 * 1000 / R; i.hasLoop = true; i.loop = i.dur; }
    }
    dur[t] = i; return i;
  }
  static void ouve(const NuadeVoiceEvent* e, void*) {
    PR.t = (double)e->frame / RIPR; int v = (int)e->voice; const NuadeSample* a = e->sample; static std::vector<int8_t> tmp;
    auto oito = [&](unsigned ini) { const int8_t* d = (const int8_t*)a->data + ini; if (a->format == NuadeSampleFormat_S16) { tmp.resize(a->length); for (uint32_t i = 0; i < a->length; i++) tmp[i] = (int8_t)(((const int16_t*)a->data)[i] >> 8); d = tmp.data() + ini; } return d; };
    switch (e->kind) {
      case NuadeVoiceEvent_Play: { unsigned ini = (unsigned)e->value; if (ini >= a->length) break; PR.toca(v, oito(ini), a->length - ini, a->loop_length > 0 && !a->loop_start);
        if (a->loop_length && a->loop_start > ini) PR.fila(v, oito(ini) + (a->loop_start - ini), a->loop_length); break; }
      case NuadeVoiceEvent_Queue: PR.fila(v, oito(a->loop_length ? a->loop_start : 0), a->loop_length ? a->loop_length : a->length); break;
      case NuadeVoiceEvent_Switch: PR.troca(v); break;
      case NuadeVoiceEvent_Stop: PR.cala(v); break;
      case NuadeVoiceEvent_Pitch: PR.taxa(v, e->value); break;
      case NuadeVoiceEvent_Volume: PR.volume(v, e->value); break;
      default: break;
    }
  }
  static const int RIPR = 44100;
  static void mlVoz(int v, bool nova, const float* a, unsigned na, const float* r, unsigned nr, int per, float vol) { rgy_voz_float(v, nova, a, na, r, nr, per > 0 ? 3546895.0 / per : 0, vol / 64.0f); }
  bool rip(int t, double seg) override {
    const std::string id = nuade_player(s)->id; bool ml = id == "musicline"; nuade_set_hq_mode(s, id == "artofnoise");   // Art Of Noise de 8 vozes: cada voz por si, sem a mistura do tocador
    PR.comeca(); if (ml) rg_ml_voz = mlVoz; nuade_set_voice_observer(s, ouve, nullptr); bool ok = nuade_start(s, faixa(t), RIPR); float x[256 * 2]; long q = (long)(seg * RIPR);
    while (ok && q > 0) { memset(x, 0, sizeof x); auto r = nuade_render(s, x, nullptr, ml ? 64 : 256); if (r.flags & NuadeRenderFlags_Ended || !r.frames) break; q -= r.frames; PR.t = seg - (double)q / RIPR; PR.olha(); }
    nuade_set_voice_observer(s, nullptr, nullptr); rg_ml_voz = nullptr; nuade_set_hq_mode(s, false); PR.termina(); start(t); return ok;
  }
  int voices() override { return std::min(32, (int)inf->voice_count); }
  std::string group() override { return "Paula"; }
  void mute(uint32_t m) override { mudo = m; aplica(); }
  void ganho(int i, float g) override { if (i >= 0 && i < 32) { gan[i] = g; aplica(); } }
  std::string meta(const char* k) { const char* v = nuade_meta(s, k); if (!v) return ""; std::string o;   // Latin-1 do Amiga → UTF-8
    bool utf = true; for (const char* c = v; *c; c++) if ((unsigned char)*c >= 0x80) { unsigned char a = *c, z = c[1]; if (a >= 0xC2 && a < 0xE0 && (z & 0xC0) == 0x80) c++; else { utf = false; break; } }
    for (; *v; v++) { unsigned char c = (unsigned char)*v; if (c < 0x20) { if (!o.empty() && o.back() != ' ') o += ' '; } else if (c < 0x80 || utf) o += (char)c; else { o += (char)(0xC0 | c >> 6); o += (char)(0x80 | (c & 63)); } }
    while (!o.empty() && o.back() == ' ') o.pop_back(); return o; }
  std::string title() override { return meta(NUADE_META_TITLE); }
  std::string author() override { return meta(NUADE_META_ARTIST); }
  std::string system() override { auto* p = nuade_player(s); return std::string("Amiga (") + (p ? p->name : "") + ")"; }
  bool ended() override { return fim; }
};

// ───────────────────────── libxmp (site) ─────────────────────────
#ifdef RGY_COM_XMP
#include "xmp.h"
class XmpEng : public Eng {
public:
  xmp_context c; bool ok = false, toca = false, fim = false; struct xmp_module_info mi = {};
  XmpEng() { c = xmp_create_context(); }
  ~XmpEng() { if (toca) xmp_end_player(c); if (ok) xmp_release_module(c); xmp_free_context(c); }
  bool abrir(const uint8_t* d, int n) {
    if (xmp_load_module_from_memory(c, d, n)) return false;
    ok = true; xmp_get_module_info(c, &mi); return mi.mod && mi.mod->chn > 0;
  }
  int tracks() override { return std::max(1, mi.num_sequences); }
  int seq(int t) { return t >= 0 && t < mi.num_sequences ? t : 0; }
  bool start(int t) override {
    if (toca) xmp_end_player(c); toca = false; fim = false;
    if (xmp_start_player(c, RATE, 0)) return false; toca = true;
    xmp_set_player(c, XMP_PLAYER_INTERP, XMP_INTERP_SPLINE);
    if (mi.num_sequences > 1 && seq(t)) xmp_set_position(c, mi.seq_data[seq(t)].entry_point);
    aplica(); return true;
  }
  void render(int16_t* st, int n) override { if (fim || xmp_play_buffer(c, st, n * 4, 0) < 0) { fim = true; memset(st, 0, (size_t)n * 4); } }
  Info info(int t) override { Info i; if (mi.num_sequences > 0) { i.dur = mi.seq_data[seq(t)].duration; i.hasLoop = true; i.loop = i.dur; } return i; }
  uint32_t mudo = 0; float gan[32]; bool ini = false;
  void aplica() { if (!ini) { for (auto& g : gan) g = 1; ini = true; }
    for (int i = 0; i < voices(); i++) { xmp_channel_mute(c, i, mudo >> i & 1); xmp_channel_vol(c, i, (int)(gan[i] * 100 + .5f)); } }
  int voices() override { return std::min(32, mi.mod ? mi.mod->chn : 0); }
  std::string group() override { return "PCM"; }
  void mute(uint32_t m) override { mudo = m; if (toca) aplica(); }
  void ganho(int i, float g) override { if (!ini) aplica(); if (i >= 0 && i < 32) { gan[i] = g; if (toca) aplica(); } }
  std::string title() override { std::string o; for (const char* v = mi.mod->name; *v; v++) if ((unsigned char)*v >= 0x20 && (unsigned char)*v < 0x80) o += *v; return o; }
  std::string sis; std::string system() override { return sis.empty() ? mi.mod->type : sis; }
  bool ended() override { return fim; }
};
#endif

// ───────────────────────── extensões ─────────────────────────
static const char* EXT_NUADE = " aam adsc adsc.as amc aon aon4 aon8 aps ash ast avp bd bds bfc bp bp2 bp3 bsi bss bye cin core dl dl_deli dln dlm1 dlm2 dm dm1 dm2 dmu dmu2 "
  "dns dp dsc dsr dss dum dw dwold dz dzp ea ems emsv6 emod ex fc3 fc4 fred fw glue gm gray hd hip hip7 hipc hot is is10 is20 jam jb jc jcb jcbo jd jmf jo jpn jpnd jt kh kim lme "
  "ma max mc mco mcr mcmd mcmd_org md mg mii mk2 mkii mkiio ml mm4 mm8 mmdc mok mon mon_old mso mth mug mug2 mw okta one osp pap powt ps psa pt pvp qc qpa rh rho riff rjp rk rkb s7g s-c sa sas "
  "sb sc scn scr scumm sct sd2 sdata sdr sg sid1 sid2 sj sjs sm sm1 sm2 sm3 smn smpro smus snk snx soc sog sonic spl ss st sun syn synmod tf thm tiny tme tmk tpu trc tro tron tronic tw two "
  "vss wb zm dat sndmon qts "; 
static const char* EXT_XMP = " xmf emod abk fnk liq mgt coco arch musx rtm "
  // MOD compactados (ProPacker, NoisePacker, The Player...): o libxmp desmonta
  "p40 p41 p50 p61 pm10 pm18 ac1d di eu fcm fuzz fuz gv hrt kris krs ksm mp np np1 np2 np3 nru ntp p10 p18a p20 p40a p40b p41a p4x p50a p5x p60 p60a p61a p6x pha pm10c pm18a pm20 pm40 pmz polk pp10 pp20 pp21 pp30 ppk pr1 pr2 pru1 pru2 prun prun1 prun2 pwr pyg pygmy skyt snt star stpk stim tdd "
  "titanics tp1 tp2 tp3 unic2 wn xann zen crb icb ";
static const char* EXT_TFMX = " mdat tfx tfmx tfmxpro tfhd hip hipc hip7 s7g sog soc mcmd ";
static bool tem(const char* l, const std::string& e) { return !e.empty() && strstr(l, (" " + e + " ").c_str()); }
extern const char* RGN_EXT; Eng* rgn_abrir(const std::string& nome, const std::string& ext, const uint8_t* d, int n);   // rgn.cpp
int rgy_tipo(const std::string& e) { return tem(RGN_EXT, e) ? 4 : tem(EXT_NUADE, e) ? 1 : tem(EXT_XMP, e) ? 2 : tem(EXT_TFMX, e) ? 3 : 0; }

std::vector<double> RGY_NOTAS; int rgy_notas(Eng*, double) { return 0; }   // (só o ProTrekkr usa: rgy_ptk.cpp)
std::vector<uint8_t> RGY_MOD;   // o módulo comum em que a música virou (a importação lê dele)
// Magnetic Fields Packer (mfp.x + smp.x): vira um MOD comum
static bool mfpMod(const std::string& nome, const uint8_t* d, int n, std::vector<uint8_t>& o) {
  if (n < 400 || d[249] != 0x7F || d[248] != (d[378] << 8 | d[379]) || !d[248] || d[248] > 127) return false; auto w = [&](int a) { return d[a] << 8 | d[a + 1]; };
  for (int i = 0; i < 31; i++) if (d[i * 8 + 2] & 0xF0 || d[i * 8 + 3] > 64 || w(i * 8) > 0x7FFF || w(i * 8 + 4) > w(i * 8)) return false;
  int len = d[248], tab = 382, pats = tab + w(378) * 8; if (pats >= n) return false;
  std::string b = nome, s; size_t p = b.find('.'); if (low(b.substr(0, 4)) == "mfp.") s = "smp" + b.substr(3); else s = b.substr(0, b.find_last_of('.')) + ".smp"; (void)p;
  const std::vector<uint8_t>* a = acha(s.c_str()); size_t h = s.find_last_of('-'); std::string s2 = h == std::string::npos ? "" : s.substr(0, h) + ".set"; if (!a && !s2.empty()) a = acha(s2.c_str()); if (!a) { falta(s); if (!s2.empty()) falta(s2); }
  o.assign(20, 0); for (int i = 0; i < 31; i++) { o.insert(o.end(), 22, 0); o.insert(o.end(), d + i * 8, d + i * 8 + 8); }
  o.push_back((uint8_t)len); o.push_back(0x7F); for (int i = 0; i < 128; i++) o.push_back((uint8_t)(i < len ? i : 0)); for (char c : { 'M', len > 64 ? '!' : '.', 'K', len > 64 ? '!' : '.' }) o.push_back((uint8_t)c);
  size_t base = o.size(); o.resize(base + (size_t)len * 1024, 0);
  for (int i = 0; i < len; i++) for (int c = 0; c < 4; c++) {
    int t = pats + w(tab + i * 8 + c * 2); auto g = [&](int x) { return t + x < n ? (int)d[t + x] : 0; };
    for (int r = 0; r < 64; r++) { int k = g(g(g(g(r >> 4) + (r >> 2 & 3)) + (r & 3)) * 2); int e = g(g(g(r >> 4) + (r >> 2 & 3)) + (r & 3)) * 2; (void)k; for (int y = 0; y < 4; y++) o[base + (size_t)i * 1024 + r * 16 + c * 4 + y] = (uint8_t)g(e + y); }
  }
  if (a) { size_t q = 0; for (int i = 0; i < 31; i++) { size_t l = (size_t)w(i * 8) * 2; for (size_t k = 0; k < l; k++) o.push_back(q + k < a->size() ? (*a)[q + k] : 0); q += l; } }
  return true;
}

Eng* rgy_abrir(const std::string& nome, const std::string& ext0, const uint8_t* d, int n, std::string& erro) {
  std::string ext = ext0; if (!rgy_tipo(ext) && nome.find('.') != std::string::npos) ext = low(nome.substr(0, nome.find('.')));   // no Amiga o tipo vem na frente: mdat.musica
  RGY_MOD.clear(); FALTA.clear(); FALTA_TXT.clear(); ESTA = nome.empty() ? "musica" : nome; ESTA_D.assign(d, d + n);
  static std::vector<uint8_t> mfp; if ((ext == "mfp" || low(nome.substr(0, 4)) == "mfp.") && mfpMod(ESTA, d, n, mfp)) {
    if (!FALTA_TXT.empty() && !PACOTE_FIM) { erro = "FALTA:" + FALTA_TXT; return nullptr; }
    auto* p = new XmpEng(); if (p->abrir(mfp.data(), (int)mfp.size())) { p->sis = "Amiga (Magnetic Fields Packer)"; RGY_MOD = mfp; return p; } delete p; return nullptr;
  }
  if (Eng* r = rgn_abrir(ESTA, ext, d, n)) { if (!FALTA_TXT.empty() && !PACOTE_FIM) { delete r; erro = "FALTA:" + FALTA_TXT; return nullptr; } return r; }
  if (tem(EXT_TFMX, ext) || (n > 4 && !memcmp(d, "TFMX", 4)) || (n > 4 && !memcmp(d, "TFHD", 4))) {
    Eng* t = rgy_tfmx(ESTA, d, n);
    if (!FALTA_TXT.empty() && !PACOTE_FIM) { delete t; erro = "FALTA:" + FALTA_TXT; return nullptr; }
    if (t) return t;
  }
#ifdef RGY_COM_XMP
  if (rgy_tipo(ext) == 2) { auto* x = new XmpEng(); if (x->abrir(d, n)) return x; delete x; }
#endif
  auto* p = new NuadeEng(); bool ok = p->abrir(d, n, nome.empty() ? "musica" : nome);
  if (!FALTA_TXT.empty() && !PACOTE_FIM) { delete p; erro = "FALTA:" + FALTA_TXT; return nullptr; }
  if (ok) return p; delete p;
#ifdef RGY_COM_XMP
  if (rgy_tipo(ext) != 2) { auto* x = new XmpEng(); if (x->abrir(d, n)) return x; delete x; }
#endif
  return nullptr;
}
