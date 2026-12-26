// Registro Gamer — rgx: motor dos formatos "extras" do Chiptune Player (site, programa para PC e Android, Tracker/Studio).
// Um só ponto de entrada (rgx_*) para várias bibliotecas abertas, escolhidas pela extensão do arquivo:
//   AdPlug (Simon Peter e colaboradores, LGPL 2.1) + Nuked OPL3 (nukeykt) .... RAD, A2M, HSC, D00, IMF, CMF, SA2, ... (AdLib)
//   AtariAudio (Arnaud Carré, MIT) .............................................. YM e SNDH (Atari ST)
//   ayumi (Peter Sovietov, MIT) + pt3player (Volutar, MIT) ....................... PT3 (Vortex Tracker), VTX, PSG (AY / YM)
//   pmdmini / PMDWin / fmgen (BouKiCHi, C60, cisc; GPL 2) ....................... PMD (PC-98: .M, .M2, .MZ)
//   HivelyTracker (Pete Gordon, BSD 3) ........................................... HVL e AHX
//   libpxtone (Studio Pixel; versão de Vitaly Novichkov) ......................... PxTone (.ptcop, .pttune)
//   organya.h (Strultz, zlib) .................................................... Organya (.org, Cave Story)
//   klystron (Tero Lindeman, MIT) ................................................ klystrack (.kt)
//   libkss (Mitsutaka Okazaki / digital-sound-antiques, ISC; emu2149, emu2212, emu2413, emu8950, emu76489, kmz80)
//     ............................................................................ KSS (MSX, Master System, Game Gear) — só no
//     programa (RGX_COM_KSS); no site o KSS toca pelo NEZplug. Sem os drivers MGS/MuSICA/MPK/OPX (licença à parte).
//   Audio Overload SDK (R. Belmont e Richard Bannister, BSD: leitura do formato) + SPU do Highly Experimental (Neill
//     Corlett, GPL 3) ............................................................ SPU (registro do SPU do PlayStation)
//   in_wsr (plugin do Winamp que criou o formato; núcleo do Oswan e o NEC V30MZ de Bryan McPhail, a partir do MAME;
//     versão do audiodecoder.wsr do Team Kodi, GPL 2 ou posterior) ............. WSR (WonderSwan e WonderSwan Color)
//   6502 próprio + VIA/TED + som do VIC-20 e do TED (VICE, GPL 2 ou posterior) e do PET (como o Furnace) ... PRG do
//     VIC-20, PET e Plus/4 (os programas que o Tracker exporta: tocam sem as ROMs)
//   KMZ80 (Mamiya, domínio público, a cópia do libkss) + D65010G031 (Furnace, zlib) e DAVE (ep128emu de Istvan Varga,
//     GPL 2 ou posterior) ......................... ROM do Casio PV-1000 (.pv) e programa do Enterprise (.com) do Tracker
//   6502 próprio + som do Supervision (núcleo do Potator modificado por AArt1256, do Furnace) ... ROM do Watara
//     Supervision (.sv) do Tracker
//   yamaha-smaf-player (Apache 2.0) ............................................... SMAF (.mmf) do MA-1/MA-2/MA-3/MA-5
// Importação (Tracker/Studio): rgx_set_log() recebe cada escrita no chip de som — 90 = OPL3 (a = banco<<8 | reg),
// 91 = AY/YM (a = chip<<8 | reg), 92 = OPNA (a = porta<<8 | reg), 93/94 = WonderSwan; os formatos que o Tracker exporta:
// 95 = VIC-20 (900Ah-900Eh), 96 = TED (FF0Eh-FF12h), 97 = PET (8-9 período, 10-11 VIA, 20h modo do programa), 98 = PV-1000 (0-3), 99 = DAVE (0-15),
// 100 = Supervision (10h-2Fh) — com o tempo em segundos.
// Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer · SPDX-License-Identifier: GPL-3.0-or-later
#include <cstdint>
#include <cstring>
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <string>
#include <vector>
#include <map>
#include <memory>
#include <algorithm>

// ── PRG do VIC-20, PET e Plus/4: 6502 próprio + VIA/TED + som (VIC e TED do VICE, GPL 2+; PET como no Furnace) ──
extern "C" {
#include "cbm/cpu6502.h"
#include "cbm/vic20sound.h"
#include "cbm/ted-sound.h"
}
// ── ROM do PV-1000 e programa do Enterprise: KMZ80 + D65010G031 / DAVE ──
extern "C" {
#include "z80/rgz80ren.h"
#include "z80/kmz80/kmz80.h"
}
#include "z80/d65modified.h"
#include "z80/dave/dave.hpp"
// ── ROM do Supervision: 6502 próprio + som do Supervision ──
#include "sv/supervision.h"
// ── SMAF: yamaha-smaf-player (Apache 2.0) ──
#include "smaf/smaf_file.h"
#include "smaf/ma_player.h"
// ── AdPlug ──
#include "adplug/adplug.h"
#include "adplug/fprovide.h"
#include "binio/binstr.h"
extern "C" {
#include "adplug/nukedopl.h"
}
// ── Atari ST ──
#include "atari/SndhRenderer.h"
#include "atari/YmRenderer.h"
#include "atari/external/lzh.h"
// ── AY: ayumi + PT3 ──
extern "C" {
#include "pt3/ayumi.h"
#include "pt3/pt3player.h"
int rg_pt3_pos(int ch);
int rg_pt3_loop(int ch);
}
// ── PMD ──
#include "pmd/pmdmini.h"
extern "C" { int maskon(int ch); int maskoff(int ch); void getpcmdata(short* buf, int len); int pmd_length_ms(void); int pmd_loop_ms(void); }
// ── HivelyTracker (hvl/hvl_rg.c) ──
extern "C" {
void* rghvl_open(const uint8_t* d, uint32_t n, int rate); void rghvl_free(void* t); int rghvl_subsongs(void* t); int rghvl_init(void* t, int s);
int rghvl_frame_len(void* t, int rate); void rghvl_frame(void* t, int16_t* st); void rghvl_tick(void* t); int rghvl_ended(void* t);
int rghvl_channels(void* t); int rghvl_speed(void* t); int rghvl_hively(void* t); const char* rghvl_name(void* t);
extern uint32_t rg_hvl_mute;
}
// ── PxTone ──
#include "pxtone/pxtnService.h"
#include "pxtone/pxtnError.h"
// ── Organya ──
#include "organya/organya.h"
#include "organya/rg_wdb.h"
// ── klystrack (klystron, de Tero Lindeman; MIT) ──
extern "C" {
typedef struct KPlayer_t KPlayer; typedef struct KSong_t KSong;
typedef struct { char* song_title; char* instrument_name[128]; int n_instruments; int n_channels; } KSongInfo;
KSong* KSND_LoadSongFromMemory(KPlayer* player, void* data, int data_size); void KSND_FreeSong(KSong* song); int KSND_GetSongLength(const KSong* song);
const KSongInfo* KSND_GetSongInfo(KSong* song, KSongInfo* data); int KSND_GetPlayTime(KSong* song, int position);
KPlayer* KSND_CreatePlayerUnregistered(int sample_rate); void KSND_FreePlayer(KPlayer* player); void KSND_PlaySong(KPlayer* player, KSong* song, int start_position);
void KSND_Stop(KPlayer* player); int KSND_FillBuffer(KPlayer* player, short* buffer, int buffer_length); void KSND_SetLooping(KPlayer* player, int looping);
void KSND_RgMute(KPlayer* player, unsigned int mask); int KSND_RgLoopPoint(KSong* song);
}

extern "C" {
// SPU do PlayStation do Highly Experimental (Neill Corlett, ../he): para o formato SPU (registro das escritas no SPU)
int spucore_init(void);
unsigned spu_get_state_size(unsigned char version);
void spu_clear_state(void* state, unsigned char version);
void spu_render(void* state, short* buf, unsigned samples);
void spu_sh(void* state, unsigned a, unsigned short d);
void spu_dma(void* state, unsigned core, void* mem, unsigned mem_ofs, unsigned mem_mask, unsigned bytes, int iswrite);
void spu_enable_main(void* state, unsigned char enable);
void spu_enable_reverb(void* state, unsigned char enable);
extern unsigned rg_voice_mask;   // (rgpsx.c no programa; rgx-spu.c no site) vozes que podem tocar
#include "wsr/wsr_player.h"
extern void (*wsr_rg_log)(int tipo, int endereco, int valor);
}
#ifdef RGX_COM_KSS
extern "C" {
#include "kssplay.h"
#include "vm/vm.h"
#include "emu76489.h"
}
#endif

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#define RGX_API extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define RGX_API extern "C"
#endif

// ───────────────────────── comum ─────────────────────────
static int RATE = 44100;
static double TEMPO = 0;   // segundos já tocados (para o registro da importação)
typedef void (*rgx_log_fn)(double t, int chip, int a, int d);
static rgx_log_fn LOG = nullptr;
static void rlog(int chip, int a, int d) { if (LOG) LOG(TEMPO, chip, a, d); }
extern "C" void rg_ym_log(int reg, int val) { rlog(91, reg, val); }        // gancho do ym2149c (AtariAudio)
extern "C" void rg_opna_log(unsigned a, unsigned d) { rlog(92, (int)a, (int)d); }   // gancho do fmgen (PMD)

static std::map<std::string, std::vector<uint8_t>> ARQ;   // arquivos de apoio (bancos, amostras), pelo nome em minúsculas
static std::string low(std::string s) { for (auto& c : s) c = (char)tolower((unsigned char)c); return s; }
static std::string base(const std::string& p) { size_t k = p.find_last_of("/\\"); return k == std::string::npos ? p : p.substr(k + 1); }

struct Info { double dur = -1, intro = 0, loop = 0; bool hasLoop = false; };

struct Eng {
  virtual ~Eng() {}
  virtual int tracks() { return 1; }
  virtual bool start(int track) = 0;
  virtual void render(int16_t* st, int n) = 0;   // n quadros estéreo
  virtual Info info(int) { return Info(); }
  virtual int voices() { return 0; }
  virtual std::string voiceName(int i) { return "Canal " + std::to_string(i + 1); }
  virtual std::string group() { return ""; }
  virtual void mute(uint32_t) {}
  virtual void ganho(int, float) {}   // volume da voz no player (1 = normal)
  virtual std::string title() { return ""; }
  virtual std::string author() { return ""; }
  virtual std::string system() { return ""; }
  virtual int chipClock() { return 0; }   // relógio do chip (importação)
  virtual int chipType() { return 0; }    // 1 = YM2149 (AY no caso contrário)
  virtual bool ended() { return false; }
};

// ───────────────────────── AdLib (AdPlug) ─────────────────────────
class MemProvider : public CFileProvider {
public:
  const uint8_t* d = nullptr; size_t n = 0; std::string nome;
  binistream* open(std::string f) const override {
    std::string b = low(base(f));
    if (b == low(base(nome))) return new binisstream((void*)d, n);
    auto it = ARQ.find(b);
    if (it != ARQ.end()) return new binisstream((void*)it->second.data(), it->second.size());
    return nullptr;
  }
  void close(binistream* f) const override { delete f; }
};

// volume de cada voz: cada motor tem o seu vetor (alterações marcadas "Registro Gamer" nas fontes)
#define POE_GANHO(v, b, i, g) do { v[i] = g; if (g == 1.0f) b &= ~(1u << (i)); else b |= 1u << (i); } while (0)
extern "C" { extern float rg_opl_ganho[18]; extern unsigned rg_opl_ganhos; extern float rg_hvl_ganho[32]; extern uint32_t rg_hvl_ganhos; extern float rg_cyd_ganho[64]; extern unsigned rg_cyd_ganhos;
  extern float rg_ws_ganho[4]; extern unsigned rg_ws_ganhos; extern float rg_spu_ganho[2][24]; extern unsigned rg_spu_ganhos[2]; void pmd_rg_ganho(int, float); }
extern float rg_ym_ganho[3]; extern bool rg_ym_ganhos;

class RgOpl : public Copl {
public:
  opl3_chip chip; uint8_t keyb[2][9]; uint32_t mudo = 0;
  RgOpl() { currType = TYPE_OPL3; init(); }
  void init() override { OPL3_Reset(&chip, RATE); memset(keyb, 0, sizeof keyb); currChip = 0; }
  void write(int reg, int val) override {
    int a = (currChip << 8) | (reg & 0xFF);
    rlog(90, a, val);
    if ((reg & 0xF0) == 0xB0 && (reg & 0x0F) < 9) {
      int c = currChip * 9 + (reg & 0x0F); keyb[currChip][reg & 0x0F] = (uint8_t)val;
      if (mudo & (1u << c)) val &= ~0x20;
    }
    OPL3_WriteRegBuffered(&chip, (uint16_t)a, (uint8_t)val);
  }
  void aplicaMudo(uint32_t m) {
    mudo = m;
    for (int b = 0; b < 2; b++) for (int i = 0; i < 9; i++) {
      int v = keyb[b][i]; if (m & (1u << (b * 9 + i))) v &= ~0x20;
      OPL3_WriteRegBuffered(&chip, (uint16_t)((b << 8) | (0xB0 + i)), (uint8_t)v);
    }
  }
};

