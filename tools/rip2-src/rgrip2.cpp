// Registro Gamer — rg-rip2.js: extrator dos formatos novos para a importação do Tracker e do Chiptune Studio.
// Roda a música e grava o que vai para o chip de som, no mesmo formato do rg-rip.js (registro [t, chip, a, d] + blob):
//   QSF (Capcom QSound): o Highly Quixotic (../qsf-player) com o gancho qsound_rg_log; chip 80 = escrita no QSound
//     (a = registrador, d = valor de 16 bits); o blob é a ROM de samples inteira.
//   NCSF (Nintendo DS, Nitro Composer): o SSEQPlayer (../ncsf-player); vira o mesmo registro do 2SF (canais do SPU do DS):
//     42/43/44 escritas de 8/16/32 bits, 45 canal liga (+2 linhas: timer/parâmetros, loop/tamanho), 50 sample (+1 linha).
//   PSF (PlayStation 1): o mesmo motor, com a OpenBIOS; registro igual ao do SPU mais abaixo.
//   PSF2 (PlayStation 2): o Highly Experimental no modo PS2 (../psf2-player/rgpsx.c + ../rip-src/he); as escritas no SPU2
//     viram o mesmo registro do PSF (PS1), com os registradores de voz no lugar dos do SPU: 30 escrita (a = registrador
//     no formato do PS1 | núcleo << 12), 31 voz liga com o sample n (voz 0-23 no núcleo 0, 24-47 no núcleo 1),
//     32/33 sample ADPCM (posição no blob; tamanho e loop). O tempo conta a 48 kHz (a taxa do SPU2).
//   MDX (Sharp X68000): o mdxmini (../mdx-rip) — 70 YM2151, 71-74 PCM (veja rgmdxrip.c).
//   SNSF (Super Nintendo): o Snes9x do ../snsf-player — o mesmo registro do SPC (9 DSP, 10 voz liga, 11/12 sample BRR, 13).
// Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer · SPDX-License-Identifier: GPL-3.0-or-later
#include <emscripten.h>
#include <cstdint>
#include <cstring>
#include <map>
#include <vector>

#define le32 q_le32
#define be32 q_be32
extern "C" {
#include "../qsf-player/rgqsf.c"
}
#undef le32
#undef be32
#include "../ncsf-player/rgncsf.cpp"

extern "C" void (*qsound_rg_log)(uint64 odo, uint8 reg, uint16 data);

static std::vector<double> L;
static std::vector<uint8_t> BLOB;
static const size_t MAXLOG = 6000000;
static void lg(double t, int c, double a, double d) {
  if (L.size() >= MAXLOG) return;
  L.push_back(t); L.push_back(c); L.push_back(a); L.push_back(d);
}
// (os extratores em C de fora deste arquivo: MDX, SNSF)
extern "C" void rip2_lg(double t, int c, double a, double d) { lg(t, c, a, d); }
extern "C" void rip2_limpa() { L.clear(); BLOB.clear(); }
extern "C" void rip2_blob(const uint8_t* p, int n) { BLOB.insert(BLOB.end(), p, p + n); }
extern "C" int rip2_blob_tam() { return (int)BLOB.size(); }
extern "C" int rip2_n() { return (int)(L.size() / 4); }

// ── QSF ──
static void qlog(uint64 odo, uint8 reg, uint16 data) { lg(odo / 8000000.0, 80, reg, data); }

