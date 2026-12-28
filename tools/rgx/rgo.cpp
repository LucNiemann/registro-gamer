// Registro Gamer — mais formatos raros no player (rg-raros.wasm): SBStudio (.pac), SoundSmith, MegaTracker e NoiseTracker GS do Apple
// IIgs, MONOTONE (.mon, alto-falante do PC), Renoise (.xrns), AY Amadeus e Fuxoft AY Language (.amad, .fxm); e os que viram XM para
// tocar e importar: Skale Tracker (.skm) e PlayerPRO do Mac (.mad, .madk). Os motores de terceiros estão em rgo/.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgx_eng.h"
#include "rgo/rg_beep.h"
#include "atari/ym2149c.h"
#include <algorithm>
#include <cmath>
#include <set>
extern "C" {
struct pac_module* rg_pac_abre(const void*, size_t, long); void rg_pac_inicio(struct pac_module*); int rg_pac_canais(struct pac_module*); void rg_pac_som(const void*, const void**, long*, int*, long*, long*);
long pac_read(struct pac_module*, void*, long); long pac_length(const struct pac_module*); const char* pac_title(const struct pac_module*); void pac_exit(void);
extern float rg_pac_ganho[32]; extern void (*rg_pac_voz)(int, const void*, int, long, double, double, int);
struct rg_mtp_voz { const signed char* d; unsigned long n, li, lf; int laco, toca, vol, pan, nova; double pos, hz; }; extern rg_mtp_voz rg_mtp_v[32]; extern double rg_mtp_hz;
int rg_mtp_abre(char*); void rg_mtp_fecha(void); void rg_mtp_inicio(void); int rg_mtp_tique(void); int rg_mtp_canais(void);
struct XRNS_; struct rg_xrns_info { double dur; int faixas; const char *titulo, *autor; }; extern float rg_xrns_ganho[64];
XRNS_* xrns_create_playback_state_from_bytes(void*, unsigned); void xrns_free_playback_state(XRNS_*); void xrns_set_song_loop(XRNS_*, int); int xrns_set_output_sample_rate(XRNS_*, float);
void rg_xrns_dados(XRNS_*, rg_xrns_info*); const char* rg_xrns_faixa(XRNS_*, int); int rg_xrns_grupo(XRNS_*, int); int rg_xrns_parou(XRNS_*); int rg_xrns_som(XRNS_*, float*, int); int rg_xrns_notas(XRNS_*, double*, int);
}
const std::vector<uint8_t>* rgy_acha(const char* nome); void rgy_falta(const std::string& nome);
static int16_t corta(double x) { return (int16_t)(x > 32767 ? 32767 : x < -32768 ? -32768 : x); }
static std::string limpo(const char* s, size_t n) { std::string o; for (size_t i = 0; i < n && s[i]; i++) if ((unsigned char)s[i] >= 32) o += s[i]; while (!o.empty() && o.back() == ' ') o.pop_back(); bool asc = true; for (char c : o) asc &= (unsigned char)c < 127; if (asc) return o; std::string u; for (unsigned char c : o) if (c < 128) u += (char)c; else { u += (char)(0xC0 | c >> 6); u += (char)(0x80 | (c & 63)); } return u; }

// ═══ SBStudio ═══
class PacEng : public Eng, public RipEng {
  std::vector<uint8_t> d; struct pac_module* m = nullptr; long pos = 0; static std::map<const void*, std::vector<int8_t>> s8; static bool tocando[32];
  static void voz(int c, const void* s, int nova, long de, double hz, double vol, int pan) {
    if (!PR.ativo || c > 23) return; if (!s) { if (tocando[c]) PR.cala(c); tocando[c] = false; return; }
    const void* a; long n, li, lf; int bits; rg_pac_som(s, &a, &n, &bits, &li, &lf); auto& v = s8[s]; if (v.empty()) { v.resize((size_t)n + 1); for (long i = 0; i < n; i++) v[(size_t)i] = bits == 16 ? (int8_t)(((const short*)a)[i] >> 8) : ((const int8_t*)a)[i]; }
    PR.taxa(c, hz); PR.volume(c, vol); PR.pan(c, pan / 2); bool lc = lf - li > 1; long fim = lc ? lf : n; if (nova && de < fim) { PR.toca(c, v.data() + de, (unsigned)(fim - de), false); if (lc) PR.fila(c, v.data() + li, (unsigned)(lf - li)); tocando[c] = true; }
  }
public:
  PacEng() { for (auto& g : rg_pac_ganho) g = 1; }
  ~PacEng() { rg_pac_voz = nullptr; for (auto& g : rg_pac_ganho) g = 1; pac_exit(); }
  bool abrir(const uint8_t* x, int n) { if (n < 64 || memcmp(x, "PACG", 4)) return false; d.assign(x, x + n); s8.clear(); m = rg_pac_abre(d.data(), d.size(), RATE); return m != nullptr; }
  bool start(int) override { rg_pac_inicio(m); pos = 0; return true; }
  void render(int16_t* st, int n) override { long k = pac_read(m, st, (long)n * 4) / 4; if (k < n) { rg_pac_inicio(m); memset(st + k * 2, 0, (size_t)(n - k) * 4); } }
  Info info(int) override { Info i; i.dur = pac_length(m) * 1000.0 / RATE; i.hasLoop = true; i.loop = i.dur; return i; }
  bool rip(int, double seg) override { PR.comeca(); PR.chipPcm = 2; for (auto& t : tocando) t = false; start(0); rg_pac_voz = voz; int16_t b[256]; for (long q = 0; q < seg * RATE; q += 64) { PR.t = (double)q / RATE; if (pac_read(m, b, 256) <= 0) break; } rg_pac_voz = nullptr; PR.termina(); return start(0); }
  int voices() override { return rg_pac_canais(m); } std::string group() override { return "PCM"; }
  void mute(uint32_t x) override { mudo = x; aplica(); } void ganho(int i, float g) override { if (i >= 0 && i < 32) { gan[i] = g; aplica(); } }
  std::string title() override { return limpo(pac_title(m), 40); } std::string system() override { return "SBStudio"; }
private:
  uint32_t mudo = 0; float gan[32] = { 1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1 }; void aplica() { for (int i = 0; i < 32; i++) rg_pac_ganho[i] = mudo >> i & 1 ? 0 : gan[i]; }
};
std::map<const void*, std::vector<int8_t>> PacEng::s8; bool PacEng::tocando[32];