class AdlibEng : public Eng {
  std::vector<uint8_t> dados; std::string nome; MemProvider prov; RgOpl opl; CPlayer* pl = nullptr;
  double falta = 0; bool fim = false; int sub = 0;
public:
  bool abrir(const uint8_t* d, int n, const std::string& nm) {
    dados.assign(d, d + n); nome = nm; prov.d = dados.data(); prov.n = dados.size(); prov.nome = nm;
    pl = CAdPlug::factory(nm, &opl, CAdPlug::players, prov);
    return pl != nullptr;
  }
  ~AdlibEng() { delete pl; }
  int tracks() override { return std::max(1, (int)pl->getsubsongs()); }
  bool start(int t) override { sub = t; opl.init(); opl.aplicaMudo(opl.mudo); pl->rewind(t); falta = 0; fim = false; return true; }
  void render(int16_t* st, int n) override {
    while (n > 0) {
      if (falta <= 0) { if (!pl->update()) fim = true; falta += RATE / std::max(1.0f, pl->getrefresh()); }
      int k = std::min(n, std::max(1, (int)falta));
      OPL3_GenerateStream(&opl.chip, st, (uint32_t)k);
      st += k * 2; n -= k; falta -= k; TEMPO += (double)k / RATE;
    }
  }
  Info info(int t) override {
    Info i; unsigned long ms = pl->songlength(t); pl->rewind(t);
    if (ms > 0) { i.dur = (double)ms; i.hasLoop = true; i.intro = 0; i.loop = (double)ms; }
    return i;
  }
  bool ended() override { return false; }   // AdLib: repete; a duração vem do songlength
  int voices() override { return 18; }
  std::string voiceName(int i) override { return "FM " + std::to_string(i + 1); }
  std::string group() override { return "OPL3"; }
  void mute(uint32_t m) override { if (m != opl.mudo) opl.aplicaMudo(m); }
  void ganho(int i, float g) override { POE_GANHO(rg_opl_ganho, rg_opl_ganhos, i, g); }
  std::string title() override { return pl->gettitle(); }
  std::string author() override { return pl->getauthor(); }
  std::string system() override { return "AdLib (" + pl->gettype() + ")"; }
  int chipClock() override { return 14318180; }
};

// ───────────────────────── Atari ST (AtariAudio): YM e SNDH ─────────────────────────
class AtariEng : public Eng {
  std::vector<uint8_t> dados; AtariAudioRenderer* r = nullptr; bool sndh; std::vector<int16_t> mono; int sub = 0;
public:
  bool abrir(const uint8_t* d, int n, bool eSndh) {
    sndh = eSndh; dados.assign(d, d + n);
    if (sndh) r = SndhRenderer::Create(dados.data(), (uint32_t)dados.size(), (uint32_t)RATE);
    else r = YmRenderer::Create(dados.data(), (uint32_t)dados.size(), (uint32_t)RATE, 2000000);
    return r != nullptr;
  }
  ~AtariEng() { if (r) AtariAudioRenderer::Destroy(r); }
  int tracks() override { return std::max(1, (int)r->GetSongInfo().subsongCount); }
  bool start(int t) override { sub = t; return sndh ? ((SndhRenderer*)r)->InitSubSong(t + 1, true) : ((YmRenderer*)r)->InitSubSong(t + 1, true); }
  void render(int16_t* st, int n) override {
    mono.resize(n);
    if (sndh) ((SndhRenderer*)r)->AudioRender(mono.data(), (uint32_t)n); else ((YmRenderer*)r)->AudioRender(mono.data(), (uint32_t)n);
    for (int i = 0; i < n; i++) st[2 * i] = st[2 * i + 1] = mono[i];
    TEMPO += (double)n / RATE;
  }
  Info info(int t) override {
    Info i; uint32_t s = sndh ? ((SndhRenderer*)r)->GetSubsongDurationSample(t + 1) : ((YmRenderer*)r)->GetSubsongDurationSample(t + 1);
    if (s) { i.dur = s * 1000.0 / RATE; i.hasLoop = !sndh; i.loop = i.dur; }
    return i;
  }
  int voices() override { return 3; }
  std::string voiceName(int i) override { return std::string("Canal ") + (char)('A' + i); }
  std::string group() override { return "YM2149"; }
  void mute(uint32_t m) override { if (sndh) ((SndhRenderer*)r)->MuteVoices(m); else ((YmRenderer*)r)->MuteVoices(m); }
  void ganho(int i, float g) override { if (i > 2) return; rg_ym_ganho[i] = g; rg_ym_ganhos = rg_ym_ganho[0] != 1 || rg_ym_ganho[1] != 1 || rg_ym_ganho[2] != 1; }
  std::string title() override { const auto& s = r->GetSongInfo(); return s.musicName ? s.musicName : ""; }
  std::string author() override { const auto& s = r->GetSongInfo(); return s.musicAuthor ? s.musicAuthor : ""; }
  std::string system() override { return "Atari ST (YM2149)"; }
  int chipClock() override { return 2000000; }
  int chipType() override { return 1; }
};

// ───────────────────────── AY por quadros (ayumi): PT3, VTX, PSG ─────────────────────────
class AyEng : public Eng {
protected:
  struct ayumi ay[2]; int nChips = 1; int clock = 1773400; bool ym = false; double fps = 50; double acc = 0;
  uint32_t mudo = 0; uint8_t regs[2][16]; uint8_t ult[2][16]; long quadro = 0;
  std::string tit, aut, sis = "ZX Spectrum (AY-3-8910)";
  virtual bool tique(int chip, uint8_t* r) = 0;   // registros do próximo quadro (r[13] = 255: envelope sem mudança); false = acabou
  bool acabou = false; float gv[6] = { 1, 1, 1, 1, 1, 1 };
  void pans() {   // ABC, com o volume de cada canal
    static const double p[3] = { 0.1, 0.5, 0.9 };
    for (int c = 0; c < 2; c++) for (int v = 0; v < 3; v++) { ayumi_set_pan(&ay[c], v, p[v], 0); if (gv[c * 3 + v] != 1.0f) { ay[c].channels[v].pan_left *= gv[c * 3 + v]; ay[c].channels[v].pan_right *= gv[c * 3 + v]; } }
  }
  void cfg() {
    for (int c = 0; c < 2; c++) {
      ayumi_configure(&ay[c], ym ? 1 : 0, (double)clock, RATE);
      memset(ult[c], 0xFF, 16);
    }
    pans();
  }
  void aplica(int c, const uint8_t* r) {
    for (int k = 0; k < 14; k++) if (k != 13 || r[13] != 255) if (r[k] != ult[c][k] || k == 13) { rlog(91, (c << 8) | k, r[k]); ult[c][k] = r[k]; }
    ayumi_set_tone(&ay[c], 0, (r[1] << 8) | r[0]); ayumi_set_tone(&ay[c], 1, (r[3] << 8) | r[2]); ayumi_set_tone(&ay[c], 2, (r[5] << 8) | r[4]);
    ayumi_set_noise(&ay[c], r[6]);
    for (int v = 0; v < 3; v++) {
      bool m = mudo & (1u << (c * 3 + v));
      ayumi_set_mixer(&ay[c], v, m ? 1 : (r[7] >> v) & 1, m ? 1 : (r[7] >> (v + 3)) & 1, m ? 0 : r[8 + v] >> 4);
      ayumi_set_volume(&ay[c], v, m ? 0 : r[8 + v] & 15);
    }
    ayumi_set_envelope(&ay[c], (r[12] << 8) | r[11]);
    if (r[13] != 255) ayumi_set_envelope_shape(&ay[c], r[13] & 15);
  }
public:
  void render(int16_t* st, int n) override {
    double passo = RATE / fps;
    for (int i = 0; i < n; i++) {
      if (acc <= 0) {
        for (int c = 0; c < nChips; c++) { if (!tique(c, regs[c])) acabou = true; aplica(c, regs[c]); }
        acc += passo; quadro++;
      }
      acc -= 1;
      double l = 0, r = 0;
      for (int c = 0; c < nChips; c++) { ayumi_process(&ay[c]); ayumi_remove_dc(&ay[c]); l += ay[c].left; r += ay[c].right; }
      double g = 0.5 * 32767 / nChips;
      st[2 * i] = (int16_t)std::max(-32768.0, std::min(32767.0, l * g));
      st[2 * i + 1] = (int16_t)std::max(-32768.0, std::min(32767.0, r * g));
      if ((i & 63) == 63) TEMPO += 64.0 / RATE;
    }
    TEMPO += (double)(n & 63) / RATE;
  }
  bool ended() override { return acabou; }
  int voices() override { return 3 * nChips; }
  std::string voiceName(int i) override { return (nChips > 1 ? "AY" + std::to_string(i / 3 + 1) + " " : std::string("")) + "Canal " + (char)('A' + i % 3); }
  std::string group() override { return ym ? "YM2149" : "AY-3-8910"; }
  void mute(uint32_t m) override { mudo = m; }
  void ganho(int i, float g) override { if (i < 6) { gv[i] = g; pans(); } }
  std::string title() override { return tit; }
  std::string author() override { return aut; }
  std::string system() override { return sis; }
  int chipClock() override { return clock; }
  int chipType() override { return ym ? 1 : 0; }
};

static std::string limpa(const char* s, size_t n) { std::string r; for (size_t i = 0; i < n && s[i]; i++) r += s[i]; while (!r.empty() && r.back() == ' ') r.pop_back(); size_t a = 0; while (a < r.size() && r[a] == ' ') a++; return r.substr(a); }

class Pt3Eng : public AyEng {
  std::vector<uint8_t> dados; long total = 0, introQ = 0;
  bool tique(int c, uint8_t* r) override { func_play_tick(c); func_getregs(r, c); return true; }
public:
  bool abrir(const uint8_t* d, int n) {
    if (n < 100 || n > 65536) return false;
    dados.assign(d, d + n); dados.resize(n + 16, 0);
    if (!func_setup_music(dados.data(), n, 0, 0)) return false;
    nChips = (memcmp(&dados[n - 4 > 0 ? n - 4 : 0], "TS", 0) == 0 && false) ? 1 : 1;
    // TurboSound: o pt3player prepara o 2º módulo no canal 1 quando o arquivo traz os dois
    if (n > 16 && (!memcmp(&dados[n - 16], "02TS", 4) || !memcmp(&dados[n - 20], "03TS", 4))) nChips = 2;
    if (memcmp(d, "Vortex Tracker", 14) == 0 || memcmp(d, "ProTracker 3", 12) == 0) { tit = limpa((const char*)d + 30, 32); aut = limpa((const char*)d + 66, 32); }
    // duração: conta os quadros até a lista de posições voltar ao início do laço
    func_restart_music(0); int lp = rg_pt3_loop(0), ult = 0; long q = 0; bool viuLaco = false;
    for (; q < 50L * 60 * 15; q++) {
      func_play_tick(0); int p = rg_pt3_pos(0);
      if (!viuLaco && p == lp && lp > 0) { viuLaco = true; introQ = q; }
      if (p < ult) break; ult = p;
    }
    total = q >= 50L * 60 * 15 ? 0 : q; if (lp == 0) introQ = 0;
    return true;
  }
  bool start(int) override { cfg(); for (int c = 0; c < nChips; c++) func_restart_music(c); acc = 0; quadro = 0; acabou = false; return true; }
  Info info(int) override { Info i; if (total > 0) { i.dur = total * 20.0; i.hasLoop = true; i.intro = introQ * 20.0; i.loop = i.dur - i.intro; } return i; }
};