extern "C" {
EMSCRIPTEN_KEEPALIVE void qrip_begin() { qsf_begin(); }
EMSCRIPTEN_KEEPALIVE int qrip_section(const uint8_t* d, int n) { return qsf_add_exe(d, (uint32_t)n); }
EMSCRIPTEN_KEEPALIVE int qrip_run(double seconds) {
  L.clear(); BLOB.clear();
  if (qsf_start(44100)) return -1;
  BLOB.assign(smp, smp + smpn);
  qsound_rg_log = qlog;
  static int16_t buf[2 * 1024];
  double feitos = 0, alvo = seconds * 24038.0;
  while (feitos < alvo) {
    uint32_t n = 1024;
    if (qsound_execute(st, 0x7FFFFFFF, buf, &n) < 0 || !n) break;
    feitos += n;
  }
  qsound_rg_log = 0;
  return (int)(L.size() / 4);
}

// ── NCSF ──
EMSCRIPTEN_KEEPALIVE void nrip_begin() { ncsf_begin(); }
EMSCRIPTEN_KEEPALIVE int nrip_section(const uint8_t* d, int n) { return ncsf_add_exe(d, n); }
EMSCRIPTEN_KEEPALIVE void nrip_sseq(int n) { ncsf_set_sseq((uint32_t)n); }
EMSCRIPTEN_KEEPALIVE int nrip_run(double seconds) {
  L.clear(); BLOB.clear();
  if (ncsf_start(44100)) return -1;
  std::map<const SWAV*, int> ids;
  uint32_t inic[16], cr[16]; uint16_t tm[16];
  for (int c = 0; c < 16; c++) { inic[c] = player->channels[c].rgInicios; cr[c] = 0; tm[c] = 0; }
  long passos = (long)(seconds / SecondsPerClockCycle);
  for (long k = 0; k <= passos; k++) {
    double t = k * SecondsPerClockCycle;
    if (k) player->Timer();
    for (int c = 0; c < 16; c++) {
      Channel& ch = player->channels[c];
      NDSSoundRegister& r = ch.reg;
      uint32_t v = (r.volumeMul & 0x7F) | ((r.volumeDiv & 3) << 8) | ((r.panning & 0x7F) << 16) | ((uint32_t)(r.waveDuty & 7) << 24)
                 | ((uint32_t)(r.repeatMode & 3) << 27) | ((uint32_t)(r.format & 3) << 29) | ((uint32_t)(r.enable ? 1 : 0) << 31);
      if (ch.rgInicios != inic[c]) {   // nota nova: o canal liga
        inic[c] = ch.rgInicios;
        int id = -1, psg = r.format == 3;
        uint32_t ls = 0;
        if (!psg && r.source && !r.source->data.empty()) {
          auto it = ids.find(r.source);
          if (it == ids.end()) {
            id = (int)ids.size(); ids[r.source] = id;
            size_t off = BLOB.size(), bytes = r.source->data.size() * 2;
            BLOB.resize(off + bytes); memcpy(&BLOB[off], r.source->data.data(), bytes);
            lg(t, 50, id, (double)off); lg(t, 0, (double)bytes, 0);
          } else id = it->second;
          ls = r.loopStart / 2; if (ls > 0xFFFF) ls = 0xFFFF;   // amostras de 16 bits: o ponto do loop em palavras
        }
        uint32_t pk = (r.volumeMul & 127) | ((r.volumeDiv & 3) << 7) | ((r.panning & 127) << 9) | ((r.repeatMode & 3) << 16)
                    | ((psg ? 3u : 1u) << 18) | ((r.waveDuty & 7u) << 20);
        lg(t, 45, c, id); lg(t, 0, r.timer, (double)pk); lg(t, 0, ls, (double)(r.length / 2));
        cr[c] = v; tm[c] = r.timer;
        continue;
      }
      if (v != cr[c]) { lg(t, 44, 0x400 + c * 16, (double)v); cr[c] = v; }
      if (r.timer != tm[c]) { lg(t, 43, 0x408 + c * 16, r.timer); tm[c] = r.timer; }
    }
  }
  return (int)(L.size() / 4);
}

// ── PSF2 ──
}
extern "C" {
int psx_rg_begin(void); int psx_rg_add_psf(const uint8_t* f, int len); int psx_rg_start(int rate); int psx_rg_render(int16_t* buf, int frames);
extern double rg_spu_samples;
}
struct P2Smp { uint32_t start, len, hash; };
static std::vector<P2Smp> P2S;
static uint32_t P2SSA[2][24], P2LSA[2][24];
static bool P2ON = false;
// cada escrita no SPU2 (a = registrador do núcleo, já sem o deslocamento do núcleo 1)
extern "C" void rg_psx_spu2(const unsigned char* ram, uint32_t core, uint32_t a, uint16_t d) {
  if (!P2ON || core > 1) return;
  double t = rg_spu_samples / 48000.0;
  uint32_t C = core << 12;
  if (a < 0x180) {   // voz: VOLL, VOLR, PITCH, ADSR1, ADSR2 (no PS1: +0, +2, +4, +8, +A)
    uint32_t v = a >> 4, k = a & 0xE;
    static const int mapa[8] = { 0, 2, 4, 8, 0xA, -1, -1, -1 };
    if (v < 24 && mapa[k >> 1] >= 0) lg(t, 30, (double)(C | (v * 16 + mapa[k >> 1])), d);
    return;
  }
  if (a >= 0x1C0 && a < 0x2E0) {   // endereços da voz (em palavras de 16 bits): início do sample e do loop
    uint32_t v = (a - 0x1C0) / 12, k = (a - 0x1C0) % 12;
    if (v >= 24) return;
    if (k == 0) P2SSA[core][v] = (P2SSA[core][v] & 0xFFFF) | ((uint32_t)d << 16);
    else if (k == 2) P2SSA[core][v] = (P2SSA[core][v] & 0xF0000) | d;
    else if (k == 4) P2LSA[core][v] = (P2LSA[core][v] & 0xFFFF) | ((uint32_t)d << 16);
    else if (k == 6) P2LSA[core][v] = (P2LSA[core][v] & 0xF0000) | d;
    return;
  }
  if (a == 0x1A4 || a == 0x1A6) { lg(t, 30, (double)(C | (a == 0x1A4 ? 0x18C : 0x18E)), d); return; }   // KEY OFF
  if ((a != 0x1A0 && a != 0x1A2) || !d) return;
  lg(t, 30, (double)(C | (a == 0x1A0 ? 0x188 : 0x18A)), d);   // KEY ON
  for (int bit = 0; bit < 16; bit++) {
    if (!(d & (1 << bit))) continue;
    int v = bit + (a == 0x1A2 ? 16 : 0); if (v >= 24) continue;
    uint32_t start = (P2SSA[core][v] << 1) & 0x1FFFF0, len = 0, h = 2166136261u; int loop = -1; bool rep = false;
    while (len < 0x200000) {
      int fl = ram[(start + len + 1) & 0x1FFFFF];
      if (fl & 4) loop = (int)len;
      for (int k = 0; k < 16; k++) h = (h ^ ram[(start + len + k) & 0x1FFFFF]) * 16777619u;
      len += 16;
      if (fl & 1) { rep = (fl & 2) != 0; break; }
    }
    if (rep && loop < 0) { int lsa = (int)((P2LSA[core][v] << 1) & 0x1FFFF0) - (int)start; if (lsa >= 0 && lsa < (int)len) loop = lsa; }
    if (!rep) loop = -1;
    int id = -1;
    for (int k = (int)P2S.size() - 1; k >= 0; k--) if (P2S[k].start == start && P2S[k].len == len && P2S[k].hash == h) { id = k; break; }
    if (id < 0) {
      P2Smp sm = { start, len, h }; size_t off = BLOB.size();
      for (uint32_t k = 0; k < len; k++) BLOB.push_back(ram[(start + k) & 0x1FFFFF]);
      P2S.push_back(sm); id = (int)P2S.size() - 1;
      lg(t, 32, id, (double)off); lg(t, 33, len, loop);
    }
    lg(t, 31, v + 24 * (int)core, id);
  }
}
extern "C" {
EMSCRIPTEN_KEEPALIVE int p2rip_begin() { L.clear(); BLOB.clear(); P2S.clear(); return psx_rg_begin(); }
// um PSF2 inteiro (cabeçalho + área reservada): a _lib primeiro, a faixa depois
EMSCRIPTEN_KEEPALIVE int p2rip_section(const uint8_t* d, int n) { return psx_rg_add_psf(d, n); }
EMSCRIPTEN_KEEPALIVE int p2rip_run(double seconds) {
  L.clear(); BLOB.clear(); P2S.clear(); memset(P2SSA, 0, sizeof P2SSA); memset(P2LSA, 0, sizeof P2LSA);
  if (psx_rg_start(48000)) return -1;
  rg_spu_samples = 0; P2ON = true;
  static int16_t buf[2 * 1024];
  long alvo = (long)(seconds * 48000);
  for (long feitos = 0; feitos < alvo; ) { int r = psx_rg_render(buf, 1024); if (r <= 0) break; feitos += r; }
  P2ON = false;
  return (int)(L.size() / 4);
}

}

