// Lê NSF/GBS/KSS/SAP/SPC/HES/AY com o game-music-emu e grava cada escrita nos chips de som (tempo, chip, registrador, valor).
// O Chiptune Studio transforma esse registro em notas e timbres.
#include "gme/gme.h"
#include "gme/Spc_Dsp.h"
#include "gme/rg_log.h"
#include <vector>
#include <stdint.h>
#include <string.h>
#include <emscripten.h>
#include <stdlib.h>
extern "C" {
// PlayStation: Highly Experimental (Neill Corlett / kode54, a versão do player Cog), no lugar do aopsf, que não rodava
// alguns drivers (Crash Team Racing parava depois das primeiras notas)
// (protótipos à mão: os tipos do emuconfig.h brigam com os do vio2sf)
extern "C" {
int psx_init(void); unsigned psx_get_state_size(unsigned char version); void psx_clear_state(void* state, unsigned char version);
void* psx_get_iop_state(void* state); void psx_set_refresh(void* state, unsigned refresh);
int psx_execute(void* state, int cycles, short* sound_buf, unsigned* sound_samples, unsigned event_mask);
void* iop_get_r3000_state(void* state); void iop_upload_to_ram(void* state, unsigned address, const void* src, unsigned len);
void iop_set_compat(void* state, unsigned char compat); void r3000_setreg(void* state, int regnum, unsigned value);
void bios_set_image(unsigned char* image, unsigned size);
}
#define IOP_COMPAT_HARSH 1
#define R3000_REG_GEN 0
#define R3000_REG_PC 64
#include "he/hebios_z.h"
#include "zlib.h"
#include <strings.h>
}
#include "2sftowav/src/vio2sf/desmume/types.h"
#include "2sftowav/src/vio2sf/desmume/state.h"
extern "C" void rg_nds_reset();

double rg_base = 0, rg_rate = 1;
static std::vector<double> L;
static std::vector<uint8_t> BLOB;
struct Smp { int start, len, blobOff; uint32_t hash; int loopS; };
static std::vector<Smp> SMPS;
static Music_Emu* EMU = 0;
static int MAXLOG = 6000000;

extern "C" void rg_log(int chip, int addr, int data, double clk) {
  if ((int)L.size() >= MAXLOG) return;
  L.push_back((rg_base + clk) / rg_rate); L.push_back(chip); L.push_back(addr); L.push_back(data);
}
// SPC: escrita no DSP; no KEY ON, guarda o sample BRR que a voz vai tocar (do jeito que está na RAM agora)
static int rg_spc_cap(const unsigned char* ram, const Spc_Dsp* dsp, int srcn, double clk);
extern "C" void rg_spc_write(const unsigned char* ram, const void* dspv, double clk, int reg, int data) {
  const Spc_Dsp* dsp = (const Spc_Dsp*) dspv;
  rg_log(9, reg, data, clk);
  // RG: troca de sample sem KEY ON (SRCN escrito com a voz soando): guarda o sample novo e avisa (chip 13: voz, sample)
  if ((reg & 15) == 4 && (reg >> 4) < 8) { rg_log(13, reg >> 4, rg_spc_cap(ram, dsp, data, clk), clk); return; }
  if (reg != 0x4C || !data) return;
  for (int v = 0; v < 8; v++) {
    if (!(data & (1 << v))) continue;
    rg_log(10, v, rg_spc_cap(ram, dsp, dsp->read(v * 16 + 4), clk), clk);
  }
}
// sample BRR do SRCN (do jeito que está na RAM agora); devolve o número dele no BLOB
static int rg_spc_cap(const unsigned char* ram, const Spc_Dsp* dsp, int srcn, double clk) {
  int dir = dsp->read(0x5D) * 0x100;
  {
    int e = (dir + srcn * 4) & 0xFFFF;
    int start = ram[e] | (ram[(e + 1) & 0xFFFF] << 8), loop = ram[(e + 2) & 0xFFFF] | (ram[(e + 3) & 0xFFFF] << 8);
    int len = 0; uint32_t h = 2166136261u;
    while (len < 0x10000) {
      int hb = ram[(start + len) & 0xFFFF];
      for (int k = 0; k < 9; k++) h = (h ^ ram[(start + len + k) & 0xFFFF]) * 16777619u;
      len += 9;
      if (hb & 1) break;
    }
    int id = -1;
    for (int k = (int)SMPS.size() - 1; k >= 0; k--) if (SMPS[k].start == start && SMPS[k].len == len && SMPS[k].hash == h) { id = k; break; }
    if (id < 0) {
      Smp s; s.start = start; s.len = len; s.hash = h; s.blobOff = (int)BLOB.size();
      for (int k = 0; k < len; k++) BLOB.push_back(ram[(start + k) & 0xFFFF]);
      SMPS.push_back(s); id = (int)SMPS.size() - 1;
      rg_log(11, id, s.blobOff, clk); rg_log(12, len, (loop - start) & 0xFFFF, clk);
    }
    return id;
  }
}
// bytes avulsos (sample do DPCM): vão para o BLOB; o registro diz onde estão
extern "C" void rg_bytes(int chip, int addr, int len, const unsigned char* p, double clk) {
  if ((int)BLOB.size() + len > 64 * 1024 * 1024) return;
  rg_log(chip, addr, (int)BLOB.size(), clk); rg_log(chip + 1, len, 0, clk);
  for (int k = 0; k < len; k++) BLOB.push_back(p[k]);
}
// RG: RAM do SPC como está no arquivo (= a RAM na partida); serve para guardar os samples das vozes que já começam ligadas
static std::vector<unsigned char> SPCRAM;
extern "C" void rg_spc_dump(const void* dspv) {
  const Spc_Dsp* dsp = (const Spc_Dsp*) dspv;
  for (int r = 0; r < 128; r++) if (r != 0x4C && r != 0x5C) rg_log(9, r, dsp->read(r), 0);
  // o SPC foi salvo logo depois de o jogo escrever KEY ON: o emulador liga essas vozes na partida, mas nenhuma escrita
  // de KEY ON passa pelo registro e a 1ª nota sumia na importação (Sewer Surfin': o baixo da entrada, 2 s calado)
  int kon = dsp->read(0x4C);
  if (kon && SPCRAM.size() == 0x10000)
    for (int v = 0; v < 8; v++) if (kon & (1 << v)) rg_log(10, v, rg_spc_cap(SPCRAM.data(), dsp, dsp->read(v * 16 + 4), 0), 0);
}