class VtxEng : public AyEng {   // VTX (LH5) e PSG: quadros de 14 registros
  std::vector<uint8_t> q; long nq = 0, laco = 0, pos = 0; bool psg = false;
  bool tique(int, uint8_t* r) override {
    if (pos >= nq) { pos = laco; if (laco >= nq) { memset(r, 0, 13); r[7] = 0x3F; r[13] = 255; return false; } }
    for (int k = 0; k < 14; k++) r[k] = q[(size_t)pos * 14 + k];
    pos++; return true;
  }
public:
  bool abrirVtx(const uint8_t* d, int n) {
    if (n < 20) return false;
    ym = (d[0] == 'y' || d[0] == 'Y');
    int stereo = d[2]; (void)stereo;
    laco = d[3] | (d[4] << 8); clock = d[5] | (d[6] << 8) | (d[7] << 16) | (d[8] << 24); fps = d[9] ? d[9] : 50;
    uint32_t tam = d[12] | (d[13] << 8) | (d[14] << 16) | ((uint32_t)d[15] << 24);
    int o = 16; std::string s[5];
    for (int k = 0; k < 5 && o < n; k++) { while (o < n && d[o]) s[k] += (char)d[o++]; o++; }
    tit = s[0]; aut = s[1]; if (!s[2].empty()) tit += tit.empty() ? s[2] : " (" + s[2] + ")";
    if (o >= n || tam == 0 || tam > 64 * 1024 * 1024) return false;
    std::vector<uint8_t> raw(tam);
    LzhDepacker lz; if (!lz.LzUnpack((void*)(d + o), n - o, raw.data(), (int)tam)) return false;
    nq = tam / 14; q.resize((size_t)nq * 14);
    for (long f = 0; f < nq; f++) for (int k = 0; k < 14; k++) q[(size_t)f * 14 + k] = raw[(size_t)k * nq + f];   // os registros vêm um de cada vez
    for (long f = 0; f < nq; f++) if (f > 0 && q[(size_t)f * 14 + 13] == q[(size_t)(f - 1) * 14 + 13]) {} // a forma do envelope repete: o tocador decide
    if (laco >= nq) laco = 0;
    sis = ym ? "YM2149 (VTX)" : "AY-3-8910 (VTX)";
    return true;
  }
  bool abrirPsg(const uint8_t* d, int n) {
    if (n < 16 || memcmp(d, "PSG\x1a", 4)) return false;
    psg = true; clock = 1773400; fps = 50; uint8_t r[16]; memset(r, 0, 16); r[7] = 0x3F; r[13] = 255;
    std::vector<uint8_t> f; int o = 16; bool fim = false;
    // o primeiro 0xFF fecha o quadro inicial
    while (o < n && !fim) {
      uint8_t c = d[o++];
      if (c == 0xFF) { f.insert(f.end(), r, r + 14); r[13] = 255; }
      else if (c == 0xFE) { int k = o < n ? d[o++] * 4 : 0; for (int j = 0; j < k; j++) { f.insert(f.end(), r, r + 14); r[13] = 255; } }
      else if (c == 0xFD) fim = true;
      else if (c < 16 && o < n) r[c] = d[o++];
      else o++;
    }
    q = f; nq = (long)q.size() / 14; laco = nq;   // PSG não tem laço
    sis = "AY-3-8910 (PSG)";
    return nq > 0;
  }
  bool start(int) override { cfg(); pos = 0; acc = 0; quadro = 0; acabou = false; return true; }
  Info info(int) override { Info i; i.dur = nq * 1000.0 / fps; if (!psg && laco < nq) { i.hasLoop = true; i.intro = laco * 1000.0 / fps; i.loop = i.dur - i.intro; } return i; }
};

// ───────────────────────── PC-98 PMD (pmdmini) ─────────────────────────
static bool PMDINI = false;
static std::string pastaTemp() {
#ifdef __EMSCRIPTEN__
  return "/rgx";
#else
  const char* t = getenv("TMPDIR"); std::string b = t && *t ? t : "/tmp";
#ifdef _WIN32
  const char* w = getenv("TEMP"); if (w && *w) b = w;
#endif
  return b + "/rgx-pmd";
#endif
}
#ifdef _WIN32
#include <direct.h>
static void mkd(const std::string& p) { _mkdir(p.c_str()); }
#else
#include <sys/stat.h>
static void mkd(const std::string& p) { mkdir(p.c_str(), 0755); }
#endif
static void grava(const std::string& p, const uint8_t* d, size_t n) { FILE* f = fopen(p.c_str(), "wb"); if (f) { fwrite(d, 1, n, f); fclose(f); } }

class PmdEng : public Eng {
  char t[1024] = {0}, a[1024] = {0}; int partes = 0; std::string arq; uint32_t mudo = 0; bool tocando = false;
public:
  bool abrir(const uint8_t* d, int n) {
    if (n < 3 || d[0] > 0x0F || (d[1] != 0x18 && d[1] != 0x1A) || (d[2] && d[2] != 0xE6)) return false;
    std::string dir = pastaTemp(); mkd(dir);
    for (auto& f : ARQ) grava(dir + "/" + f.first, f.second.data(), f.second.size());
    arq = dir + "/musica.m"; grava(arq, d, n);
    if (!PMDINI) { pmd_init(); PMDINI = true; }
    pmd_setrate(RATE);
    return true;
  }
  bool start(int) override {
    if (tocando) { pmd_stop(); tocando = false; }
    if (pmd_play(arq.c_str(), (char*)pastaTemp().c_str())) return false;
    tocando = true;
    pmd_get_title(t); pmd_get_compo(a); partes = pmd_get_tracks(); mute(mudo); return true;
  }
  ~PmdEng() { if (tocando) pmd_stop(); }
  void render(int16_t* st, int n) override {
    while (n > 0) { int k = std::min(n, 4096); getpcmdata(st, k); st += 2 * k; n -= k; TEMPO += (double)k / RATE; }
  }
  Info info(int) override { Info i; int l = pmd_length_ms(), lp = pmd_loop_ms(); if (l > 0) { i.dur = l; if (lp > 0) { i.hasLoop = true; i.loop = lp; i.intro = std::max(0, l - lp); } } return i; }
  int voices() override { return partes > 0 ? std::min(partes, 32) : 0; }
  std::string voiceName(int i) override {
    static const char* nm[] = { "FM 1", "FM 2", "FM 3", "FM 4", "FM 5", "FM 6", "SSG 1", "SSG 2", "SSG 3", "ADPCM", "Ritmo" };
    if (i >= 11 && i < 14) return "FM 3 extra " + std::to_string(i - 10);
    if (i >= 16 && i < 24) return "PPZ8 " + std::to_string(i - 15);
    return i < 11 ? nm[i] : "Parte " + std::to_string(i + 1);
  }
  std::string group() override { return "YM2608 (OPNA)"; }
  void mute(uint32_t m) override { mudo = m; for (int i = 0; i < voices(); i++) { if (m & (1u << i)) maskon(i); else maskoff(i); } }
  void ganho(int i, float g) override { pmd_rg_ganho(i, g); }
  std::string title() override { return t; }
  std::string author() override { return a; }
  std::string system() override { return "PC-98 (PMD)"; }
  int chipClock() override { return 7987200; }
};

// ───────────────────────── HivelyTracker / AHX ─────────────────────────
class HvlEng : public Eng {
  std::vector<uint8_t> dados; void* ht = nullptr; std::vector<int16_t> q; size_t qi = 0, qn = 0;
public:
  bool abrir(const uint8_t* d, int n) { dados.assign(d, d + n); ht = rghvl_open(dados.data(), (uint32_t)dados.size(), RATE); return ht != nullptr; }
  ~HvlEng() { rghvl_free(ht); }
  int tracks() override { return rghvl_subsongs(ht); }
  bool start(int t) override { qi = qn = 0; return rghvl_init(ht, t) != 0; }
  void render(int16_t* st, int n) override {
    while (n > 0) {
      if (qi >= qn) { int fr = rghvl_frame_len(ht, RATE); q.assign((size_t)fr * 2 + 8, 0); rghvl_frame(ht, q.data()); qi = 0; qn = (size_t)fr; }
      size_t k = std::min((size_t)n, qn - qi);
      memcpy(st, &q[qi * 2], k * 4); st += k * 2; n -= (int)k; qi += k; TEMPO += (double)k / RATE;
    }
  }
  bool ended() override { return false; }   // HVL/AHX: repete; a duração vem da medida
  Info info(int t) override {
    Info i; rghvl_init(ht, t); long f = 0;
    while (!rghvl_ended(ht) && f < 50L * 60 * 30 * 4) { rghvl_tick(ht); f++; }
    rghvl_init(ht, t);
    i.dur = f * 1000.0 / (50 * rghvl_speed(ht)); i.hasLoop = true; i.loop = i.dur;
    return i;
  }
  int voices() override { return rghvl_channels(ht); }
  std::string group() override { return rghvl_hively(ht) ? "HivelyTracker" : "AHX"; }
  void mute(uint32_t m) override { rg_hvl_mute = m; }
  void ganho(int i, float g) override { POE_GANHO(rg_hvl_ganho, rg_hvl_ganhos, i, g); }
  std::string title() override { return rghvl_name(ht); }
  std::string system() override { return "Amiga (AHX/HivelyTracker)"; }
};

// ───────────────────────── PxTone ─────────────────────────
struct MemIO { const uint8_t* d; int32_t n, p; };
static bool px_r(void* u, void* dst, int32_t sz, int32_t num) { MemIO* m = (MemIO*)u; int32_t t = sz * num; if (m->p + t > m->n) return false; memcpy(dst, m->d + m->p, t); m->p += t; return true; }
static bool px_w(void*, const void*, int32_t, int32_t) { return false; }
static bool px_s(void* u, int32_t mode, int32_t sz) { MemIO* m = (MemIO*)u; int32_t np = mode == 0 ? sz : mode == 1 ? m->p + sz : m->n + sz; if (np < 0 || np > m->n) return false; m->p = np; return true; }
static bool px_p(void* u, int32_t* pos) { *pos = ((MemIO*)u)->p; return true; }
class PxtEng : public Eng {
  std::vector<uint8_t> dados;
public:
  std::unique_ptr<pxtnService> s;
private: uint32_t mudo = 0; bool fim = false; std::string nome;
public:
  bool abrir(const uint8_t* d, int n) {
    dados.assign(d, d + n);
    s.reset(new pxtnService(px_r, px_w, px_s, px_p));
    if (s->init() != pxtnOK) return false;
    if (!s->set_destination_quality(2, RATE)) return false;
    MemIO m{ dados.data(), (int32_t)dados.size(), 0 };
    if (s->read(&m) != pxtnOK) return false;
    if (s->tones_ready() != pxtnOK) return false;
    int32_t k = 0; const char* nm = s->text->get_name_buf(&k); if (nm && k > 0) nome.assign(nm, k);
    for (auto& c : nome) if ((unsigned char)c >= 0x80) c = '?';   // os nomes vêm em Shift-JIS
    return true;
  }
  bool start(int) override {
    pxtnVOMITPREPARATION p; memset(&p, 0, sizeof p); p.flags = pxtnVOMITPREPFLAG_loop | pxtnVOMITPREPFLAG_unit_mute; p.master_volume = 0.8f;
    fim = false; bool ok = s->moo_preparation(&p); mute(mudo); return ok;
  }
  void render(int16_t* st, int n) override {
    if (fim || !s->Moo(st, n * 4)) { if (!fim) memset(st, 0, (size_t)n * 4); fim = true; }
    TEMPO += (double)n / RATE;
  }
  bool ended() override { return fim; }
  Info info(int) override {
    Info i; int32_t e = s->moo_get_sampling_end(), r = s->moo_get_sampling_repeat();
    if (e > 0) { i.dur = e * 1000.0 / RATE; i.hasLoop = true; i.intro = std::max(0, r) * 1000.0 / RATE; i.loop = i.dur - i.intro; }
    return i;
  }
  int voices() override { return std::min(32, (int)s->Unit_Num()); }
  std::string voiceName(int i) override {
    const pxtnUnit* u = s->Unit_Get(i); int32_t k = 0; const char* nm = u ? u->get_name_buf(&k) : nullptr; std::string r;
    if (nm) for (int j = 0; j < k && nm[j]; j++) r += ((unsigned char)nm[j] < 0x80) ? nm[j] : '?';
    return "Unidade " + std::to_string(i + 1) + (r.empty() ? "" : " (" + r + ")");
  }
  std::string group() override { return "PxTone"; }
  void mute(uint32_t m) override { mudo = m; for (int i = 0; i < voices(); i++) { pxtnUnit* u = s->Unit_Get_variable(i); if (u) u->set_played(!(m & (1u << i))); } }
  void ganho(int i, float g) override { pxtnUnit* u = s->Unit_Get_variable(i); if (u) u->rgGanho = g; }
  std::string title() override { return nome; }
  std::string system() override { return "PxTone Collage"; }
};