// ── SPU (PlayStation, formato do Audio Overload): a RAM do SPU, os registradores e o registro das escritas por amostra.
// As escritas passam pelo SPU do Highly Experimental, que avisa cada uma (rg_psx_spu); aqui elas viram o mesmo registro
// do PSF do rg-rip.js (30 = registrador, 31 = voz liga com o sample n, 32/33 = sample guardado no BLOB), por isso a
// importação reaproveita a conversão do PSF. Leitura dos eventos como no eng_spu.c do Audio Overload SDK (BSD).
extern "C" {
int spucore_init(void); unsigned spu_get_state_size(unsigned char version); void spu_clear_state(void* state, unsigned char version);
void spu_sh(void* state, unsigned a, unsigned short d); void spu_dma(void* state, unsigned core, void* mem, unsigned mem_ofs, unsigned mem_mask, unsigned bytes, int iswrite);
extern void (*rg_psx_spu_cb)(const unsigned char* ram, unsigned a, unsigned short d);
}
struct S1Smp { int start, len; uint32_t hash; };
static std::vector<S1Smp> S1S;
static uint16_t S1R[256];
static double S1T = 0; static bool S1PSF = false;   // (no PSF, o relógio é o do emulador)
static void spu1_log(const unsigned char* ram, unsigned a, unsigned short d) {
  double t = (S1PSF ? rg_spu_samples : S1T) / 44100.0;
  lg(t, 30, (double)a, d);
  S1R[(a >> 1) & 255] = d;
  if ((a != 0x188 && a != 0x18A) || !d) return;
  for (int bit = 0; bit < 16; bit++) {
    if (!(d & (1 << bit))) continue;
    int v = bit + (a == 0x18A ? 16 : 0); if (v >= 24) continue;
    int start = S1R[(v * 16 + 6) >> 1] * 8, len = 0, loop = -1; uint32_t h = 2166136261u; bool rep = false;
    while (len < 0x80000) {
      int fl = ram[(start + len + 1) & 0x7FFFF];
      if (fl & 4) loop = len;
      for (int k = 0; k < 16; k++) h = (h ^ ram[(start + len + k) & 0x7FFFF]) * 16777619u;
      len += 16;
      if (fl & 1) { rep = (fl & 2) != 0; break; }
    }
    if (rep && loop < 0) { int lsa = S1R[(v * 16 + 0xE) >> 1] * 8 - start; if (lsa >= 0 && lsa < len) loop = lsa; }
    if (!rep) loop = -1;
    int id = -1;
    for (int k = (int)S1S.size() - 1; k >= 0; k--) if (S1S[k].start == start && S1S[k].len == len && S1S[k].hash == h) { id = k; break; }
    if (id < 0) {
      S1Smp sm = { start, len, h }; size_t off = BLOB.size();
      for (int k = 0; k < len; k++) BLOB.push_back(ram[(start + k) & 0x7FFFF]);
      S1S.push_back(sm); id = (int)S1S.size() - 1;
      lg(t, 32, id, (double)off); lg(t, 33, len, loop);
    }
    lg(t, 31, v, id);
  }
}
extern "C" {
// o arquivo .spu inteiro; devolve o número de registros (ou -1)
EMSCRIPTEN_KEEPALIVE int spurip_run(const uint8_t* d, int n, double seconds) {
  if (n < 0x80208 || memcmp(d, "SPU", 3)) return -1;
  auto u32 = [&](size_t o) -> uint32_t { return o + 4 <= (size_t)n ? (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | ((uint32_t)d[o + 3] << 24)) : 0; };
  static bool ini = false; if (!ini) { spucore_init(); ini = true; }
  static std::vector<uint8_t> st; st.assign(spu_get_state_size(1), 0);
  L.clear(); BLOB.clear(); S1S.clear(); memset(S1R, 0, sizeof S1R); S1T = 0;
  spu_clear_state(st.data(), 1);
  spu_sh(st.data(), 0x1F801DA6, 0);
  spu_dma(st.data(), 0, (void*)d, 0, 0x7FFFF, 0x80000, 1);
  rg_psx_spu_cb = spu1_log;
  for (int i = 0; i < 512; i += 2) spu_sh(st.data(), 0x1F801C00 + i, (uint16_t)(d[0x80000 + i] | (d[0x80001 + i] << 8)));
  bool velho = d[0x80200] == 0x44 && d[0x80201] == 0xAC && d[0x80202] == 0 && d[0x80203] == 0;
  uint32_t nEv = 0, tick = 0, prox = 0, fimT = 0, ev = 0; size_t p = 0x80208;
  if (velho) { nEv = u32(0x80204); if ((size_t)nEv * 12 + 0x80208 > (size_t)n) velho = false; }
  if (!velho) { fimT = u32(0x80200); tick = prox = u32(0x80204); }
  uint32_t t0 = tick, limite = t0 + (uint32_t)(seconds * 44100);
  while (tick < limite) {
    S1T = tick - t0;
    if (velho) {
      while (ev < nEv && p + 12 <= (size_t)n && u32(p) == tick) { spu_sh(st.data(), u32(p + 4), (uint16_t)(d[p + 8] | (d[p + 9] << 8))); ev++; p += 12; }
      if (ev >= nEv) break;
    } else {
      if (tick >= fimT) break;
      bool ok = true;
      while (ok && tick == prox && p < (size_t)n) {
        uint8_t op = d[p++];
        if (op == 0) { if (p + 10 > (size_t)n) { ok = false; break; } spu_sh(st.data(), u32(p), (uint16_t)(d[p + 4] | (d[p + 5] << 8))); prox = u32(p + 6); p += 10; }
        else if (op == 1) { prox = u32(p + 4); p += 8; }
        else if (op == 2) { p += 4 + u32(p); prox = u32(p); p += 4; }
        else if (op == 3) { prox = u32(p + 4); p += 8; }
        else if (op == 4) { p += 32 + 16384; prox = u32(p); p += 4; }
        else if (op == 5) { p += 4 + u32(p); prox = u32(p); p += 4; }
        else ok = false;
      }
      if (!ok) break;
      if (prox > tick + 1) { tick = prox; continue; }   // (sem escritas até o próximo evento: pula)
    }
    tick++;
  }
  rg_psx_spu_cb = 0;
  return (int)(L.size() / 4);
}
// PSF (PlayStation 1): o Highly Experimental com a OpenBIOS (livre). Antes ficava no rg-rip.js, com a BIOS original.
// Mesmo registro do SPU acima. psfrip_begin: 1 = pronto; as seções (executáveis já descomprimidos) na ordem do psflib.
int psx_rg_secao(const uint8_t* b, int len); int psx_rg_recomecos(void); void psx_rg_mute(unsigned caladas);
EMSCRIPTEN_KEEPALIVE int psfrip_begin() { psx_rg_mute(0); return psx_rg_begin() == 0; }
EMSCRIPTEN_KEEPALIVE int psfrip_section(const uint8_t* b, int len) { return psx_rg_secao(b, len) == 0; }
EMSCRIPTEN_KEEPALIVE int psfrip_run(double seconds) {
  auto zera = [] { L.clear(); BLOB.clear(); S1S.clear(); memset(S1R, 0, sizeof S1R); rg_spu_samples = 0; };
  zera(); if (psx_rg_start(44100)) return -1;
  static int16_t buf[2 * 1024]; long alvo = (long)(seconds * 44100); int rec = psx_rg_recomecos();
  S1PSF = true; rg_psx_spu_cb = spu1_log;
  for (long feitos = 0; feitos < alvo; ) {
    int r = psx_rg_render(buf, 1024);
    if (psx_rg_recomecos() != rec) { rec = psx_rg_recomecos(); zera(); feitos = 0; continue; }   // parou com erro e recomeçou no modo amigável
    if (r <= 0) break; feitos += r;
  }
  rg_psx_spu_cb = 0; S1PSF = false;
  return (int)(L.size() / 4);
}
// duração (ms) que o arquivo informa (formato novo); -1 no antigo
EMSCRIPTEN_KEEPALIVE int spurip_len_ms(const uint8_t* d, int n) {
  if (n < 0x80208) return -1;
  if (d[0x80200] == 0x44 && d[0x80201] == 0xAC && d[0x80202] == 0 && d[0x80203] == 0) return -1;
  uint32_t a = d[0x80200] | (d[0x80201] << 8) | (d[0x80202] << 16) | ((uint32_t)d[0x80203] << 24);
  uint32_t b = d[0x80204] | (d[0x80205] << 8) | (d[0x80206] << 16) | ((uint32_t)d[0x80207] << 24);
  return a > b ? (int)((a - b) * 1000.0 / 44100.0) : -1;
}

}