// ═══ SoundSmith, MegaTracker e NoiseTracker GS (Apple IIgs) ═══
static std::string MTP_NOME; static std::vector<uint8_t> MTP_D;
static std::string semSuf(const std::string& n) { for (const char* s : { ".ssmith", ".mtp", ".ntg" }) { size_t k = strlen(s); if (n.size() > k && low(n.substr(n.size() - k)) == s) return n.substr(0, n.size() - k); } return n; }
extern "C" int rg_mtp_acha(const char* n, const unsigned char** d, size_t* t) {
  if (MTP_NOME == n) { *d = MTP_D.data(); *t = MTP_D.size(); return 1; }
  std::string s = n; while (!s.empty() && s.back() == ' ') s.pop_back(); if (s.empty()) return 0; if (auto* f = rgy_acha(s.c_str())) { *d = f->data(); *t = f->size(); return 1; } rgy_falta(s); return 0;
}
class MtpEng : public Eng, public RipEng {
  int tipo = 0; double falta = 0, dur = 0; uint32_t mudo = 0; float gan[32]; bool volta = false;
  bool tique() { bool ok = rg_mtp_tique(); if (!ok) { rg_mtp_inicio(); volta = true; } return ok; }
public:
  MtpEng() { for (auto& g : gan) g = 1; } ~MtpEng() { rg_mtp_fecha(); }
  bool abrir(const std::string& nome, const uint8_t* x, int n) {
    bool ss = n > 700 && ((x[4] == 'O' && x[5] == 'K' && !memcmp(x, "SONG", 4)) || !memcmp(x, "IAN92", 5)), nt = n > 700 && !memcmp(x + 2, "FTA MODULEFILE", 14); if (!ss && !nt) return false;
    if (ss) { int bs = x[6] | x[7] << 8, bl = x[470] | x[471] << 8; if (bs < 896 || 600 + bs * 3 > n || bl < 1 || bl > 128) return false; }
    MTP_NOME = semSuf(nome); MTP_D.assign(x, x + n); MTP_D.resize((size_t)n + 64); std::string c = MTP_NOME; tipo = rg_mtp_abre(&c[0]); if (!tipo) return false;
    rg_mtp_inicio(); double t = 0; while (t < 3600) { t += 1 / rg_mtp_hz; if (!rg_mtp_tique()) break; } dur = t * 1000; return true;
  }
  bool start(int) override { rg_mtp_inicio(); falta = 0; volta = false; return true; }
  void render(int16_t* st, int n) override {
    int nv = rg_mtp_canais();
    for (int i = 0; i < n; i++) {
      if (falta <= 0) { tique(); falta += RATE / rg_mtp_hz; for (int k = 0; k < nv; k++) rg_mtp_v[k].nova = 0; } falta -= 1; double l = 0, r = 0;
      for (int k = 0; k < nv; k++) { auto& c = rg_mtp_v[k]; if (!c.toca) continue; long p = (long)c.pos, f = c.laco ? (long)c.lf : (long)c.n; if (p >= f) { if (!c.laco) { c.toca = 0; continue; } c.pos = c.li + fmod(c.pos - c.li, (double)std::max(1L, f - (long)c.li)); p = (long)c.pos; }
        double a = c.d[p], b = p + 1 < f ? c.d[p + 1] : c.laco ? c.d[c.li] : a, x = (a + (b - a) * (c.pos - p)) * c.vol * gan[k] * (mudo >> k & 1 ? 0 : 1) * .5; (c.pan ? l : r) += x; (c.pan ? r : l) += x * .25; c.pos += c.hz / RATE; }
      st[i * 2] = corta(l); st[i * 2 + 1] = corta(r);
    }
  }
  Info info(int) override { Info i; i.dur = dur; i.hasLoop = true; i.loop = dur; return i; }
  bool rip(int, double seg) override {
    PR.comeca(); PR.chipPcm = 2; start(0); int nv = rg_mtp_canais(); double t = 0;
    while (t < seg) { PR.t = t; bool ok = tique(); for (int k = 0; k < nv; k++) { auto& c = rg_mtp_v[k]; if (!c.d) continue; PR.taxa(k, c.hz); PR.volume(k, c.vol / 255.0); PR.pan(k, c.pan ? 24 : 104); if (c.nova) { PR.toca(k, c.d, (unsigned)c.n, false); if (c.laco) PR.fila(k, c.d + c.li, (unsigned)(c.lf - c.li)); c.nova = 0; } } t += 1 / rg_mtp_hz; if (!ok) break; }
    PR.termina(); return start(0);
  }
  int voices() override { return rg_mtp_canais(); } std::string group() override { return "PCM"; } void mute(uint32_t x) override { mudo = x; } void ganho(int i, float g) override { if (i >= 0 && i < 32) gan[i] = g; }
  std::string system() override { return tipo == 2 ? "Apple IIgs (NoiseTracker GS)" : "Apple IIgs (SoundSmith)"; }
};

// ═══ MONOTONE: o alto-falante do PC troca de voz a cada 1/60 de segundo; na importação, cada voz vai para o seu canal ═══
class MonoEng : public Eng, public RipEng {
  std::vector<uint8_t> d; int nt = 0, np = 0, hz[900]; struct V { bool on = false; int ini = 0, f = 440, nota = 0, ef = 0, a = 0, b = 0, ult = 0, alvo = 0, pd = 0, vs = 0, vd = 0, vi = 0; bool nova = false; } v[12];
  int ord = 0, lin = 0, tk = 0, vel = 4, giro = 0, som = 0; double falta = 0, fase = 0, dur = 0, durIni = 0; bool acabou = false, laco = false; uint32_t mudo = 0; float gan[12]; std::set<int> visto;
  int o(int i) const { return i >= 0 && i < 256 ? d[95 + i] : 255; }
  void linha() {
    int p = o(ord); const uint8_t* q = d.data() + 351 + ((size_t)p * 64 + lin) * nt * 2; bool quebra = false, pula = false; int no = ord, nl = lin + 1;
    for (int k = 0; k < nt; k++) { V& c = v[k]; int w = 0; if (p < np) w = q[k * 2] | q[k * 2 + 1] << 8; static const int EF[8] = { 0, 1, 2, 3, 4, 11, 13, 15 }; c.nota = w >> 9; int e = w >> 6 & 7, x = w & 63; c.ef = w & 511 ? EF[e] : -1; c.a = x; c.b = 0; if (c.ef == 0 || c.ef == 4) { c.a = x >> 3; c.b = x & 7; }
      if (c.nota == 127) c.on = false; else if (c.nota >= 1 && c.nota <= 100 && c.ef != 3) { c.on = true; c.nova = true; c.ini = c.nota * 8; c.f = hz[c.ini]; c.ult = c.nota; c.vi = 0; } }
    for (int k = 0; k < nt; k++) { V& c = v[k]; if (c.ef == 3) { if (c.nota >= 1 && c.nota <= 100) c.alvo = hz[c.nota * 8]; if (c.a) c.pd = c.a; } else if (c.ef == 4) { if (c.a) c.vs = c.a; if (c.b) c.vd = c.b; c.vi = (c.vi + c.vs) & 31; } else if (c.ef == 11) { no = c.a; nl = 0; pula = true; } else if (c.ef == 13) { nl = c.a; if (!quebra && !pula) no++; quebra = true; } else if (c.ef == 15 && c.a) vel = c.a; }
    if (nl >= 64) { nl = 0; no++; } if (o(no) == 255) { no = 0; nl = 0; acabou = true; } if (no != ord && no <= ord) laco = true; ord = no; lin = nl;
  }
  void efeitos() { for (int k = 0; k < nt; k++) { V& c = v[k]; auto H = [&](int i) { return hz[std::max(1, std::min(808, i))]; };
      if (c.ef == 0) { int x[3] = { 0, c.a, c.b }; c.ini = (c.ult + x[tk % 3]) * 8; c.f = H(c.ini); } else if (c.ef == 1) c.f = std::min(20000, c.f + c.a); else if (c.ef == 2) c.f = std::max(20, c.f - c.a);
      else if (c.ef == 3) { if (c.f < c.alvo) c.f = std::min(c.alvo, c.f + c.pd); else if (c.f > c.alvo) c.f = std::max(c.alvo, c.f - c.pd); } else if (c.ef == 4) { c.f = H(c.ini + (int)std::lround(64 * sin(c.vi * M_PI / 16)) * c.vd / 64); c.vi = (c.vi + c.vs) & 31; } } }
  void tique() { if (++tk >= vel) { tk = 0; linha(); } else efeitos(); }
  void zera() { for (auto& c : v) c = V(); ord = lin = 0; vel = std::max(4, nt); tk = vel; falta = fase = 0; giro = 0; som = 0; acabou = laco = false; }
public:
  bool abrir(const uint8_t* x, int n) {
    if (n < 351 + 128 || memcmp(x, "\x08MONOTONE", 9) || x[91] != 1 || x[93] < 1 || x[93] > 12 || x[94] != 2) return false; d.assign(x, x + n); np = x[92]; nt = x[93]; d.resize(std::max(d.size(), (size_t)351 + (size_t)np * 64 * nt * 2)); for (auto& g : gan) g = 1;
    double p = pow(2, 1 / 96.0); hz[0] = 440; for (int i = 1; i < 900; i++) hz[i] = (int)std::lround(std::max(19., 27.5 * pow(p, i - 8)));
    zera(); std::map<int, int> em; int t = 0; for (; t < 60 * 1800; t++) { if (tk + 1 >= vel) { int c = ord * 64 + lin; if (em.count(c) && t) { durIni = em[c] / 60.0; break; } em[c] = t; } tique(); } dur = t / 60.0; return true;
  }
  bool start(int) override { zera(); return true; }
  void render(int16_t* st, int n) override {
    for (int i = 0; i < n; i++) {
      if (falta <= 0) { tique(); falta += RATE / 60.0; som = 0; for (int k = 0; k < nt; k++) { giro = (giro + 1) % nt; if (v[giro].on && !(mudo >> giro & 1)) { som = v[giro].f; amp = 7000 * gan[giro]; break; } } } falta -= 1;
      double x = 0; if (som) { double dt = (double)som / RATE; for (int s = 0; s < 4; s++) { fase += dt / 4; if (fase >= 1) fase -= 1; x += fase < .5 ? .25 : -.25; } x *= amp; } st[i * 2] = st[i * 2 + 1] = corta(x);
    }
  }
  double amp = 0;
  Info info(int) override { Info i; i.dur = dur * 1000; i.hasLoop = true; i.intro = durIni * 1000; i.loop = (dur - durIni) * 1000; return i; }
  bool rip(int, double seg) override {
    static int8_t q[32]; for (int i = 0; i < 32; i++) q[i] = i < 16 ? 60 : -60; PR.comeca(); PR.chipPcm = nt > 4 ? 2 : 0; zera(); bool on[12] = {};
    for (long t = 0; t < seg * 60; t++) { PR.t = t / 60.0; tique(); for (int k = 0; k < nt; k++) { V& c = v[k]; if (!c.on) { if (on[k]) PR.cala(k); on[k] = false; continue; } PR.taxa(k, c.f * 32.0); PR.volume(k, .5); if (c.nova || !on[k]) { PR.toca(k, q, 32, true); PR.fila(k, q, 32); on[k] = true; } c.nova = false; } }
    PR.termina(); return start(0);
  }
  int voices() override { return nt; } std::string group() override { return "PC Speaker"; } void mute(uint32_t x) override { mudo = x; } void ganho(int i, float g) override { if (i >= 0 && i < 12) gan[i] = g; }
  std::string title() override { return limpo((const char*)d.data() + 10, std::min<size_t>(40, d[9])); } std::string author() override { return limpo((const char*)d.data() + 51, std::min<size_t>(40, d[50])); } std::string system() override { return "MONOTONE"; }
};

