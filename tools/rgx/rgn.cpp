// Registro Gamer — mais formatos raros, com a mesma interface do rgx (rgx_eng.h):
//   FMP do PC-98 (98fmplayer, Takamichi Horikawa; BSD 2-Clause) .......... rgn/fmp
//   PreTracker do Amiga (Chris 'platon42' Hodges, Daniel Collin; MIT) .... rgn/prt
//   Euphony do FM Towns (tocador próprio, sobre o YM2612 da libopna; formato conforme o eupplayer de Tomoaki Hayasaka)
//   SGC (Master System, Game Gear, ColecoVision; tocador próprio com kmz80, emu76489 e emu2413)
//   TFMX do Atari ST, de Jochen Hippel (escrito a partir do replay comentado por Franck Charlet; BSD 2-Clause)
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgx_eng.h"
#include <algorithm>
#include <cmath>
#include "rgn/sjis.h"
#include "atari/ym2149c.h"
#include "z80/rgz80ren.h"
#include "z80/kmz80/kmz80.h"
extern "C" {
#include "emu76489.h"
}
#ifdef RGX_COM_KSS   // no programa o emu2413 do libkss tem prefixo próprio (o Game Music Emu traz outro)
#define OPLL_new kss_OPLL_new
#define OPLL_delete kss_OPLL_delete
#define OPLL_reset kss_OPLL_reset
#define OPLL_writeIO kss_OPLL_writeIO
#define OPLL_calc kss_OPLL_calc
#define OPLL_setMask kss_OPLL_setMask
#define OPLL_setQuality kss_OPLL_setQuality
#endif
extern "C" {
#include "emu2413.h"
#include "fmdriver/fmdriver.h"
#include "fmdriver/ppz8.h"
#include "libopna/opna.h"
#include "libopna/opnatimer.h"
#include "common/fmplayer_file.h"
#include "common/fmplayer_common.h"
#include "rgn/prt/pretracker.h"
unsigned opna_timer_tick(struct opna_timer* timer); unsigned opna_timer_mix_tick(struct opna_timer* timer, int16_t* buf, unsigned maxsamples);
float rg_fmp_ganho[20] = { 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1 };
extern float rg_prt_ganho[4]; extern void (*rg_prt_voz)(int, bool, const float*, unsigned, const float*, unsigned, double, float);
}
extern "C" {   // sc68 (Benjamin Gerard; GPL 3)
#include "sc68/sc68.h"
#include "sc68/file68_features.h"
extern void (*rg_sc68_ym)(int, int, unsigned); extern void (*rg_sc68_paula)(int, int); extern float rg_sc68_ganho[4]; extern int rg_sc68_ganhos;
}
#include "rgn_sc68.h"
static const uint8_t ROMR[] =
#include "rgn/ym2608rom.inc"
;
extern float rg_ym_ganho[3]; extern bool rg_ym_ganhos;
const std::vector<uint8_t>* rgy_acha(const char* nome); void rgy_falta(const std::string& nome);
void rgy_voz_float(int v, bool nova, const float* a, unsigned na, const float* r, unsigned nr, double hz, float vol);   // rgy.cpp

// texto Shift-JIS (PC-98, FM Towns) → UTF-8; tira os códigos de controle e as sequências ANSI
static std::string utf(uint32_t u) { std::string o; if (u < 0x80) o += (char)u; else if (u < 0x800) { o += (char)(0xC0 | u >> 6); o += (char)(0x80 | (u & 63)); } else { o += (char)(0xE0 | u >> 12); o += (char)(0x80 | (u >> 6 & 63)); o += (char)(0x80 | (u & 63)); } return o; }
static std::string sjis(const char* c, size_t n = 4096) {
  std::string o; const uint8_t* p = (const uint8_t*)c; if (!p) return o;
  for (size_t i = 0; i < n && p[i]; i++) {
    int a = p[i];
    if (a == 0x1B && i + 1 < n && p[i + 1] == '[') { i += 2; while (i < n && p[i] && !(p[i] >= 0x40 && p[i] < 0x7F)) i++; if (i >= n || !p[i]) break; continue; }
    if (a < 0x20) { if (!o.empty() && o.back() != ' ') o += ' '; } else if (a < 0x7F) o += (char)a; else if (a >= 0xA1 && a <= 0xDF) o += utf(0xFF61 + a - 0xA1);
    else if (((a >= 0x81 && a <= 0x9F) || (a >= 0xE0 && a <= 0xEF)) && i + 1 < n && p[i + 1] >= 0x40) {
      int b = p[++i], r = (a - (a >= 0xE0 ? 0xC1 : 0x81)) * 2, k; if (b >= 0x9F) { r++; k = b - 0x9F; } else k = b - 0x40 - (b > 0x7F);
      size_t q = (size_t)r * 94 + k; uint32_t u = q < sizeof SJIS_T / 2 ? SJIS_T[q] : 0; o += u == 0x3000 ? " " : u ? utf(u) : "?";
    }
  }
  while (!o.empty() && o.back() == ' ') o.pop_back(); while (!o.empty() && o[0] == ' ') o.erase(0, 1); return o;
}

// passa da taxa do chip para a do player (sinc de 16 pontos, 128 fases)
struct Taxa {
  double passo = 1, fase = 0; float tab[129][16]; float h[2][32] = {}; int p = 0;
  void ini(double de, double para) {
    passo = de / para; fase = 0; p = 0; memset(h, 0, sizeof h); double c = std::min(1.0, para / de) * 0.95;
    for (int f = 0; f <= 128; f++) { double s = 0; for (int i = 0; i < 16; i++) { double x = i - 7 - f / 128.0, w = 0.5 + 0.5 * cos(M_PI * x / 8.5), y = fabs(x) < 1e-9 ? c : sin(M_PI * x * c) / (M_PI * x); tab[f][i] = (float)(y * std::max(0.0, w)); s += tab[f][i]; } for (int i = 0; i < 16; i++) tab[f][i] /= (float)s; }
  }
  void poe(float l, float r) { h[0][p] = h[0][p + 16] = l; h[1][p] = h[1][p + 16] = r; p = (p + 1) & 15; }
  template <class F> void sai(int16_t* st, int n, F puxa) {   // puxa(l, r): a próxima amostra do chip
    for (int i = 0; i < n; i++) {
      while (fase >= 1) { float l = 0, r = 0; puxa(l, r); poe(l, r); fase -= 1; }
      const float* t = tab[(int)(fase * 128 + .5)]; float a = 0, b = 0; for (int k = 0; k < 16; k++) { a += h[0][p + k] * t[k]; b += h[1][p + k] * t[k]; }
      st[i * 2] = (int16_t)std::max(-32768.f, std::min(32767.f, a)); st[i * 2 + 1] = (int16_t)std::max(-32768.f, std::min(32767.f, b)); fase += passo;
    }
  }
};

// duração pelo que a música escreve no chip: um resumo de cada quadro; quando o fim repete um trecho inteiro de antes, achou o laço
static Info acharLaco(const std::vector<uint32_t>& h, double fps) {
  Info i; int N = (int)h.size(); for (int p = (int)(fps * 4); p < N * 3 / 4; p++) {
    if (h[N - 1] != h[N - 1 - p]) continue; int k = 0; while (N - 1 - k - p >= 0 && h[N - 1 - k] == h[N - 1 - k - p]) k++;
    if (k < std::max((int)(fps * 25), p / 2)) continue; int s = N - k - p; i.intro = s * 1000.0 / fps; i.loop = p * 1000.0 / fps; if (i.intro < 1500 && s < p) { i.intro = 0; }
    i.dur = (s + p) * 1000.0 / fps; if (!i.intro) i.loop = i.dur; i.hasLoop = true; return i; }
  // parou de escrever: acabou ali
  int f = N; while (f > 1 && h[f - 1] == h[f - 2]) f--; if (N - f > fps * 20 && f > fps) i.dur = f * 1000.0 / fps; return i;
}
static void junta(uint32_t& h, uint32_t v) { h = (h ^ v) * 16777619u; h ^= h >> 15; }

