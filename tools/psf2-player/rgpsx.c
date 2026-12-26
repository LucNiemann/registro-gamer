// Chiptune Player (programa) — tocador de PSF (PlayStation) e PSF2 (PlayStation 2) sobre o Highly Experimental
// (Neill Corlett, GPLv3, he/, da versão do player Cog). Mesma ordem de carga do psflib: _lib primeiro, a faixa
// depois, _lib2... (quem chama). No PSF2 não há programa: a área reservada de cada arquivo é um sistema de arquivos
// virtual (o IOP do PS2 lê o psf2.irx e os bancos de som dali); o que vem depois cobre o que veio antes.
// Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
#include <zlib.h>
#include <stdio.h>
#include "he/emuconfig.h"
#include "he/psx.h"
#include "he/iop.h"
#include "he/r3000.h"
#include "he/bios.h"
/* PlayStation 1: OpenBIOS (livre, licença MIT, feita do zero). PlayStation 2: a do IOP, que não tem substituta livre
   (RG_SEM_BIOS, a versão da Play Store, fica sem ela e não abre PSF2). */
#include "he/openbios_z.h"
extern uint32 rg_openbios_pronto;
#ifndef RG_SEM_BIOS
#include "he/hebios_z.h"
#endif

#ifdef _MSC_VER
#define strncasecmp _strnicmp
#else
#include <strings.h>
#endif

#ifdef RG_PSF2_RIP   /* importação do Tracker e do Studio (rg-rip2.js): cada escrita no SPU do PS1 */
void (*rg_psx_spu_cb)(const unsigned char* ram, unsigned a, unsigned short d) = 0;
void rg_psx_spu(const unsigned char* ram, uint32 a, uint16 d) { if (rg_psx_spu_cb) rg_psx_spu_cb(ram, a, d); }
#else
void rg_psx_spu(const unsigned char* ram, uint32 a, uint16 d) { (void)ram; (void)a; (void)d; }   // gancho do Tracker (aqui sem uso)
#endif
double rg_spu_samples = 0;            // relógio das escritas (usado na importação do Tracker)
unsigned rg_voice_mask = 0xFFFFFF;    // vozes do SPU que podem tocar (KEY ON das caladas não passa)
static int versao;   /* (definida abaixo) */
extern float rg_spu_ganho[2][24]; extern unsigned rg_spu_ganhos[2];
// volume da voz (1 = normal): 0-23 = núcleo 0, 24-47 = núcleo 1 (PS2)
void psx_rg_ganho(int i, float g) {
  if (i < 0 || i > 47) return;
  rg_spu_ganho[i / 24][i % 24] = g;
  if (g == 1.0f) rg_spu_ganhos[i / 24] &= ~(1u << (i % 24)); else rg_spu_ganhos[i / 24] |= 1u << (i % 24);
}
void psx_rg_mute(unsigned caladas) { rg_voice_mask = ~caladas & 0xFFFFFF; }
// PS2: 24 vozes em cada núcleo do SPU2 (gancho do Tracker aqui sem uso)
#ifndef RG_PSF2_RIP   /* o rg-rip2.js (importação do Tracker) define o seu */
void rg_psx_spu2(const unsigned char* ram, uint32 core, uint32 a, uint16 d) { (void)ram; (void)core; (void)a; (void)d; }
#endif
unsigned rg_voice_mask2[2] = { 0xFFFFFF, 0xFFFFFF };
void psx_rg_mute2(unsigned c0, unsigned c1) { rg_voice_mask2[0] = ~c0 & 0xFFFFFF; rg_voice_mask2[1] = ~c1 & 0xFFFFFF; }
int psx_rg_versao(void) { return versao; }

static unsigned char* bios = 0;
static void* psx = 0;
static int ref = 0, refTag = 0, primeiro = 1, outRate = 44100, compat = 0;
static int16_t src[2 * 2048];
static uint32_t srcN = 0, srcPos = 0;
static double frac = 0;
static int16_t last[2];
static uint8_t* secoes[16]; static int secTam[16]; static int nSec = 0;
static int versao = 1;
static int erros = 0;                                   // 1 = PSF (PS1), 2 = PSF2 (PS2)
static uint8_t* fs[16]; static uint32_t fsTam[16]; static int nFs = 0;   // áreas reservadas dos PSF2 (na ordem de carga)

static uint32_t le32(const uint8_t* p) { return p[0] | (p[1] << 8) | (p[2] << 16) | ((uint32_t)p[3] << 24); }