// ═══ Renoise ═══
class XrnsEng : public Eng {
  std::vector<uint8_t> d; XRNS_* x = nullptr; rg_xrns_info in; uint32_t mudo = 0; float gan[64]; std::vector<int> vz; std::string tit, aut;
  void aplica() { for (size_t i = 0; i < vz.size(); i++) rg_xrns_ganho[vz[i]] = i < 32 && (mudo >> i & 1) ? 0 : gan[i]; }
  bool abre() { if (x) xrns_free_playback_state(x); x = xrns_create_playback_state_from_bytes(d.data(), (unsigned)d.size()); if (!x) return false; xrns_set_output_sample_rate(x, (float)RATE); xrns_set_song_loop(x, 0); return true; }
public:
  XrnsEng() { for (auto& g : gan) g = 1; for (auto& g : rg_xrns_ganho) g = 1; } ~XrnsEng() { if (x) xrns_free_playback_state(x); }
  bool abrir(const uint8_t* p, int n) { if (n < 100 || memcmp(p, "PK\3\4", 4)) return false; d.assign(p, p + n); if (!abre()) return false; rg_xrns_dados(x, &in); for (int t = 0; t < in.faixas; t++) if (!rg_xrns_grupo(x, t)) vz.push_back(t); if (in.titulo) tit = in.titulo; if (in.autor) aut = in.autor; return in.dur > 0; }
  bool start(int) override { if (!abre()) return false; aplica(); return true; }
  void render(int16_t* st, int n) override { float b[512]; for (int i = 0; i < n;) { int k = std::min(256, n - i), q = rg_xrns_som(x, b, k); if (q < k) memset(b + q * 2, 0, sizeof(float) * 2 * (size_t)(k - q)); for (int j = 0; j < k * 2; j++) st[i * 2 + j] = corta(b[j] * 32767.0); i += k; } }
  Info info(int) override { Info i; i.dur = in.dur * 1000; i.hasLoop = true; i.loop = i.dur; return i; }
  int notas(double* o, int m) { return rg_xrns_notas(x, o, m); } int vozDe(int t) { for (size_t i = 0; i < vz.size(); i++) if (vz[i] == t) return (int)i; return -1; }
  int voices() override { return (int)std::min<size_t>(32, vz.size()); } std::string voiceName(int i) override { const char* s = i < (int)vz.size() ? rg_xrns_faixa(x, vz[(size_t)i]) : nullptr; return s && *s ? s : "Canal " + std::to_string(i + 1); } std::string group() override { return "PCM"; }
  void mute(uint32_t m) override { mudo = m; aplica(); } void ganho(int i, float g) override { if (i >= 0 && i < 64) { gan[i] = g; aplica(); } }
  std::string title() override { return tit; } std::string author() override { return aut; } std::string system() override { return "Renoise"; }
};
// ═══ Beepola (.bbsong): o bipe do ZX Spectrum (rgo/rg_beep.cpp) ═══
class BeepEng : public Eng {
  RgBeep* b = nullptr; uint32_t mudo = 0; long pos = 0; double tot = 0, vol = 0, dc = 0, ant = 0; std::vector<int16_t> x;
  void anda(long n) { x.resize(4096); while (n > 0) { int k = (int)std::min<long>(n, 4096); rg_beep_som(b, x.data(), k); n -= k; } }
public:
  ~BeepEng() { if (b) rg_beep_fechar(b); }
  bool abrir(const uint8_t* d, int n) { std::string e; b = rg_beep_abrir(d, n, RATE, e); if (!b) return false; rg_beep_tempo(b, tot, vol); return true; }
  bool start(int) override { pos = 0; dc = ant = 0; return rg_beep_monta(b, mudo); }
  void render(int16_t* st, int n) override { std::vector<int16_t> t((size_t)n); rg_beep_som(b, t.data(), n); pos += n; for (int i = 0; i < n; i++) { dc = t[(size_t)i] - ant + dc * .998; ant = t[(size_t)i]; st[i * 2] = st[i * 2 + 1] = corta(dc * .8); } }
  Info info(int) override { Info i; if (tot > 0) { i.dur = tot * 1000; i.intro = vol * 1000; i.loop = i.dur - i.intro; i.hasLoop = true; } return i; }
  int voices() override { return rg_beep_vozes(b); } std::string voiceName(int i) override { return i == voices() - 1 ? "Percussão" : "Tom " + std::to_string(i + 1); } std::string group() override { return "Beeper"; }
  void mute(uint32_t m) override { m &= (1u << voices()) - 1; if (m == mudo) return; mudo = m; long p = pos; if (rg_beep_monta(b, m)) anda(p); }   // as vozes dividem um bit só: recompila sem elas e volta ao mesmo ponto
  std::string title() override { return rg_beep_texto(b, 0); } std::string author() override { return rg_beep_texto(b, 1); } std::string system() override { return "ZX Spectrum (Beepola " + rg_beep_texto(b, 2) + ")"; }
  void notas(double seg, std::vector<double>& L) { std::vector<RgBeepLinha> l; rg_beep_notas(b, l); for (auto& q : l) if (q.t < seg) L.insert(L.end(), { q.t, (double)(q.voz * 8), q.nota < 0 ? -1. : (double)std::max(0, q.nota - 12), (double)q.ins }); }
};
// ═══ MikMod UNITRK (.uni): a libmikmod (rgo/rg_uni.c) ═══
extern "C" { int rg_uni_abre(const uint8_t*, int, int); void rg_uni_fecha(); void rg_uni_inicia(); void rg_uni_som(int16_t*, int); int rg_uni_canais(); const char* rg_uni_titulo(); void rg_uni_cala(int, int); double rg_uni_dur(const uint8_t*, int); int rg_uni_vozes(); void rg_uni_voz(int, int*, int*, int*, int*);
  void rg_uni_gancho(void (*)(int, const void*, unsigned long, unsigned long, unsigned long, unsigned long, int)); }