// ── DSF (Dreamcast): o ARM7 e o AICA do Highly Theoretical (../ssf-player/ht, Neill Corlett). Grava as escritas nos
// registradores do AICA (40: endereço, valor; a palavra de 16 bits inteira, mesmo quando o ARM escreve um byte), "canal
// liga com o sample n" (41) e "canal desliga" (44), como o SSF do Saturn no rg-rip.js; o sample (copiado da RAM no key on)
// vai para o BLOB em 16 ou 8 bits (42: id, posição; 43: tamanho em amostras, loop | 8 bits << 16 | loop ligado << 17). O
// ADPCM do AICA vira 16 bits aqui (o chip do Tracker toca 8/16 bits).
extern "C" {
int dcsound_init(void); unsigned dcsound_get_state_size(void); void dcsound_clear_state(void* state);
void* dcsound_get_yam_state(void* state); unsigned dcsound_getword(void* state, unsigned a);
void dcsound_upload_to_ram(void* state, unsigned address, void* src, unsigned len);
int dcsound_execute(void* state, int cycles, short* sound_buf, unsigned* sound_samples);
int arm_init(void); int yam_init(void); void yam_enable_dry(void* state, unsigned char e); void yam_enable_dsp(void* state, unsigned char e);
extern void (*yam_rg_log_aica)(unsigned a, unsigned d, unsigned mask, unsigned odometer);
}
struct DSmp { unsigned key; int len; uint32_t hash; unsigned loopS; };
static std::vector<DSmp> DSS;
static std::vector<uint8_t> DCST; static uint16_t DCR[0x3000 / 4]; static bool DCON[64]; static bool DCINIT = false;
static uint8_t dc_byte(unsigned a) { unsigned w = dcsound_getword(DCST.data(), a & 0x7FFFFC); return (uint8_t)(w >> (8 * (a & 3))); }
static void dc_log(unsigned a, unsigned d, unsigned mask, unsigned odo) {
  a &= 0xFFFC; if (a >= 0x3000) return;
  uint16_t w = (uint16_t)((DCR[a >> 2] & ~mask) | (d & mask));
  DCR[a >> 2] = w;
  double t = odo / 44100.0;
  if (a < 0x2000 || a == 0x2800) lg(t, 40, a, w);
  // KYONEX: liga os canais com KYONB que estavam soltos (o AICA ignora key on em canal que não está em release) e solta
  // os que estão sem KYONB
  if (!(a < 0x2000 && (a & 0x7C) == 0 && (mask & 0xFF00) && (w & 0x8000))) return;
  for (int s = 0; s < 64; s++) {
    uint16_t c0 = DCR[s * 32];
    if (!(c0 & 0x4000)) { if (DCON[s]) { DCON[s] = false; lg(t, 44, s, 0); } continue; }
    if (DCON[s]) continue;
    DCON[s] = true;
    unsigned sa = ((c0 & 0x7F) << 16) | DCR[s * 32 + 1], lsa = DCR[s * 32 + 2], lea = DCR[s * 32 + 3];
    int pcms = (c0 >> 7) & 3, lp = (c0 >> 9) & 1, len = lea ? lea : 1, pcm8 = pcms == 1;
    std::vector<uint8_t> raw;
    if (pcms == 0) { raw.resize(len * 2); for (int k = 0; k < len * 2; k++) raw[k] = dc_byte(sa + k); }
    else if (pcms == 1) { raw.resize(len); for (int k = 0; k < len; k++) raw[k] = dc_byte(sa + k); }
    else {   // ADPCM (4 bits, o nibble baixo primeiro), como o yam.c decodifica
      static const int esc[8] = { 0xE6, 0xE6, 0xE6, 0xE6, 0x133, 0x199, 0x200, 0x266 };
      int passo = 0x7F, ant = 0; raw.resize(len * 2);
      for (int k = 0; k < len; k++) {
        int n = (dc_byte(sa + (k >> 1)) >> (4 * (k & 1))) & 15, o = (passo * (2 * (n & 7) + 1)) / 8;
        if (o > 0x7FFF) o = 0x7FFF;
        o = ant + ((n & 8) ? -o : o); if (o > 0x7FFF) o = 0x7FFF; if (o < -0x8000) o = -0x8000;
        passo = (passo * esc[n & 7]) >> 8; if (passo > 0x6000) passo = 0x6000; if (passo < 0x7F) passo = 0x7F;
        ant = o; raw[2 * k] = (uint8_t)o; raw[2 * k + 1] = (uint8_t)(o >> 8);
      }
    }
    uint32_t h = 2166136261u; for (size_t k = 0; k < raw.size(); k++) h = (h ^ raw[k]) * 16777619u;
    unsigned key = sa | ((unsigned)pcms << 23) | ((unsigned)lp << 25);
    int id = -1;
    for (int k = (int)DSS.size() - 1; k >= 0; k--) if (DSS[k].key == key && DSS[k].len == len && DSS[k].hash == h && DSS[k].loopS == lsa) { id = k; break; }
    if (id < 0) {
      DSmp sm = { key, len, h, lsa }; size_t off = BLOB.size();
      BLOB.insert(BLOB.end(), raw.begin(), raw.end());
      DSS.push_back(sm); id = (int)DSS.size() - 1;
      lg(t, 42, id, (double)off); lg(t, 43, len, lsa | (pcm8 << 16) | (lp << 17));
    }
    lg(t, 41, s, id);
  }
}
extern "C" {
EMSCRIPTEN_KEEPALIVE int drip_begin() {
  if (!DCINIT) { dcsound_init(); arm_init(); yam_init(); DCINIT = true; }
  DCST.assign(dcsound_get_state_size(), 0);
  dcsound_clear_state(DCST.data());
  yam_enable_dry(dcsound_get_yam_state(DCST.data()), 1); yam_enable_dsp(dcsound_get_yam_state(DCST.data()), 1);
  return 1;
}
// uma seção (já descomprimida) do DSF: endereço de carga (32 bits little-endian) e os bytes
EMSCRIPTEN_KEEPALIVE int drip_section(const uint8_t* b, int len) {
  if (DCST.empty() || len < 5) return 0;
  unsigned at = b[0] | (b[1] << 8) | (b[2] << 16) | ((unsigned)b[3] << 24), n = len - 4;
  if (at >= 0x800000) return 0;
  if (at + n > 0x800000) n = 0x800000 - at;
  dcsound_upload_to_ram(DCST.data(), at, (void*)(b + 4), n);
  return 1;
}
EMSCRIPTEN_KEEPALIVE int drip_run(double seconds) {
  L.clear(); BLOB.clear(); DSS.clear(); memset(DCR, 0, sizeof DCR); memset(DCON, 0, sizeof DCON);
  if (DCST.empty()) return -1;
  yam_rg_log_aica = dc_log;
  static int16_t buf[2 * 4096]; long total = (long)(seconds * 44100);
  for (long done = 0; done < total; ) {
    unsigned n = 1024;
    int rc = dcsound_execute(DCST.data(), 0x7FFFFFFF, buf, &n);
    if (rc < 0) break;
    done += n ? n : 1;
  }
  yam_rg_log_aica = 0;
  return (int)(L.size() / 4);
}

EMSCRIPTEN_KEEPALIVE double* rip_log() { return L.data(); }
EMSCRIPTEN_KEEPALIVE uint8_t* rip_blob() { return BLOB.data(); }
EMSCRIPTEN_KEEPALIVE int rip_blob_size() { return (int)BLOB.size(); }
}