int psx_rg_begin(void) {
  if (!bios) {
    uLongf n = OPENBIOS_RAW;
    bios = (unsigned char*)malloc(OPENBIOS_RAW);
    if (!bios || uncompress(bios, &n, openbios_z, sizeof openbios_z) != Z_OK) return -1;
    rg_openbios_pronto = OPENBIOS_PRONTO;
    bios_set_image(bios, OPENBIOS_RAW);
    if (psx_init()) return -2;
  }
  if (psx) free(psx);
  if (versao == 2) { rg_openbios_pronto = OPENBIOS_PRONTO; bios_set_image(bios, OPENBIOS_RAW); if (psx_init()) return -2; }
  versao = 1;
  psx = malloc(psx_get_state_size(1));
  psx_clear_state(psx, 1);
  ref = 0; refTag = 0; primeiro = 1; srcN = srcPos = 0; frac = 0; last[0] = last[1] = 0; compat = 0; erros = 0;
  for (int i = 0; i < nSec; i++) free(secoes[i]);
  nSec = 0;
  for (int i = 0; i < nFs; i++) free(fs[i]);
  nFs = 0;
  psx_rg_mute2(0, 0);
  return 0;
}

// ── PSF2: sistema de arquivos virtual (especificação do PSF2, Neill Corlett) ──
// diretório: n (32 bits) e n entradas de 48 bytes: nome (36), deslocamento, tamanho, tamanho do bloco.
// tamanho e bloco 0 = subdiretório. Arquivo: tabela com o tamanho comprimido de cada bloco e os blocos (zlib).
static int nomeIgual(const uint8_t* e, const char* p, int n) {
  if (n <= 0 || n > 36) return 0;
  for (int i = 0; i < n; i++) { int a = e[i], b = (unsigned char)p[i]; if (a >= 'A' && a <= 'Z') a += 32; if (b >= 'A' && b <= 'Z') b += 32; if (a != b) return 0; }
  return n == 36 || e[n] == 0;
}
// acha "a/b/c" na área r; devolve 1 e o deslocamento, tamanho e bloco do arquivo
static int achaArq(const uint8_t* r, uint32_t n, const char* path, uint32_t* O, uint32_t* U, uint32_t* B) {
  const char* c = strchr(path, ':'); if (c) path = c + 1;
  uint32_t dir = 0;
  for (;;) {
    while (*path == '/' || *path == '\\') path++;
    if (!*path) return 0;
    int k = 0; while (path[k] && path[k] != '/' && path[k] != '\\') k++;
    if (dir + 4 > n) return 0;
    uint32_t qt = le32(r + dir), achou = 0;
    if (qt > 4096 || dir + 4 + (uint64_t)qt * 48 > n) return 0;
    for (uint32_t i = 0; i < qt; i++) {
      const uint8_t* e = r + dir + 4 + i * 48;
      if (!nomeIgual(e, path, k)) continue;
      uint32_t o = le32(e + 36), u = le32(e + 40), b = le32(e + 44);
      path += k;
      while (*path == '/' || *path == '\\') path++;
      if (!*path) { if (u == 0 && b == 0) return 0; *O = o; *U = u; *B = b; return 1; }
      if (u != 0 || b != 0) return 0;
      dir = o; achou = 1; break;
    }
    if (!achou) return 0;
  }
}
static uint8_t* blocoBuf = 0; static uint32_t blocoCap = 0; static const uint8_t* blocoDe = 0; static uint32_t blocoN = 0xFFFFFFFF, blocoLen = 0;
static sint32 EMU_CALL leArquivo(void* ctx, const char* path, sint32 offset, char* buffer, sint32 length) {
  (void)ctx;
  if (getenv("RG_PSX_LOG")) fprintf(stderr, "[psf2] le '%s' ofs=%d len=%d\n", path, (int)offset, (int)length);
  // o que foi carregado por último cobre o que veio antes
  for (int f = nFs - 1; f >= 0; f--) {
    uint32_t O, U, B;
    if (!achaArq(fs[f], fsTam[f], path, &O, &U, &B)) continue;
    if (!length) return (sint32)U;
    if (offset < 0 || (uint32_t)offset >= U) return 0;
    if (!B) return -2;
    uint32_t nb = (U + B - 1) / B;
    if (O + 4ULL * nb > fsTam[f]) return -2;
    if (blocoCap < B) { free(blocoBuf); blocoBuf = (uint8_t*)malloc(B); blocoCap = blocoBuf ? B : 0; blocoDe = 0; if (!blocoBuf) return -2; }
    sint32 feito = 0;
    while (length > 0 && (uint32_t)offset < U) {
      uint32_t bi = (uint32_t)offset / B, ini = O + 4 * nb;
      for (uint32_t j = 0; j < bi; j++) ini += le32(fs[f] + O + 4 * j);
      uint32_t cz = le32(fs[f] + O + 4 * bi);
      if ((uint64_t)ini + cz > fsTam[f]) return -2;
      if (blocoDe != fs[f] + O || blocoN != bi) {
        uLongf ul = B;
        if (uncompress(blocoBuf, &ul, fs[f] + ini, cz) != Z_OK) return -2;
        blocoDe = fs[f] + O; blocoN = bi; blocoLen = (uint32_t)ul;
      }
      uint32_t dentro = (uint32_t)offset - bi * B;
      if (dentro >= blocoLen) break;
      uint32_t k = blocoLen - dentro; if (k > (uint32_t)length) k = (uint32_t)length;
      memcpy(buffer + feito, blocoBuf + dentro, k);
      feito += (sint32)k; offset += (sint32)k; length -= (sint32)k;
    }
    return feito;
  }
  return -1;
}
static void EMU_CALL consoleSai(void* ctx, char c) { (void)ctx; fputc(c, stderr); }
// passa o estado do emulador para o modo PS2 (na 1ª faixa PSF2)
static int viraPs2(void) {
#ifdef RG_SEM_BIOS
  return -7;
#else
  if (versao == 2) return 0;
  static unsigned char* bios2 = 0;
  if (!bios2) { uLongf n = HEBIOS_RAW; bios2 = (unsigned char*)malloc(HEBIOS_RAW); if (!bios2 || uncompress(bios2, &n, hebios_z, sizeof hebios_z) != Z_OK) { free(bios2); bios2 = 0; return -1; } }
  rg_openbios_pronto = 0; bios_set_image(bios2, HEBIOS_RAW); if (psx_init()) return -2;
  versao = 2;
  free(psx);
  psx = malloc(psx_get_state_size(2));
  psx_clear_state(psx, 2);
  psx_set_readfile(psx, leArquivo, 0);
  if (getenv("RG_PSX_LOG")) psx_set_console_out(psx, consoleSai, 0);
  return 0;
#endif
}

