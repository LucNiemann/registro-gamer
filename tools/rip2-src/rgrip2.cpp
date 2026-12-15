// Registro Gamer — rg-rip2.js: extrator dos formatos novos para a importação do Tracker e do Chiptune Studio.
// Roda a música e grava o que vai para o chip de som, no mesmo formato do rg-rip.js (registro [t, chip, a, d] + blob):
//   QSF (Capcom QSound): o Highly Quixotic (../qsf-player) com o gancho qsound_rg_log; chip 80 = escrita no QSound
//     (a = registrador, d = valor de 16 bits); o blob é a ROM de samples inteira.
//   NCSF (Nintendo DS, Nitro Composer): o SSEQPlayer (../ncsf-player); vira o mesmo registro do 2SF (canais do SPU do DS):
//     42/43/44 escritas de 8/16/32 bits, 45 canal liga (+2 linhas: timer/parâmetros, loop/tamanho), 50 sample (+1 linha).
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

EMSCRIPTEN_KEEPALIVE double* rip_log() { return L.data(); }
EMSCRIPTEN_KEEPALIVE uint8_t* rip_blob() { return BLOB.data(); }
EMSCRIPTEN_KEEPALIVE int rip_blob_size() { return (int)BLOB.size(); }
}