// ───────────────────────── Organya ─────────────────────────
class OrgEng : public Eng {
  organya_context ctx; bool ok = false; std::vector<uint8_t> dados; uint32_t mudo = 0;
public:
  bool abrir(const uint8_t* d, int n) {
    if (organya_context_init(&ctx) != ORG_RESULT_SUCCESS) return false; ok = true;
    organya_context_set_sample_rate(&ctx, (org_uint32)RATE);
    organya_context_set_interpolation(&ctx, ORG_INTERPOLATION_CUBIC);
    organya_context_set_output_format(&ctx, ORG_OUTPUT_FORMAT_S16, ORG_FALSE);
    if (organya_context_read_soundbank(&ctx, rg_wdb, rg_wdb_len) != ORG_RESULT_SUCCESS) return false;
    dados.assign(d, d + n);
    return organya_context_read_song(&ctx, dados.data(), dados.size()) == ORG_RESULT_SUCCESS;
  }
  ~OrgEng() { if (ok) organya_context_deinit(&ctx); }
  bool start(int) override { organya_context_seek(&ctx, 0); organya_context_resume(&ctx); mute(mudo); return true; }
  void render(int16_t* st, int n) override { organya_context_generate_samples(&ctx, st, (size_t)n); TEMPO += (double)n / RATE; }
  Info info(int) override {
    Info i; double a = organya_context_get_playback_length(&ctx, 0), b = organya_context_get_playback_length(&ctx, 1);
    if (b > 0) { i.dur = b * 1000.0 / RATE; i.hasLoop = b > a; i.intro = a * 1000.0 / RATE; i.loop = i.dur - i.intro; }
    return i;
  }
  int voices() override { return 16; }
  std::string voiceName(int i) override { return i < 8 ? "Melodia " + std::to_string(i + 1) : "Bateria " + std::to_string(i - 7); }
  std::string group() override { return "Organya"; }
  void mute(uint32_t m) override { mudo = m; for (int i = 0; i < 16; i++) organya_context_set_mute(&ctx, (size_t)i, (m >> i) & 1 ? ORG_TRUE : ORG_FALSE); }
  void ganho(int i, float g) override { if (i < 16) ctx.rg_ganho[i] = g; }
  std::string system() override { return "Organya (Cave Story)"; }
};

// ───────────────────────── klystrack ─────────────────────────
class KlysEng : public Eng {
  std::vector<uint8_t> dados; KPlayer* p = nullptr; KSong* s = nullptr; KSongInfo inf; uint32_t mudo = 0;
public:
  bool abrir(const uint8_t* d, int n) {
    dados.assign(d, d + n); p = KSND_CreatePlayerUnregistered(RATE); if (!p) return false;
    s = KSND_LoadSongFromMemory(p, dados.data(), (int)dados.size()); if (!s) return false;
    memset(&inf, 0, sizeof inf); KSND_GetSongInfo(s, &inf); return true;
  }
  ~KlysEng() { if (p) KSND_Stop(p); if (s) KSND_FreeSong(s); if (p) KSND_FreePlayer(p); }
  bool start(int) override { KSND_Stop(p); KSND_SetLooping(p, 1); KSND_PlaySong(p, s, 0); KSND_RgMute(p, mudo); return true; }
  void render(int16_t* st, int n) override { KSND_FillBuffer(p, st, n * 4); TEMPO += (double)n / RATE; }
  Info info(int) override {
    Info i; int len = KSND_GetSongLength(s); if (len <= 0) return i;
    i.dur = KSND_GetPlayTime(s, len); int lp = KSND_RgLoopPoint(s);
    if (lp >= 0 && lp < len) { i.hasLoop = true; i.intro = KSND_GetPlayTime(s, lp); i.loop = i.dur - i.intro; }
    return i;
  }
  int voices() override { return inf.n_channels; }
  std::string group() override { return "klystrack"; }
  void mute(uint32_t m) override { mudo = m; KSND_RgMute(p, m); }
  void ganho(int i, float g) override { POE_GANHO(rg_cyd_ganho, rg_cyd_ganhos, i, g); }
  std::string title() override { return inf.song_title ? inf.song_title : ""; }
  std::string system() override { return "klystrack"; }
};

#ifdef RGX_COM_KSS
// ───────────────────────── KSS (libkss) ─────────────────────────
// faixas: a lista do próprio arquivo (KSSX com títulos e tempos), senão trk_min..trk_max.
// vozes (máscara de 32 bits): PSG 3 (ou os 3 tons do SN76489) · SCC 5 · FM-PAC (OPLL) 9 + 5 de bateria · MSX-Audio (Y8950) 9
extern "C" { extern float rg_psg_ganho[3], rg_scc_ganho[5], rg_sng_ganho[4], rg_opll_ganho[15], rg_opl_y_ganho[15]; extern unsigned rg_psg_ganhos, rg_scc_ganhos, rg_sng_ganhos, rg_opll_ganhos, rg_opl_y_ganhos; }
class KssEng : public Eng {
  std::vector<uint8_t> dados; KSS* k = nullptr; KSSPLAY* p = nullptr; uint32_t mudo = 0; bool fim = false, sng = false;
  struct Grupo { KSS_DEVICE dev; int n; const char* nome; };
  std::vector<Grupo> gs;
public:
  bool abrir(const uint8_t* d, int n, const std::string& nome) {
    dados.assign(d, d + n);
    k = KSS_bin2kss(dados.data(), (uint32_t)dados.size(), nome.c_str()); if (!k) return false;
    p = KSSPLAY_new(RATE, 2, 16); if (!p) return false;
    KSSPLAY_set_data(p, k);
    KSSPLAY_set_silent_limit(p, 4000);   // 4 s de silêncio: acabou
    // (volume mestre 0: perto do nível do player antigo do site, o NEZplug, para os volumes medidos do acervo continuarem valendo)
    bool sega = k->mode != 0;
    sng = k->sn76489 || sega;   // (o ruído do SN76489 não tem chave de calar no emu76489: cala pelo volume)
    gs.push_back({ KSS_DEVICE_PSG, sng ? 4 : 3, sng ? "SN76489" : "PSG (AY-3-8910)" });
    if (!sega) gs.push_back({ KSS_DEVICE_SCC, 5, "SCC (Konami)" });
    if (k->fmpac || k->fmunit) gs.push_back({ KSS_DEVICE_OPLL, 14, "FM-PAC (YM2413)" });
    if (k->msx_audio) gs.push_back({ KSS_DEVICE_OPL, 9, "MSX-Audio (Y8950)" });
    return true;
  }
  ~KssEng() { if (p) KSSPLAY_delete(p); if (k) KSS_delete(k); }
  int tracks() override { return k->info_num > 0 ? k->info_num : std::max(1, (int)k->trk_max - (int)k->trk_min + 1); }
  int musica(int t) { return k->info_num > 0 && t < k->info_num ? k->info[t].song : (int)k->trk_min + t; }
  bool start(int t) override { KSSPLAY_reset(p, (uint32_t)musica(t), 0); fim = false; mute(mudo); return true; }
  void render(int16_t* st, int n) override {
    if (fim) { memset(st, 0, (size_t)n * 4); return; }
    KSSPLAY_calc(p, st, (uint32_t)n); TEMPO += (double)n / RATE;
    if (KSSPLAY_get_stop_flag(p)) fim = true;
  }
  bool ended() override { return fim; }
  Info info(int t) override {
    Info i; if (k->info_num > 0 && t < k->info_num && k->info[t].time_in_ms > 0) i.dur = k->info[t].time_in_ms;
    return i;
  }
  int voices() override { int n = 0; for (auto& g : gs) n += g.n; return std::min(32, n); }
  std::string voiceName(int v) override {
    static const char* bat[] = { "Chimbal", "Prato", "Tom", "Caixa", "Bumbo" };
    for (auto& g : gs) { if (v < g.n) { std::string b = g.nome; b = b.substr(0, b.find(' ')); if (g.dev == KSS_DEVICE_OPLL && v >= 9) return b + " " + bat[v - 9];
      if (g.n == 4) return b + (v == 3 ? std::string(" Ruído") : " " + std::to_string(v + 1));
      return b + " " + std::to_string(v + 1); } v -= g.n; }
    return "";
  }
  std::string group() override { std::string r; for (auto& g : gs) r += (r.empty() ? "" : " + ") + std::string(g.nome); return r; }
  void mute(uint32_t m) override {
    mudo = m; int base = 0;
    for (auto& g : gs) {
      uint32_t mk = (m >> base) & ((1u << g.n) - 1); base += g.n;
      if (g.dev == KSS_DEVICE_PSG && sng) { if (p->vm && p->vm->sng) for (int c = 0; c < 3; c++) p->vm->sng->mute[c] = (mk >> c) & 1; ganho(3, gRuido); }
      else KSSPLAY_set_channel_mask(p, g.dev, mk);
    }
  }
  float gRuido = 1;
  void ganho(int v, float g) override {
    for (auto& q : gs) {
      if (v >= q.n) { v -= q.n; continue; }
      if (q.dev == KSS_DEVICE_PSG && sng) { if (v == 3) { gRuido = g; if (mudo & 8) g = 0; } POE_GANHO(rg_sng_ganho, rg_sng_ganhos, v, g); }
      else if (q.dev == KSS_DEVICE_PSG) POE_GANHO(rg_psg_ganho, rg_psg_ganhos, v, g);
      else if (q.dev == KSS_DEVICE_SCC) POE_GANHO(rg_scc_ganho, rg_scc_ganhos, v, g);
      else if (q.dev == KSS_DEVICE_OPLL) POE_GANHO(rg_opll_ganho, rg_opll_ganhos, v, g);
      else if (q.dev == KSS_DEVICE_OPL) POE_GANHO(rg_opl_y_ganho, rg_opl_y_ganhos, v, g);
      return;
    }
  }
  std::string title() override { const char* t = KSS_get_title(k); std::string r; for (int i = 0; t && t[i]; i++) r += ((unsigned char)t[i] < 0x80) ? t[i] : '?'; return r; }
  std::string system() override { return k->mode == 1 ? "Sega Master System" : k->mode == 2 ? "Sega Game Gear" : "MSX"; }
};
#endif