static int carrega(const uint8_t* b, int len) {
  if (len < 0x800) return -4;
  uint32_t addr = le32(b + 0x18) & 0x1FFFFF, size = len - 0x800;
  if (addr < 0x10000 || size > 0x1F0000 || addr + size > 0x200000) return -5;
  void* iop = psx_get_iop_state(psx);
  iop_upload_to_ram(iop, addr, b + 0x800, size);
  if (!ref) {
    if (!strncasecmp((const char*)b + 113, "Japan", 5)) ref = 60;
    else if (!strncasecmp((const char*)b + 113, "Europe", 6)) ref = 50;
    else if (!strncasecmp((const char*)b + 113, "North America", 13)) ref = 60;
  }
  if (primeiro) {
    void* cpu = iop_get_r3000_state(iop);
    r3000_setreg(cpu, R3000_REG_PC, le32(b + 0x10));
    r3000_setreg(cpu, R3000_REG_GEN + 29, le32(b + 0x30));
    primeiro = 0;
  }
  return 0;
}

// um arquivo .psf/.minipsf/.psflib inteiro (cabeçalho PSF versão 1); devolve 0 se deu certo
int psx_rg_add_psf(const uint8_t* f, int len) {
  if (!psx || len < 16 || memcmp(f, "PSF", 3) != 0 || (f[3] != 0x01 && f[3] != 0x02)) return -1;
  uint32_t rsv = le32(f + 4), prg = le32(f + 8);
  if (16ULL + rsv + prg > (unsigned)len) return -2;
  if (f[3] == 0x02) {
    // PSF2: guarda a área reservada (o sistema de arquivos); não há programa
    if (nSec) return -6;
    { int e = viraPs2(); if (e) return e; }
    if (nFs < 16 && rsv) { fs[nFs] = (uint8_t*)malloc(rsv); if (!fs[nFs]) return -3; memcpy(fs[nFs], f + 16, rsv); fsTam[nFs] = rsv; nFs++; }
  } else if (versao == 2) return -6;
  // etiqueta _refresh (50/60 Hz) manda mais que a região do executável: Crash Team Racing usa a lib europeia com
  // _refresh=60 e, sem respeitar a etiqueta, o driver do jogo roda a 50 Hz (como o player do site e o foo_psf fazem)
  {
    size_t fim = 16 + (size_t)rsv + prg;
    if (fim + 5 <= (size_t)len && !memcmp(f + fim, "[TAG]", 5)) {
      const char* t = (const char*)f + fim + 5; size_t n = len - fim - 5;
      for (size_t i = 0; i + 9 <= n; i++) {
        if ((i == 0 || t[i - 1] == '\n') && !strncasecmp(t + i, "_refresh=", 9)) {
          int v = 0; size_t k = i + 9;
          while (k < n && t[k] == ' ') k++;
          while (k < n && t[k] >= '0' && t[k] <= '9') v = v * 10 + (t[k++] - '0');
          if (v == 50 || v == 60) refTag = v;
        }
      }
    }
  }
  if (!prg || versao == 2) return 0;
  uLongf cap = 0x200800;
  uint8_t* exe = (uint8_t*)malloc(cap);
  if (uncompress(exe, &cap, f + 16 + rsv, prg) != Z_OK) { free(exe); return -3; }
  int r = carrega(exe, (int)cap);
  if (nSec < 16) { secoes[nSec] = exe; secTam[nSec] = (int)cap; nSec++; } else free(exe);
  return r;
}