// ── PSF (PlayStation): registradores do SPU; no KEY ON, guarda o sample ADPCM da voz (do jeito que está na RAM do SPU) ──
extern "C" { double rg_spu_samples = 0; uint32_t rg_voice_mask = 0xFFFFFF; }
extern "C" EMSCRIPTEN_KEEPALIVE void rip_voice_mask(unsigned m) { rg_voice_mask = m; }
// (o he/spu.c também avisa as escritas no SPU2 do PS2: o PSF2 é extraído pelo rg-rip2.js, aqui fica sem uso)
extern "C" { void rg_psx_spu2(const unsigned char*, uint32_t, uint32_t, uint16_t) {} unsigned rg_voice_mask2[2] = { 0xFFFFFF, 0xFFFFFF }; }
static uint16_t PSXR[256];
static unsigned char* PSX = 0; static int PSXREF = 0; static bool PSXFIRST = true; static unsigned char* HEBIOS = 0; static int PSXERR = 0; static int PSXCOMPAT = 0; static std::vector<std::vector<unsigned char> > PSXSEC;
static std::vector<short> AUD; static int KEEPAUD = 0;
extern "C" void rg_psx_spu(const unsigned char* ram, uint32_t a, uint16_t d) {
  double t = rg_spu_samples / 44100.0;
  rg_log(30, a, d, t);
  PSXR[(a >> 1) & 255] = d;
  if ((a != 0x188 && a != 0x18A) || !d) return;
  for (int bit = 0; bit < 16; bit++) {
    if (!(d & (1 << bit))) continue;
    int v = bit + (a == 0x18A ? 16 : 0); if (v >= 24) continue;
    int start = PSXR[(v * 16 + 6) >> 1] * 8, len = 0, loop = -1; uint32_t h = 2166136261u; bool rep = false;
    while (len < 0x80000) {
      int fl = ram[(start + len + 1) & 0x7FFFF];
      if (fl & 4) loop = len;
      for (int k = 0; k < 16; k++) h = (h ^ ram[(start + len + k) & 0x7FFFF]) * 16777619u;
      len += 16;
      if (fl & 1) { rep = (fl & 2) != 0; break; }
    }
    if (rep && loop < 0) { int lsa = PSXR[(v * 16 + 0xE) >> 1] * 8 - start; if (lsa >= 0 && lsa < len) loop = lsa; }
    if (!rep) loop = -1;
    int id = -1;
    for (int k = (int)SMPS.size() - 1; k >= 0; k--) if (SMPS[k].start == start && SMPS[k].len == len && SMPS[k].hash == h) { id = k; break; }
    if (id < 0) {
      Smp sm; sm.start = start; sm.len = len; sm.hash = h; sm.blobOff = (int)BLOB.size();
      for (int k = 0; k < len; k++) BLOB.push_back(ram[(start + k) & 0x7FFFF]);
      SMPS.push_back(sm); id = (int)SMPS.size() - 1;
      rg_log(32, id, sm.blobOff, t); rg_log(33, len, loop, t);
    }
    rg_log(31, v, id, t);
  }
}