// ───────────────────────── WSR (WonderSwan, in_wsr) ─────────────────────────
// o arquivo é o pedaço da ROM com o tocador do jogo; no fim, 0x20 bytes "WSRF" com a primeira música (byte 5).
// O número de músicas não vem no arquivo: com um .m3u ao lado (formato do NEZplug: nome.wsr::WSR,$NN,título,tempo,...)
// vale a lista dele; senão, uma passada rápida acha as músicas que tocam alguma coisa (a partir da primeira).
// Vozes: 4 canais de onda (o 2 também toca a voz PCM, o 3 tem varredura, o 4 tem ruído).
static void wsr_log(int tipo, int a, int v) { rlog(tipo ? 94 : 93, a, v); }
class WsrEng : public Eng {
  WSRPlayerApi* api = nullptr; std::vector<uint8_t> dados; uint32_t mudo = 0; bool fim = false; double silencio = 0; bool tocou = false;
  struct Faixa { int n; std::string titulo; double ms; };
  std::vector<Faixa> fx; std::vector<int16_t> b;
  static int hex(const std::string& t) { return (int)strtol(t.c_str() + (t.size() && t[0] == '$' ? 1 : 0), nullptr, (t.size() && t[0] == '$') ? 16 : 10); }
  static double tempo(const std::string& t) {   // h:mm:ss / mm:ss / ss (com ou sem fração)
    double r = 0; size_t i = 0; while (i <= t.size()) { size_t j = t.find(':', i); if (j == std::string::npos) j = t.size(); r = r * 60 + atof(t.substr(i, j - i).c_str()); i = j + 1; }
    return r * 1000;
  }
  void lerM3u(const std::string& nome) {
    std::string b0 = low(nome); size_t ponto = b0.find_last_of('.'); if (ponto != std::string::npos) b0 = b0.substr(0, ponto);
    for (auto& a : ARQ) {
      if (a.first.size() < 4 || a.first.substr(a.first.size() - 4) != ".m3u") continue;
      std::string txt(a.second.begin(), a.second.end()), lin; size_t i = 0;
      while (i < txt.size()) {
        size_t j = txt.find('\n', i); if (j == std::string::npos) j = txt.size(); lin = txt.substr(i, j - i); i = j + 1;
        if (!lin.empty() && lin.back() == '\r') lin.pop_back();
        size_t q = lin.find("::"); if (q == std::string::npos || lin[0] == '#') continue;
        std::string arq = low(lin.substr(0, q)); size_t pp = arq.find_last_of('.'); if (pp != std::string::npos) arq = arq.substr(0, pp);
        if (arq != b0) continue;
        std::vector<std::string> c; std::string cur; bool esc = false;
        for (char ch : lin.substr(q + 2)) { if (esc) { cur += ch; esc = false; } else if (ch == '\\') esc = true; else if (ch == ',') { c.push_back(cur); cur.clear(); } else cur += ch; }
        c.push_back(cur);
        if (c.size() < 2) continue;
        Faixa f; f.n = hex(c[1]); f.titulo = c.size() > 2 ? c[2] : ""; f.ms = c.size() > 3 && !c[3].empty() ? tempo(c[3]) : -1;
        if (f.n >= 0 && f.n < 256) fx.push_back(f);
      }
    }
  }
  bool soa(int n) {   // a música n faz algum som nos primeiros 3 s?
    api->p_Reset_WSR((unsigned)n); api->p_Set_ChannelMuting(0);
    int16_t t[2048 * 2];
    for (int k = 0; k < (RATE * 3) / 2048; k++) { api->p_Update_WSR(t, sizeof t, 2048); for (int i = 0; i < 2048 * 2; i++) if (t[i] > 64 || t[i] < -64) return true; }
    return false;
  }
public:
  bool abrir(const uint8_t* d, int n, const std::string& nome) {
    if (n <= 0x20 || memcmp(d + n - 0x20, "WSRF", 4)) return false;
    dados.assign(d, d + n);
    api = WSRPlayerSetUp(); if (!api || !api->p_Load_WSR(dados.data(), (unsigned)dados.size())) return false;
    api->p_Set_Frequency((unsigned)RATE);
    lerM3u(nome);
    if (fx.empty()) {
      int ini = api->p_Get_FirstSong(), vazias = 0;
      wsr_rg_log = nullptr;
      for (int m = ini; m < 256 && vazias < 12; m++) { if (soa(m)) { fx.push_back({ m, "", -1 }); vazias = 0; } else vazias++; }
      if (fx.empty()) fx.push_back({ ini, "", -1 });
    }
    return true;
  }
  ~WsrEng() { if (api) api->p_Close_WSR(); wsr_rg_log = nullptr; }
  int tracks() override { return (int)fx.size(); }
  bool start(int t) override {
    if (t < 0 || t >= (int)fx.size()) t = 0;
    wsr_rg_log = wsr_log;
    api->p_Reset_WSR((unsigned)fx[t].n); api->p_Set_ChannelMuting(mudo); fim = false; silencio = 0; tocou = false;
    return true;
  }
  void render(int16_t* st, int n) override {
    if (fim) { memset(st, 0, (size_t)n * 4); return; }
    // em pedaços de até 1024 quadros: no Update_SampleData do in_wsr, quadros x ciclos passa de 32 bits em blocos grandes
    for (int f = 0; f < n; f += 1024) { int k = std::min(1024, n - f); api->p_Update_WSR(st + f * 2, (unsigned)k * 4, (unsigned)k); }
    TEMPO += (double)n / RATE;
    bool som = false; for (int i = 0; i < n * 2; i++) if (st[i] > 64 || st[i] < -64) { som = true; break; }
    if (som) { tocou = true; silencio = 0; } else { silencio += (double)n / RATE; if (silencio > (tocou ? 4 : 10)) fim = true; }   // 4 s de silêncio: acabou
  }
  bool ended() override { return fim; }
  Info info(int t) override { Info i; if (t >= 0 && t < (int)fx.size() && fx[t].ms > 0) i.dur = fx[t].ms; return i; }
  int voices() override { return 4; }
  std::string voiceName(int v) override { static const char* nm[] = { "Onda 1", "Onda 2 / Voz", "Onda 3 / Varredura", "Onda 4 / Ruído" }; return v >= 0 && v < 4 ? nm[v] : ""; }
  std::string group() override { return "WonderSwan"; }
  void mute(uint32_t m) override { mudo = m & 15; if (api) api->p_Set_ChannelMuting(mudo); }
  void ganho(int i, float g) override { if (i < 4) POE_GANHO(rg_ws_ganho, rg_ws_ganhos, i, g); }
  std::string title() override { return fx.size() && !fx[TRK_ATUAL()].titulo.empty() ? fx[TRK_ATUAL()].titulo : ""; }
  std::string system() override { return "WonderSwan"; }
  int TRK_ATUAL();
};

// ───────────────────────── SPU (PlayStation, formato do Audio Overload) ─────────────────────────
// o arquivo é a RAM do SPU (512KB), os registradores (512 bytes em 80000h) e o registro das escritas, por amostra
// (44100/s). Formato novo (o dos rips): em 80200h o tique final e o inicial, depois eventos [código][dados][próximo tique];
// formato antigo: 80200h = 44AC0000, número de eventos e eventos de 12 bytes [tique][registrador][valor].
// Leitura dos eventos a partir do eng_spu.c do Audio Overload SDK (R. Belmont e Richard Bannister, BSD); o som é o SPU
// do Highly Experimental (o mesmo do PSF). Vozes: as 24 do SPU (calar = o KEY ON dela não passa).
class SpuEng : public Eng {
  std::vector<uint8_t> d; std::vector<uint8_t> st; size_t p = 0; uint32_t tick = 0, prox = 0, fimTick = 0, nEv = 0, ev = 0;
  bool velho = false, fim = false; uint32_t mudo = 0; double frac = 0; int16_t ant[2] = {0, 0}, pos[2] = {0, 0};
  uint32_t u32(size_t o) { return o + 4 <= d.size() ? (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | ((uint32_t)d[o + 3] << 24)) : 0; }
  // (texto em Shift-JIS, dos rips japoneses: fica vazio e o player mostra o nome do arquivo)
  std::string txt(size_t o) { std::string r; for (size_t i = o; i < o + 64 && i < d.size() && d[i]; i++) { if (d[i] >= 0x80) return ""; r += (char)d[i]; } return r; }
  void reg(uint32_t a, uint16_t v) {
    if ((a & 0xFFFFFE) == 0x801D88) v &= rg_voice_mask & 0xFFFF;              // KEY ON das vozes 1-16
    else if ((a & 0xFFFFFE) == 0x801D8A) v &= (rg_voice_mask >> 16) & 0xFF;   // 17-24
    spu_sh(st.data(), a, v);
  }
  void eventos() {   // as escritas do tique atual
    if (velho) {
      while (ev < nEv && p + 12 <= d.size() && u32(p) == tick) { reg(u32(p + 4), (uint16_t)(d[p + 8] | (d[p + 9] << 8))); ev++; p += 12; }
      if (ev >= nEv) fim = true;
      return;
    }
    if (tick >= fimTick) { fim = true; return; }
    while (tick == prox && p < d.size()) {
      uint8_t op = d[p++];
      if (op == 0) { if (p + 10 > d.size()) { fim = true; return; } reg(u32(p), (uint16_t)(d[p + 4] | (d[p + 5] << 8))); prox = u32(p + 6); p += 10; }
      else if (op == 1) { prox = u32(p + 4); p += 8; }
      else if (op == 2) { p += 4 + u32(p); prox = u32(p); p += 4; }
      else if (op == 3) { prox = u32(p + 4); p += 8; }
      else if (op == 4) { p += 32 + 16384; prox = u32(p); p += 4; }
      else if (op == 5) { p += 4 + u32(p); prox = u32(p); p += 4; }
      else { fim = true; return; }
    }
  }
  void uma(int16_t* o) { eventos(); spu_render(st.data(), o, 1); tick++; }
public:
  bool abrir(const uint8_t* b, int n) {
    if (n < 0x80208 || memcmp(b, "SPU", 3)) return false;
    d.assign(b, b + n);
    static bool ini = false; if (!ini) { spucore_init(); ini = true; }
    st.assign(spu_get_state_size(1), 0);
    return true;
  }
  bool start(int) override {
    spu_clear_state(st.data(), 1); spu_enable_main(st.data(), 1); spu_enable_reverb(st.data(), 1);
    spu_sh(st.data(), 0x1F801DA6, 0);                                   // endereço da transferência: início da RAM
    spu_dma(st.data(), 0, d.data(), 0, 0x7FFFF, 0x80000, 1);            // a RAM do SPU
    for (int i = 0; i < 512; i += 2) spu_sh(st.data(), 0x1F801C00 + i, (uint16_t)(d[0x80000 + i] | (d[0x80001 + i] << 8)));
    velho = d[0x80200] == 0x44 && d[0x80201] == 0xAC && d[0x80202] == 0 && d[0x80203] == 0;
    if (velho) { nEv = u32(0x80204); if ((size_t)nEv * 12 + 0x80208 > d.size()) velho = false; else tick = 0; }
    if (!velho) { fimTick = u32(0x80200); tick = prox = u32(0x80204); }
    p = 0x80208; ev = 0; fim = false; frac = 0; ant[0] = ant[1] = pos[0] = pos[1] = 0;
    uma(pos);
    return true;
  }
  void render(int16_t* o, int n) override {
    double passo = 44100.0 / RATE;   // o SPU gera 44100 amostras/s; outra taxa: interpolação linear
    for (int i = 0; i < n; i++) {
      if (fim) { o[i * 2] = o[i * 2 + 1] = 0; continue; }
      while (frac >= 1.0) { ant[0] = pos[0]; ant[1] = pos[1]; uma(pos); frac -= 1.0; }
      o[i * 2] = (int16_t)(ant[0] + (pos[0] - ant[0]) * frac); o[i * 2 + 1] = (int16_t)(ant[1] + (pos[1] - ant[1]) * frac);
      frac += passo;
    }
    TEMPO += (double)n / RATE;
  }
  bool ended() override { return fim; }
  Info info(int) override { Info i; if (!velho && fimTick > 0) i.dur = (fimTick - u32(0x80204)) * 1000.0 / 44100.0; return i; }
  int voices() override { return 24; }
  std::string voiceName(int v) override { return "Voz " + std::to_string(v + 1); }
  std::string group() override { return "PlayStation SPU"; }
  void mute(uint32_t m) override { mudo = m & 0xFFFFFF; rg_voice_mask = ~mudo & 0xFFFFFF; }
  void ganho(int i, float g) override { if (i < 24) POE_GANHO(rg_spu_ganho[0], rg_spu_ganhos[0], i, g); }
  std::string title() override { std::string t = txt(0x44), g = txt(4); return t.empty() ? g : g.empty() ? t : g + " - " + t; }   // (jogo - música)
  std::string author() override { return txt(0x84); }
  std::string system() override { return "PlayStation"; }
};

// ───────────────────────── escolha pela extensão ─────────────────────────
static const char* EXT_ADLIB[] = { "hsc", "sng", "imf", "wlf", "adlib", "a2m", "a2t", "amd", "xms", "bam", "cmf", "adl", "d00", "dfm", "hsp", "ksm", "mad",
  "mdy", "ims", "mdi", "sci", "laa", "mkj", "cff", "dmo", "dtm", "mtk", "mtr", "rad", "rac", "raw", "sat", "sa2", "xad", "bmf", "lds", "plx", "rol", "xmi", "xsm",
  "pis", "msc", "rix", "mkf", "jbm", "got", "sop", "hsq", "sqx", "sdb", "agd", "ha2", "wm", "fmk", "mus", nullptr };   // mus: o do AdLib (o do C64 vai ao SID)
static bool naLista(const char** l, const std::string& e) { for (int i = 0; l[i]; i++) if (e == l[i]) return true; return false; }

static std::unique_ptr<Eng> E;
static std::string ERRO;
static int TRK = 0;