static void uniToca(int v, const void* pcm, unsigned long ini, unsigned long n, unsigned long li, unsigned long lf, int fl) {   // importação: as amostras do misturador têm 16 bits
  if (!PR.ativo || v > 31) return; static std::map<const void*, std::vector<int8_t>> C; auto& c = C[pcm]; const int16_t* p = (const int16_t*)pcm; size_t t = std::max(n, lf); c.resize(t); for (size_t i = 0; i < t; i++) c[i] = (int8_t)(p[i] >> 8); if (ini >= n) return;
  if ((fl & 0x100) && lf > li) { PR.toca(v, c.data() + ini, (unsigned)(std::max<unsigned long>(lf, ini + 1) - ini), false); PR.fila(v, c.data() + li, (unsigned)(lf - li)); } else PR.toca(v, c.data() + ini, (unsigned)(n - ini), false);
}
class UniEng : public Eng, public RipEng {
  std::vector<uint8_t> d; double dur = -1; uint32_t mudo = 0; std::string tit; int nc = 0;
public:
  ~UniEng() { rg_uni_gancho(nullptr); rg_uni_fecha(); }
  bool abrir(const uint8_t* p, int n) { if (n < 60 || (memcmp(p, "UN0", 3) && memcmp(p, "APUN", 4))) return false; d.assign(p, p + n); dur = rg_uni_dur(p, n); if (!rg_uni_abre(p, n, RATE)) return false; nc = rg_uni_canais(); tit = rg_uni_titulo(); return true; }
  bool start(int) override { if (!rg_uni_abre(d.data(), (int)d.size(), RATE)) return false; rg_uni_inicia(); mute(mudo); return true; } void render(int16_t* st, int n) override { rg_uni_som(st, n); }
  Info info(int) override { Info i; if (dur > 0) { i.dur = i.loop = dur * 1000; i.hasLoop = true; } return i; } int voices() override { return std::min(32, nc); } std::string group() override { return "PCM"; }
  void mute(uint32_t m) override { mudo = m; for (int i = 0; i < nc && i < 32; i++) rg_uni_cala(i, m >> i & 1); } std::string title() override { return tit; } std::string system() override { return "MikMod"; }
  bool rip(int t, double seg) override { if (!start(t)) return false; PR.comeca(); rg_uni_gancho(uniToca); int16_t b[128]; int u[32]; for (auto& x : u) x = -1; for (long q = 0; q < seg * RATE; q += 64) { PR.t = (double)q / RATE; render(b, 64); int nv = std::min(32, rg_uni_vozes()); for (int v = 0; v < nv; v++) { int f, vo, pa, fim; rg_uni_voz(v, &f, &vo, &pa, &fim); if (fim) { if (u[v] != -1) { PR.cala(v); u[v] = -1; } continue; } PR.taxa(v, f); PR.volume(v, vo / 256.0); if (pa != u[v]) { PR.pan(v, pa / 2); u[v] = pa; } } } PR.termina(); rg_uni_gancho(nullptr); start(t); return !PR.log.empty(); }
};
// importação do Renoise: a hora de cada nota (o instrumento é gravado tocando sozinho, como no ProTrekkr)
int rgo_notas(Eng* e, double seg, std::vector<double>& L) {
  L.clear(); if (auto* z = dynamic_cast<BeepEng*>(e)) { z->notas(seg, L); return (int)(L.size() / 4); } auto* r = dynamic_cast<XrnsEng*>(e); if (!r) return 0; r->start(0); std::map<int, std::pair<int, double>> at; double N[640]; int16_t b[256];
  for (long q = 0; q < seg * RATE && L.size() < 2000000; q += 128) {
    r->render(b, 128); double t = (double)(q + 128) / RATE; int n = r->notas(N, 128); std::set<int> on;
    for (int i = 0; i < n; i++) { int v = r->vozDe((int)N[i * 5]); if (v < 0 || v > 31) continue; int k = v * 8 + std::min(7, (int)N[i * 5 + 1]), id = (int)N[i * 5 + 2] | (int)N[i * 5 + 3] << 8; double ini = t - N[i * 5 + 4]; auto a = at.find(k);
      if (a == at.end() || (ini > a->second.second + .004 && (a->second.first != id || N[i * 5 + 4] < .02))) { if (!on.count(k) || a == at.end() || ini > a->second.second) { at[k] = { id, ini }; L.insert(L.end(), { std::max(0., ini), (double)k, (double)(id & 255), (double)(id >> 8) }); } } on.insert(k); }
    for (auto i = at.begin(); i != at.end();) if (!on.count(i->first)) { L.insert(L.end(), { t, (double)i->first, -1, 0 }); i = at.erase(i); } else ++i;
  }
  r->start(0); return (int)(L.size() / 4);
}