// uma seção já aberta (o executável de PlayStation inteiro), para quem abre o PSF por conta própria (rg-rip2.js)
int psx_rg_secao(const uint8_t* b, int len) {
  if (!psx || versao != 1 || nSec >= 16 || len < 0x800) return -1;
  uint8_t* exe = (uint8_t*)malloc(len); if (!exe) return -3;
  memcpy(exe, b, len); secoes[nSec] = exe; secTam[nSec++] = len;
  return carrega(exe, len);
}
int psx_rg_recomecos(void) { return erros; }   // quantas vezes o emulador parou e recomeçou do zero

int psx_rg_start(int rate) {
  if (!psx) return -1;
  outRate = rate > 0 ? rate : 44100;
  if (refTag) psx_set_refresh(psx, refTag); else if (ref) psx_set_refresh(psx, ref);
  if (versao == 1) iop_set_compat(psx_get_iop_state(psx), compat);
  srcN = srcPos = 0; frac = 0;
  return 0;
}

static int enche(void) {
  unsigned n = 1024;
  int rc = psx_execute(psx, 0x7FFFFFFF, src, &n, 0);
  if (rc < 0) {
    // o emulador parou: recomeça no modo amigável (como o player do site e o Cog fazem)
    if (versao == 1 && compat != 2 && erros++ < 2) {
      compat = 2; psx_clear_state(psx, 1); primeiro = 1;
      for (int i = 0; i < nSec; i++) carrega(secoes[i], secTam[i]);
      psx_rg_start(outRate);
      return 0;
    }
    return -1;
  }
  srcN = n; srcPos = 0;
  return (int)n;
}

// quadros estéreo 16 bits na taxa de psx_rg_start (o SPU do PlayStation sai a 44100 Hz; o SPU2 do PS2, a 48000 Hz)
int psx_rg_render(int16_t* buf, int frames) {
  if (!psx) return 0;
  double step = (versao == 2 ? 48000.0 : 44100.0) / outRate;
  for (int i = 0; i < frames; i++) {
    while (frac >= 1.0) {
      int k = 0;
      while (srcPos >= srcN && k++ < 8) if (enche() < 0) { memset(buf + i * 2, 0, (frames - i) * 4); return i; }
      if (srcPos >= srcN) { memset(buf + i * 2, 0, (frames - i) * 4); return i; }
      last[0] = src[srcPos * 2]; last[1] = src[srcPos * 2 + 1]; srcPos++; frac -= 1.0;
    }
    { int k = 0; while (srcPos >= srcN && k++ < 8) if (enche() < 0) break; }
    int16_t nl = srcPos < srcN ? src[srcPos * 2] : last[0], nr = srcPos < srcN ? src[srcPos * 2 + 1] : last[1];
    buf[i * 2] = (int16_t)(last[0] + (nl - last[0]) * frac);
    buf[i * 2 + 1] = (int16_t)(last[1] + (nr - last[1]) * frac);
    frac += step;
  }
  return frames;
}