// ── PRG do VIC-20 ($1201), PET ($0401) e Plus/4 ($1001): roda o programa no 6502 com a RAM toda, o timer 1 (VIA ou
// TED) e o chip de som da máquina; os programas que o Tracker exporta não usam as ROMs (e nem as interrupções)
struct CbmEng : Eng {
  std::vector<uint8_t> prg; int mach = 0; uint16_t org = 0, sys = 0;   // 0 VIC-20, 1 PET, 2 Plus/4
  uint8_t mem[65536]; rg6502 cpu;
  // VIA (VIC-20: VIA 2 em $9120; PET: $E840)
  int t1 = 0, t1l = 0, t2 = 0; bool t1on = false, t2on = false; uint8_t ifr = 0, acr = 0, pcr = 0, t2lat = 0, sr = 0;
  int petCnt = 0, petOut = 0;
  // TED
  int tt = 0, ttr = 0; bool tton = false; uint8_t tflag = 0;
  sound_vic20_t vic; struct plus4_sound_s ted;
  double clk = 1000000, acc = 0; int sub = 0; int32_t mix = 0; int mixN = 0; bool fim = false;
  int16_t lastS = 0;
  bool abrir(const uint8_t* d, int n) {
    if (n < 16) return false;
    org = (uint16_t)(d[0] | (d[1] << 8));
    if (org == 0x1201) mach = 0; else if (org == 0x0401) mach = 1; else if (org == 0x1001) mach = 2; else return false;
    // linha de BASIC: link, número, SYS ($9E) e o endereço em decimal
    if (d[6] != 0x9E) return false;
    int v = 0; for (int i = 7; i < n && i < 14 && d[i] >= '0' && d[i] <= '9'; i++) v = v * 10 + (d[i] - '0');
    if (!v) return false;
    sys = (uint16_t)v; prg.assign(d, d + n);
    clk = mach == 0 ? 1108405.0 : mach == 1 ? 1000000.0 : 886724.0;
    return true;
  }
  static uint8_t rd(void* u, uint16_t a) { return ((CbmEng*)u)->ler(a); }
  static void wr(void* u, uint16_t a, uint8_t v) { ((CbmEng*)u)->esc(a, v); }
  int viaBase() { return mach == 0 ? 0x9120 : 0xE840; }
  uint8_t ler(uint16_t a) {
    if (mach < 2 && (a & 0xFFF0) == viaBase()) {
      switch (a & 15) {
        case 4: ifr &= ~0x40; return (uint8_t)t1;
        case 5: return (uint8_t)(t1 >> 8);
        case 8: ifr &= ~0x20; return (uint8_t)t2;
        case 9: return (uint8_t)(t2 >> 8);
        case 10: return sr;
        case 11: return acr;
        case 12: return pcr;
        case 13: return (uint8_t)(ifr | (ifr & 0x7F ? 0x80 : 0));
        default: return mem[a];
      }
    }
    if (mach == 2 && a >= 0xFF00 && a < 0xFF20) {
      if (a == 0xFF09) return tflag;
      if (a == 0xFF00) return (uint8_t)tt;
      if (a == 0xFF01) return (uint8_t)(tt >> 8);
    }
    return mem[a];
  }
  void esc(uint16_t a, uint8_t v) {
    // PET (o driver do Tracker, cbmdrv.asm): o período fica em NL/NH ($EA/$EB) e o modo do programa em SWON ($E8); no
    // modo do programa o T2 é recarregado a cada bit, então a importação usa estas variáveis em vez das escritas no T2
    if (mach == 1 && (a == 0xEA || a == 0xEB)) rlog(97, a == 0xEA ? 8 : 9, v);
    else if (mach == 1 && a == 0xE8) rlog(97, 0x20, v);
    if (mach < 2 && (a & 0xFFF0) == viaBase()) {
      if (mach == 1 && ((a & 15) == 10 || (a & 15) == 11)) rlog(97, a & 15, v);   // padrão e ACR (o período vem do driver, abaixo)
      switch (a & 15) {
        case 4: case 6: t1l = (t1l & 0xFF00) | v; break;
        case 5: t1l = (t1l & 0xFF) | (v << 8); t1 = t1l + 2; t1on = true; ifr &= ~0x40; break;
        case 7: t1l = (t1l & 0xFF) | (v << 8); ifr &= ~0x40; break;
        case 8: t2lat = v; break;
        case 9: t2 = t2lat | (v << 8); t2 += 2; t2on = true; ifr &= ~0x20; break;
        case 10: sr = v; petCnt = 2; break;
        case 11: acr = v; break;
        case 12: pcr = v; break;
        case 13: ifr &= ~(v & 0x7F); break;
        default: break;
      }
      mem[a] = v;
      return;
    }
    if (mach == 0 && a >= 0x900A && a <= 0x900E) { vic_sound_machine_store(&vic, (uint16_t)(a - 0x9000), v); rlog(95, a - 0x9000, v); }
    if (mach == 2 && a >= 0xFF00 && a < 0xFF20) {
      if (a == 0xFF00) { ttr = (ttr & 0xFF00) | v; tton = false; }
      else if (a == 0xFF01) { ttr = (ttr & 0xFF) | (v << 8); tt = ttr ? ttr : 0x10000; tton = true; }
      else if (a == 0xFF09) { tflag &= ~v; }
      else if (a >= 0xFF0E && a <= 0xFF12) { ted_sound_machine_store(&ted, (uint16_t)(a - 0xFF00), v); rlog(96, a - 0xFF00, v); }
    }
    mem[a] = v;
  }
  bool start(int) override {
    memset(mem, 0, sizeof mem);
    size_t n = std::min(prg.size() - 2, (size_t)(65536 - org));
    memcpy(mem + org, prg.data() + 2, n);
    t1 = t1l = t2 = 0; t1on = t2on = false; ifr = acr = pcr = sr = 0; petCnt = 0; petOut = 0;
    tt = ttr = 0; tton = false; tflag = 0;
    vic_sound_machine_init(&vic, (int)(clk / 4), (int)clk, false);
    ted_sound_machine_init(&ted, 1, 8);
    cpu.rd = rd; cpu.wr = wr; cpu.u = this; rg6502_reset(&cpu, sys);
    acc = 0; sub = 0; mix = 0; mixN = 0; fim = false;
    return true;
  }
  // um ciclo de relógio: timers e som (o som sai a cada 4 ciclos)
  void ciclos(int c) {
    for (int i = 0; i < c; i++) {
      if (mach < 2) {
        if (t1on && --t1 <= 0) { ifr |= 0x40; t1 = (acr & 0x40) ? t1l + 2 : 0x10000; }
        if (--t2 < 0) { if (t2on) ifr |= 0x20; t2on = false; t2 = 0xFFFF; }   // (o T2 continua contando depois de estourar)
      } else if (tton && --tt <= 0) { tflag |= 0x08; tt = ttr ? ttr : 0x10000; }
      if (mach == 1) {
        // PET: o registrador de deslocamento livre (ACR 4) gira a cada 2*(T2 baixo+2) ciclos; fora dele, o CB2 do PCR
        bool hw = ((acr >> 2) & 7) == 4;
        if (hw) {
          if (--petCnt <= 0) { petOut = sr & 1; sr = (uint8_t)((sr >> 1) | ((sr & 1) << 7)); petCnt = t2lat * 2 + 4; }
        } else petOut = (pcr & 0xE0) == 0xE0;
      }
      if (++sub >= 4) {
        sub = 0; int16_t s = 0;
        if (mach == 0) vic_sound_machine_calculate_samples(&vic, &s, 1, 1, 0, 4);
        else if (mach == 2) ted_sound_machine_calculate_samples(&ted, &s, 1, 1);
        else s = petOut ? 13000 : -13000;   // PET: a saída vai de 0 ao máximo, como no Furnace (aqui sem o nível médio)
        mix += s; mixN++;
      }
    }
  }
  void render(int16_t* st, int n) override {
    double porQ = clk / RATE;
    for (int i = 0; i < n; i++) {
      acc += porQ;
      while (acc > 0) {
        uint16_t pc = cpu.pc;
        int c = rg6502_step(&cpu);
        if (cpu.pc == pc || cpu.jammed) fim = true;   // laço em si mesmo: a música acabou
        ciclos(c); acc -= c;
      }
      int16_t v = mixN ? (int16_t)(mix / mixN) : lastS;
      lastS = v; mix = 0; mixN = 0;
      st[i * 2] = st[i * 2 + 1] = v;
    }
    TEMPO += (double)n / RATE;
  }
  bool ended() override { return fim; }
  std::string system() override { return mach == 0 ? "Commodore VIC-20" : mach == 1 ? "Commodore PET" : "Commodore Plus/4"; }
};

// ───────────────────────── PV-1000 (.pv) e Enterprise (.com) ─────────────────────────
// as ROMs e os programas que o Tracker exporta (z80rdrv.asm): um Z80 sem interrupções que escreve nas portas do som
struct Z80RomEng : Eng {
  int mach = 0;   // 0 Casio PV-1000, 1 Enterprise
  std::vector<uint8_t> img; uint16_t org = 0;
  uint8_t mem[65536]; KMZ80_CONTEXT z;
  d65010g031_t pv; std::unique_ptr<Ep128::Dave> dave;
  double clk = 3579545.0, acc = 0; int sub = 0; int32_t mixL = 0, mixR = 0; int mixN = 0; bool fim = false;
  int16_t lastL = 0, lastR = 0;
  bool abrir(const uint8_t* d, int n, int m) {
    mach = m;
    if (m == 0) {
      if (n < 16 || n > 0x8000) return false;
      org = 0; img.assign(d, d + n); clk = 17897725.0 / 5.0;
    } else {
      if (n < 20 || d[0] != 0 || d[1] != 5) return false;
      int len = d[2] | (d[3] << 8);
      if (len <= 0 || len > n - 16 || len > 0xBF00) return false;
      org = 0x100; img.assign(d + 16, d + 16 + len); clk = 4000000.0;
    }
    return true;
  }
  static Uint32 rd(void* u, Uint32 a) { return ((Z80RomEng*)u)->mem[a & 0xFFFF]; }
  static void wr(void* u, Uint32 a, Uint32 v) {
    Z80RomEng* e = (Z80RomEng*)u; a &= 0xFFFF;
    if (e->mach == 0 && a < 0x8000) return;   // ROM do cartucho
    e->mem[a] = (uint8_t)v;
  }
  static Uint32 ior(void*, Uint32) { return 0xFF; }
  static void iow(void* u, Uint32 a, Uint32 v) {
    Z80RomEng* e = (Z80RomEng*)u; a &= 0xFF;
    if (e->mach == 0) { if (a >= 0xF8 && a <= 0xFB) { d65010g031_write(&e->pv, (unsigned char)(a - 0xF8), (unsigned char)v); rlog(98, (int)a - 0xF8, (int)v); } }
    else if (a >= 0xA0 && a <= 0xAF) { e->dave->writePort((uint16_t)(a & 0x1F), (uint8_t)v); rlog(99, (int)(a & 0x1F), (int)v); }
  }
  bool start(int) override {
    memset(mem, 0, sizeof mem);
    memcpy(mem + org, img.data(), std::min(img.size(), (size_t)(65536 - org)));
    memset(&z, 0, sizeof z);
    kmz80_reset(&z);
    z.user = this; z.memread = rd; z.memwrite = wr; z.ioread = ior; z.iowrite = iow;
    z.pc = org;
    if (mach == 0) d65010g031_reset(&pv);
    else { dave.reset(new Ep128::Dave); dave->reset(true); }
    acc = 0; sub = 0; mixL = mixR = 0; mixN = 0; fim = false; lastL = lastR = 0;
    return true;
  }
  // c ciclos do Z80: PV-1000, o som anda 5 relógios por ciclo e dá uma amostra a cada 1024; DAVE, uma a cada 8 ciclos
  void ciclos(int c) {
    if (mach == 0) {
      sub += c * 5;
      while (sub >= 1024) { sub -= 1024; int s = d65010g031_sound_tick(&pv, 1); mixL += s; mixR += s; mixN++; }
    } else {
      sub += c;
      while (sub >= 8) {
        sub -= 8; uint32_t v = dave->runOneCycle();
        mixL += (int16_t)(v & 0xFFFF); mixR += (int16_t)(v >> 16); mixN++;
      }
    }
  }
  void render(int16_t* st, int n) override {
    double porQ = clk / RATE;
    for (int i = 0; i < n; i++) {
      acc += porQ;
      while (acc > 0) {
        Uint32 pc = z.pc;
        int c = (int)kmz80_exec(&z, 1);
        if (c <= 0) c = 4;
        if (z.pc == pc) fim = true;   // laço em si mesmo: a música acabou
        ciclos(c); acc -= c;
      }
      int16_t l = mixN ? (int16_t)(mixL / mixN) : lastL, r = mixN ? (int16_t)(mixR / mixN) : lastR;
      lastL = l; lastR = r; mixL = mixR = 0; mixN = 0;
      st[i * 2] = l; st[i * 2 + 1] = r;
    }
    TEMPO += (double)n / RATE;
  }
  bool ended() override { return fim; }
  std::string system() override { return mach == 0 ? "Casio PV-1000" : "Enterprise 64/128"; }
};
#include "z80/dave/dave.cpp"

