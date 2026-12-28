// Registro Gamer — rg-uade.wasm: músicas "Delitracker Custom" (.cus, cust.*) do Amiga e os formatos que só têm tocador em código do Amiga
// O arquivo é um programa do Amiga que toca a própria música: roda no núcleo do UADE (68000 e Paula emulados; GPL, com o
// "score" LGPL), na versão de um processo só do Juergen Wothke. Nenhum tocador de terceiros vai junto.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgx_eng.h"
#include <algorithm>
#include <cmath>
#include "rgy_paula.inc"
#include <sys/stat.h>
#include <dirent.h>
#include <emscripten.h>
#include <unistd.h>
extern "C" {
struct uade_sample_data { int alloclen, buflen; char* buf; int is_new; };
extern int quit_program; extern struct uade_sample_data sample_data; extern unsigned int song_mins, song_maxs, song_curs; extern unsigned char* chipmemory;
int uade_boot(char*); int uade_reset(int, char*, char*, char); void uade_teardown(void); void m68k_run_1(void); void set_subsong(int); struct uade_sample_data* get_new_samples(void);
static std::vector<std::string> FALTAS;   // o que o UADE procurou e não achou: o player busca e abre de novo
int uade_request_file(const char* n) { std::string s = std::string("/") + n; struct stat b; bool f = stat(s.c_str(), &b) || S_ISDIR(b.st_mode); if (f) { std::string x = s.compare(0, 4, "/rg/") ? s.substr(1) : s.substr(4); if (std::find(FALTAS.begin(), FALTAS.end(), x) == FALTAS.end() && FALTAS.size() < 64) FALTAS.push_back(x); } return f ? 1 : 0; }
long uade_request_file_size(const char* n) { std::string s = std::string("/") + n; struct stat b; return stat(s.c_str(), &b) ? -1 : (long)b.st_size; }
static std::string INFOTXT;
void uade_notify_song_update(const char* t, const char*, const char*, const char*) { INFOTXT = t ? t : ""; }
static uint32_t MUDO = 0; static float GAN[4] = { 1, 1, 1, 1 };
int rg_uade_voz(int v, int x) { return MUDO >> v & 1 ? 0 : GAN[v] == 1 ? x : (int)(x * GAN[v]); }
extern uint16_t* sndbufpt; extern uint16_t sndbuffer[];
// a hora certa de cada escrita: os quadros já entregues mais os que estão no bloco que o UADE está enchendo
static double BQ = 0; static bool PRESO = false; static void agora() { if (PR.ativo) PR.t = PRESO ? 0 : (BQ + (double)(sndbufpt - sndbuffer) / 2) / RATE; }
static unsigned UP[4], UN[4]; static int UV[4]; static bool RE[4]; static double RT[4];   // onda que está tocando e o último volume
// onda muito curta (8 bytes) vira umas voltas dela mesma: o Tracker precisa de pelo menos 16 amostras
static const int8_t* onda(int v, unsigned pt, unsigned& b) { static int8_t B[4][64]; const int8_t* d = (const int8_t*)chipmemory + pt; if (b >= 32) return d; unsigned n = 64 / b * b; for (unsigned i = 0; i < n; i++) B[v][i] = d[i % b]; b = n; return B[v]; }
static void dado(int v, unsigned pt, unsigned n, int ini) {   // n em palavras; ini: nota nova (o DMA ligou)
  if (!PR.ativo) return; agora(); unsigned b = (n ? n : 65536) * 2; pt &= 0x3FFFFE; if (pt + b > 0x400000) b = 0x400000 - pt; UP[v] = pt; UN[v] = b; bool curta = b < 32; const int8_t* d = onda(v, pt, b); if (ini) PR.toca(v, d, b, curta); else { PR.fila(v, d, b); PR.troca(v); }
}
void rg_uade_dma(int v, unsigned pt, unsigned n, int ini) { dado(v, pt, n, ini); }
void rg_uade_par(int v, int per, int vol, int liga) { if (!PR.ativo) return; agora(); if (per > 0 && per < 65535) PR.taxa(v, 3546895.0 / per);
  if (liga && UN[v] && UN[v] <= 512 && vol >= UV[v] + 6 && !RE[v]) { RE[v] = true; RT[v] = PR.t; }   // onda em laço com o volume que salta: nota nova sem religar o DMA (anotada meio milésimo depois, com o tom e o volume que chegarem)
  UV[v] = vol; PR.volume(v, vol / 64.0); if (!liga) { PR.cala(v); UN[v] = 0; RE[v] = false; } }
}
static char BASE[] = "rg", MUS[300] = "cust.musica";
// os tipos do Modland que o UADE conhece por outro nome
static const char* OUTRO[][2] = { { "ymst", "ym" }, { "4v", "qts" }, { "dmu3", "mug2" }, { "dln", "dl_deli" } };
static std::map<std::string, std::vector<uint8_t>> EXTRA;   // tocadores e arquivos vizinhos, com o nome como o UADE pede
static bool conhece(const std::string& t) { static std::string c; if (c.empty()) { FILE* f = fopen("/rg/eagleplayer.conf", "rb"); c = ","; char l[512]; while (f && fgets(l, sizeof l, f)) if (char* p = strstr(l, "prefixes=")) { for (p += 9; (unsigned char)*p > 32; p++) c += *p; c += ","; } if (f) fclose(f); c = low(c); } return !t.empty() && c.find("," + t + ",") != std::string::npos; }
class UadeEng : public Eng, public RipEng {
  std::vector<int16_t> q; size_t p = 0; int sub = 0, nt = 1, mi = 0; bool fim = false; std::string tit;
  void religa(double espera) { for (int v = 0; v < 4; v++) if (RE[v] && (agora(), PR.t) >= RT[v] + espera) { double t = PR.t; RE[v] = false; if (UN[v]) { PR.t = RT[v]; PR.cala(v); unsigned b = UN[v]; const int8_t* d = onda(v, UP[v], b); PR.toca(v, d, b, true); PR.t = t; } } }
  bool buf() { long g = 0; while (!quit_program) { m68k_run_1(); if (PR.ativo && (RE[0] || RE[1] || RE[2] || RE[3])) religa(0.0005); auto* s = get_new_samples(); if (s) { const int16_t* a = (const int16_t*)s->buf; q.assign(a, a + s->buflen / 2); BQ += s->buflen / 4; p = 0; s->is_new = 0; return true; } if (++g > 200000000L) break; } return false; }
public:
  UadeEng() { MUDO = 0; for (auto& g : GAN) g = 1; }
  bool custom = true;
  bool abrir(const std::string& nome, std::string e, const uint8_t* d, int n, std::string& err) {
    if (n < 16) return false; FALTAS.clear(); INFOTXT.clear(); tit.clear(); std::vector<uint8_t> v(d, d + n); std::string arq = "cust.musica";
    custom = n >= 32 && !memcmp(d, "\0\0\3\xF3", 4) && (e.empty() || e == "cus" || e == "cust" || e == "custom");
    if (custom) { bool deli = false; for (int i = 0; i + 8 < n && i < 4096; i++) if (!memcmp(d + i, "DELIRIUM", 8) || !memcmp(d + i, "EPPLAYER", 8)) { deli = true; break; } if (!deli) return false; }
    else {   // um formato que precisa de tocador: "sjs.nome" fica como está; "nome.dh" vira "dh.nome"
      std::string x = nome; size_t p = x.rfind('.'), q = x.find('.'); std::string suf = p == std::string::npos ? "" : low(x.substr(p + 1)), pre = q == std::string::npos ? "" : low(x.substr(0, q)); for (auto& o : OUTRO) { if (e == o[0]) e = o[1]; }
      if (pre != e && !conhece(e) && conhece(pre)) e = pre;
      if (pre != e) x = e + "." + (suf.empty() || q == std::string::npos ? x : x.substr(0, p)); for (auto& c : x) if (c == '/' || (unsigned char)c < 32) c = '_'; if (x.size() > 200) x.resize(200); arq = x;
      if (n > 30 && !memcmp(d, " MUGICIAN3/SOFTEYES", 19)) v[9] = '2';   // a mesma disposição do Digital Mugician 2
      if (n > 30 && !memcmp(d + 26, "BPSM", 4)) memcpy(&v[26], "V.2\0", 4); }
    snprintf(MUS, sizeof MUS, "%s", arq.c_str());
    if (DIR* z = opendir("/rg")) { std::vector<std::string> l; while (dirent* t = readdir(z)) { std::string k = t->d_name; if (k != "players" && k != "amigasrc" && k != "uaerc" && k[0] != '.' && (k.size() < 5 || k.substr(k.size() - 5) != ".conf")) l.push_back(k); } closedir(z); for (auto& k : l) unlink(("/rg/" + k).c_str()); }
    mkdir("/rg/players", 0777); for (auto& o : EXTRA) { FILE* f = fopen(("/rg/" + o.first).c_str(), "wb"); if (f) { fwrite(o.second.data(), 1, o.second.size(), f); fclose(f); } }
    FILE* f = fopen((std::string("/rg/") + MUS).c_str(), "wb"); if (!f) return false; fwrite(v.data(), 1, v.size(), f); fclose(f);
    bool ok = !uade_boot(BASE) && !uade_reset(RATE, BASE, MUS, 1) && buf(); if (!ok) { err = "o tocador do Amiga não abriu"; return false; } mi = (int)song_mins; nt = std::max(1, std::min(256, (int)song_maxs - (int)song_mins + 1)); return true;
  }
  int tracks() override { return nt; }
  bool start(int t) override { sub = t; fim = false; q.clear(); p = 0; uade_teardown(); quit_program = 0; { static char M2[300]; snprintf(M2, sizeof M2, "%s", MUS); if (custom ? uade_reset(RATE, nullptr, nullptr, 0) : (uade_boot(BASE) || uade_reset(RATE, BASE, M2, 1))) return false; } if (nt > 1) set_subsong(mi + t); return true; }
  void render(int16_t* st, int n) override { for (int i = 0; i < n * 2;) { if (p >= q.size()) { if (fim || !buf()) { fim = true; memset(st + i, 0, sizeof(int16_t) * (size_t)(n * 2 - i)); return; } } size_t k = std::min(q.size() - p, (size_t)(n * 2 - i)); memcpy(st + i, q.data() + p, k * 2); p += k; i += (int)k; } }
  int voices() override { return 4; } std::string group() override { return "Paula"; } void mute(uint32_t m) override { MUDO = m; } void ganho(int i, float g) override { if (i >= 0 && i < 4) GAN[i] = g; }
  bool ended() override { return fim; } std::string system() override { return custom ? "Amiga (Delitracker Custom)" : "Amiga"; }
  bool rip(int t, double seg) override { for (int i = 0; i < 4; i++) { UV[i] = 0; UN[i] = 0; RE[i] = false; } PR.comeca(); PRESO = true; bool ok = start(t); PRESO = false; BQ = 0; if (!ok) { PR.ativo = false; return false; } int16_t b[128]; long tot = (long)(seg * RATE); for (long k = 0; k < tot && !fim; k += 64) render(b, 64); PR.termina(); start(t); return !PR.log.empty(); }
};
int rgy_tipo(const std::string&) { return 5; }
bool rgy_pacote(const uint8_t*& d, int& n, bool& fim) { fim = true; if (n < 13 || memcmp(d, "RGPK", 4)) return false; auto u = [](const uint8_t* p) { return (uint32_t)p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24; }; uint32_t a = u(d + 5), b = u(d + 9); if (a > (uint32_t)n || b > (uint32_t)n || 13ull + a + b > (uint32_t)n) return false; d += 13 + a; n = (int)b; return true; }
std::vector<uint8_t> RGY_MOD; std::vector<double> RGY_NOTAS; int rgy_notas(Eng*, double) { return 0; }
Eng* rgy_abrir(const std::string& nome, const std::string& ext, const uint8_t* d, int n, std::string& err) { auto* e = new UadeEng(); if (e->abrir(nome, ext, d, n, err)) return e; delete e; return nullptr; }
// os tocadores não vão junto (os autores não deixaram licença escrita): o player pede ao projeto oficial do UADE na hora de tocar
extern "C" { EMSCRIPTEN_KEEPALIVE const char* rgu_faltas() { static std::string s; s.clear(); for (auto& f : FALTAS) s += (s.empty() ? "" : "\n") + f; return s.c_str(); }
EMSCRIPTEN_KEEPALIVE void rgu_poe(const char* nome, const uint8_t* d, int n) { EXTRA[nome].assign(d, d + n); }
EMSCRIPTEN_KEEPALIVE void rgu_limpa() { for (auto i = EXTRA.begin(); i != EXTRA.end();) if (i->first.compare(0, 8, "players/")) i = EXTRA.erase(i); else ++i; } }