// ── Saturn (SSF): Highly Theoretical (SCSP + 68000, Neill Corlett; ht/). grava as escritas nos registradores do SCSP
// (40: endereço, valor; a palavra inteira, mesmo quando o 68000 escreve um byte), "slot liga com o sample n" (41) e
// "slot desliga" (44); o sample (copiado da RAM na hora do key on) vai para o BLOB (42: id, posição; 43: tamanho em
// amostras, loop | formato << 16 | tipo do loop << 17)
extern "C" {
int satsound_init(void); unsigned satsound_get_state_size(void); void satsound_clear_state(void* state);
void* satsound_get_yam_state(void* state); unsigned short satsound_getword(void* state, unsigned a);
void satsound_upload_to_ram(void* state, unsigned address, void* src, unsigned len);
int satsound_execute(void* state, int cycles, short* sound_buf, unsigned* sound_samples);
int yam_init(void); void yam_enable_dry(void* state, unsigned char e); void yam_enable_dsp(void* state, unsigned char e);
extern void (*yam_rg_log)(unsigned a, unsigned d, unsigned mask, unsigned odometer);
}
static unsigned char* SAT = 0; static uint16_t SATR[0x800]; static bool SATON[32]; static bool SATINIT = false;
static void sat_log(unsigned a, unsigned d, unsigned mask, unsigned odo) {
  a &= 0xFFE; if (a >= 0x1000) return;
  uint16_t w = (uint16_t)((SATR[a >> 1] & ~mask) | (d & mask));
  SATR[a >> 1] = w;
  double t = odo / 44100.0;
  rg_log(40, a, w, t);
  // KYONEX: liga os slots com KYONB que estavam soltos (o SCSP ignora key on em slot que não está em release) e solta os
  // que estão sem KYONB
  if (a < 0x400 && (a & 0x1E) == 0 && (mask & 0xFF00) && (w & 0x1000)) {
    for (int s = 0; s < 32; s++) {
      uint16_t c0 = SATR[s * 16];
      if (c0 & 0x800) {
        if (SATON[s]) continue;
        SATON[s] = true;
        unsigned sa = ((c0 & 15) << 16) | SATR[s * 16 + 1], lsa = SATR[s * 16 + 2], lea = SATR[s * 16 + 3];
        int pcm8 = (c0 >> 4) & 1, lp = (c0 >> 5) & 3;
        int len = lea ? lea : 1, bytes = pcm8 ? len : len * 2;
        uint32_t h = 2166136261u;
        std::vector<uint8_t> raw(bytes);
        for (int k = 0; k < bytes; k += 2) {
          uint16_t wv = satsound_getword(SAT, (sa + k) & 0x7FFFE);
          raw[k] = wv >> 8; if (k + 1 < bytes) raw[k + 1] = wv & 255;
        }
        if (sa & 1) { // (8 bits em endereço ímpar)
          for (int k = 0; k < bytes; k++) { uint16_t wv = satsound_getword(SAT, (sa + k) & 0x7FFFE); raw[k] = ((sa + k) & 1) ? (wv & 255) : (wv >> 8); }
        }
        for (int k = 0; k < bytes; k++) h = (h ^ raw[k]) * 16777619u;
        int id = -1;
        for (int k = (int)SMPS.size() - 1; k >= 0; k--) if (SMPS[k].start == (int)(sa | (pcm8 << 20) | (lp << 21)) && SMPS[k].len == len && SMPS[k].hash == h && SMPS[k].loopS == (int)lsa) { id = k; break; }
        if (id < 0) {
          Smp sm; sm.start = sa | (pcm8 << 20) | (lp << 21); sm.len = len; sm.hash = h; sm.blobOff = (int)BLOB.size(); sm.loopS = lsa;
          // 16 bits: palavras big-endian (ordem do 68000) viram little-endian no BLOB
          if (pcm8) BLOB.insert(BLOB.end(), raw.begin(), raw.end());
          else for (int k = 0; k + 1 < bytes; k += 2) { BLOB.push_back(raw[k + 1]); BLOB.push_back(raw[k]); }
          SMPS.push_back(sm); id = (int)SMPS.size() - 1;
          rg_log(42, id, sm.blobOff, t); rg_log(43, len, lsa | (pcm8 << 16) | (lp << 17), t);
        }
        rg_log(41, s, id, t);
      } else if (SATON[s]) {
        SATON[s] = false;
        rg_log(44, s, 0, t);
      }
    }
  }
}
extern "C" {
EMSCRIPTEN_KEEPALIVE int ssf_begin() {
  if (!SATINIT) { satsound_init(); yam_init(); SATINIT = true; }
  if (SAT) free(SAT);
  SAT = (unsigned char*) malloc(satsound_get_state_size()); if (!SAT) return 0;
  satsound_clear_state(SAT);
  yam_enable_dry(satsound_get_yam_state(SAT), 1); yam_enable_dsp(satsound_get_yam_state(SAT), 1);
  return 1;
}
// uma seção (já descomprimida) do SSF: endereço de carga (32 bits little-endian) e os bytes
EMSCRIPTEN_KEEPALIVE int ssf_section(unsigned char* b, int len) {
  if (!SAT || len < 5) return 0;
  unsigned at = b[0] | (b[1] << 8) | (b[2] << 16) | ((unsigned)b[3] << 24), n = len - 4;
  if (at >= 0x80000) return 0;
  if (at + n > 0x80000) n = 0x80000 - at;
  satsound_upload_to_ram(SAT, at, b + 4, n);
  return 1;
}
EMSCRIPTEN_KEEPALIVE int ssf_run(double seconds) {
  L.clear(); BLOB.clear(); SMPS.clear(); rg_base = 0; rg_rate = 1; memset(SATR, 0, sizeof SATR); memset(SATON, 0, sizeof SATON);
  if (!SAT) return -1;
  yam_rg_log = sat_log;
  static int16_t buf[2 * 4096]; long total = (long)(seconds * 44100);
  AUD.clear();
  for (long done = 0; done < total; ) {
    unsigned n = 1024;
    int rc = satsound_execute(SAT, 0x7FFFFFFF, buf, &n);
    if (rc < 0) break;
    if (KEEPAUD) AUD.insert(AUD.end(), buf, buf + 2 * n);
    done += n ? n : 1;
  }
  yam_rg_log = 0;
  return (int)L.size() / 4;
}
}