// ═══ Fuxoft AY Language (.fxm) e AY Amadeus (.amad): o interpretador da linguagem, escrito a partir da descrição dos comandos ═══
class FxmEng : public Eng, public RipEng {
  std::vector<uint8_t> d; struct Mus { int o = 0, fim = 0, base = 0, masc = 31, laco = 0; std::string nome; }; std::vector<Mus> mus; std::string aut; int sub = 0, ruido = 0; Ym2149c ym; double falta = 0; uint32_t mudo = 0; float gan[3] = { 1, 1, 1 }; uint8_t ult[16];
  struct V { int pc = 0, conta = 1, orn = 0, po = 0, smp = 0, ps = 0, ct = 1, vol = 0, mix = 8, tom = 0, nota = 0, trans = 0; bool naoR = false, seg = false, novo = false, porNota = false; std::vector<int> pilha; bool morto = false; } v[3];
  static int per(int n) { static const uint16_t T[84] = { 0xfbf,0xedc,0xe07,0xd3d,0xc7f,0xbcc,0xb22,0xa82,0x9eb,0x95d,0x8d6,0x857,0x7df,0x76e,0x703,0x69f,0x640,0x5e6,0x591,0x541,0x4f6,0x4ae,0x46b,0x42c,0x3f0,0x3b7,0x382,0x34f,0x320,0x2f3,0x2c8,0x2a1,0x27b,0x257,0x236,0x216,0x1f8,0x1dc,0x1c1,0x1a8,0x190,0x179,0x164,0x150,0x13d,0x12c,0x11b,0x10b,0xfc,0xee,0xe0,0xd4,0xc8,0xbd,0xb2,0xa8,0x9f,0x96,0x8d,0x85,0x7e,0x77,0x70,0x6a,0x64,0x5e,0x59,0x54,0x4f,0x4b,0x47,0x43,0x3f,0x3b,0x38,0x35,0x32,0x2f,0x2d,0x2a,0x28,0x25,0x23,0x21 }; n = (n & 255) - 1; return n >= 0 && n < 84 ? T[n] : 0; }
  int b(int a) const { auto& m = mus[(size_t)sub]; int p = m.o + (a & 0xFFFF) - m.base; return p >= m.o && p < m.fim ? d[(size_t)p] : 0; } int w(int a) const { return b(a) | b(a + 1) << 8; }
  void reg(int r, int x) { ym.WritePort(0, (uint8_t)r); ym.WritePort(2, (uint8_t)x); if (PR.ativo && ult[r] != x) PR.reg(114, r, x); ult[r] = (uint8_t)x; }
  void amostra(V& c) { for (int g = 0; g < 64; g++) { int s = b(c.ps++); if (s == 0x80) { c.ps = w(c.ps); continue; } if (s < 0x1E) { c.vol = s; c.ct = b(c.ps++); } else { c.vol = s - 0x32; c.ct = 1; } return; } }
  void voz(V& c) {
    bool pronta = false; if (c.morto) return;
    if (--c.conta <= 0) for (int g = 0;; g++) {
      if (g > 2000) { c.morto = true; c.tom = 0; break; } int x = b(c.pc++);
      if (x == 0x80) c.pc = w(c.pc); else if (x == 0x81) { if (c.pilha.size() > 60) { c.morto = true; break; } c.pilha.push_back(c.pc + 2); c.pc = w(c.pc); } else if (x == 0x82) { int k = b(c.pc++); c.pilha.push_back(k); c.pilha.push_back(c.pc); }
      else if (x == 0x83) { size_t k = c.pilha.size(); if (k >= 2) { if ((--c.pilha[k - 2] & 255) != 0) c.pc = c.pilha[k - 1]; else c.pilha.resize(k - 2); } } else if (x == 0x84) ruido = b(c.pc++); else if (x == 0x85) c.mix = b(c.pc++); else if (x == 0x86) { c.orn = w(c.pc); c.pc += 2; } else if (x == 0x87) { c.smp = w(c.pc); c.pc += 2; }
      else if (x == 0x88) c.trans = b(c.pc++); else if (x == 0x89) { if (c.pilha.empty()) { c.morto = true; break; } c.pc = c.pilha.back(); c.pilha.pop_back(); } else if (x == 0x8A) { c.naoR = true; c.seg = false; } else if (x == 0x8B) c.naoR = c.seg = false; else if (x == 0x8C) c.pc += 2; else if (x == 0x8D) ruido = (ruido + b(c.pc++)) & mus[(size_t)sub].masc;
      else if (x == 0x8E) c.trans += b(c.pc++); else if (x == 0x8F) c.pilha.push_back(c.trans); else if (x == 0x90) { if (!c.pilha.empty()) { c.trans = c.pilha.back(); c.pilha.pop_back(); } }
      else if (x <= 0x54) { if (x) { c.nota = x + c.trans; c.tom = per(c.nota); c.porNota = false; } else c.tom = 0; c.conta = b(c.pc++); if (!c.conta) c.conta = 256; c.po = c.orn; c.novo = true; if (!c.seg) { c.seg = c.naoR; c.ps = c.smp; c.vol = b(c.ps++); c.ct = b(c.ps++); pronta = true; } break; }
    }
    if (!pronta) { if (--c.ct <= 0) amostra(c); if (c.tom && !c.novo) for (int g = 0; g < 64; g++) { int s = b(c.po++); if (s == 0x80) c.po = w(c.po); else if (s == 0x82) c.porNota = true; else if (s == 0x83) c.porNota = false; else if (s == 0x84) c.mix ^= 9; else { if (c.porNota) { c.nota += (int8_t)s; c.tom = per(c.nota); } else c.tom += (int8_t)s; break; } } }
    c.novo = false;
  }
  void tique() { for (auto& c : v) voz(c); reg(6, ruido & 31); for (int k = 0; k < 3; k++) { reg(k * 2, v[k].tom & 255); reg(k * 2 + 1, v[k].tom >> 8 & 15); reg(8 + k, v[k].tom || (v[k].mix & 1) ? v[k].tom ? v[k].vol & 15 : 0 : 0); } reg(7, ((v[2].mix << 2 | v[1].mix << 1 | v[0].mix) & 63)); }
  void zera() { ym.Reset((uint32_t)RATE, 1773400); memset(ult, 255, sizeof ult); ruido = 0; falta = 0; for (int k = 0; k < 3; k++) { v[k] = V(); int a = mus[(size_t)sub].base + k * 2; v[k].pc = w(a); } }
public:
  bool abrir(const uint8_t* x, int n) {
    d.assign(x, x + n); if (n > 16 && !memcmp(x, "FXSM", 4)) { Mus m; m.o = 6; m.fim = n; m.base = x[4] | x[5] << 8; mus.push_back(m); return true; }
    if (n < 24 || memcmp(x, "ZXAYAMAD", 8)) return false; auto p = [&](int o) { return o >= 0 && o + 2 <= n ? o + (int16_t)(x[o] << 8 | x[o + 1]) : 0; }; auto s = [&](int o) { return o > 0 && o < n ? limpo((const char*)x + o, (size_t)std::min(80, (int)strnlen((const char*)x + o, (size_t)(n - o)))) : std::string(); };
    aut = s(p(12)); int k = x[16] + 1, t = p(18); for (int i = 0; i < k && t + 4 <= n; i++, t += 4) { Mus m; m.nome = s(p(t)); int q = p(t + 2); if (q <= 0 || q + 14 >= n) continue; m.base = x[q] << 8 | x[q + 1]; m.masc = x[q + 2] == 15 ? 15 : 31; m.laco = (x[q + 4] << 8 | x[q + 5]) * std::max(1, (int)x[q + 3]); m.o = q + 14; m.fim = n; mus.push_back(m); } return !mus.empty();
  }
  int tracks() override { return (int)mus.size(); }
  bool start(int t) override { sub = t >= 0 && t < (int)mus.size() ? t : 0; zera(); return true; }
  void render(int16_t* st, int n) override { for (int i = 0; i < n; i++) { if (falta <= 0) { tique(); uint32_t m = 0; for (int k = 0; k < 3; k++) if (mudo >> k & 1 || gan[k] <= 0) m |= 1u << k; ym.MuteVoices(m); falta += RATE / 50.0; } falta -= 1; st[i * 2] = st[i * 2 + 1] = ym.ComputeNextSample(); } }
  Info info(int t) override { Info i; if (t >= 0 && t < (int)mus.size() && mus[(size_t)t].laco > 0) { i.dur = mus[(size_t)t].laco * 20.0; i.hasLoop = true; i.loop = i.dur; } return i; }
  bool rip(int t, double seg) override { start(t); PR.comeca(); PR.reg(109, 114, 1773400); zera(); for (int q = 0; q < seg * 50; q++) { PR.t = q / 50.0; tique(); } PR.termina(); return start(t); }
  int voices() override { return 3; } std::string group() override { return "AY-3-8910"; } void mute(uint32_t m) override { mudo = m; } void ganho(int i, float g) override { if (i >= 0 && i < 3) gan[i] = g; }
  std::string title() override { return mus[(size_t)sub].nome; } std::string author() override { return aut; } std::string system() override { return "ZX Spectrum"; }
};