// ───────────────────────── Watara Supervision (.sv) ─────────────────────────
// as ROMs que o Tracker exporta (svdrv.asm): o 6502 escreve nos registradores de som; bancos de 16 KB em $8000 ($2026),
// o último fixo em $C000; o DMA lê as amostras dos primeiros bancos
struct SvEng : Eng {
  std::vector<uint8_t> rom; int nb = 0, bank = 0;
  uint8_t ram[0x2000]; rg6502 cpu; svision_t* sv = nullptr;
  double acc = 0, y1 = 0, x1L = 0, x1R = 0, yL = 0, yR = 0; int sub = 0; int32_t mixL = 0, mixR = 0; int mixN = 0; bool fim = false;
  int16_t lastL = 0, lastR = 0;
  ~SvEng() { delete sv; }
  bool abrir(const uint8_t* d, int n) {
    if (n < 0x4000 || n > 0x80000 || (n & 0x3FFF)) return false;
    rom.assign(d, d + n); nb = n / 0x4000;
    sv = new svision_t();
    return true;
  }
  uint8_t ler(uint16_t a) {
    if (a < 0x2000) return ram[a];
    if (a < 0x8000) return 0;
    if (a < 0xC000) return rom[(size_t)(bank % nb) * 0x4000 + (a - 0x8000)];
    return rom[(size_t)(nb - 1) * 0x4000 + (a - 0xC000)];
  }
  void esc(uint16_t a, uint8_t v) {
    if (a < 0x2000) { ram[a] = v; return; }
    if (a < 0x4000) {
      if ((a & 0xFF) == 0x26) bank = v >> 5;
      else if ((a & 0xFF) >= 0x10 && (a & 0xFF) < 0x30) { supervision_memorymap_registers_write(sv, a, v); rlog(100, a & 0xFF, v); }
    }
  }
  static uint8_t rd(void* u, uint16_t a) { return ((SvEng*)u)->ler(a); }
  static void wr(void* u, uint16_t a, uint8_t v) { ((SvEng*)u)->esc(a, v); }
  bool start(int) override {
    memset(ram, 0, sizeof ram); bank = 0;
    memset(sv, 0, sizeof(svision_t));
    supervision_sound_set_clock(sv, 4000000);
    supervision_sound_reset(sv);
    memcpy(sv->supervision_dma_mem, rom.data(), std::min(rom.size(), sizeof(sv->supervision_dma_mem)));
    memset(&cpu, 0, sizeof cpu);
    cpu.rd = rd; cpu.wr = wr; cpu.u = this;
    rg6502_reset(&cpu, (uint16_t)(ler(0xFFFC) | (ler(0xFFFD) << 8)));
    acc = 0; sub = 0; mixL = mixR = 0; mixN = 0; fim = false; lastL = lastR = 0; x1L = x1R = yL = yR = 0;
    return true;
  }
  void render(int16_t* st, int n) override {
    double porQ = 4000000.0 / RATE;
    for (int i = 0; i < n; i++) {
      acc += porQ;
      while (acc > 0) {
        uint16_t pc = cpu.pc;
        int c = rg6502_step(&cpu);
        if (cpu.pc == pc || cpu.jammed) fim = true;   // laço em si mesmo: a música acabou
        acc -= c; sub += c;
        while (sub >= 64) {   // o som anda a 4 MHz / 64
          sub -= 64; uint8_t s[6];
          supervision_sound_stream_update(sv, s, 2);
          mixL += s[0]; mixR += s[1]; mixN++;
        }
      }
      // sem o nível médio (a saída do chip só tem valores positivos)
      double xl = mixN ? (double)mixL / mixN * 192.0 : x1L, xr = mixN ? (double)mixR / mixN * 192.0 : x1R;
      yL = xl - x1L + 0.995 * yL; x1L = xl; yR = xr - x1R + 0.995 * yR; x1R = xr;
      mixL = mixR = 0; mixN = 0;
      st[i * 2] = (int16_t)std::max(-32768.0, std::min(32767.0, yL));
      st[i * 2 + 1] = (int16_t)std::max(-32768.0, std::min(32767.0, yR));
    }
    TEMPO += (double)n / RATE;
  }
  bool ended() override { return fim; }
  std::string system() override { return "Watara Supervision"; }
};

// ───────────────────────── SMAF (.mmf) ─────────────────────────
// para a importação no Tracker/Studio: cada voz FM que o tocador começa vira uma nota num OPL3 (registro 90, como o
// AdLib), que o Tracker já sabe ler: 6 canais de 4 operadores (pares 0+3, 1+4, 2+5 dos dois bancos) e 6 de 2 (6-8)
struct SmafOpl : fxchain::smaf::MaPlayer::Hook {
  struct Canal { int voz = -1; long ordem = 0; bool quatro = false; int banco = 0, ch = 0; int blk = 0, fn = 0; const fxchain::smaf::FmVoicePatch* p = nullptr; float vel = 1; };
  std::vector<Canal> cs; long ordem = 0; bool ini = false;
  SmafOpl() {
    for (int b = 0; b < 2; b++) for (int c = 0; c < 3; c++) { Canal k; k.quatro = true; k.banco = b; k.ch = c; cs.push_back(k); }
    for (int b = 0; b < 2; b++) for (int c = 6; c < 9; c++) { Canal k; k.banco = b; k.ch = c; cs.push_back(k); }
  }
  static int opOff(int ch) { static const int t[9] = { 0, 1, 2, 8, 9, 10, 16, 17, 18 }; return t[ch]; }
  void w(int banco, int r, int v) { rlog(90, (banco << 8) | r, v & 255); }
  void comeca() {
    if (ini) return; ini = true;
    w(1, 0x05, 1); w(1, 0x04, 0x3F); w(0, 0x01, 0x20); w(0, 0xBD, 0);
  }
  void operador(int banco, int slot, const fxchain::smaf::FmOpPatch& o, bool car, float vol) {
    int tl = o.tl;
    if (car) { double att = vol > 0.0005f ? -20.0 * log10((double)vol) : 96.0; tl += (int)lround(att / 0.75); }
    tl = std::max(0, std::min(63, tl));
    w(banco, 0x20 + slot, (o.am ? 0x80 : 0) | (o.vib ? 0x40 : 0) | (o.sr == 0 ? 0x20 : 0) | (o.ksr ? 0x10 : 0) | (o.multi & 15));
    w(banco, 0x40 + slot, ((o.ksl & 3) << 6) | tl);
    w(banco, 0x60 + slot, ((o.ar & 15) << 4) | (o.dr & 15));
    w(banco, 0x80 + slot, ((o.sl & 15) << 4) | (o.rr & 15));
    w(banco, 0xE0 + slot, o.wave & 7);
  }
  // portadoras de cada algoritmo do OPL3 (2 operadores: CNT; 4: CNT1 | CNT2 << 1) e o algoritmo do MA mais próximo
  static int alg4(int ma) { switch (ma & 7) { case 4: return 0; case 6: return 1; case 5: return 2; case 7: return 3; case 2: return 3; default: return 0; } }
  void patch(Canal& k, float vol) {
    const auto& p = *k.p; int b = k.banco;
    if (k.quatro && p.fourOp) {
      int a = alg4(p.algorithm), c1 = a & 1, c2 = a >> 1;
      static const bool car[4][4] = { { 0, 0, 0, 1 }, { 1, 0, 0, 1 }, { 0, 1, 0, 1 }, { 1, 0, 1, 1 } };
      int sl[4] = { opOff(k.ch), opOff(k.ch) + 3, opOff(k.ch + 3), opOff(k.ch + 3) + 3 };
      for (int i = 0; i < 4; i++) operador(b, sl[i], p.ops[i], car[a][i], vol);
      w(b, 0xC0 + k.ch, 0x30 | ((p.feedback & 7) << 1) | c1);
      w(b, 0xC0 + k.ch + 3, 0x30 | c2);
    } else {
      // voz de 2 operadores (ou os 2 últimos de uma de 4 num canal de 2)
      int i0 = p.fourOp ? 2 : 0, am = p.fourOp ? 0 : (p.algorithm & 1);
      if (k.quatro) {
        // num par de 4: os 2 primeiros calados; FM = (1>2)+(3>4), AM = 1+(2>3)+4 (3 e 4 tocam)
        fxchain::smaf::FmOpPatch mudo; mudo.tl = 63; mudo.ar = 15; mudo.rr = 15; mudo.sr = 0;
        operador(b, opOff(k.ch), mudo, false, 1); operador(b, opOff(k.ch) + 3, mudo, false, 1);
        w(b, 0xC0 + k.ch, 0x30 | am);
        w(b, 0xC0 + k.ch + 3, 0x30 | 1);
        operador(b, opOff(k.ch + 3), p.ops[i0], am == 1, vol);
        operador(b, opOff(k.ch + 3) + 3, p.ops[i0 + 1], true, vol);
      } else {
        w(b, 0xC0 + k.ch, 0x30 | ((p.feedback & 7) << 1) | am);
        operador(b, opOff(k.ch), p.ops[i0], am == 1, vol);
        operador(b, opOff(k.ch) + 3, p.ops[i0 + 1], true, vol);
      }
    }
  }
  void freq(Canal& k, double hz, bool on) {
    if (hz < 1) hz = 1;
    int blk = 0; double fn = hz * 1048576.0 / 49715.9;   // relógio 14,31818 MHz / 288
    while (fn >= 1024 && blk < 7) { fn /= 2; blk++; }
    int f = std::max(1, std::min(1023, (int)lround(fn)));
    k.blk = blk; k.fn = f;
    w(k.banco, 0xA0 + k.ch, f & 255);
    w(k.banco, 0xB0 + k.ch, (on ? 0x20 : 0) | (blk << 2) | (f >> 8));
  }
  void voz(int tipo, int v, int canal, const fxchain::smaf::FmVoicePatch* p, double hz, float vol) override {
    comeca();
    if (tipo == 0) {
      // a voz v (se tocava em algum canal, sai dele) e um canal livre do tipo certo; sem livre, o mais antigo
      for (auto& k : cs) if (k.voz == v) { w(k.banco, 0xB0 + k.ch, (k.blk << 2) | (k.fn >> 8)); k.voz = -1; }
      bool q = p->fourOp; Canal* esc = nullptr;
      for (int pass = 0; pass < 2 && !esc; pass++)
        for (auto& k : cs) if (k.voz < 0 && (pass ? true : k.quatro == q)) { esc = &k; break; }
      if (!esc) for (auto& k : cs) if (k.quatro == q && (!esc || k.ordem < esc->ordem)) esc = &k;
      if (!esc) esc = &cs[0];
      Canal& k = *esc;
      if (k.voz >= 0) w(k.banco, 0xB0 + k.ch, (k.blk << 2) | (k.fn >> 8));
      k.voz = v; k.ordem = ++ordem; k.p = p; k.vel = vol;
      w(k.banco, 0xB0 + k.ch, (k.blk << 2) | (k.fn >> 8));   // solta antes (o próximo key on recomeça o envelope)
      patch(k, vol);
      freq(k, hz, true);
      return;
    }
    for (auto& k : cs) {
      if (k.voz != v) continue;
      if (tipo == 1) { w(k.banco, 0xB0 + k.ch, (k.blk << 2) | (k.fn >> 8)); k.voz = -1; }
      else if (tipo == 2) freq(k, hz, true);
      else if (tipo == 3 && k.p) { k.vel = vol; patch(k, vol); }
    }
  }
};
struct SmafEng : Eng {
  fxchain::smaf::SmafFile f; fxchain::smaf::MaPlayer pl; std::vector<float> buf; bool fim = false; SmafOpl opl;
  bool abrir(const uint8_t* d, int n) { return n > 16 && !memcmp(d, "MMMD", 4) && f.parse(d, (size_t)n); }
  bool start(int) override { fim = false; opl = SmafOpl(); pl.hook = &opl; return pl.init(f, (uint32_t)RATE); }
  void render(int16_t* st, int n) override {
    buf.assign((size_t)n * 2, 0.0f);
    int got = fim ? 0 : pl.render(buf.data(), n);
    if (got < n) fim = true;
    for (int i = 0; i < n * 2; i++) st[i] = (int16_t)std::max(-32768.0f, std::min(32767.0f, buf[i] * 32767.0f));
    TEMPO += (double)n / RATE;
  }
  Info info(int) override {
    Info r; uint64_t t = pl.totalSamples();
    if (t) r.dur = (double)t * 1000.0 / RATE;
    return r;
  }
  int chipClock() override { return 14318180; }
  bool ended() override { return fim; }
  std::string title() override { return f.title; }
  std::string system() override { return "SMAF (Yamaha MA)"; }
};

// 0 = não é deste motor; 1 = AdLib, 2 = Atari (YM/SNDH), 3 = AY (PT3/VTX/PSG), 4 = PMD, 5 = HVL/AHX, 6 = PxTone, 7 = Organya, 8 = klystrack,
// 9 = KSS (só no programa)
RGX_API int rgx_kind(const char* ext) {
  std::string e = low(ext ? ext : "");
  if (naLista(EXT_ADLIB, e)) return 1;
  if (e == "ym" || e == "sndh" || e == "snd") return 2;
  if (e == "pt3" || e == "vtx" || e == "psg") return 3;
  if (e == "m" || e == "m2" || e == "mz") return 4;
  if (e == "hvl" || e == "ahx" || e == "thx") return 5;
  if (e == "ptcop" || e == "pttune") return 6;
  if (e == "org") return 7;
  if (e == "kt") return 8;
#ifdef RGX_COM_KSS
  if (e == "kss") return 9;
#endif
  if (e == "wsr") return 10;
  if (e == "spu") return 11;
  if (e == "prg") return 12;
  if (e == "pv") return 13;
  if (e == "com") return 14;
  if (e == "sv") return 15;
  if (e == "mmf") return 16;
  return 0;
}

// arquivo de apoio (banco de instrumentos do ROL, amostras do PMD...) antes do rgx_open
RGX_API void rgx_add_file(const char* nome, const uint8_t* d, int n) { ARQ[low(base(nome))] = std::vector<uint8_t>(d, d + n); }
RGX_API void rgx_clear_files() { ARQ.clear(); }