// ───────────────────────── FMP (PC-98) ─────────────────────────
extern "C" {
void* fmplayer_fileread(const void*, const char* pcm, const char* ext, size_t maxn, size_t* n, enum fmplayer_file_error* err) {
  std::string nome = pcm ? std::string(pcm) + ext : "*musica*"; auto* v = rgy_acha(pcm ? nome.c_str() : "\x01musica");
  if (!v) { if (pcm) rgy_falta(nome); if (err) *err = FMPLAYER_FILE_ERR_NOTFOUND; return nullptr; }
  if (maxn && v->size() > maxn) { if (err) *err = FMPLAYER_FILE_ERR_BADFILE_SIZE; return nullptr; }
  void* p = malloc(v->size() + 1); if (p) memcpy(p, v->data(), v->size()); *n = v->size(); return p;
}
char* fmplayer_path_filename_sjis(const void*) { return (char*)calloc(1, 4); }
void* fmplayer_path_dup(const void*) { return calloc(1, 4); }
bool fmplayer_drum_rom_load(struct opna_drum* d) { if (sizeof ROMR < OPNA_ROM_SIZE) return false; opna_drum_set_rom(d, (void*)ROMR); return true; }
}
static const int RFM = 55467;
struct FmpMaq { struct opna op; struct opna_timer tm; struct ppz8 pz; struct fmdriver_work w; uint8_t ram[1 << 18]; };
static void (*fmpEscreve)(struct fmdriver_work*, unsigned, unsigned);
static void fmpAnota(struct fmdriver_work* w, unsigned a, unsigned d) { static unsigned u27; if (PR.ativo && (a < 0x24 || a > 0x27 || (a == 0x27 && (d & 0xC0) != u27))) { if (a == 0x27) u27 = d & 0xC0; PR.reg(110, (int)a, (int)(a == 0x27 ? d & 0xC0 : d & 255)); } fmpEscreve(w, a, d); }
// PPZ8: as 8 vozes de amostra; cada chamada também vira registro
static const float PPZ_PAN[10] = { 64, 0, 16, 32, 48, 64, 80, 96, 112, 127 };
static double ppzHz(struct ppz8* p, int c) { auto& k = p->channel[c]; auto& v = p->buf[k.voice >> 7].voice[k.voice & 127]; return (double)k.freq * v.origfreq / 32768; }
static void pzToca(struct ppz8* p, uint8_t c, uint8_t v) {
  ppz8_functbl.channel_play(p, c, v); if (!PR.ativo || c > 7) return; auto& k = p->channel[c]; auto& b = p->buf[v >> 7]; if (!b.data) return;
  uint32_t a = (uint32_t)(k.ptr >> 16), e = std::min((uint32_t)(k.endptr >> 16), b.buflen); if (e <= a) return;
  static std::map<uint64_t, std::vector<int8_t>> C; auto& am = C[(uint64_t)a << 32 | (uint64_t)e << 1 | (v >> 7)]; am.resize(e - a); for (uint32_t i = a; i < e; i++) am[i - a] = (int8_t)(b.data[i] >> 8);
  double hz = ppzHz(p, c); if (hz > 0) PR.taxa(c, hz);
  bool la = k.loopstartptr != (uint64_t)-1; uint32_t ls = la ? (uint32_t)(k.loopstartptr >> 16) - a : 0, le = la && k.loopendptr != (uint64_t)-1 ? (uint32_t)(k.loopendptr >> 16) - a : e - a; if (la && (le > e - a || ls + 4 >= le)) la = le <= e - a ? false : (le = e - a, ls + 4 < le);
  PR.toca(c, am.data(), e - a, false); if (la) PR.fila(c, am.data() + ls, le - ls);
}
static void pzPara(struct ppz8* p, uint8_t c) { ppz8_functbl.channel_stop(p, c); if (PR.ativo) PR.cala(c); }
static void pzVol(struct ppz8* p, uint8_t c, uint8_t v) { ppz8_functbl.channel_volume(p, c, v); if (PR.ativo && v < 16) PR.volume(c, v ? pow(2, (v - 15) / 2.0) : 0); }
static void pzFreq(struct ppz8* p, uint8_t c, uint32_t f) { ppz8_functbl.channel_freq(p, c, f); if (PR.ativo && c < 8) { double hz = ppzHz(p, c); if (hz > 0) PR.taxa(c, hz); } }
static void pzPan(struct ppz8* p, uint8_t c, uint8_t v) { ppz8_functbl.channel_pan(p, c, v); if (PR.ativo && v < 10) PR.pan(c, (int)PPZ_PAN[v]); }
static struct ppz8_functbl PZT;
class FmpEng : public Eng, public RipEng {
  std::unique_ptr<FmpMaq> m; struct fmplayer_file* f = nullptr; Taxa tx; std::vector<int16_t> b; size_t bi = 0; uint32_t mudo = 0; Info inf; bool temInf = false, fim = false; std::string tit, com;
  void aplica() { unsigned a = 0; for (int i = 0; i < 9; i++) if (mudo >> i & 1) a |= 1u << i; if (mudo >> 9 & 1) a |= LIBOPNA_CHAN_DRUM_ALL; if (mudo >> 10 & 1) a |= LIBOPNA_CHAN_ADPCM; opna_set_mask(&m->op, a); ppz8_set_mask(&m->pz, mudo >> 11 & 255); }
  bool carrega() {
    if (f) fmplayer_file_free(f); enum fmplayer_file_error e = FMPLAYER_FILE_ERR_OK; f = fmplayer_file_alloc("", &e); if (!f || f->type != FMPLAYER_FILE_TYPE_FMP) return false;
    m.reset(new FmpMaq()); fmplayer_init_work_opna(&m->w, &m->pz, &m->op, &m->tm, m->ram); m->op.ssg.ymf288 = false; /* SSG do OPNA, com o filtro de banda (o do YMF288 chia) */ fmpEscreve = m->w.opna_writereg; m->w.opna_writereg = fmpAnota; ppz8_set_interpolation(&m->pz, PPZ8_INTERP_LINEAR);
    PZT = ppz8_functbl; PZT.channel_play = pzToca; PZT.channel_stop = pzPara; PZT.channel_volume = pzVol; PZT.channel_freq = pzFreq; PZT.channel_pan = pzPan; m->w.ppz8_functbl = &PZT;
    fmplayer_file_load(&m->w, f, 1); return true;
  }
public:
  ~FmpEng() { if (f) fmplayer_file_free(f); for (auto& g : rg_fmp_ganho) g = 1; }
  bool abrir() { if (!carrega()) return false; if (m->w.get_comment) { const char* c = m->w.get_comment(&m->w, 0); tit = sjis(c); } return true; }
  bool start(int) override { if (!carrega()) return false; fim = false; b.clear(); bi = 0; tx.ini(RFM, RATE); aplica(); return true; }
  void render(int16_t* st, int n) override {
    tx.sai(st, n, [&](float& l, float& r) {
      if (bi >= b.size()) { b.assign(512, 0); unsigned k = opna_timer_mix_tick(&m->tm, b.data(), 256); if (!k) k = 256; b.resize(k * 2); bi = 0; if (!m->w.playing) fim = true; }
      l = b[bi]; r = b[bi + 1]; bi += 2; });
  }
  Info info(int) override {
    if (temInf) return inf; temInf = true; bool at = PR.ativo; PR.ativo = false; if (!carrega()) return inf; int64_t q = 0, a = -1; const int64_t lim = (int64_t)RFM * 60 * 20;
    while (q < lim) { unsigned k = opna_timer_tick(&m->tm); if (!k) break; q += k; if (!m->w.playing) { if (a < 0) inf.dur = q * 1000.0 / RFM; break; }
      if (a < 0 && m->w.loop_cnt >= 1) a = q; else if (a >= 0 && m->w.loop_cnt >= 2) { double l = (q - a) * 1000.0 / RFM, d = a * 1000.0 / RFM; inf.dur = d; inf.hasLoop = true; inf.loop = std::min(l, d); inf.intro = d - inf.loop < 60 ? 0 : d - inf.loop; if (!inf.intro) inf.loop = d; break; } }
    if (inf.dur < 0 && a >= 0) inf.dur = a * 1000.0 / RFM; PR.ativo = at; return inf;
  }
  bool rip(int, double seg) override {
    m.reset(); PR.comeca(); PR.chipPcm = 2; PR.reg(109, 110, 7987200); for (int i = 0; i < 6; i++) PR.reg(110, 0xB4 + (i < 3 ? i : 0x100 + i - 3), 0xC0);   // (o chip liga com os dois lados abertos)
    if (!carrega()) { PR.termina(); return false; }
    int64_t q = 0, z = (int64_t)(seg * RFM); int16_t x[512]; while (q < z && m->w.playing) { memset(x, 0, sizeof x); unsigned k = opna_timer_mix_tick(&m->tm, x, 256); if (!k) break; q += k; PR.t = (double)q / RFM; }
    PR.termina(); double t0 = -1; for (size_t i = 0; i < PR.log.size(); i += 4) { if (t0 < 0 && PR.log[i] > 0) t0 = PR.log[i]; PR.log[i] = std::max(0.0, PR.log[i] - std::max(0.0, t0)); }   // a primeira interrupção vira o tempo zero (as linhas caem certas)
    return start(0);
  }
  int voices() override { return f && f->driver.fmp.ppz_name[0] ? 19 : 11; }
  std::string voiceName(int i) override { static const char* nm[] = { "FM 1", "FM 2", "FM 3", "FM 4", "FM 5", "FM 6", "SSG 1", "SSG 2", "SSG 3", "Ritmo", "ADPCM" }; return i < 11 ? nm[i] : "PPZ8 " + std::to_string(i - 10); }
  std::string group() override { return "YM2608 (OPNA)"; }
  void mute(uint32_t x) override { mudo = x; if (m) aplica(); }
  void ganho(int i, float g) override { if (i >= 0 && i < 19) rg_fmp_ganho[i] = g; }
  std::string title() override { return tit; }
  std::string system() override { return "PC-98 (FMP)"; }
  bool ended() override { return fim; }
};