// ═══ os que viram XM ═══
struct XCel { uint8_t n = 0, i = 0, v = 0, f = 0, p = 0; };
struct XSmp { std::string nome; std::vector<int16_t> d; bool b8 = true; int li = 0, ll = 0, laco = 0, vol = 64, fina = 0, pan = 128, rel = 0; };
struct XEnv { std::vector<std::pair<int, int>> p; int tipo = 0, sus = 0, li = 0, lf = 0; };
struct XIns { std::string nome; uint8_t mapa[96] = {}; XEnv v, pan; int fade = 0; std::vector<XSmp> s; };
struct XPad { int l = 64; std::vector<XCel> c; };
struct XMus { std::string nome; int nc = 4, vel = 6, bpm = 125, volta = 0; bool linear = true; std::vector<int> ord; std::vector<XPad> pad; std::vector<XIns> ins; };
static std::vector<uint8_t> fazXM(const XMus& m) {
  std::vector<uint8_t> o; auto s = [&](const std::string& t, size_t n) { for (size_t i = 0; i < n; i++) o.push_back(i < t.size() ? (uint8_t)t[i] : 0); }; auto w = [&](int x) { o.push_back(x & 255); o.push_back(x >> 8 & 255); }; auto l = [&](uint32_t x) { for (int i = 0; i < 4; i++) o.push_back(x >> i * 8 & 255); };
  s("Extended Module: ", 17); s(m.nome, 20); o.push_back(0x1A); s("Registro Gamer", 20); w(0x104); l(276); w((int)m.ord.size()); w(m.volta); w(m.nc); w((int)m.pad.size()); w((int)m.ins.size()); w(m.linear ? 1 : 0); w(m.vel); w(m.bpm); for (int i = 0; i < 256; i++) o.push_back(i < (int)m.ord.size() ? (uint8_t)m.ord[(size_t)i] : 0);
  for (auto& p : m.pad) { l(9); o.push_back(0); w(p.l); std::vector<uint8_t> b; for (auto& c : p.c) { int f = (c.n ? 1 : 0) | (c.i ? 2 : 0) | (c.v ? 4 : 0) | (c.f ? 8 : 0) | (c.p ? 16 : 0); b.push_back((uint8_t)(0x80 | f)); if (c.n) b.push_back(c.n); if (c.i) b.push_back(c.i); if (c.v) b.push_back(c.v); if (c.f) b.push_back(c.f); if (c.p) b.push_back(c.p); } w((int)b.size()); o.insert(o.end(), b.begin(), b.end()); }
  for (auto& i : m.ins) {
    l(i.s.empty() ? 29 : 263); s(i.nome, 22); o.push_back(0); w((int)i.s.size()); if (i.s.empty()) continue; l(40); for (int k = 0; k < 96; k++) o.push_back(i.mapa[k]);
    for (const XEnv* e : { &i.v, &i.pan }) for (int k = 0; k < 12; k++) { w(k < (int)e->p.size() ? e->p[(size_t)k].first : 0); w(k < (int)e->p.size() ? e->p[(size_t)k].second : 0); }
    o.push_back((uint8_t)std::min<size_t>(12, i.v.p.size())); o.push_back((uint8_t)std::min<size_t>(12, i.pan.p.size())); for (const XEnv* e : { &i.v, &i.pan }) { o.push_back((uint8_t)e->sus); o.push_back((uint8_t)e->li); o.push_back((uint8_t)e->lf); } o.push_back((uint8_t)(i.v.p.empty() ? 0 : i.v.tipo)); o.push_back((uint8_t)(i.pan.p.empty() ? 0 : i.pan.tipo)); l(0); w(i.fade); s("", 22);
    for (auto& a : i.s) { int k = a.b8 ? 1 : 2; l((uint32_t)a.d.size() * k); l((uint32_t)a.li * k); l((uint32_t)a.ll * k); o.push_back((uint8_t)std::min(64, a.vol)); o.push_back((uint8_t)a.fina); o.push_back((uint8_t)(a.laco | (a.b8 ? 0 : 16))); o.push_back((uint8_t)a.pan); o.push_back((uint8_t)a.rel); o.push_back(0); s(a.nome, 22); }
    for (auto& a : i.s) { int u = 0; for (int x : a.d) if (a.b8) { x >>= 8; o.push_back((uint8_t)(x - u)); u = x; } else { w(x - u); u = x; } }
  }
  return o;
}
extern "C" int libxmp_vorbis_decode_memory(const unsigned char*, int, int*, int*, short**);
// Skale Tracker: o formato foi documentado por lpreiner/skale-skm-format (CC BY 4.0)
static bool skm(const uint8_t* d, int n, std::vector<uint8_t>& saida) {
  auto w = [&](const uint8_t* p) { return p[0] | p[1] << 8; }; auto l = [&](const uint8_t* p) { return (uint32_t)p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24; };
  struct Blo { int id, tag; const uint8_t *a, *z; }; auto lista = [&](const uint8_t* a, const uint8_t* z, const uint8_t** fim = nullptr) { std::vector<Blo> v; while (a + 8 <= z) { Blo b{ w(a), w(a + 2), a + 8, nullptr }; uint32_t t = l(a + 4); a += 8; if (b.tag == 0xFFFF && !t) break; if (t > (uint32_t)(z - a)) break; a += t; b.z = a; v.push_back(b); } if (fim) *fim = a; return v; };
  auto top = lista(d, d + n); if (top.empty() || top[0].tag != 0xFFFE || top[0].z - top[0].a < 9 || memcmp(top[0].a, "ALIM3", 5)) return false; XMus m; std::map<int, int> qual;
  for (auto& s : top) {
    int t = (int)(s.z - s.a);
    if (s.tag == 1 && t >= 9) { m.nome = std::string((const char*)s.a, strnlen((const char*)s.a, (size_t)t)); const uint8_t* q = s.z - 8; m.bpm = q[0] ? q[0] : 125; m.vel = q[1] ? q[1] : 6; }
    else if (s.tag == 2 && t >= 0x103) {
      m.nc = s.a[0]; if (m.nc < 1 || m.nc > 64) return false; int no = s.a[257]; m.volta = s.a[258]; std::vector<int> ord(s.a + 1, s.a + 1 + no);
      for (auto& b : lista(s.a + 0x103, s.z)) {
        if (b.id != 1 || b.tag != 1 || b.z - b.a < 3) continue; XPad p; p.l = w(b.a + 1); if (p.l < 1 || p.l > 256) p.l = 64; p.c.resize((size_t)p.l * m.nc); const uint8_t* a = b.a + 3;
        while (a + 4 <= b.z) { int tag = a[1], z = w(a + 2); a += 4; if (tag == 255 || a + z > b.z) break; const uint8_t *e = a, *f = a + z; a = f; if (z < 3) continue; int ch = *e++, ul = *e++, pr = *e++;
          for (int r = pr; r <= ul && e < f; r++) { int k = *e++; if (k == 0x80) continue; int g[6] = { 0, 0xFF, 0, 0, 0x80, 0 }; if (k & 0x80) { if (k & 1 && e < f) g[0] = *e++; if (k & 2 && e < f) g[1] = *e++; if (k & 4 && e < f) g[2] = *e++; if (k & 8 && e + 1 < f) { g[3] = *e++; g[4] = *e++; } if (k & 16 && e < f) g[5] = *e++; } else { if (e + 5 > f) break; g[0] = k; for (int j = 1; j < 6; j++) g[j] = *e++; }
            if (ch >= m.nc || r >= p.l) continue; XCel& c = p.c[(size_t)r * m.nc + ch]; c.n = g[1] < 96 ? (uint8_t)(g[1] + 1) : g[1] == 0x81 ? 97 : 0; c.i = (uint8_t)g[2]; if (g[4] == 0) c.v = (uint8_t)(0x10 + std::min(64, g[3] / 2)); if (g[0] < 16) { c.f = (uint8_t)g[0]; c.p = (uint8_t)(g[0] == 12 ? std::min(64, g[5] / 2) : g[5]); } } }
        qual[b.a[0]] = (int)m.pad.size(); m.pad.push_back(p);
      }
      int vazio = -1; for (int o : ord) { if (!qual.count(o)) { if (vazio < 0) { XPad p; p.c.resize((size_t)64 * m.nc); vazio = (int)m.pad.size(); m.pad.push_back(p); } qual[o] = vazio; } m.ord.push_back(qual[o]); }
    }
    else if (s.tag == 3) for (auto& b : lista(s.a, s.z)) {
      XIns in; const uint8_t* a = b.a; if (b.tag != 1 || b.z - a < 2) continue; int num = *a++; { size_t q = strnlen((const char*)a, (size_t)(b.z - a)); in.nome.assign((const char*)a, q); a += q + 1; } if (num > 127) continue; while ((int)m.ins.size() <= num) m.ins.push_back(XIns()); int mapa[96]; std::fill(mapa, mapa + 96, -1); size_t cfg = b.id == 3 ? 401 : b.id == 6 ? 288 : 284;
      if (b.id < 3 || b.id > 6) { m.ins[(size_t)num] = in; continue; } for (int k = 0; k < 128 && a < b.z; k++) { int q = -1; if (b.id < 5) q = *a++; else { int f = a[0], c = a + 1 < b.z ? a[1] : 0; a += 2; if (f && c) q = *a; a += c * 4; } if (k < 96) mapa[k] = q; }
      if (a + cfg > b.z) { m.ins[(size_t)num] = in; continue; } in.fade = std::min(0xFFF, w(a)); float vf; memcpy(&vf, a + 9, 4); if (!(vf >= 0 && vf < 8)) vf = 1; a += cfg; std::map<int, int> sl; int idEnv = b.id < 5 ? 2 : 3;
      for (auto& q : lista(a, b.z)) {
        int t2 = (int)(q.z - q.a);
        if (q.tag == 2 && q.id == idEnv && t2 >= 9) { int row = q.a[0], col = q.a[1], np = q.a[3]; if (row != 0 || col < 1 || col > 2 || t2 < 4 + np * 4 + 5) continue; XEnv& e = col == 1 ? in.v : in.pan; if (!q.a[2]) continue; for (int k = 0; k < np && k < 12; k++) e.p.push_back({ w(q.a + 4 + k * 4), std::min(64, w(q.a + 6 + k * 4)) }); const uint8_t* c = q.a + 4 + np * 4; e.tipo = 1 | (c[0] ? 2 : 0) | (c[2] ? 4 : 0); e.sus = c[1]; e.li = c[3]; e.lf = c[4]; continue; }
        if (t2 < 16) continue; const uint8_t* c = q.a; int slot = *c++; size_t nl = strnlen((const char*)c, (size_t)(q.z - c)); XSmp x; x.nome.assign((const char*)c, nl); c += nl + 1; if (c + 14 > q.z) continue; const uint8_t* me = c; c += 14; auto au = lista(c, q.z); if (au.empty()) continue; auto& A = au[0]; if (A.z - A.a < 5) continue;
        uint32_t nv = l(A.a); int ch = A.a[4]; const uint8_t* p = A.a + 5; std::vector<int16_t> pc; if (ch < 1 || ch > 2) continue;
        if (A.id == 2) { size_t k = std::min<size_t>(nv, (size_t)(A.z - p) / 2); for (size_t i = 0; i < k; i++) pc.push_back((int16_t)w(p + i * 2)); x.b8 = false; } else if (A.id == 3) { size_t k = std::min<size_t>(nv, (size_t)(A.z - p)); for (size_t i = 0; i < k; i++) pc.push_back((int16_t)((int8_t)p[i] * 256)); }
        else if (A.id == 4 && A.z - p > 8) { int c2 = 0, hz = 0; short* s16 = nullptr; int k = libxmp_vorbis_decode_memory(p + 4, (int)(A.z - p - 4), &c2, &hz, &s16); if (k > 0 && s16) { ch = c2; pc.assign(s16, s16 + (size_t)k * c2); } free(s16); x.b8 = false; } else continue;
        for (size_t i = 0; i + (size_t)ch <= pc.size(); i += (size_t)ch) x.d.push_back(ch == 2 ? (int16_t)((pc[i] + pc[i + 1]) / 2) : pc[i]);
        x.vol = std::min(64, (int)std::lround(me[0] / 2.0 * vf)); x.pan = std::min(255, (int)me[1]); x.fina = (int8_t)me[2]; x.rel = (int8_t)me[3]; uint32_t li = l(me + 5), lf = l(me + 9); x.laco = me[13] & 3; x.li = (int)std::min<size_t>(li, x.d.size()); x.ll = lf > li ? (int)std::min<size_t>(lf, x.d.size()) - x.li : 0; if (x.ll < 2) x.laco = 0;
        sl[slot] = (int)in.s.size(); in.s.push_back(x);
      }
      if (in.s.size() > 16) in.s.resize(16); XSmp mudo; bool falta = false; for (int k = 0; k < 96; k++) { int q = mapa[k] >= 0 && sl.count(mapa[k]) ? sl[mapa[k]] : -1; if (q < 0 || q > 15) { falta = true; q = std::min<int>(15, (int)in.s.size()); } in.mapa[k] = (uint8_t)q; } if (falta && !in.s.empty() && in.s.size() < 16) in.s.push_back(mudo); m.ins[(size_t)num] = in;
    }
  }
  if (m.ord.empty()) return false; if (m.pad.size() > 256) return false; if (m.volta >= (int)m.ord.size()) m.volta = 0; saida = fazXM(m); return true;
}
// PlayerPRO (Mac): MADK, MADI, MADH e os antigos MADG e MADF; tudo em big-endian, com as estruturas alinhadas em 2 bytes
static bool mad(const uint8_t* d, int n, std::vector<uint8_t>& saida) {
  if (n < 1000 || memcmp(d, "MAD", 3) || !strchr("KIHGF", d[3])) return false; char ver = (char)d[3]; size_t p = 0, N = (size_t)n; auto w = [&](size_t o) { return o + 2 <= N ? d[o] << 8 | d[o + 1] : 0; }; auto l = [&](size_t o) { return o + 4 <= N ? (uint32_t)d[o] << 24 | d[o + 1] << 16 | d[o + 2] << 8 | d[o + 3] : 0u; };
  XMus m; m.nome = std::string((const char*)d + 4, strnlen((const char*)d + 4, 32)); int np = 0, ni = 0; std::vector<int> pan(256, 128); m.linear = false; bool velho = ver == 'G' || ver == 'F';
  static const int FT[16] = { 8363, 8413, 8463, 8529, 8581, 8651, 8723, 8757, 7895, 7941, 7985, 8046, 8107, 8169, 8232, 8280 };
  if (ver == 'K' || ver == 'I') { size_t o = 36 + 239 + 3; o += 8; m.linear = d[o] != 0; o += 3 + 3; np = d[o]; m.nc = d[o + 1]; int q = d[o + 2]; ni = d[o + 3]; o += 5; for (int i = 0; i < q; i++) m.ord.push_back(d[o + (size_t)i]); o += 999; if (o & 1) o++; m.vel = w(o); m.bpm = w(o + 2); o += 4; for (int i = 0; i < 256; i++) pan[(size_t)i] = d[o + (size_t)i]; o += 512; p = o; if (ver == 'K') p = o + 40 + 1 + 1 + 256 * 16 + 256 * 6; }
  else if (ver == 'H') { size_t o = 36 + 256; np = d[o]; m.nc = d[o + 1]; int q = d[o + 2]; for (int i = 0; i < q; i++) m.ord.push_back(d[o + 3 + (size_t)i]); o += 3 + 256; if (o & 1) o++; m.vel = w(o); m.bpm = w(o + 2); p = o + 4; }
  else { size_t o = 36 + 64 * 52; np = d[o]; int q = d[o + 1]; for (int i = 0; i < q && i < 128; i++) m.ord.push_back(d[o + 2 + (size_t)i]); m.nc = d[o + 130]; p = o + 131; if (p & 1) p++; for (int i = 0; i < 256; i++) pan[(size_t)i] = i & 1 ? 192 : 64; }
  if (m.nc < 1 || m.nc > 64 || m.ord.empty() || !m.vel) return false; if (m.bpm < 32 || m.bpm > 255) m.bpm = 125; size_t insH = 0; struct Ent { std::string nome; int no, ns; size_t o; }; std::vector<Ent> en; const size_t TI = ver == 'K' ? 32 + 2 + 8 + 96 + 144 + 12 + 2 + 2 + 2 : ver == 'I' ? 32 + 2 + 4 + 96 + 96 + 10 + 2 + 2 : 34 + 2 + 96 + 96 + 10 + 2 + 2;
  if (ver == 'H') { insH = p; p += 64 * TI; }
  for (int i = 0; i < np; i++) {
    XPad q; size_t dados; bool comp = false; if (ver == 'F') { q.l = 64; dados = p; } else { q.l = (int)l(p); comp = l(p + 4) == 0x4D414431; size_t bt = l(p + 8 + (velho ? 20 : 32)); p += velho ? 36 : 48; dados = p; p += comp ? bt : (size_t)q.l * m.nc * (velho ? 4 : 6); } if (ver == 'F') p += (size_t)64 * m.nc * 4;
    if (q.l < 1 || q.l > 1024 || dados >= N) return false; int lm = std::min(256, q.l); q.c.resize((size_t)lm * m.nc); size_t e = dados;
    for (int t = 0; t < m.nc; t++) for (int r = 0; r < q.l; r++) {
      int ins = 0, nota = 255, cmd = 0, arg = 0, vol = 255; auto by = [&] { return e < N ? (int)d[e++] : 0; };
      if (velho) { int a = 0; if (comp) { int k = by(); if (k == 3 || k == 2) { ins = by(); a = by(); } if (k == 3 || k == 1) { cmd = by(); arg = by(); } } else { ins = by(); a = by(); cmd = by(); arg = by(); } if (a) nota = a + 22; if (cmd == 12) { vol = 0x10 + arg; cmd = arg = 0; } }
      else if (comp) { int k = by(); if (k & 1) ins = by(); if (k & 2) nota = by(); if (k & 4) cmd = by(); if (k & 8) arg = by(); if (k & 16) vol = by(); } else { ins = by(); nota = by(); cmd = by(); arg = by(); vol = by(); by(); }
      if (r >= lm) continue; XCel& c = q.c[(size_t)r * m.nc + t]; c.i = (uint8_t)ins; c.n = nota < 96 ? (uint8_t)(nota + 1) : nota == 0xFE ? 97 : 0; if (vol != 255) c.v = (uint8_t)vol; if (cmd == 16) { if (!c.n) c.n = 97; } else if (cmd == 9 || cmd < 16) { c.f = (uint8_t)cmd; c.p = (uint8_t)arg; if (cmd == 7) c.f = c.p = 0; }
    }
    q.l = lm; m.pad.push_back(q);
  }
  if (velho) { for (int i = 0; i < 64; i++) { size_t o = 36 + (size_t)i * 52; XIns in; in.nome = std::string((const char*)d + o, strnlen((const char*)d + o, 32)); uint32_t t = l(o + 32); if (t > 0 && p + t <= N) { XSmp s; int bits = d[o + 42]; s.b8 = bits != 16; if (s.b8) for (uint32_t k = 0; k < t; k++) s.d.push_back((int16_t)((int8_t)d[p + k] * 256)); else for (uint32_t k = 0; k + 1 < t; k += 2) s.d.push_back((int16_t)w(p + k)); p += t; s.vol = std::min(64, (int)d[o + 37]); s.li = (int)(l(o + 44) / (s.b8 ? 1 : 2)); s.ll = (int)(l(o + 48) / (s.b8 ? 1 : 2)); s.laco = s.ll > 2; double r = 12 * log2(FT[d[o + 36] & 15] / 8363.0); s.fina = (int)std::lround(r * 128); in.s.push_back(s); } m.ins.push_back(in); } }
  else {
    if (ver == 'H') ni = 64; else { insH = p; p += (size_t)ni * TI; }
    for (int i = 0; i < ni; i++) { size_t o = insH + (size_t)i * TI; if (o + TI > N) return false; Ent e; e.nome = std::string((const char*)d + o, strnlen((const char*)d + o, 32)); e.no = ver == 'H' ? i : d[o + 33]; e.ns = ver == 'H' ? w(o + 34) : w(o + 36); e.o = o; en.push_back(e); }
    std::sort(en.begin(), en.end(), [](const Ent& a, const Ent& b) { return a.no < b.no; });
    for (auto& e : en) {
      while ((int)m.ins.size() < e.no) m.ins.push_back(XIns()); XIns in; in.nome = e.nome; size_t o = e.o + (ver == 'K' ? 42 : ver == 'I' ? 38 : 36); for (int k = 0; k < 96; k++) in.mapa[k] = d[o + (size_t)k]; o += 96; size_t ev = o, ep = o + 48, u = o + (ver == 'K' ? 144 : 96); int nvE = d[u], npE = d[u + 1]; size_t z = u + (ver == 'K' ? 3 : 2);
      auto env = [&](XEnv& x, size_t a, int k, size_t g, int tp) { if (!(tp & 1)) return; for (int j = 0; j < k && j < 12; j++) x.p.push_back({ w(a + (size_t)j * 4), std::min(64, w(a + 2 + (size_t)j * 4)) }); x.tipo = tp & 7; x.sus = d[g]; x.li = d[g + 1]; x.lf = d[g + 2]; }; size_t tp = z + (ver == 'K' ? 9 : 6); env(in.v, ev, nvE, z, d[tp]); env(in.pan, ep, npE, z + 3, d[tp + 1]); in.fade = std::min(0xFFF, w(tp + 2));
      for (int k = 0; k < e.ns; k++) {
        if (p + 50 > N) break; XSmp s; uint32_t t = l(p), li = l(p + 4), ll = l(p + 8); s.vol = std::min(64, (int)d[p + 12]); int c2 = w(p + 14), lt = d[p + 16], bits = d[p + 17]; size_t q = p + 18; if (ver == 'H') s.pan = d[q++]; int rn = (int8_t)d[q++]; s.nome = std::string((const char*)d + q, strnlen((const char*)d + q, 22)); q += 32; bool est = false; if (ver != 'H') est = d[q++] != 0; if (q & 1) q++; q += 4; if (q + t > N) t = q < N ? (uint32_t)(N - q) : 0;
        int by = bits == 16 ? 2 : 1, fr = by * (est ? 2 : 1); s.b8 = by == 1; for (uint32_t x = 0; x + (uint32_t)fr <= t; x += (uint32_t)fr) { int a = by == 2 ? (int16_t)w(q + x) : (int8_t)d[q + x] * 256; if (est) a = (a + (by == 2 ? (int16_t)w(q + x + 2) : (int8_t)d[q + x + 1] * 256)) / 2; s.d.push_back((int16_t)a); }
        p = q + t; s.li = (int)(li / (uint32_t)fr); s.ll = (int)(ll / (uint32_t)fr); s.laco = s.ll > 2 ? lt ? 2 : 1 : 0; double r = rn + 12 * log2((c2 ? c2 : 8363) / 8363.0); s.rel = (int)std::floor(r + .5); s.fina = std::max(-128, std::min(127, (int)std::lround((r - s.rel) * 128))); if (in.s.size() < 16) in.s.push_back(s);
      }
      for (auto& x : in.mapa) if (x >= in.s.size()) x = 0; m.ins.push_back(in);
    }
  }
  while (!m.ins.empty() && m.ins.back().s.empty()) m.ins.pop_back(); if (m.ins.size() > 128) m.ins.resize(128); if (m.pad.empty()) return false; for (auto& o : m.ord) if (o >= (int)m.pad.size()) o = 0;
  // a posição de cada canal vai na primeira linha, onde houver lugar
  XPad& a = m.pad[(size_t)m.ord[0]]; for (int t = 0; t < m.nc; t++) { XCel& c = a.c[(size_t)t]; if (!c.f && !c.p && pan[(size_t)t] != 128) { c.f = 8; c.p = (uint8_t)pan[(size_t)t]; } }
  saida = fazXM(m); return true;
}
// ── portas de entrada (rgy.cpp) ──
const char* RGO_EXT = " pac ssmith mtp ntg xrns amad fxm skm madk mad bbsong uni ";
bool rgo_converte(const uint8_t* d, int n, std::vector<uint8_t>& o, std::string& sis) { if (skm(d, n, o)) { sis = "Skale Tracker"; return true; } if (mad(d, n, o)) { sis = "PlayerPRO"; return true; } return false; }
Eng* rgo_abrir(const std::string& nome, const uint8_t* d, int n) {
  { auto* e = new PacEng(); if (e->abrir(d, n)) return e; delete e; } if (n > 6 && !memcmp(d, "BBSONG", 6)) { auto* e = new BeepEng(); if (e->abrir(d, n)) return e; delete e; return nullptr; } { auto* e = new UniEng(); if (e->abrir(d, n)) return e; delete e; } { auto* e = new MonoEng(); if (e->abrir(d, n)) return e; delete e; } { auto* e = new FxmEng(); if (e->abrir(d, n)) return e; delete e; }
  { auto* e = new MtpEng(); if (e->abrir(nome, d, n)) return e; delete e; } if (n > 4 && !memcmp(d, "PK\3\4", 4)) { auto* e = new XrnsEng(); if (e->abrir(d, n)) return e; delete e; } return nullptr;
}