RGX_API int rgx_open(const char* nome, const uint8_t* d, int n, int rate) {
  E.reset(); ERRO.clear(); TRK = 0; TEMPO = 0; rg_hvl_mute = 0; rg_voice_mask = 0xFFFFFF; RATE = rate > 0 ? rate : 44100;
  std::string nm = nome ? nome : "", ext = low(nm.substr(nm.find_last_of('.') == std::string::npos ? nm.size() : nm.find_last_of('.') + 1));
  int k = rgx_kind(ext.c_str());
  if (k == 4) { auto p = std::make_unique<PmdEng>(); if (p->abrir(d, n)) E = std::move(p); else k = 1; }   // .m que não é PMD: tenta o AdPlug
  if (!E && k == 1) { auto p = std::make_unique<AdlibEng>(); if (p->abrir(d, n, base(nm))) E = std::move(p); }
  if (!E && k == 2) {
    bool sndh = ext != "ym" && !(n > 4 && (!memcmp(d + 2, "-lh", 3) || !memcmp(d, "YM", 2)));
    auto p = std::make_unique<AtariEng>(); if (p->abrir(d, n, sndh)) E = std::move(p);
    else { auto q = std::make_unique<AtariEng>(); if (q->abrir(d, n, !sndh)) E = std::move(q); }
  }
  if (!E && k == 3) {
    if (ext == "pt3") { auto p = std::make_unique<Pt3Eng>(); if (p->abrir(d, n)) E = std::move(p); }
    else { auto p = std::make_unique<VtxEng>(); if (ext == "psg" ? p->abrirPsg(d, n) : p->abrirVtx(d, n)) E = std::move(p); }
  }
  if (!E && k == 5) { auto p = std::make_unique<HvlEng>(); if (p->abrir(d, n)) E = std::move(p); }
  if (!E && k == 6) { auto p = std::make_unique<PxtEng>(); if (p->abrir(d, n)) E = std::move(p); }
  if (!E && k == 7) { auto p = std::make_unique<OrgEng>(); if (p->abrir(d, n)) E = std::move(p); }
  if (!E && k == 8) { auto p = std::make_unique<KlysEng>(); if (p->abrir(d, n)) E = std::move(p); }
#ifdef RGX_COM_KSS
  if (!E && k == 9) { auto p = std::make_unique<KssEng>(); if (p->abrir(d, n, base(nm))) E = std::move(p); }
#endif
  if (!E && k == 10) { auto p = std::make_unique<WsrEng>(); if (p->abrir(d, n, base(nm))) E = std::move(p); }
  if (!E && k == 11) { auto p = std::make_unique<SpuEng>(); if (p->abrir(d, n)) E = std::move(p); }
  if (!E && k == 12) { auto p = std::make_unique<CbmEng>(); if (p->abrir(d, n)) E = std::move(p); }
  if (!E && (k == 13 || k == 14)) { auto p = std::make_unique<Z80RomEng>(); if (p->abrir(d, n, k - 13)) E = std::move(p); }
  if (!E && k == 15) { auto p = std::make_unique<SvEng>(); if (p->abrir(d, n)) E = std::move(p); }
  if (!E && k == 16) { auto p = std::make_unique<SmafEng>(); if (p->abrir(d, n)) E = std::move(p); }
  if (!E) { ERRO = k ? "arquivo inválido" : "formato não suportado"; return -1; }
  if (!E->start(0)) { E.reset(); ERRO = "não iniciou"; return -2; }
  return 0;
}
int WsrEng::TRK_ATUAL() { return TRK >= 0 && TRK < (int)fx.size() ? TRK : 0; }
RGX_API void rgx_close() { E.reset(); }
RGX_API int rgx_tracks() { return E ? E->tracks() : 0; }
RGX_API int rgx_track() { return TRK; }
RGX_API int rgx_set_track(int t) { if (!E) return -1; TRK = t; TEMPO = 0; return E->start(t) ? 0 : -1; }
RGX_API void rgx_render(int16_t* st, int n) { if (E) E->render(st, n); else memset(st, 0, (size_t)n * 4); }
RGX_API int rgx_ended() { return E && E->ended() ? 1 : 0; }
// [duração, introdução, laço] em ms (duração < 0: o arquivo não informa) e se repete
static double INFO[4];
RGX_API double* rgx_info(int t) { Info i = E ? E->info(t) : Info(); if (E) E->start(TRK); INFO[0] = i.dur; INFO[1] = i.intro; INFO[2] = i.loop; INFO[3] = i.hasLoop ? 1 : 0; return INFO; }
RGX_API int rgx_voices() { return E ? E->voices() : 0; }
static std::string S;
RGX_API const char* rgx_voice_name(int i) { S = E ? E->voiceName(i) : ""; return S.c_str(); }
RGX_API void rgx_mute(uint32_t m) { if (E) E->mute(m); }
RGX_API void rgx_gain(int i, float g) { if (E && i >= 0 && i < E->voices() && i < 32) E->ganho(i, g); }
// 0 título, 1 autor, 2 sistema, 3 grupo das vozes, 4 erro
RGX_API const char* rgx_str(int w) {
  S = !E ? (w == 4 ? ERRO : "") : w == 0 ? E->title() : w == 1 ? E->author() : w == 2 ? E->system() : w == 3 ? E->group() : ERRO;
  return S.c_str();
}
RGX_API int rgx_chip_clock() { return E ? E->chipClock() : 0; }
RGX_API int rgx_chip_type() { return E ? E->chipType() : 0; }
// recomeça e anda até ms (sem som)
RGX_API void rgx_seek(double ms) {
  if (!E) return; E->start(TRK); rgx_log_fn l = LOG; LOG = nullptr;
  long falta = (long)(ms * RATE / 1000); static int16_t b[2048 * 2];
  while (falta > 0) { int k = (int)std::min(falta, 2048L); E->render(b, k); falta -= k; }
  LOG = l; TEMPO = ms / 1000;
}

// ── importação (Tracker/Studio): toca sem som e guarda cada escrita no chip [t, chip, a, d] ──
static std::vector<double> RL;
static void guarda(double t, int c, int a, int d) { if (RL.size() < 24000000) { RL.push_back(t); RL.push_back(c); RL.push_back(a); RL.push_back(d); } }
RGX_API int rgx_rip(int track, double seconds) {
  if (!E) return -1;
  RL.clear(); TRK = track; E->start(track); TEMPO = 0; LOG = guarda;
  static int16_t b[64 * 2]; long falta = (long)(seconds * RATE);
  while (falta > 0 && !E->ended()) { int k = (int)std::min(falta, 64L); E->render(b, k); falta -= k; }
  LOG = nullptr; E->start(track);
  return (int)(RL.size() / 4);
}
RGX_API double* rgx_rip_log() { return RL.data(); }
RGX_API void rgx_set_log(rgx_log_fn f) { LOG = f; }

// ── importação dos formatos sem chip de som (Tracker/Studio) ──
// HVL/AHX e klystrack: o tocador avisa cada nota nova (canal, nota, instrumento); depois cada canal toca sozinho e os
// trechos pedidos viram as amostras dos instrumentos. Organya: o banco de ondas. PxTone: eventos e vozes do arquivo.
extern "C" { extern void (*rg_hvl_nota)(int ch, int note, int ins); extern void (*rg_klys_nota)(int ch, int note, int ins); }
static std::vector<double> NL;
static void nota_cb(int ch, int n, int ins) { if (NL.size() < 4000000) { NL.push_back(TEMPO); NL.push_back(ch); NL.push_back(n); NL.push_back(ins); } }
RGX_API int rgx_notes(int track, double seconds) {
  if (!E) return -1;
  NL.clear(); TRK = track; E->start(track); E->mute(0); TEMPO = 0; rg_hvl_nota = nota_cb; rg_klys_nota = nota_cb;
  static int16_t b[64 * 2]; long falta = (long)(seconds * RATE);
  while (falta > 0 && !E->ended()) { int k = (int)std::min(falta, 64L); E->render(b, k); falta -= k; }
  rg_hvl_nota = nullptr; rg_klys_nota = nullptr; E->start(track);
  return (int)(NL.size() / 4);
}
RGX_API double* rgx_notes_log() { return NL.data(); }
// toca a música com só o canal ch e copia os trechos [início, fim) (segundos, em ordem) para out (mono, na taxa do rgx_open)
RGX_API int rgx_solo(int track, int ch, const double* seg, int nseg, float* out) {
  if (!E || nseg <= 0) return -1;
  E->start(track); E->mute(~(1u << ch)); TEMPO = 0;
  std::vector<int16_t> b(256 * 2); long pos = 0, fim = (long)(seg[nseg * 2 - 1] * RATE) + 1; int si = 0; long o = 0;
  while (pos < fim && si < nseg) {
    E->render(b.data(), 256);
    for (int i = 0; i < 256 && si < nseg; i++, pos++) {
      long a = (long)(seg[si * 2] * RATE), z = (long)(seg[si * 2 + 1] * RATE);
      while (si < nseg && pos >= z) { si++; if (si < nseg) { a = (long)(seg[si * 2] * RATE); z = (long)(seg[si * 2 + 1] * RATE); } }
      if (si < nseg && pos >= a && pos < z) out[o++] = (b[2 * i] + b[2 * i + 1]) / 65536.0f;
    }
  }
  E->mute(0); E->start(track);
  return (int)o;
}
RGX_API const uint8_t* rgx_wdb() { return rg_wdb; }
RGX_API int rgx_wdb_len() { return (int)rg_wdb_len; }
// PxTone: tudo o que a importação precisa, em JSON; as vozes (PCM estéreo de 16 bits, 44100 Hz) por rgx_pxt_voice
RGX_API const char* rgx_pxt_json() {
  PxtEng* p = dynamic_cast<PxtEng*>(E.get()); if (!p) return "";
  pxtnService* sv = p->s.get(); char t[256]; std::string j = "{";
  snprintf(t, sizeof t, "\"beatClock\":%d,\"beatNum\":%d,\"tempo\":%g,\"repeatMeas\":%d,\"lastMeas\":%d,\"measNum\":%d,", sv->master->get_beat_clock(),
    sv->master->get_beat_num(), (double)sv->master->get_beat_tempo(), sv->master->get_repeat_meas(), sv->master->get_last_meas(), sv->master->get_meas_num()); j += t;
  auto nome = [](const char* b, int32_t k) { std::string r; for (int i = 0; b && i < k && b[i]; i++) { unsigned char c = (unsigned char)b[i]; if (c >= 0x20 && c < 0x80 && c != '"' && c != '\\') r += (char)c; } return r; };
  j += "\"units\":[";
  for (int i = 0; i < sv->Unit_Num(); i++) { int32_t k = 0; const char* nb = sv->Unit_Get(i)->get_name_buf(&k); j += (i ? ",\"" : "\"") + nome(nb, k) + "\""; }
  j += "],\"woices\":[";
  for (int i = 0; i < sv->Woice_Num(); i++) {
    const pxtnWoice* w = sv->Woice_Get(i); int32_t k = 0; const char* nb = w->get_name_buf(&k);
    const pxtnVOICEUNIT* v = w->get_voice_num() > 0 ? w->get_voice(0) : nullptr; const pxtnVOICEINSTANCE* vi = w->get_voice_num() > 0 ? w->get_instance(0) : nullptr;
    snprintf(t, sizeof t, "%s{\"name\":\"%s\",\"key\":%d,\"tuning\":%g,\"volume\":%d,\"pan\":%d,\"flags\":%u,\"type\":%d,\"len\":%d}", i ? "," : "", nome(nb, k).c_str(),
      v ? v->basic_key : 0x4500, v ? (double)v->tuning : 1.0, v ? v->volume : 128, v ? v->pan : 64, v ? v->voice_flags : 0, v ? (int)v->type : 0, vi ? vi->smp_body_w : 0);
    j += t;
  }
  j += "],\"events\":[";
  bool pri = true;
  for (const EVERECORD* r = sv->evels->get_Records(); r; r = r->next) {
    snprintf(t, sizeof t, "%s%d,%d,%d,%d", pri ? "" : ",", r->clock, r->unit_no, r->kind, r->value); j += t; pri = false;
  }
  j += "]}";
  S = j; return S.c_str();
}
RGX_API const int16_t* rgx_pxt_voice(int i) {
  PxtEng* p = dynamic_cast<PxtEng*>(E.get()); if (!p) return nullptr;
  const pxtnWoice* w = p->s->Woice_Get(i); if (!w || w->get_voice_num() < 1) return nullptr;
  const pxtnVOICEINSTANCE* vi = w->get_instance(0); return vi ? (const int16_t*)vi->p_smp_w : nullptr;
}