// ───────────────────────── Euphony (FM Towns) ─────────────────────────
// Eventos de 6 bytes (nota: 12, com a duração), 32 trilhas que apontam para canais; cada canal tem uma ou mais vozes do
// YM2612 (6) e do RF5C68 (8). Os timbres vêm do .fmb e as amostras do .pmb.
class EupEng : public Eng, public RipEng {
  struct Som { std::vector<int8_t> d; int id = 0, ls = 0, ll = 0, hz = 0, nota = 60; };
  struct Env { int tl = 127, ar = 0, dr = 127, sl = 127, sr = 127, rr = 0, raiz = 0; };
  struct Ins { int div[8], sid[8]; Env env[8]; };
  struct Voz { bool fm = true; int hw = 0, canal = 0, prog = 0, vol = 127, vel = 0, nota = -1, gate = 0, pan = 64, bend = 0x2000; const Som* s = nullptr; Env e; int est = 0; double niv = 0, base = 0, tick = 0, fase = 0, passo = 0; };
  std::vector<uint8_t> d; const uint8_t* p = nullptr; const uint8_t* z = nullptr; uint8_t fmb[128][48]; std::vector<Som> sons; std::vector<Ins> inst; std::vector<Voz> vz; int ultima[16]; int canal[32];
  std::unique_ptr<struct opna> op; Taxa tx; double resta = 0, tam = 0; int passoT = 0, tempo = 120; bool fim = false; uint32_t mudo = 0; float gan[14]; Info inf; bool temInf = false; double tClk = 0;
  static constexpr double CLK = 8000000, TX = CLK / 144;
  static int u16(const uint8_t* a) { return a[0] | a[1] << 8; } static uint32_t u32(const uint8_t* a) { return a[0] | a[1] << 8 | a[2] << 16 | (uint32_t)a[3] << 24; }
  std::string nomeArq(int o, const char* e) { std::string s; for (int i = 0; i < 8 && d[o + i]; i++) s += (char)d[o + i]; while (!s.empty() && s.back() == ' ') s.pop_back(); return s.empty() ? s : s + e; }
  void w(int r, int v) { opna_writereg(op.get(), (unsigned)r, (unsigned)v); if (PR.ativo) PR.reg(111, r, v); }
  int rc(const Voz& v) { return v.hw < 3 ? v.hw : 0x100 | (v.hw - 3); }
  void timbre(Voz& v) {
    const uint8_t* t = fmb[v.prog & 127]; int c = rc(v); for (int i = 0; i < 4; i++) { w(0x30 + 4 * i + c, t[8 + i] & 0x7F); w(0x50 + 4 * i + c, t[16 + i] & 0xDF); w(0x60 + 4 * i + c, t[20 + i] & 0x9F); w(0x70 + 4 * i + c, t[24 + i] & 31); w(0x80 + 4 * i + c, t[28 + i]); }
    w(0xB0 + c, t[32] & 0x3F); panFm(v); forca(v);
  }
  void panFm(Voz& v) { w(0xB4 + rc(v), (v.pan < 0x20 ? 0x80 : v.pan < 0x60 ? 0xC0 : 0x40) | (fmb[v.prog & 127][33] & 0x37)); }
  void forca(Voz& v) {
    static const uint8_t port[8] = { 8, 8, 8, 8, 12, 14, 14, 15 }; const uint8_t* t = fmb[v.prog & 127]; int c = rc(v), q = port[t[32] & 7], x = (127 - v.vel) / 4 + (127 - v.vol);
    for (int i = 0; i < 4; i++) w(0x40 + 4 * i + c, std::min(127, (t[12 + i] & 127) + (q >> i & 1 ? std::max(0, x) : 0)));
  }
  void altura(Voz& v) {
    double hz = 440 * pow(2, (v.nota - 69) / 12.0 + (v.bend - 0x2000) / 8192.0); int b = 0; double f = hz * 144 * 1048576 * 2 / CLK; while (f >= 2048 && b < 7) { f /= 2; b++; } int n = std::min(2047, (int)(f + .5)), c = rc(v);
    w(0xA4 + c, b << 3 | n >> 8); w(0xA0 + c, n & 255);
  }
  void passoPcm(Voz& v) { if (!v.s) return; double hz = v.s->hz * (1000.0 / 0x62) * pow(2, (v.nota - (v.s->nota - v.e.raiz)) / 12.0 + (v.bend - 0x2000) / 8192.0 / 6); v.passo = hz / TX; if (PR.ativo && hz > 0) PR.taxa(v.hw, hz); }
  void volPcm(Voz& v) { if (PR.ativo) PR.volume(v.hw, v.vel / 127.0 * v.niv / 127 * v.vol / 127); }
  void nota(int ch, int n, int vel, int gate) {
    std::vector<int> q; for (size_t i = 0; i < vz.size(); i++) if (vz[i].canal == ch) q.push_back((int)i); if (q.empty() || !vel) return;
    int& u = ultima[ch]; u = u + 1 < (int)q.size() ? u + 1 : 0; Voz& v = vz[q[u]]; v.nota = n; v.vel = vel; v.gate = gate;
    if (v.fm) { int k = v.hw < 3 ? v.hw : v.hw + 1; w(0x28, k); forca(v); altura(v); w(0x28, 0xF0 | k); return; }
    v.s = nullptr; v.est = 0; if (v.prog >= (int)inst.size()) return; const Ins& I = inst[v.prog]; int k = 0; while (k < 7 && n > I.div[k]) k++;
    for (auto& s : sons) if (s.id == I.sid[k]) v.s = &s; if (!v.s || v.s->d.empty()) { v.s = nullptr; return; }
    v.e = I.env[k]; v.est = 1; v.niv = v.e.ar ? 0 : v.e.tl; v.tick = 0; v.fase = 0; passoPcm(v); volPcm(v);
    if (PR.ativo) { PR.toca(v.hw, v.s->d.data(), (unsigned)v.s->d.size(), false); if (v.s->ll > 0) PR.fila(v.hw, v.s->d.data() + v.s->ls, (unsigned)v.s->ll); }
  }
  void solta(Voz& v) { if (v.fm) w(0x28, v.hw < 3 ? v.hw : v.hw + 1); else if (v.est) { v.est = 4; v.base = v.niv; v.tick = 0; } }
  // envelope das amostras: tempos em unidades de 10 ms (o da sustentação, 20 ms), nível de 0 a 127
  void envelope(Voz& v, double dt) {
    if (!v.est) return; v.tick += dt * 1000; const Env& e = v.e; auto vai = [&](double de, double ate, double ms, int lim) { return ms == 0 ? ate : ms >= lim ? de : de + (ate - de) * std::min(1.0, v.tick / ms); };
    if (v.est == 1) { v.niv = vai(0, e.tl, e.ar * 10, 1270); if (v.niv >= e.tl) { v.niv = e.tl; v.est = 2; v.tick = 0; } }
    else if (v.est == 2) { v.niv = vai(e.tl, e.sl, e.dr * 10, 1270); if (v.niv <= e.sl) { v.niv = e.sl; v.est = 3; v.tick = 0; } }
    else if (v.est == 3) v.niv = vai(e.sl, 0, e.sr * 20, 2540); else v.niv = vai(v.base, 0, e.rr * 10, 1270);
    if (v.est >= 3 && v.niv <= 0) { v.niv = 0; v.est = 0; if (PR.ativo) PR.cala(v.hw); return; }
    volPcm(v);
  }
  void evento() {   // um passo (1/96 de semínima)
    for (auto& v : vz) if (v.gate > 0 && --v.gate == 0) solta(v);
    while (!fim) {
      if (p + 6 > z) { fim = true; break; } int c = p[0], tr = p[1] & 31;
      if (c < 0x80 || c == 0xFF || c == 0xF0 || c == 0xF7 || (c & 0xF0) == 0x80 || (c & 0xF0) == 0xA0 || (c & 0xF0) == 0xD0 || (c > 0xF2 && c < 0xF8) || c == 0xF1 || (c > 0xF8 && c < 0xFD)) {
        if (c == 0xF0) { while (p + 6 <= z) { bool f7 = false; for (int i = 0; i < 6; i++) f7 |= p[i] == 0xF7; p += 6; if (f7) break; } } else p += 6; continue; }
      if (p[2] + 0x80 * p[3] > passoT) break; int ch = canal[tr] & 15;
      switch (c & 0xF0) {
        case 0x90: if (p + 12 > z) { fim = true; break; } if ((p[6] & 0xF0) == 0x80) { if (canal[tr] < 16) nota(ch, p[4] & 127, p[5] & 127, p[7] + 16 * p[8] + 256 * p[9] + 4096 * p[10]); p += 12; } else p += 6; break;
        case 0xB0: for (auto& v : vz) if (v.canal == ch) { if (p[4] == 7) { v.vol = p[5] & 127; if (v.fm) forca(v); else volPcm(v); } else if (p[4] == 10 || p[4] == 42) { v.pan = p[5] & 127; if (v.fm) panFm(v); else if (PR.ativo) PR.pan(v.hw, v.pan); } } p += 6; break;
        case 0xC0: for (auto& v : vz) if (v.canal == ch) { v.prog = p[4] & 127; if (v.fm) timbre(v); } p += 6; break;
        case 0xE0: for (auto& v : vz) if (v.canal == ch) { v.bend = p[4] + (p[5] << 7); if (v.nota >= 0) { if (v.fm) altura(v); else passoPcm(v); } } p += 6; break;
        default: if (c == 0xF2) { passoT = 0; p += 6; } else if (c == 0xF8) { tempo = 30 + p[4] + (p[5] << 7); p += 6; } else { fim = true; } break;
      }
    }
    passoT++;
  }
  double passo() { return 60.0 / (96.0 * std::max(1, tempo)) / 1.012; }   // (o temporizador do Euphony anda um pouco mais rápido: eupplayer)
  void zera() {
    p = d.data() + 2054; z = d.data() + d.size(); fim = false; passoT = 0; tempo = d[2053] + 30; resta = 0; vz.clear(); for (auto& u : ultima) u = -1;
    for (int i = 0; i < 32; i++) canal[i] = d[0x394 + i];
    for (int i = 0; i < 14; i++) { Voz v; v.fm = i < 6; v.hw = i < 6 ? i : i - 6; v.canal = d[0x6D4 + i]; v.vol = v.fm ? 127 : 100; v.prog = 0; vz.push_back(v); }
    op.reset(new struct opna); opna_reset(op.get()); w(0x29, 0x80); w(0x27, 0); for (auto& v : vz) if (v.fm) { w(0x28, v.hw < 3 ? v.hw : v.hw + 1); timbre(v); }
    if (PR.ativo) for (auto& v : vz) if (!v.fm) PR.pan(v.hw, 64); mute(mudo);
  }
  void amostra(float& l, float& r) {
    if (resta <= 0 && !fim) { evento(); resta += passo() * TX; for (auto& v : vz) if (!v.fm) envelope(v, passo()); } resta -= 1;
    int16_t b[2] = { 0, 0 }; opna_fm_mix(&op->fm, b, 1, nullptr, 0); double a = b[0], c = b[1];
    for (auto& v : vz) if (!v.fm && v.est && v.s) {
      size_t i = (size_t)v.fase; int n = (int)v.s->d.size(), fimL = v.s->ll > 0 ? v.s->ls + v.s->ll : n; double x = v.s->d[std::min((int)i, n - 1)], y = (int)i + 1 < fimL ? v.s->d[i + 1] : v.s->ll > 0 ? v.s->d[v.s->ls] : 0;
      x += (y - x) * (v.fase - i); x *= v.vel / 127.0 * v.niv / 127 * v.vol / 127 * 92 * gan[6 + v.hw] * (mudo >> (6 + v.hw) & 1 ? 0 : 1); a += x * std::min(1.0, (128 - v.pan) / 64.0); c += x * std::min(1.0, v.pan / 64.0);
      v.fase += v.passo; if (v.fase >= fimL) { if (v.s->ll > 0) while (v.fase >= fimL) v.fase -= v.s->ll; else { v.est = 0; if (PR.ativo) PR.cala(v.hw); } }
    }
    l = (float)a; r = (float)c;
  }
public:
  EupEng() { for (auto& g : gan) g = 1; }
  ~EupEng() { for (auto& g : rg_fmp_ganho) g = 1; }
  bool abrir(const uint8_t* b, int n) {
    if (n < 2066) return false; int32_t t = (int32_t)u32(b + 2048); if (t < 0 || (n - t != 3598 && (t < 6 || t > n || n - t > 6000))) return false; d.assign(b, b + n);
    static const uint8_t pad[33] = { 32, 32, 32, 32, 32, 32, 32, 32, 17, 33, 10, 17, 25, 10, 57, 0, 154, 152, 218, 216, 15, 12, 7, 12, 0, 5, 3, 5, 38, 40, 70, 40, 20 };
    memset(fmb, 0, sizeof fmb); for (auto& x : fmb) { memcpy(x, pad, 33); x[33] = 0xC0; }
    std::string f = nomeArq(0x6E2, ".fmb"), g = nomeArq(0x6EA, ".pmb");
    if (!f.empty()) { if (auto* v = rgy_acha(f.c_str())) { for (size_t k = 0; k < 128 && 8 + 48 * (k + 1) <= v->size(); k++) memcpy(fmb[k], v->data() + 8 + 48 * k, 48); } else rgy_falta(f); }
    if (!g.empty()) { if (auto* v = rgy_acha(g.c_str())) {
        const uint8_t* q = v->data(); size_t N = v->size();
        for (int k = 0; k < 32 && 8 + 128 * (size_t)(k + 1) <= N; k++) { const uint8_t* a = q + 8 + 128 * k; Ins I; for (int j = 0; j < 8; j++) { I.div[j] = u16(a + 16 + 2 * j); I.sid[j] = (int)u32(a + 32 + 4 * j); const uint8_t* e = a + 64 + 8 * j; I.env[j] = { e[0], e[1], e[2], e[3], e[4], e[5], e[6] }; } inst.push_back(I); }
        size_t o = 8 + 128 * 32; while (o + 32 <= N && sons.size() < 128) {
          const uint8_t* a = q + o; Som s; s.id = (int)u32(a + 8); uint32_t c = u32(a + 12); s.ls = (int)u32(a + 16); s.ll = (int)u32(a + 20); s.hz = u16(a + 24) + (int16_t)u16(a + 26); s.nota = a[28]; if (c > N - o - 32) c = (uint32_t)(N - o - 32);
          s.d.resize(c); for (uint32_t i = 0; i < c; i++) { int x = a[32 + i]; s.d[i] = (int8_t)(x >= 0x80 ? x & 0x7F : -x); }
          if (s.ls < 0 || s.ls >= (int)c) s.ls = 0; if (s.ll < 0 || s.ll > (int)c - s.ls) s.ll = 0; if (s.ll > 0 && s.ls + s.ll < (int)c) s.d.resize((size_t)(s.ls + s.ll)); sons.push_back(s); o += 32 + (size_t)c; }
      } else rgy_falta(g); }
    return true;
  }
  bool start(int) override { zera(); tx.ini(TX, RATE); return true; }
  void render(int16_t* st, int n) override { for (int i = 0; i < 6; i++) rg_fmp_ganho[i] = gan[i]; tx.sai(st, n, [&](float& l, float& r) { amostra(l, r); }); }
  Info info(int) override {
    if (temInf) return inf; temInf = true; bool at = PR.ativo; PR.ativo = false; zera(); double t = 0; while (!fim && t < 3600) { evento(); t += passo(); }
    if (fim && t > 0.1) { inf.dur = t * 1000; inf.hasLoop = true; inf.loop = inf.dur; } PR.ativo = at; return inf;
  }
  bool ended() override { return false; }
  bool rip(int, double seg) override {
    PR.comeca(); size_t tot = 0; for (auto& s : sons) tot += s.d.size() + 1; PR.chipPcm = tot < 65000 ? 1 : 2; PR.reg(109, 111, (int)CLK); zera(); double t = 0;
    while (!fim && t < seg) { PR.t = t; evento(); for (auto& v : vz) if (!v.fm) { envelope(v, passo()); if (v.est && v.s && !v.s->ll) { v.fase += v.passo * passo() * TX; if (v.fase >= v.s->d.size()) { v.est = 0; PR.cala(v.hw); } } } t += passo(); }
    PR.t = t; PR.termina(); return start(0);
  }
  int voices() override { return 14; }
  std::string voiceName(int i) override { return (i < 6 ? "FM " : "PCM ") + std::to_string(i < 6 ? i + 1 : i - 5); }
  std::string group() override { return "YM2612 + RF5C68"; }
  void mute(uint32_t m) override { mudo = m; if (op) opna_set_mask(op.get(), m & 63); }
  void ganho(int i, float g) override { if (i >= 0 && i < 14) gan[i] = g; }
  std::string title() override { return sjis((const char*)d.data(), 32); }
  std::string author() override { return sjis((const char*)d.data() + 32, 8); }
  std::string system() override { return "FM Towns (Euphony)"; }
};

