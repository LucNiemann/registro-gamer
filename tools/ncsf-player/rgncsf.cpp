// Chiptune Player (programa) — tocador de NCSF (Nintendo DS, Nitro Composer: SDAT + SSEQ) sobre o SSEQPlayer
// do in_xsf (Naram Qashat / CyberBotX, a partir do FeOS Sound System de fincs; fontes/ncsf).
// Ordem de carga do psflib (quem chama): _lib primeiro, a faixa depois.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include <cstdint>
#include <cstring>
#include <memory>
#include <vector>
#include <zlib.h>
#include "ncsf/common.h"
#include "ncsf/consts.h"
#include "ncsf/Player.h"
#include "ncsf/SDAT.h"

static std::vector<uint8_t> sdatDados;
static uint32_t sseqNum = 0;
static std::unique_ptr<SDAT> sdat;
static std::unique_ptr<Player> player;
static double segPorAmostra = 0, segTocados = 0, proxRelogio = 0;
static uint32_t mudos = 0;

static uint32_t le32(const uint8_t* p) { return p[0] | (p[1] << 8) | (p[2] << 16) | ((uint32_t)p[3] << 24); }

extern "C" {

int ncsf_add_exe(const uint8_t* d, int cap);
static float ganho[16]; static uint32_t ganhos = 0;
void ncsf_begin(void) { player.reset(); sdat.reset(); sdatDados.clear(); sseqNum = 0; }

// um arquivo .ncsf/.minincsf/.ncsflib inteiro (PSF versão 0x25); devolve 0 se deu certo
int ncsf_add_psf(const uint8_t* f, int len) {
  if (len < 16 || memcmp(f, "PSF", 3) != 0 || f[3] != 0x25) return -1;
  uint32_t rsv = le32(f + 4), prg = le32(f + 8);
  if (16ULL + rsv + prg > (unsigned)len) return -2;
  if (rsv >= 4) sseqNum = le32(f + 16);
  if (!prg) return 0;
  std::vector<uint8_t> d(1 << 20);
  uLongf cap;
  for (;;) { cap = d.size(); int r = uncompress(d.data(), &cap, f + 16 + rsv, prg); if (r == Z_OK) break; if (r != Z_BUF_ERROR || d.size() > 0x10000000) return -3; d.resize(d.size() * 4); }
  return ncsf_add_exe(d.data(), (int)cap);
}

// o SDAT já descomprimido e o número da sequência (a importação do Tracker chama direto)
int ncsf_add_exe(const uint8_t* d, int cap) {
  if (cap < 12) return -4;
  uint32_t tam = le32(&d[8]); // o tamanho do SDAT está no cabeçalho dele
  if (tam > (uint32_t)cap) tam = (uint32_t)cap;
  if (sdatDados.size() < tam) sdatDados.resize(tam, 0);
  memcpy(&sdatDados[0], &d[0], tam);
  return 0;
}
void ncsf_set_sseq(uint32_t n) { sseqNum = n; }

int ncsf_start(int rate) {
  if (sdatDados.empty()) return -1;
  try {
    PseudoFile file; file.data = &sdatDados;
    sdat.reset(new SDAT(file, sseqNum));
    auto* s = sdat->sseq.get();
    if (!s) return -2;
    player.reset(new Player());
    player->allowedChannels = std::bitset<16>(sdat->player.channelMask);
    player->sseqVol = Cnv_Scale(s->info.vol);
    player->sampleRate = rate > 0 ? rate : 44100;
    player->interpolation = Interpolation::Sinc;
    player->Setup(s);
    player->Timer();
  } catch (...) { player.reset(); sdat.reset(); return -3; }
  segPorAmostra = 1.0 / (rate > 0 ? rate : 44100); segTocados = 0; proxRelogio = SecondsPerClockCycle;
  return 0;
}

static inline int16_t corta(int32_t v) { return (int16_t)(v > 32767 ? 32767 : v < -32768 ? -32768 : v); }

// quadros estéreo 16 bits (a mesma mistura do in_ncsf)
int ncsf_render(int16_t* buf, int frames) {
  if (!player) return 0;
  for (int s = 0; s < frames; ++s) {
    segTocados += segPorAmostra;
    int32_t l = 0, r = 0;
    for (int i = 0; i < 16; ++i) {
      Channel& c = player->channels[i];
      if (c.state > ChannelState::None) {
        int32_t a = c.GenerateSample();
        c.IncrementSample();
        if (mudos & (1u << i)) continue;
        uint8_t sh = c.reg.volumeDiv; if (sh == 3) sh = 4;
        if (ganhos & (1u << i)) a = (int32_t)(a * ganho[i]);
        a = muldiv7(a, c.reg.volumeMul) >> sh;
        l += muldiv7(a, 127 - c.reg.panning);
        r += muldiv7(a, c.reg.panning);
      }
    }
    buf[2 * s] = corta(l); buf[2 * s + 1] = corta(r);
    if (segTocados > proxRelogio) { player->Timer(); proxRelogio += SecondsPerClockCycle; }
  }
  return frames;
}

// canais calados (16 canais do SPU do DS)
void ncsf_mute(uint32_t m) { mudos = m; }
// volume do canal (1 = normal)
void ncsf_ganho(int i, float g) { if (i < 0 || i > 15) return; ganho[i] = g; if (g == 1.0f) ganhos &= ~(1u << i); else ganhos |= 1u << i; }

}