extern "C" void rg_aud_push(const short* p, int n) { AUD.insert(AUD.end(), p, p + n); }
extern "C" int gsf_run(unsigned char* img, int size, unsigned entry, double seconds, int keep);
extern "C" {
EMSCRIPTEN_KEEPALIVE void rip_keep_audio(int k) { KEEPAUD = k; }
// GSF (Game Boy Advance): imagem da ROM (ou da RAM, em multiboot) montada pelo JavaScript
EMSCRIPTEN_KEEPALIVE int gba_run(unsigned char* img, int size, unsigned entry, double seconds) {
  L.clear(); BLOB.clear(); SMPS.clear(); AUD.clear();
  if (gsf_run(img, size, entry, seconds, KEEPAUD) < 0) return -1;
  return (int)L.size() / 4;
}
EMSCRIPTEN_KEEPALIVE int rip_audio_size() { return (int)AUD.size(); }
// 2SF (Nintendo DS): ROM e estado salvo montados pelo JavaScript (seções do PSF); roda o DS e grava o SPU
EMSCRIPTEN_KEEPALIVE int nds_run(unsigned char* rom, int romSize, unsigned char* save, int saveSize, int frames, int clockdown, int a7, int a9, int sync, double seconds) {
  L.clear(); BLOB.clear(); SMPS.clear(); rg_base = 0; rg_rate = 44100; rg_nds_reset();
  static NDS_state core; memset(&core, 0, sizeof core);
  if (state_init(&core)) return -1;
  core.dwInterpolation = 0; core.dwChannelMute = 0;
  core.initial_frames = frames; core.sync_type = sync;
  core.arm7_clockdown_level = a7 ? a7 : clockdown; core.arm9_clockdown_level = a9 ? a9 : clockdown;
  if (rom && romSize) state_setrom(&core, rom, romSize, 0);
  state_loadstate(&core, save, saveSize);
  static s16 buf[256]; long total = (long)(seconds * 44100);
  AUD.clear();
  for (long done = 0; done < total; done += 64) { rg_base = done; state_render(&core, buf, 64); if (KEEPAUD) AUD.insert(AUD.end(), buf, buf + 128); }
  state_deinit(&core);
  return (int)L.size() / 4;
}
EMSCRIPTEN_KEEPALIVE int psf_begin() {
  if (!HEBIOS) {
    HEBIOS = (unsigned char*) malloc(HEBIOS_RAW); uLongf n = HEBIOS_RAW;
    if (uncompress(HEBIOS, &n, hebios_z, sizeof hebios_z) != Z_OK || n != HEBIOS_RAW) return 0;
    bios_set_image(HEBIOS, HEBIOS_RAW);
    if (psx_init()) return 0;
  }
  if (PSX) free(PSX);
  PSX = (unsigned char*) malloc(psx_get_state_size(1)); if (!PSX) return 0;
  psx_clear_state(PSX, 1); PSXREF = 0; PSXFIRST = true; PSXSEC.clear();
  return 1;
}
static int psf_load_exe(const unsigned char* b, int len);
// uma seção (executável de PlayStation) do PSF: a _lib primeiro, a faixa depois (como o psflib do Cog/foo_psf)
EMSCRIPTEN_KEEPALIVE int psf_section(const unsigned char* b, int len, int first) {
  if (!PSX || len < 0x800) return 0;
  PSXSEC.push_back(std::vector<unsigned char>(b, b + len));
  return psf_load_exe(b, len);
}
static int psf_load_exe(const unsigned char* b, int len) {
  uint32_t addr = (b[0x18] | (b[0x19] << 8) | (b[0x1A] << 16) | ((uint32_t)b[0x1B] << 24)) & 0x1FFFFF, size = len - 0x800;
  if (addr < 0x10000 || size > 0x1F0000 || addr + size > 0x200000) return 0;
  void* iop = psx_get_iop_state(PSX);
  iop_upload_to_ram(iop, addr, b + 0x800, size);
  if (!PSXREF) {
    if (!strncasecmp((const char*) b + 113, "Japan", 5)) PSXREF = 60;
    else if (!strncasecmp((const char*) b + 113, "Europe", 6)) PSXREF = 50;
    else if (!strncasecmp((const char*) b + 113, "North America", 13)) PSXREF = 60;
  }
  if (PSXFIRST) {
    void* cpu = iop_get_r3000_state(iop);
    r3000_setreg(cpu, R3000_REG_PC, b[0x10] | (b[0x11] << 8) | (b[0x12] << 16) | ((uint32_t)b[0x13] << 24));
    r3000_setreg(cpu, R3000_REG_GEN + 29, b[0x30] | (b[0x31] << 8) | (b[0x32] << 16) | ((uint32_t)b[0x33] << 24));
    PSXFIRST = false;
  }
  return 1;
}
EMSCRIPTEN_KEEPALIVE int psf_error() { return PSXERR; }
EMSCRIPTEN_KEEPALIVE void psf_compat(int c) { PSXCOMPAT = c; }   // 0 normal (padrão; o rígido calava o Warp Room e parava o Crash Team Racing), 1 rígido, 2 amigável
static int psf_run1(double seconds);
// modo normal primeiro; se o emulador parar com erro, recomeça no amigável
EMSCRIPTEN_KEEPALIVE int psf_run(double seconds) {
  int r = psf_run1(seconds);
  if (PSXERR < 0 && PSXCOMPAT != 2 && PSX) {
    int c0 = PSXCOMPAT;
    psx_clear_state(PSX, 1); PSXREF = 0; PSXFIRST = true;
    for (size_t i = 0; i < PSXSEC.size(); i++) psf_load_exe(PSXSEC[i].data(), (int)PSXSEC[i].size());
    PSXCOMPAT = 2; r = psf_run1(seconds); PSXCOMPAT = c0;
  }
  return r;
}
static int psf_run1(double seconds) {
  PSXERR = 0; L.clear(); BLOB.clear(); SMPS.clear(); rg_base = 0; rg_rate = 1; rg_spu_samples = 0; memset(PSXR, 0, sizeof PSXR);
  if (!PSX) return -1;
  if (PSXREF) psx_set_refresh(PSX, PSXREF);
  iop_set_compat(psx_get_iop_state(PSX), PSXCOMPAT);
  static int16_t buf[4096]; long total = (long)(seconds * 44100);
  AUD.clear();
  for (long done = 0; done < total; ) {
    unsigned n = 1024;
    int rc = psx_execute(PSX, 0x7FFFFFFF, buf, &n, 0);
    if (rc < 0) { PSXERR = rc; break; }
    if (KEEPAUD) AUD.insert(AUD.end(), buf, buf + 2 * n);
    done += n ? n : 1;
  }
  return (int)L.size() / 4;
}
EMSCRIPTEN_KEEPALIVE int rip_open(const unsigned char* data, int size) {
  if (EMU) { gme_delete(EMU); EMU = 0; }
  if (gme_open_data(data, size, &EMU, 44100)) return -1;
  SPCRAM.clear();
  if (size >= 0x10180 && !memcmp(data, "SNES-SPC700 Sound File Data", 27)) SPCRAM.assign(data + 0x100, data + 0x10100);
  return gme_track_count(EMU);
}
EMSCRIPTEN_KEEPALIVE int rip_len(int track) {   // duração (ms) que o arquivo informa; -1 se não informa
  gme_info_t* info; if (gme_track_info(EMU, &info, track)) return -1;
  int r = info->length > 0 ? info->length : (info->loop_length > 0 ? info->intro_length + info->loop_length * 2 : -1);
  gme_free_info(info); return r;
}
EMSCRIPTEN_KEEPALIVE const char* rip_str(int track, int which) {
  static char buf[512]; buf[0] = 0;
  gme_info_t* info; if (gme_track_info(EMU, &info, track)) return buf;
  const char* s = which == 0 ? info->song : which == 1 ? info->game : which == 2 ? info->author : which == 3 ? info->system : info->copyright;
  strncpy(buf, s ? s : "", 511); buf[511] = 0; gme_free_info(info); return buf;
}
EMSCRIPTEN_KEEPALIVE int rip_run(int track, double seconds) {
  L.clear(); BLOB.clear(); SMPS.clear(); rg_base = 0; rg_rate = 1;
  if (!EMU) return -1;
  gme_ignore_silence(EMU, 1);
  gme_set_autoload_playback_limit(EMU, 0);
  if (gme_start_track(EMU, track)) return -2;
  L.clear(); BLOB.clear(); SMPS.clear(); rg_base = 0;   // o que tocou na partida (antes do tempo 0) não conta
  static short buf[4096];
  long total = (long)(seconds * 44100);
  for (long done = 0; done < total; done += 2048) gme_play(EMU, 4096, buf);
  return (int)L.size() / 4;
}
// áudio do próprio game-music-emu (para conferir a conversão)
EMSCRIPTEN_KEEPALIVE void rip_mute(int mask) { if (EMU) gme_mute_voices(EMU, mask); }
EMSCRIPTEN_KEEPALIVE int rip_render(int track, double seconds) {
  AUD.clear(); if (!EMU) return -1;
  gme_ignore_silence(EMU, 1); gme_set_autoload_playback_limit(EMU, 0);
  if (gme_start_track(EMU, track)) return -2;

  static short buf[4096]; long total = (long)(seconds * 44100);
  for (long done = 0; done < total; done += 2048) { gme_play(EMU, 4096, buf); AUD.insert(AUD.end(), buf, buf + 4096); }
  return (int)AUD.size();
}
EMSCRIPTEN_KEEPALIVE short* rip_audio() { return AUD.data(); }
EMSCRIPTEN_KEEPALIVE double* rip_log() { return L.data(); }
EMSCRIPTEN_KEEPALIVE uint8_t* rip_blob() { return BLOB.data(); }
EMSCRIPTEN_KEEPALIVE int rip_blob_size() { return (int)BLOB.size(); }
}