// ───────────────────────── SGC (Master System, Game Gear, ColecoVision) ─────────────────────────
class SgcEng : public Eng, public RipEng {
  std::vector<uint8_t> rom; int nb = 0, tipo = 0, load = 0, ini = 0, toc = 0, sp = 0, rst[7], map0[4], pri = 0, mx = 0, se1 = 0, se2 = 0; bool pal = false, usaFm = false; std::string tit, aut;
  uint8_t ram[0x2000], bios[0x2000]; int bk[4]; bool ramA = false; KMZ80_CONTEXT c; SNG* sng = nullptr; OPLL* fm = nullptr; double clk = 3579545, acc = 0, qd = 0; int regFm = 0; uint32_t mudo = 0; float gan[13]; int fxs = 1;
  uint8_t ler(uint32_t a) {
    a &= 0xFFFF; if (tipo == 2) return a < 0x2000 ? bios[a] : a >= 0x6000 && a < 0x8000 ? ram[a & 0x3FF] : a >= 0x8000 && a - 0x8000 < rom.size() ? rom[a - 0x8000] : 0xFF;
    if (a < 0x400) return bios[a]; if (a >= 0xFFFC) return (uint8_t)bk[a & 3]; if (a >= 0xC000 || (ramA && a >= 0x8000)) return ram[a & 0x1FFF]; size_t o = (size_t)(bk[(a >> 14) + 1] % nb) * 0x4000 + (a & 0x3FFF); return o < rom.size() ? rom[o] : 0;
  }
  void esc(uint32_t a, int v) {
    a &= 0xFFFF; if (tipo == 2) { if (a >= 0x6000 && a < 0x8000) ram[a & 0x3FF] = (uint8_t)v; return; }
    if (a >= 0xFFFC) { bk[a & 3] = v & 255; if (a == 0xFFFC) ramA = v & 8; } if (a >= 0xC000 || (ramA && a >= 0x8000)) ram[a & 0x1FFF] = (uint8_t)v;
  }
  void porta(int a, int v) {
    if (medindo) { junta(resumo, (uint32_t)((a & 255) << 8 | v)); return; }
    a &= 255; if (tipo == 2 ? a >= 0xE0 : (a & 0xC0) == 0x40) { SNG_writeIO(sng, (uint32_t)v); if (PR.ativo) PR.reg(112, 0, v); }
    else if (tipo == 1 && a == 6) { SNG_writeGGIO(sng, (uint32_t)v); if (PR.ativo) PR.reg(112, 1, v); }
    else if (tipo == 0 && (a & 0xFE) == 0xF0) { OPLL_writeIO(fm, (uint32_t)(a & 1), (uint8_t)v); if (!(a & 1)) regFm = v; else { usaFm = true; if (PR.ativo) PR.reg(113, regFm, v); } }
  }
  static Uint32 rd(void* u, Uint32 a) { return ((SgcEng*)u)->ler(a); } static void wr(void* u, Uint32 a, Uint32 v) { ((SgcEng*)u)->esc(a, (int)v); }
  static Uint32 ior(void*, Uint32) { return 0xFF; } static void iow(void* u, Uint32 a, Uint32 v) { ((SgcEng*)u)->porta((int)a, (int)v); } static Uint32 bus(void*, Uint32) { return 0x38; }
  void chama(int pc) { bios[0] = 0xCD; bios[1] = pc & 255; bios[2] = (uint8_t)(pc >> 8); bios[3] = 0x76; bios[4] = 0x18; bios[5] = 0xFE; c.pc = 0; c.regs8[REGID_HALTED] = 0; }
  double quadro() { return pal ? 1.0 / 49.7015 : 1.0 / 59.9228; }
  void anda(double s) { acc += s * clk; if (c.regs8[REGID_HALTED]) { if (acc > 0) acc = 0; return; } while (acc > 0 && !c.regs8[REGID_HALTED]) { int k = (int)kmz80_exec(&c, 1); acc -= k > 0 ? k : 4; } }
public:
  SgcEng() { for (auto& g : gan) g = 1; }
  ~SgcEng() { if (sng) SNG_delete(sng); if (fm) OPLL_delete(fm); }
  bool abrir(const uint8_t* d, int n) {
    if (n < 0xA1 || memcmp(d, "SGC\x1A", 4)) return false; auto w = [&](int o) { return d[o] | d[o + 1] << 8; };
    pal = d[5] & 1; load = w(8); ini = w(10); toc = w(12); sp = w(14); for (int i = 0; i < 7; i++) rst[i] = w(0x12 + 2 * i); for (int i = 0; i < 4; i++) map0[i] = d[0x20 + i]; pri = d[0x24]; mx = d[0x25]; se1 = d[0x26]; se2 = d[0x27]; tipo = d[0x28];
    if (tipo > 2) return false; if (se1 < mx || se1 > se2 || !se1) se1 = se2 = 0; fxs = std::max(1, mx + (se1 ? se2 - se1 + 1 : 0)); auto s = [&](int o) { std::string t; for (int i = 0; i < 32 && d[o + i]; i++) t += (char)d[o + i]; return sjis(t.c_str()); }; tit = s(0x40); aut = s(0x60);
    int o = tipo == 2 ? load - 0x8000 : load; if (o < 0) return false; nb = std::max(3, ((n - 0xA0 + o) >> 14) + 1); rom.assign(tipo == 2 ? 0x8000 : (size_t)nb * 0x4000, 0); for (int i = 0xA0; i < n && (size_t)(o + i - 0xA0) < rom.size(); i++) rom[(size_t)(o + i - 0xA0)] = d[i];
    clk = pal ? 3546893 : 3579545; return true;
  }
  int tracks() override { return fxs; }
  bool start(int t) override {
    memset(ram, 0, sizeof ram); memset(bios, 0, sizeof bios); if (tipo == 2) memset(bios, 0xC9, sizeof bios); for (int i = 0; i < 4; i++) bk[i] = map0[i]; ramA = bk[0] & 8;
    if (tipo != 2) for (int i = 0; i < 7; i++) { bios[(i + 1) * 8] = 0xC3; bios[(i + 1) * 8 + 1] = rst[i] & 255; bios[(i + 1) * 8 + 2] = (uint8_t)(rst[i] >> 8); }
    if (sng) SNG_delete(sng); if (fm) OPLL_delete(fm); sng = SNG_new((uint32_t)clk, (uint32_t)RATE); SNG_set_quality(sng, 1); SNG_reset(sng); fm = OPLL_new((uint32_t)clk, (uint32_t)RATE); OPLL_reset(fm); for (int i = 0; i < 4; i++) { SNG_writeIO(sng, 0x9F | i << 5); if (PR.ativo) PR.reg(112, 0, 0x9F | i << 5); }
    memset(&c, 0, sizeof c); kmz80_reset(&c); c.user = this; c.memread = rd; c.memwrite = wr; c.ioread = ior; c.iowrite = iow; c.busread = bus; t = t < 0 || t >= fxs ? 0 : t; int m = (t + pri) % std::max(1, mx); if (t >= mx && se1) m = se1 + t - mx;
    c.regs8[REGID_A] = m & 255; c.regs8[REGID_H] = (Uint8)(m >> 8); c.sp = (Uint32)sp; c.regs8[REGID_IFF1] = c.regs8[REGID_IFF2] = 0; c.regs8[REGID_IMODE] = 1; c.regs8[REGID_M1CYCLE] = 1; chama(ini);
    for (int i = 0; i < 20000000 && !c.regs8[REGID_HALTED]; ) { int k = (int)kmz80_exec(&c, 1); i += k > 0 ? k : 4; } acc = 0; qd = 0; return true;
  }
  uint32_t resumo = 0; bool medindo = false; std::map<int, Info> dur;
  void tique() { if (c.regs8[REGID_HALTED]) chama(toc); }
  Info info(int t) override {   // 5 minutos sem som, só para achar o laço
    auto it = dur.find(t); if (it != dur.end()) return it->second; bool at = PR.ativo; PR.ativo = false; medindo = true; start(t); std::vector<uint32_t> h; double q = quadro(); int fr = (int)(300 / q);
    for (int i = 0; i < fr; i++) { resumo = 2166136261u; tique(); anda(q); h.push_back(resumo); } medindo = false; PR.ativo = at; return dur[t] = acharLaco(h, 1 / q);
  }
  void render(int16_t* st, int n) override {
    if (fm) OPLL_setMask(fm, (mudo >> 4) & 0x1FF);
    for (int i = 0; i < n; i++) {
      if (qd <= 0) { tique(); qd += quadro(); } qd -= 1.0 / RATE; anda(1.0 / RATE); int32_t o[2]; SNG_calc_stereo(sng, o); double l = 0, r = 0;
      for (int k = 0; k < 4; k++) { if (mudo >> k & 1) continue; double x = sng->ch_out[k] * gan[k]; if (tipo == 1) { if (sng->stereo >> (k + 4) & 1) l += x; if (sng->stereo >> k & 1) r += x; } else { l += x; r += x; } }
      if (usaFm) { double x = OPLL_calc(fm) * gan[4]; l += x; r += x; }
      st[i * 2] = (int16_t)std::max(-32768., std::min(32767., l)); st[i * 2 + 1] = (int16_t)std::max(-32768., std::min(32767., r));
    }
  }
  bool rip(int t, double seg) override {
    PR.comeca(); PR.reg(109, 112, (int)clk); PR.reg(109, 113, (int)clk); if (tipo == 2) PR.reg(109, 115, 1); start(t); double s = 0; while (s < seg) { PR.t = s; tique(); double q = quadro(); for (int i = 0; i < 16; i++) { anda(q / 16); PR.t = s + q * (i + 1) / 16; } s += q; } PR.termina(); return start(t);
  }
  int voices() override { return usaFm ? 13 : 4; }
  std::string voiceName(int i) override { return i < 3 ? "PSG " + std::to_string(i + 1) : i == 3 ? "Ruído" : "FM " + std::to_string(i - 3); }
  std::string group() override { return usaFm ? "SN76489 + YM2413" : "SN76489"; }
  void mute(uint32_t m) override { mudo = m; }
  void ganho(int i, float g) override { if (i >= 0 && i < 4) gan[i] = g; else if (i < 13) { gan[i] = g; } }
  std::string title() override { return tit; } std::string author() override { return aut; }
  std::string system() override { return tipo == 0 ? "Master System (SGC)" : tipo == 1 ? "Game Gear (SGC)" : "ColecoVision (SGC)"; }
};

