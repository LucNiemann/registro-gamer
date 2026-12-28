// Registro Gamer — vgmstream (Adam Gashlin, bnnm e outros; ISC) no player: as trilhas gravadas dos consoles (GameCube, Wii, 3DS,
// PSP, PS2, PS3, Vita, Xbox, Switch...). As funções são as rgx_* dos outros motores (../rgx/rgy_api.cpp). Cada canal da gravação é
// uma voz que dá para calar; as notas não existem no arquivo, então não há o que importar no Tracker.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "../rgx/rgx_eng.h"
#include <algorithm>
#include <cmath>
#include <set>
extern "C" {
#include "libvgmstream.h"
}
// ── os arquivos: a música e os vizinhos que ela pede (bloco "RGPK" do player). O que falta vira "FALTA:nome\nnome..." ──
typedef std::shared_ptr<std::vector<uint8_t>> Dados;
static std::map<std::string, Dados> FS; static std::set<std::string> FALTA; static std::string FALTA_TXT; static bool FIM = false;
struct Arq { Dados d; std::string nome; };
static int a_le(void* u, uint8_t* o, int64_t p, int n) { auto& d = *((Arq*)u)->d; if (p < 0 || p >= (int64_t)d.size() || n <= 0) return 0; n = (int)std::min<int64_t>(n, d.size() - p); memcpy(o, d.data() + p, n); return n; }
static int64_t a_tam(void* u) { return ((Arq*)u)->d->size(); }
static const char* a_nome(void* u) { return ((Arq*)u)->nome.c_str(); }
static void a_fecha(libstreamfile_t* s) { if (s) { delete (Arq*)s->user_data; delete s; } }
static libstreamfile_t* abre(const std::string& nome);
static libstreamfile_t* a_abre(void*, const char* n) { return n ? abre(n) : nullptr; }
static libstreamfile_t* abre(const std::string& nome) {
  std::string b = base(nome); auto f = FS.find(low(b));
  if (f == FS.end()) {
    // chaves e descrições opcionais não são pedidas; o resto, até 60 nomes
    static const char* fora[] = { ".txtm", ".adxkey", ".hcakey", ".ahxkey", ".fsbkey", ".adxkeys", ".key", "key", ".names" }; std::string l = low(b); bool pede = !l.empty() && FALTA.size() < 60;
    for (auto x : fora) { size_t k = strlen(x); if (l.size() >= k && !l.compare(l.size() - k, k, x)) pede = false; }
    if (pede && FALTA.insert(l).second) FALTA_TXT += (FALTA_TXT.empty() ? "" : "\n") + b;
    return nullptr;
  }
  return new libstreamfile_t{ new Arq{ f->second, nome }, a_le, a_tam, a_nome, a_abre, a_fecha };
}
static uint32_t u32(const uint8_t* p) { return p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24; }

