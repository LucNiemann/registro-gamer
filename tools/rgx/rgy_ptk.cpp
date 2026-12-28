// Registro Gamer — ProTrekkr / NoiseTrekker (.ptk): o tocador do próprio ProTrekkr (Franck Charlet, Juan Antonio Arguelles Rius e
// outros; BSD de 2 cláusulas), na versão sem janelas do rePlayer (Arnaud Nény, MIT). Um wasm à parte (rg-ptk.wasm), porque ele reserva 26 MB.
// Sintetizadores, TB-303 e efeitos são calculados na hora: não há registro de chip; a importação usa as notas e grava cada instrumento tocando sozinho.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include "rgx_eng.h"
#include <algorithm>
#include <cmath>
#include <include/version.h>
#include <replay/include/replay.h>
#include <files/include/files.h>
#define MINIMP3_IMPLEMENTATION
#include "minimp3/minimp3.h"
int AUDIO_Play_Flag; char artist[20]; char style[20]; char SampleName[128][16][64]; int Midiprg[128]; char nameins[128][20];
int Chan_Midi_Prg[MAX_TRACKS]; char Chan_History_State[256][MAX_TRACKS]; int done = 0;
extern Uint8* Mod_Memory; extern char replayerPtkName[20]; extern int Chan_Mute_State[MAX_TRACKS]; extern char Song_Tracks;
int Calc_Length(void); Uint32 STDCALL Mixer(Uint8* Buffer, Uint32 Len); int Alloc_Patterns_Pool(void);
void Set_Default_Channels_Polyphony(void) { for (int i = 0; i < MAX_TRACKS; i++) Channels_Polyphony[i] = DEFAULT_POLYPHONY; }
// samples guardados em MP3 dentro do módulo
void Unpack_MP3(Uint8* o, short* dst, int no, int nd, int) {
  static mp3dec_t dec; mp3dec_init(&dec); std::vector<short> v; short pcm[MINIMP3_MAX_SAMPLES_PER_FRAME]; int p = 0; const int pula = 1460 - 355;
  while (p < no) { mp3dec_frame_info_t f; int k = mp3dec_decode_frame(&dec, o + p, no - p, pcm, &f); if (!f.frame_bytes) break; p += f.frame_bytes; for (int i = 0; i < k; i++) v.push_back(pcm[i * f.channels]); }
  for (int i = 0; i < nd; i++) dst[i] = (size_t)(i + pula) < v.size() ? v[i + pula] : 0;
}
static bool iniciado = false;
void (*rg_ptk_nota)(int, int, int, int) = nullptr;
std::vector<double> RGY_NOTAS; static double TNOTA = 0;   // [t, canal * 8 + subcanal, nota (-1: solta), instrumento]
static void anotaNota(int c, int s, int n, int i) { if (n > 120 || c > 15 || s > 7) return; if (RGY_NOTAS.size() < 4000000) RGY_NOTAS.insert(RGY_NOTAS.end(), { TNOTA, (double)(c * 8 + s), n == 120 ? -1.0 : (double)n, (double)i }); }
static int BLOCO = 1024;
class PtkEng : public Eng {
  std::vector<uint8_t> d; double dur = 0; bool fim = false; uint32_t mudo = 0; float gan[32]; double fase = 1; float a[2] = { 0, 0 }, b[2] = { 0, 0 }; float bl[1024 * 2]; int bp = 0, bn = 0;
  void aplica() { for (int i = 0; i < MAX_TRACKS && i < 32; i++) Chan_Mute_State[i] = (mudo >> i & 1) || gan[i] <= 0; }
  bool carrega() { if (Mod_Memory) { free(Mod_Memory); Mod_Memory = nullptr; } done = 0; return Load_Ptk(ReplayerFile(d.data(), d.size())); }
  void amostra(float* x) {
    if (bp == bn) { memset(bl, 0, sizeof bl); done = 0; bn = (int)Mixer((Uint8*)bl, BLOCO); if (bn <= 0 || bn > BLOCO) bn = BLOCO; TNOTA += bn / 44100.0; bp = 0; }
    x[0] = bl[bp * 2]; x[1] = bl[bp * 2 + 1]; bp++;
  }
public:
  PtkEng() { for (auto& g : gan) g = 1; }
  ~PtkEng() { Ptk_Stop(); }
  static bool eh(const uint8_t* d, int n) { return n > 8 && (!memcmp(d, "PROTREK", 7) || !memcmp(d, "TWNNSNG", 7)); }
  bool abrir(const uint8_t* x, int n) {
    d.assign(x, x + n); if (!iniciado) { Ptk_InitDriver(); Alloc_Patterns_Pool(); iniciado = true; } else Ptk_Stop();
    if (!carrega()) return false; dur = Calc_Length(); return true;
  }
  bool start(int) override { Ptk_Stop(); if (!carrega()) return false; fase = 1; bp = bn = 0; a[0] = a[1] = b[0] = b[1] = 0; Ptk_Play(); aplica(); return true; }
  void render(int16_t* st, int n) override {   // o ProTrekkr toca sempre a 44100 Hz
    double p = 44100.0 / RATE;
    for (int i = 0; i < n; i++) { while (fase >= 1) { a[0] = b[0]; a[1] = b[1]; amostra(b); fase -= 1; }
      for (int c = 0; c < 2; c++) { float x = (a[c] + (b[c] - a[c]) * (float)fase) * 32767.f; st[i * 2 + c] = (int16_t)(x > 32767 ? 32767 : x < -32768 ? -32768 : x); } fase += p; }
  }
  Info info(int) override { Info i; if (dur > 0) { i.dur = dur; i.hasLoop = true; i.loop = dur; } return i; }
  int voices() override { return std::min((int)MAX_TRACKS, std::max(1, (int)Song_Tracks)); }
  std::string group() override { return "PCM"; }
  void mute(uint32_t m) override { mudo = m; aplica(); }
  void ganho(int i, float g) override { if (i >= 0 && i < 32) { gan[i] = g; aplica(); } }   // só cala: o tocador não tem volume por faixa
  static std::string txt(const char* t, int n) { std::string o; for (int i = 0; i < n && t[i]; i++) if (t[i] >= 0x20) o += t[i]; while (!o.empty() && o.back() == ' ') o.pop_back(); return o; }
  std::string title() override { return txt(replayerPtkName, 20); }
  std::string author() override { return txt(artist, 20); }
  std::string system() override { return "ProTrekkr"; }
};
int rgy_notas(Eng* e, double seg) { RGY_NOTAS.clear(); TNOTA = 0; BLOCO = 64; e->start(0); e->mute(0); TNOTA = 0; rg_ptk_nota = anotaNota; int16_t b[128]; for (long q = (long)(seg * RATE); q > 0; q -= 64) e->render(b, 64); rg_ptk_nota = nullptr; BLOCO = 1024; e->start(0); return (int)(RGY_NOTAS.size() / 4); }
Eng* rgy_ptk(const uint8_t* d, int n) { if (!PtkEng::eh(d, n)) return nullptr; auto* e = new PtkEng(); if (e->abrir(d, n)) return e; delete e; return nullptr; }
// o que a rgy_api.cpp pede
int rgy_tipo(const std::string& e) { return e == "ptk" || e == "ntk"; }
bool rgy_pacote(const uint8_t*&, int&, bool&) { return false; }
PaulaRip PR; std::vector<uint8_t> RGY_MOD;
Eng* rgy_abrir(const std::string&, const std::string&, const uint8_t* d, int n, std::string&) { return rgy_ptk(d, n); }