// ───────────────────────── TFMX do Atari ST (Jochen Hippel) ─────────────────────────
class HipStEng : public Eng, public RipEng {
  struct Voz { int ini = 0, pos = 0, fim = 0, nota = 0, info = 0, vs = -1, vp = 0, fs = -1, fp = 0, tsom = 0, vc = 1, vv = 1, vw = 0, fw = 0, vibV = 0, vibP = 0, vibX = 0, vibD = 0, porV = 0, ruido = 0, ym = 0, pat = 0, patP = 0, modo = 2, fv = 0, tn = 0, vol = 0, vf = 0, porA = 0, aten = 0, esp = 0, espV = 0; bool voltou = false; } v[3];
  std::vector<uint8_t> d; int nf = 0, nv = 0, np = 0, ns = 0, tp = 64, nsub = 1, oF = 0, oV = 0, oP = 0, oT = 0, oS = 0, cont = 0, vel = 4, mix = 0, noise = 0; Ym2149c ym; double falta = 0; uint32_t mudo = 0; float gan[3] = { 1, 1, 1 }; std::map<int, double> dur; uint8_t ult[16]; int sub = 0; bool cs = false, lg = false; int passos = 0, conta = 0;   // cs: COSO, os mesmos dados compactados
  int b(int o) const { return o >= 0 && o < (int)d.size() ? d[(size_t)o] : 0; } static int s8(int x) { return (int8_t)x; }
  static int vazia(int i) { return i == 7 ? 0xE1 : i == 0 ? 1 : 0; }
  int fseq(const Voz& c, int i) const { return c.fs < 0 ? vazia(i) : b((cs ? pt(oF, c.fs) : oF + c.fs * 64) + i); } int w2(int o) const { return b(o) << 8 | b(o + 1); } int pt(int o, int n) const { return lg ? w2(o + n * 4) << 16 | w2(o + n * 4 + 2) : w2(o + n * 2); }   // (os COSO mais novos têm ponteiros de 32 bits)
  int vseq(const Voz& c, int i) const { return c.vs < 0 ? vazia(i) : b((cs ? pt(oV, c.vs) : oV + c.vs * 64) + 5 + i); }
  void w(int r, int x) { ym.WritePort(0, (uint8_t)r); ym.WritePort(2, (uint8_t)x); if (PR.ativo && (r == 13 || ult[r] != x)) PR.reg(114, r, x); ult[r] = (uint8_t)x; }
  void efeito(Voz& c, int e) { if ((e & 0xF0) == 0xF0) c.aten = e & 15; else if ((e & 0xF0) == 0xE0) vel = e & 15; }
  void instrumento(Voz& c, int in, int fsq) { int o = cs ? pt(oV, in) : oV + in * 64; c.vs = in; c.vp = 0; c.vc = c.vv = b(o); c.fs = fsq >= 0 ? fsq : b(o + 1); c.vibV = b(o + 2); c.vf = 0x40; c.vibP = c.vibX = b(o + 3); c.vibD = b(o + 4); c.fp = 0; c.fw = 0; c.vw = 0; }
  // COSO: linhas com espera (FD, FE), fim do trecho (FF); quem conta os passos é a voz A
  void linhaCoso(Voz& c, bool a) {
    if (--c.esp >= 0) return; c.esp = c.espV;
    for (int g = 0; g < 1000; g++) {
      int n = b(c.pat++);
      if (n == 0xFF) {
        if (a && --conta < 0) { conta = passos; for (auto& x : v) { x.pos = 0; x.voltou = true; } } int t = c.ini + c.pos; c.tn = s8(b(t + 1)); c.tsom = s8(b(t + 2)); efeito(c, b(t + 3)); c.pat = pt(oP, b(t)); c.pos += 12; continue; }
      if (n == 0xFE) { c.esp = c.espV = s8(b(c.pat++)); continue; }
      if (n == 0xFD) { c.esp = c.espV = s8(b(c.pat++)); return; }
      c.nota = n; int i = b(c.pat++); c.info = i; if (i & 0xE0) c.porV = s8(b(c.pat++)); c.porA = 0; if (!(n & 0x80)) instrumento(c, ((i & 0x1F) + c.tsom) & 0xFF, i & 0x40 ? c.porV & 255 : -1); return;
    }
  }
  void linha(Voz& c) {
    int a = c.pat + c.patP; bool passo = (b(a) & 0x7F) == 1 || (c.patP & 0xFFFF) == tp;
    if (passo) {
      int t = c.ini + c.pos; if (t >= c.fim) { c.pos = 0; t = c.ini; c.voltou = true; } int n = b(t); c.tn = s8(b(t + 1)); c.tsom = s8(b(t + 2)); efeito(c, b(t + 3));
      c.patP = 0; c.pat = oP + n * tp; c.pos += 12; a = c.pat;
    }
    int n = b(a), k = n & 0x7F;
    if (k) {
      c.porA = 0; c.nota = k; c.porV = s8(b((c.patP ? a : a + tp) - 1)); int i = b(a + 1); c.info = i;
      if (!(n & 0x80)) instrumento(c, ((i & 0x1F) + c.tsom) & 0xFF, -1);
    }
    c.patP += 2;
  }
  void voz(Voz& c, int& per, int& vol) {
    static const uint16_t F[96] = { 0xEEE, 0xE17, 0xD4D, 0xC8E, 0xBD9, 0xB2F, 0xA8E, 0x9F7, 0x967, 0x8E0, 0x861, 0x7E8, 0x777, 0x70B, 0x6A6, 0x647, 0x5EC, 0x597, 0x547, 0x4FB, 0x4B3, 0x470, 0x430, 0x3F4, 0x3BB, 0x385, 0x353, 0x323, 0x2F6, 0x2CB, 0x2A3, 0x27D, 0x259, 0x238, 0x218, 0x1FA,
      0x1DD, 0x1C2, 0x1A9, 0x191, 0x17B, 0x165, 0x151, 0x13E, 0x12C, 0x11C, 0x10C, 0xFD, 0xEE, 0xE1, 0xD4, 0xC8, 0xBD, 0xB2, 0xA8, 0x9F, 0x96, 0x8E, 0x86, 0x7E, 0x77, 0x70, 0x6A, 0x64, 0x5E, 0x59, 0x54, 0x4F, 0x4B, 0x47, 0x43, 0x3F, 0x3B, 0x38, 0x35, 0x32, 0x2F, 0x2C, 0x2A, 0x27, 0x25, 0x23, 0x21, 0x1F, 0x1D, 0x1C, 0x1A, 0x19, 0x17, 0x16, 0x15, 0x13, 0x12, 0x11, 0x10, 0xF };
    c.ruido = 0; int g = 0;
    // sequência de altura
    for (bool le = true; le && g < 300; g++) {
      if (c.fw) { c.fw--; break; } int x = fseq(c, c.fp); if (x == 0xE1) { if (cs) c.fv = fseq(c, c.fp - 1); break; }   // (o do COSO relê o byte de antes)
      if (x == 0xE0) { c.fp = fseq(c, c.fp + 1) & (cs ? 0xFF : 0x3F); if (cs) continue; x = fseq(c, c.fp); }
      if (cs && x == 0xEA) { c.info = 0x20; c.porV = s8(fseq(c, c.fp + 1)); c.fp += 2; continue; }
      if (x == 0xE2) { c.vp = 0; c.vc = 1; c.fp++; continue; }
      if (x == 0xE9) { w(11, fseq(c, c.fp + 1)); w(12, 0); w(13, 10); c.fp += 2; continue; }
      if (x == 0xE7) { c.fs = fseq(c, c.fp + 1); c.fp = 0; continue; }
      if (x == 0xE8) { c.fw = fseq(c, c.fp + 1); c.fp += 2; continue; }
      if (x == 0xE5) { c.modo = 1; c.fp++; continue; }
      if (x == 0xE4) { c.modo = 0; c.ruido = fseq(c, c.fp + 1); c.fp += 2; } else if (x == 0xE6) { c.modo = 2; c.fp++; } else if (x == 0xE3) { c.vibV = fseq(c, c.fp + 1); c.vibP = fseq(c, c.fp + 2); c.fp += 3; }
      if (cs && x >= 0xE3 && x <= 0xE6) continue;
      c.fv = fseq(c, c.fp); c.fp++; le = false;
    }
    // sequência de volume
    for (g = 0; g < 300; g++) {
      if (c.vw) { c.vw--; break; } c.vc = (c.vc - 1) & 255; if (c.vc) break; c.vc = c.vv; bool de = false;
      for (; g < 300; g++) { int x = vseq(c, c.vp); if (x == 0xE8) { c.vw = vseq(c, c.vp + 1); c.vp += 2; de = true; break; } if (x == 0xE1) { if (cs) c.vol = vseq(c, c.vp - 1); break; } if (x == 0xE0) { c.vp = (vseq(c, c.vp + 1) & (cs ? 0xFF : 0x3F)) - 5; continue; } if (cs && x > 0xE1 && x < 0xE8) break; c.vol = x; c.vp++; break; }
      if (!de) break;
    }
    int n = c.fv & 0x80 ? c.fv & 0x7F : (c.fv + c.nota + c.tn) & 0x7F; per = n < 96 ? F[n] : n < 104 ? (n - 96) * 0x202 + 1 : 0;   // (depois da tabela, os bytes seguintes do replay: há música que passa dela)
    int ch = c.ym;
    if (c.modo == 0) mix &= ~(9 << ch); else if (c.modo == 1) { mix |= 1 << ch; mix &= ~(8 << ch); c.ruido = c.fv & 0x80 ? c.fv & 0x7F : (c.nota + c.fv) & 255; } else { mix &= ~(1 << ch); mix |= 8 << ch; }
    if (c.ruido) noise = (c.ruido & 31) ^ 31;
    // vibrato
    if (c.vibD) c.vibD--; else {
      int t = cs && c.vibP & 0x80 ? c.vibP & 0x7F : (c.vibP * 2) & 255, x = c.vibX; if (!(c.vf & 0x80) || !(c.vf & 1)) { if (!(c.vf & 0x20)) { x -= c.vibV; if (x < 0) { c.vf |= 0x20; x = 0; } } else { x = (x + c.vibV) & 255; if (x >= t) { c.vf &= ~0x20; x = t; } } c.vibX = x; }
      int q = x - (t >> 1), m = (n * 2) & 255; int s = m + 0xA0; while (s < 0x100) { q *= 2; s += 0x18; } per += q;
    }
    c.vf ^= 1; if (c.info & 0x20) { c.porA += c.porV * 4096; per -= c.porA >> 16; }
    vol = s8(c.vol - c.aten); if (vol < 0) vol = 0;
  }
  void quadro() {
    if (--cont <= 0) { cont = vel; if (cs) for (int i = 0; i < 3; i++) linhaCoso(v[i], !i); else for (auto& c : v) linha(c); }
    int p[3], q[3]; for (int i = 0; i < 3; i++) voz(v[i], p[i], q[i]);
    for (int i = 0; i < 3; i++) { w(i * 2, p[i] & 255); w(i * 2 + 1, p[i] >> 8 & 255); } w(6, noise); w(7, (mix & 63) | 0xC0); for (int i = 0; i < 3; i++) w(8 + i, q[i]);
  }
  void zera(int t) {
    sub = t < 0 || t >= nsub ? 0 : t; int o = oS + sub * 6, a = b(o) << 8 | b(o + 1), z = b(o + 2) << 8 | b(o + 3); vel = b(o + 4) << 8 | b(o + 5); if (vel < 1) vel = 4; cont = 1; mix = 0; noise = 0; passos = conta = z - a; memset(ult, 0xEE, sizeof ult);
    for (int i = 0; i < 3; i++) { Voz c; c.ym = i; c.ini = oT + a * 12 + i * 4; c.fim = oT + (z + 1) * 12 + i * 4; c.pos = 12; c.pat = cs ? pt(oP, b(c.ini)) : oP + b(c.ini) * tp; c.tn = s8(b(c.ini + 1)); c.tsom = s8(b(c.ini + 2)); if ((b(c.ini + 3) & 0xF0) == 0xF0) c.aten = b(c.ini + 3) & 15; v[i] = c; }
  }
public:
  bool abrir(const uint8_t* x, int n) {
    if (n >= 0x40 && !memcmp(x, "COSO", 4) && !memcmp(x + 32, "TFMX", 4)) {
      d.assign(x, x + n); auto u = [&](int o) { return (int)((uint32_t)b(o) << 24 | b(o + 1) << 16 | b(o + 2) << 8 | b(o + 3)); }; cs = true; oF = u(4); oV = u(8); oP = u(12); oT = u(16); oS = u(20); int m = u(28); lg = !w2(oF); if (!lg && m > 0 && m < n) return false;   // com amostras: é a do Amiga (as do ST de ponteiros longos podem ter bateria digital, que não toca)
      for (int o : { oF, oV, oP, oT, oS }) if (o < 0x40 || o >= n) return false; ns = w2(42) + 1; int k = w2(48) + 1; nsub = 0; for (int i = 0; i < k; i++) { int o = oS + i * 6, a = w2(o), z = w2(o + 2), s = w2(o + 4); if (o + 6 > n || a > z || z > ns || s < 1 || s > 63) break; nsub++; } return nsub > 0;
    }
    if (n < 100 || memcmp(x, "TFMX", 4)) return false; d.assign(x, x + n); auto h = [&](int o) { return b(o) << 8 | b(o + 1); };
    nf = h(4) + 1; nv = h(6) + 1; np = h(8) + 1; ns = h(10) + 1; tp = h(12); nsub = h(16) + 1; if (tp < 2 || tp > 1024) return false; oF = 32; oV = oF + nf * 64; oP = oV + nv * 64; oT = oP + np * tp; oS = oT + ns * 12;
    if (oS + 6 > n || oS + nsub * 6 + 0x100 < n - 4096) return false;   // (a do Amiga traz as amostras depois disto)
    int bom = 0; for (int i = 0; i < nsub; i++) { int o = oS + i * 6; if (o + 6 > n) break; int a = h(o), z = h(o + 2), s = h(o + 4); if (a <= z && z <= ns && s > 0 && s < 64) bom++; else break; } if (!bom) return false; nsub = bom; return true;
  }
  int tracks() override { return nsub; }
  bool start(int t) override { zera(t); ym.Reset((uint32_t)RATE, 2000000, true); falta = 0; aplica(); return true; }
  void aplica() { ym.MuteVoices(mudo & 7); for (int i = 0; i < 3; i++) rg_ym_ganho[i] = gan[i]; rg_ym_ganhos = gan[0] != 1 || gan[1] != 1 || gan[2] != 1; }
  void render(int16_t* st, int n) override { for (int i = 0; i < n; i++) { if (falta <= 0) { quadro(); falta += RATE / 50.0; } falta -= 1; st[i * 2] = st[i * 2 + 1] = ym.ComputeNextSample(); } }
  Info info(int t) override {
    if (!dur.count(t)) { bool at = PR.ativo; PR.ativo = false; ym.Reset((uint32_t)RATE, 2000000, true); zera(t); int q = 0; while (q < 50 * 1800 && !(v[0].voltou && v[1].voltou && v[2].voltou)) { quadro(); q++; } dur[t] = q < 50 * 1800 ? (q - 1) * 20.0 : -1; PR.ativo = at; }
    Info i; i.dur = dur[t]; if (i.dur > 0) { i.hasLoop = true; i.loop = i.dur; } return i;
  }
  bool rip(int t, double seg) override { PR.comeca(); PR.reg(109, 114, 2000000); ym.Reset((uint32_t)RATE, 2000000, true); zera(t); for (int q = 0; q < seg * 50; q++) { PR.t = q / 50.0; quadro(); } PR.termina(); return start(t); }
  int voices() override { return 3; }
  std::string voiceName(int i) override { return std::string("Canal ") + (char)('A' + i); }
  std::string group() override { return "YM2149"; }
  void mute(uint32_t m) override { mudo = m; aplica(); }
  void ganho(int i, float g) override { if (i >= 0 && i < 3) { gan[i] = g; aplica(); } }
  std::string system() override { return cs ? "Atari ST (Hippel COSO)" : "Atari ST (TFMX)"; }
  int chipClock() override { return 2000000; } int chipType() override { return 1; }
};