class VgsEng : public Eng {
  libvgmstream_t* v = nullptr; std::string nome; int tr = 0, nt = 1; uint32_t mudo = 0; float gan[32]; double fase = 0; float h[4][2]; std::vector<float> bl; int bp = 0, bn = 0; bool acabou = false; int resta = 0;
  bool abreFaixa(int t) {
    if (v) { libvgmstream_free(v); v = nullptr; }
    libstreamfile_t* s = abre(nome); if (!s) return false;
    libvgmstream_config_t c; memset(&c, 0, sizeof c); c.allow_play_forever = true; c.play_forever = true; c.force_sfmt = LIBVGMSTREAM_SFMT_FLOAT;
    v = libvgmstream_create(s, nt > 1 || t > 0 ? t + 1 : 0, &c); libstreamfile_close(s); if (!v) return false;
    return v->format->channels > 0 && v->format->sample_rate > 0;
  }
  void quadro(float* o) {   // um quadro da gravação, já somado em estéreo: canais pares à esquerda, ímpares à direita (mono: no meio)
    o[0] = o[1] = 0; int c = v->format->channels;
    for (int volta = 0; bp >= bn; volta++) { if (v->decoder->done || volta > 5000) { if (!acabou) { acabou = true; } return; } if (libvgmstream_render(v) < 0) { acabou = true; return; } bn = v->decoder->buf_samples; bp = 0; }
    const float* q = (const float*)v->decoder->buf + bp++ * c;
    for (int i = 0; i < c; i++) { if (i < 32 && ((mudo >> i & 1) || gan[i] <= 0)) continue; float x = q[i] * (i < 32 ? gan[i] : 1); if (c == 1 || (c & 1 && i == c - 1)) { o[0] += x * (c == 1 ? 1 : .7f); o[1] += x * (c == 1 ? 1 : .7f); } else o[i & 1] += x; }
  }
public:
  VgsEng() { for (auto& g : gan) g = 1; }
  ~VgsEng() { if (v) libvgmstream_free(v); }
  bool abrir(const std::string& n) { nome = n; if (!abreFaixa(0)) return false; nt = std::max(1, v->format->subsong_count); return true; }
  int tracks() override { return nt; }
  bool start(int t) override { if (t < 0 || t >= nt) t = 0; if (t != tr || !v) { tr = t; if (!abreFaixa(t)) return false; } else libvgmstream_reset(v); bp = bn = 0; fase = 1; acabou = false; memset(h, 0, sizeof h); for (int i = 0; i < 2; i++) avanca(); return true; }
  void avanca() { memmove(h[0], h[1], sizeof(float) * 6); quadro(h[3]); }
  void render(int16_t* st, int n) override {
    double p = (double)v->format->sample_rate / RATE;
    for (int i = 0; i < n; i++) { while (fase >= 1) { avanca(); fase -= 1; } float t = (float)fase;
      for (int c = 0; c < 2; c++) { float a = h[0][c], b = h[1][c], d = h[2][c], e = h[3][c], y = b + .5f * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a))); y *= 32767; st[i * 2 + c] = (int16_t)(y > 32767 ? 32767 : y < -32768 ? -32768 : y); } fase += p; }
  }
  void pula(double ms) { libvgmstream_seek(v, (int64_t)(ms * v->format->sample_rate / 1000)); bp = bn = 0; fase = 1; acabou = false; for (int i = 0; i < 3; i++) avanca(); }
  Info info(int t) override { if (t != tr) start(t); Info i; auto* f = v->format; double r = f->sample_rate / 1000.0; i.dur = f->stream_samples / r;
    if (f->loop_flag && f->loop_end > f->loop_start) { i.hasLoop = true; i.intro = f->loop_start / r; i.loop = (f->loop_end - f->loop_start) / r; i.dur = i.intro + i.loop; } return i; }
  int voices() override { return std::min(32, v->format->channels); }
  std::string voiceName(int i) override { int c = v->format->channels; return c == 1 ? "Mono" : c == 2 ? (i ? "R" : "L") : "Canal " + std::to_string(i + 1); }
  std::string group() override { return "PCM"; }
  void mute(uint32_t m) override { mudo = m; }
  void ganho(int i, float g) override { if (i >= 0 && i < 32) gan[i] = g; }
  std::string title() override { return nt > 1 || v->format->stream_name[0] ? v->format->stream_name : ""; }
  std::string system() override { return v->format->codec_name; }
  bool ended() override { return acabou; }
};
void rgv_seek(Eng* e, double ms) { ((VgsEng*)e)->pula(ms); }
int rgy_tipo(const std::string&) { return 5; }
bool rgy_pacote(const uint8_t*& d, int& n, bool& fim) {
  FS.clear(); FIM = fim = false; if (n < 13 || memcmp(d, "RGPK", 4)) return false; FIM = fim = d[4] != 0;
  const uint8_t *p = d + 5, *z = d + n, *d0 = nullptr; int n0 = 0;
  while (p + 8 <= z) { uint32_t a = u32(p), b = u32(p + 4); p += 8; if (a > (uint32_t)(z - p) || b > (uint32_t)(z - p) - a) break; std::string nm((const char*)p, a); p += a; FS[low(base(nm))] = std::make_shared<std::vector<uint8_t>>(p, p + b); if (!d0) { d0 = p; n0 = (int)b; } p += b; }
  if (d0) { d = d0; n = n0; } return true;
}
PaulaRip PR; std::vector<uint8_t> RGY_MOD; std::vector<double> RGY_NOTAS; int rgy_notas(Eng*, double) { return 0; }
Eng* rgy_abrir(const std::string& nome, const std::string&, const uint8_t* d, int n, std::string& erro) {
  static bool calado = false; if (!calado) { libvgmstream_set_log(LIBVGMSTREAM_LOG_LEVEL_NONE, nullptr); calado = true; }
  FALTA.clear(); FALTA_TXT.clear(); auto& f = FS[low(nome)]; if (!f) f = std::make_shared<std::vector<uint8_t>>(d, d + n);
  auto* e = new VgsEng(); bool ok = e->abrir(nome); if (ok && (FALTA_TXT.empty() || FIM)) return e; delete e;
  if (!FALTA_TXT.empty() && !FIM) erro = "FALTA:" + FALTA_TXT; return nullptr;
}