// ───────────────────────── PreTracker (Amiga) ─────────────────────────
class PrtEng : public Eng, public RipEng {
  struct PreSong* s = nullptr; std::vector<uint8_t> d; std::vector<float> f; uint32_t mudo = 0; float gan[4] = { 1, 1, 1, 1 }; std::map<int, double> dur;
  void aplica() { for (int i = 0; i < 4; i++) rg_prt_ganho[i] = mudo >> i & 1 ? 0 : gan[i]; }
public:
  ~PrtEng() { if (s) pre_song_destroy(s); for (auto& g : rg_prt_ganho) g = 1; }
  bool abrir(const uint8_t* x, int n) { if (n < 64 || memcmp(x, "PRT", 3)) return false; d.assign(x, x + n); s = pre_song_create(d.data(), (uint32_t)n); return s != nullptr; }
  int tracks() override { return std::max(1, (int)pre_song_get_metadata(s)->num_subsongs); }
  bool start(int t) override { pre_song_set_subsong(s, t); pre_song_set_sample_rate(s, (uint32_t)RATE); pre_song_set_stereo_mix(s, 0.3f); pre_song_start(s); aplica(); return true; }
  void render(int16_t* st, int n) override {
    f.assign((size_t)n * 2, 0); aplica(); int k = 0, g = 0; while (k < n && g++ < 8) { int r = pre_song_decode(s, f.data() + k * 2, n - k); if (r > 0) k += r; }
    for (int i = 0; i < n * 2; i++) st[i] = (int16_t)std::max(-32768.f, std::min(32767.f, f[(size_t)i] * 32767));
  }
  Info info(int t) override { if (!dur.count(t)) { start(t); int l = pre_song_get_length(s); dur[t] = l > 0 ? l * 1000.0 / RATE : -1; } Info i; i.dur = dur[t]; if (i.dur > 0) { i.hasLoop = true; i.loop = i.dur; } return i; }
  static void voz(int v, bool nova, const float* a, unsigned na, const float* r, unsigned nr, double hz, float vol) { rgy_voz_float(v, nova, a, na, r, nr, hz, vol); }
  bool rip(int t, double seg) override { PR.comeca(); start(t); for (auto& g : rg_prt_ganho) g = 1; rg_prt_voz = voz; float x[128]; long q = 0, z = (long)(seg * RATE); while (q < z) { PR.t = (double)q / RATE; int r = pre_song_decode(s, x, 63); q += r > 0 ? r : 63; } rg_prt_voz = nullptr; PR.termina(); return start(t); }
  int voices() override { return 4; }
  std::string group() override { return "Paula"; }
  void mute(uint32_t m) override { mudo = m; aplica(); }
  void ganho(int i, float g) override { if (i >= 0 && i < 4) { gan[i] = g; aplica(); } }
  static std::string lat(const char* c) { std::string o; for (; *c; c++) { unsigned char x = (unsigned char)*c; if (x < 0x20) o += ' '; else o += utf(x); } return o; }
  std::string title() override { return lat(pre_song_get_metadata(s)->song_name); } std::string author() override { return lat(pre_song_get_metadata(s)->author); }
  std::string system() override { return "Amiga (PreTracker)"; }
};

// ───────────────────────── SC68 (Atari ST e Amiga, sc68 de Benjamin Gerard) ─────────────────────────
class Sc68Eng : public Eng, public RipEng {
  sc68_t* s = nullptr; std::vector<uint8_t> d; sc68_music_info_t inf = {}; uint32_t mudo = 0; float gan[4] = { 1, 1, 1, 1 }; bool amiga = false;
 
  static double T0; static unsigned novas, lig; static uint8_t ult[16];
  void aplica() { rg_sc68_ganhos = 0; for (int i = 0; i < 4; i++) { rg_sc68_ganho[i] = mudo >> i & 1 ? 0 : gan[i]; if (rg_sc68_ganho[i] != 1) rg_sc68_ganhos = 1; } }
  static void ymAnota(int r, int v, unsigned c) { if (r > 13 || (r != 13 && ult[r] == v)) return; ult[r] = (uint8_t)v; PR.t = T0 + c / 2000000.0; PR.reg(114, r, v); }
  static void paAnota(int l, int n) { novas |= (unsigned)n; lig = (unsigned)l; }
public:
  Sc68Eng() { static bool ja = false; if (!ja) { ja = true; static char nome[] = "rg"; static char* av[] = { nome, nullptr }; static sc68_init_t in = {}; in.argc = 1; in.argv = av; in.flags.no_load_config = 1; in.flags.no_save_config = 1; sc68_init(&in); } }
  ~Sc68Eng() { if (s) sc68_destroy(s); mudo = 0; for (auto& g : gan) g = 1; aplica(); }
  bool abrir(const uint8_t* x, int n) {
    d.assign(x, x + n); sc68_create_t c = {}; c.sampling_rate = (unsigned)RATE; c.name = "rg"; c.log2mem = 23; s = sc68_create(&c); if (!s) return false;
    if (sc68_load_mem(s, d.data(), n) < 0) return false; sc68_process(s, nullptr, nullptr); if (sc68_music_info(s, &inf, 1, nullptr) < 0) return false; amiga = inf.dsk.amiga; return true;
  }
  int tracks() override { return std::max(1, inf.tracks); }
  bool start(int t) override {
     sc68_stop(s); sc68_process(s, nullptr, nullptr); if (sc68_play(s, t + 1, SC68_INF_LOOP) < 0) return false; sc68_process(s, nullptr, nullptr); sc68_music_info(s, &inf, t + 1, nullptr); aplica(); return true; }
  void render(int16_t* st, int n) override { while (n > 0) { int k = n; if (sc68_process(s, st, &k) == SC68_ERROR || k <= 0) { memset(st, 0, (size_t)n * 4); return; } st += k * 2; n -= k; } }
  Info info(int t) override {
    sc68_music_info_t m = {}; Info i; if (!sc68_music_info(s, &m, t + 1, nullptr) && m.trk.time_ms) { i.dur = m.trk.time_ms; i.hasLoop = true; i.loop = i.dur; } return i; }
  bool rip(int t, double seg) override {
    PR.comeca(); T0 = 0; novas = lig = 0; memset(ult, 0xEE, sizeof ult); PR.reg(109, 114, 2000000); if (!amiga) rg_sc68_ym = ymAnota; rg_sc68_paula = paAnota; bool ok = start(t); int16_t b[64]; long q = 0, fim = (long)(seg * RATE);
    emu68_t** pe = nullptr; sc68_cntl(s, SC68_EMULATORS, &pe); emu68_t* em = pe ? *pe : nullptr; bool on[4] = { 0, 0, 0, 0 };
    while (ok && q < fim) {
      T0 = (double)q / RATE; int k = 32; if (sc68_process(s, b, &k) == SC68_ERROR || k <= 0) break;
      if (amiga) { PR.t = T0; const uint8_t* m; const uint8_t* rg = rg_sc68_mapa(em, &m); if (rg) for (int v = 0; v < 4; v++) {
        const uint8_t* p = rg + 0xA0 + v * 16; unsigned a = (p[1] << 16 | p[2] << 8 | (p[3] & 0xFE)) & 0x7FFFFF, n = (p[4] << 8 | p[5]) * 2, per = p[6] << 8 | p[7]; if (!n) n = 0x20000; bool l = lig >> v & 1;
        if (per) PR.taxa(v, 3546895.0 / per); PR.volume(v, std::min(64, (int)p[9]) / 64.0);
        if (novas >> v & 1) { PR.toca(v, (const int8_t*)m + rg_sc68_ini[v], rg_sc68_tam[v], true); on[v] = true; PR.fila(v, (const int8_t*)m + a, n); }
        else if (l && on[v]) { PR.fila(v, (const int8_t*)m + a, n); PR.troca(v); } else if (!l && on[v]) { PR.cala(v); on[v] = false; } } novas = 0; PR.olha(); }
      q += k;
    }
    rg_sc68_ym = nullptr; rg_sc68_paula = nullptr; PR.termina(); return start(t) && ok;
  }
  int voices() override { return amiga ? 4 : 3; }
  std::string voiceName(int i) override { return amiga ? "Canal " + std::to_string(i + 1) : std::string("Canal ") + (char)('A' + i); }
  std::string group() override { return amiga ? "Paula" : "YM2149"; }
  void mute(uint32_t m) override { mudo = m; aplica(); }
  void ganho(int i, float g) override { if (i >= 0 && i < 4) { gan[i] = g; aplica(); } }
  static std::string lat(const char* c) { std::string o; for (; c && *c; c++) o += utf((unsigned char)*c); return low(o) == "n/a" ? "" : o; }
  std::string title() override { std::string a = lat(inf.album), t = lat(inf.title); return t.empty() ? a : t; } std::string author() override { return lat(inf.artist); }
  std::string system() override { return amiga ? "Amiga (SC68)" : "Atari ST (SC68)"; }
  int chipClock() override { return 2000000; } int chipType() override { return 1; }
};
 double Sc68Eng::T0 = 0; unsigned Sc68Eng::novas = 0, Sc68Eng::lig = 0; uint8_t Sc68Eng::ult[16];

// ───────────────────────── Quartet do Atari ST (.4v + .set, .4q) ─────────────────────────
// 4 vozes de amostra a 200 passos por segundo; formato conforme o zingzong (Benjamin Gerard; MIT)
class QuaEng : public Eng, public RipEng {
  struct Ins { const uint8_t* p = nullptr; int n = 0, l = 0; std::vector<int8_t> s; } ins[20];
  struct Voz { int seq = -1, cur = 0, wait = 0, in = 0, np = 0; int32_t nota = 0, alvo = 0, passo = 0; int ptr[8], cnt[8]; bool toca = false, voltou = false; const Ins* i = nullptr; double f = 0; } v[4];
  std::vector<uint8_t> d, vs; int seq[4], khz = 8, hz = 200; double falta = 0; uint32_t mudo = 0; float gan[4] = { 1, 1, 1, 1 }; Info inf; std::string tit;
  uint32_t u4(int o) const { return o + 4 <= (int)d.size() ? (uint32_t)d[o] << 24 | d[o + 1] << 16 | d[o + 2] << 8 | d[o + 3] : 0; } int u2(int o) const { return o + 2 <= (int)d.size() ? d[o] << 8 | d[o + 1] : 0; }
  void passo1() {
    for (int k = 0; k < 4; k++) {
      Voz& c = v[k]; if (c.seq < 0) continue; int gat = 0;
      if (c.passo) { c.nota += c.passo; gat = 1; if (c.passo > 0 ? c.nota >= c.alvo : c.nota <= c.alvo) { c.nota = c.alvo; c.passo = 0; } }
      if (c.wait) c.wait--;
      for (int g = 0; !c.wait && g < 4000; g++) {
        int o = c.cur, cmd = u2(o), len = u2(o + 2); int32_t stp = (int32_t)u4(o + 4), par = (int32_t)u4(o + 8); c.cur += 12;
        if (cmd == 'P' || (cmd == 'S' && !c.nota)) { c.i = c.in < 20 && ins[c.in].n ? &ins[c.in] : nullptr; c.nota = stp; c.f = 0; gat = 2; }
        if (cmd == 'P') { c.alvo = stp; c.passo = 0; c.wait = len; } else if (cmd == 'S') { c.wait = len; c.alvo = stp; c.passo = par; } else if (cmd == 'R') { gat = 3; c.wait = len; c.passo = 0; c.nota = 0; } else if (cmd == 'V') c.in = par >> 2;
        else if (cmd == 'l') { if (c.np < 8) { c.ptr[c.np] = c.cur; c.cnt[c.np++] = 0; } }
        else if (cmd == 'L') { if (!c.np) { c.np = 1; c.ptr[0] = c.seq; c.cnt[0] = 0; } int& n = c.cnt[c.np - 1]; n = n ? n - 1 : par >> 16; if (n) c.cur = c.ptr[c.np - 1]; else c.np--; }
        else { c.cur = c.seq; c.np = 0; c.voltou = true; if (g > 3900) c.seq = -1; }
      }
      if (gat == 2) c.toca = c.i != nullptr; else if (gat == 3) c.toca = false;
      if (PR.ativo) { double h = c.nota / 65536.0 * khz * 1000; if (gat == 1 || gat == 2) PR.taxa(k, h); if (gat == 2) { if (c.i) { PR.toca(k, c.i->s.data(), (unsigned)c.i->n, false); if (c.i->l) PR.fila(k, c.i->s.data() + c.i->n - c.i->l, (unsigned)c.i->l); } else PR.cala(k); } else if (gat == 3) PR.cala(k); }
    }
  }
  bool vozes(const uint8_t* x, size_t n) {
    if (n < 230 || x[0] < 4 || x[0] > 24) return false; vs.assign(x, x + n); auto w = [&](size_t o) { return (uint32_t)vs[o] << 24 | vs[o + 1] << 16 | vs[o + 2] << 8 | vs[o + 3]; }; int bom = 0;
    for (int i = 0; i < 20; i++) { uint32_t o = w(142 + i * 4); if (o < 222 || o + 8 >= n) continue; uint32_t l = w(o), t = w(o + 4); if (l == 0xFFFFFFFF) l = 0; if (t & 0xFFFF || l & 0xFFFF) continue; t >>= 16; l >>= 16; if (!t || l > t || o + 8 + t > n) continue; ins[i].n = (int)t; ins[i].l = (int)l; ins[i].s.resize(t); for (uint32_t k = 0; k < t; k++) ins[i].s[k] = (int8_t)(vs[o + 8 + k] - 128); bom++; }
    return bom > 0;
  }
  void zera() { for (int k = 0; k < 4; k++) { v[k] = Voz(); v[k].seq = v[k].cur = seq[k]; } falta = 0; }
public:
  bool abrir(const uint8_t* x, int n) {
    const uint8_t* st = nullptr; size_t sn = 0;
    if (n > 20 && !memcmp(x, "QUARTET", 8)) { auto w = [&](int o) { return (size_t)((uint32_t)x[o] << 24 | x[o + 1] << 16 | x[o + 2] << 8 | x[o + 3]); }; size_t a = w(8), b = w(12), c = w(16); if (20 + a + b > (size_t)n) return false; d.assign(x + 20, x + 20 + a); st = x + 20 + a; sn = b;
      if (20 + a + b + c <= (size_t)n) for (size_t i = 0; i < c && st[b + i] >= 32; i++) tit += (char)(st[b + i] < 127 ? st[b + i] : '?'); }
    else d.assign(x, x + n);
    if (d.size() < 28) return false; khz = u2(0); int bar = u2(2), tm = u2(4); if (khz < 4 || khz > 24 || bar < 4 || bar > 48 || bar & 3 || tm < 1 || tm > 64 || d[6] < 1 || d[7] > 4) return false; if (u2(12) == 0x5754 && u2(14) >= 25) hz = u2(14);
    for (int k = 0, o = 16; k < 4; k++) { seq[k] = -1; bool nota = false; int i = o; for (; i + 12 <= (int)d.size() && u2(i) != 'F'; i += 12) { int c = u2(i); if (!strchr("PSRlLV", c & 127) || c > 127 || !c) return false; if (c == 'P' || c == 'R') nota = true; } if (i + 12 > (int)d.size() && !nota) break; if (nota) seq[k] = o; o = i + 12; }
    if (st) return vozes(st, sn); return false;
  }
  bool abrirCom(const uint8_t* x, int n, const std::string& nome) {
    if (abrir(x, n)) return true; if (d.size() < 28 || (n > 8 && !memcmp(x, "QUARTET", 8))) return false; bool tem = false; for (int s : seq) tem |= s >= 0; if (!tem) return false;
    std::string b = nome.substr(0, nome.find_last_of('.')), c = b; while (!c.empty() && isdigit((unsigned char)c.back())) c.pop_back(); while (!c.empty() && strchr(" -_~.:,#", c.back())) c.pop_back();
    for (auto& a : { b + ".set", c + ".set", b + ".smp", std::string("voice.set"), std::string("smp.set") }) if (auto* f = rgy_acha(a.c_str())) if (vozes(f->data(), f->size())) return true;
    rgy_falta(b + ".set"); if (c != b && !c.empty()) rgy_falta(c + ".set"); rgy_falta("voice.set"); rgy_falta("smp.set"); return true;
  }
  bool start(int) override { zera(); return vs.size() > 0; }
  void render(int16_t* st, int n) override {
    for (int i = 0; i < n; i++) {
      if (falta <= 0) { passo1(); falta += (double)RATE / hz; } falta -= 1; double l = 0, r = 0;
      for (int k = 0; k < 4; k++) { Voz& c = v[k]; if (!c.toca || !c.i) continue; int p = (int)c.f; const auto& s = c.i->s; double a = s[p], b = p + 1 < c.i->n ? s[p + 1] : c.i->l ? s[c.i->n - c.i->l] : 0, x = (a + (b - a) * (c.f - p)) * 100 * gan[k] * (mudo >> k & 1 ? 0 : 1); if (k == 0 || k == 3) { l += x; r += x * .4; } else { r += x; l += x * .4; }
        c.f += c.nota / 65536.0 * khz * 1000 / RATE; if (c.f >= c.i->n) { if (c.i->l) while (c.f >= c.i->n) c.f -= c.i->l; else c.toca = false; } }
      st[i * 2] = (int16_t)std::max(-32768., std::min(32767., l)); st[i * 2 + 1] = (int16_t)std::max(-32768., std::min(32767., r));
    }
  }
  Info info(int) override { if (inf.dur < 0) { bool at = PR.ativo; PR.ativo = false; zera(); int q = 0; auto fim = [&] { for (auto& c : v) if (c.seq >= 0 && !c.voltou) return false; return true; }; while (q < hz * 1800 && !fim()) { passo1(); q++; } PR.ativo = at; inf.dur = q < hz * 1800 && q > 1 ? (q - 1) * 1000.0 / hz : -1; if (inf.dur > 0) { inf.hasLoop = true; inf.loop = inf.dur; } } return inf; }
  bool rip(int, double seg) override { PR.comeca(); for (int k = 0; k < 4; k++) PR.volume(k, 1); zera(); for (int q = 0; q < seg * hz; q++) { PR.t = (double)q / hz; passo1(); } PR.termina(); return start(0); }
  int voices() override { return 4; } std::string group() override { return "PCM"; }
  void mute(uint32_t m) override { mudo = m; } void ganho(int i, float g) override { if (i >= 0 && i < 4) gan[i] = g; }
  std::string title() override { return tit; } std::string system() override { return "Atari ST (Quartet)"; }
};

template <class T> static Eng* tenta(const uint8_t* d, int n) { auto* e = new T(); if (e->abrir(d, n)) return e; delete e; return nullptr; }
const char* RGN_EXT = " opi ovi ozi eup sgc prt sc68 hst 4v 4q mfp ";
Eng* rgn_abrir(const std::string& nome, const std::string& ext, const uint8_t* d, int n) {
  if (n > 4 && !memcmp(d, "SGC\x1A", 4)) return tenta<SgcEng>(d, n);
  if (n > 4 && !memcmp(d, "PRT", 3) && d[3] < 0x40) if (Eng* e = tenta<PrtEng>(d, n)) return e;
  if ((n > 4 && !memcmp(d, "SC68", 4)) || ext == "sc68") return tenta<Sc68Eng>(d, n);
  if (ext == "4v" || ext == "4q" || (n > 20 && !memcmp(d, "QUARTET", 8))) { auto* e = new QuaEng(); if (e->abrirCom(d, n, nome)) return e; delete e; }
  if (ext == "eup") return tenta<EupEng>(d, n);
  if (ext == "opi" || ext == "ovi" || ext == "ozi") { auto* e = new FmpEng(); if (e->abrir()) return e; delete e; return nullptr; }
  if (n > 4 && (!memcmp(d, "TFMX", 4) || !memcmp(d, "COSO", 4))) return tenta<HipStEng>(d, n);
  return nullptr;
}
