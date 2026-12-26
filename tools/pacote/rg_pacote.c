// Chiptune Player — abre pacotes 7z e lha no navegador (Online Archive). O zip é aberto em JavaScript (rg-online.js).
// Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
// SPDX-License-Identifier: GPL-3.0-or-later
// 7z: LZMA SDK, de Igor Pavlov (domínio público). lha: lhasa, de Simon Howard (ISC).
#include <stdlib.h>
#include <string.h>
#include "7z.h"
#include "7zAlloc.h"
#include "7zCrc.h"
#include "public/lhasa.h"

static const unsigned char *D; static size_t N; static int tipo, total;
static const ISzAlloc A = { SzAlloc, SzFree };
// ── entrada na memória ──
typedef struct { ILookInStream v; size_t p; } Mem;
static Mem mem;
static SRes m_look(ILookInStreamPtr s, const void **b, size_t *n) { (void)s; size_t r = N - mem.p; if (*n > r) *n = r; *b = D + mem.p; return SZ_OK; }
static SRes m_skip(ILookInStreamPtr s, size_t n) { (void)s; mem.p += n; return SZ_OK; }
static SRes m_read(ILookInStreamPtr s, void *b, size_t *n) { (void)s; size_t r = N - mem.p; if (*n > r) *n = r; memcpy(b, D + mem.p, *n); mem.p += *n; return SZ_OK; }
static SRes m_seek(ILookInStreamPtr s, Int64 *p, ESzSeek o) { (void)s; Int64 q = *p + (o == SZ_SEEK_CUR ? (Int64)mem.p : o == SZ_SEEK_END ? (Int64)N : 0); if (q < 0 || (UInt64)q > N) return SZ_ERROR_READ; mem.p = (size_t)q; *p = q; return SZ_OK; }
static CSzArEx db; static UInt32 bloco; static Byte *saida; static size_t saida_n;
// ── lha: tudo aberto de uma vez (são pequenos) ──
#define LMAX 4096
static struct { char *nome; unsigned char *d; size_t n; } L[LMAX];
static char nome[4096];
static int l_read(void *h, void *b, size_t n) { (void)h; size_t r = N - mem.p; if (n > r) n = r; memcpy(b, D + mem.p, n); mem.p += n; return (int)n; }
static int l_skip(void *h, size_t n) { (void)h; if (n > N - mem.p) return 0; mem.p += n; return 1; }
static const LHAInputStreamType LT = { l_read, l_skip, NULL };

void pac_fecha(void) {
    if (tipo == 1) { SzArEx_Free(&db, &A); if (saida) ISzAlloc_Free(&A, saida); saida = NULL; }
    if (tipo == 2) for (int i = 0; i < total; i++) { free(L[i].nome); free(L[i].d); }
    free((void *)D); D = NULL; tipo = total = 0;
}
// d fica com a gente (vem de malloc). Devolve quantos arquivos, ou -1
int pac_abre(unsigned char *d, int n) {
    pac_fecha(); D = d; N = (size_t)n; mem.p = 0;
    if (n > 32 && !memcmp(d, "7z\xBC\xAF\x27\x1C", 6)) {
        CrcGenerateTable(); mem.v.Look = m_look; mem.v.Skip = m_skip; mem.v.Read = m_read; mem.v.Seek = m_seek;
        SzArEx_Init(&db); bloco = 0xFFFFFFFF; saida = NULL; saida_n = 0; tipo = 1;
        if (SzArEx_Open(&db, &mem.v, &A, &A) != SZ_OK) { pac_fecha(); return -1; }
        return total = (int)db.NumFiles;
    }
    if (n > 21 && d[2] == '-' && d[3] == 'l' && d[6] == '-') {
        LHAInputStream *s = lha_input_stream_new(&LT, NULL); LHAReader *r = lha_reader_new(s); LHAFileHeader *h; size_t soma = 0; tipo = 2;
        while (total < LMAX && (h = lha_reader_next_file(r))) {
            if (!strcmp(h->compress_method, LHA_COMPRESS_TYPE_DIR) || !h->filename || h->length > (128u << 20) || (soma += h->length) > (256u << 20)) continue;
            size_t a = h->path ? strlen(h->path) : 0, f = 0, k; L[total].d = malloc(h->length + 1); L[total].nome = malloc(a + strlen(h->filename) + 1);
            if (!L[total].d) { free(L[total].nome); break; }
            if (a) memcpy(L[total].nome, h->path, a);
            strcpy(L[total].nome + a, h->filename);
            while (f < h->length && (k = lha_reader_read(r, L[total].d + f, h->length - f)) > 0) f += k;
            L[total++].n = f;
        }
        lha_reader_free(r); lha_input_stream_free(s); return total;
    }
    pac_fecha(); return -1;
}
int pac_pasta(int i) { return tipo == 1 ? SzArEx_IsDir(&db, i) : 0; }
double pac_tam(int i) { return tipo == 1 ? (double)SzArEx_GetFileSize(&db, i) : (double)L[i].n; }
static int utf8(char *o, unsigned c) { if (c < 0x80) { o[0] = c; return 1; } if (c < 0x800) { o[0] = 0xC0 | c >> 6; o[1] = 0x80 | (c & 63); return 2; } if (c < 0x10000) { o[0] = 0xE0 | c >> 12; o[1] = 0x80 | (c >> 6 & 63); o[2] = 0x80 | (c & 63); return 3; } o[0] = 0xF0 | c >> 18; o[1] = 0x80 | (c >> 12 & 63); o[2] = 0x80 | (c >> 6 & 63); o[3] = 0x80 | (c & 63); return 4; }
const char *pac_nome(int i) {
    int k = 0;
    if (tipo == 1) {
        static UInt16 t[1024]; size_t n = SzArEx_GetFileNameUtf16(&db, i, NULL); if (n > 1024) return ""; SzArEx_GetFileNameUtf16(&db, i, t);
        for (size_t j = 0; j + 1 < n; j++) { unsigned c = t[j]; if (c >= 0xD800 && c < 0xDC00 && j + 2 < n) c = 0x10000 + ((c - 0xD800) << 10) + (t[++j] - 0xDC00); k += utf8(nome + k, c); }
    } else for (const unsigned char *p = (const unsigned char *)L[i].nome; *p && k < 4000; p++) k += utf8(nome + k, *p);
    nome[k] = 0; return nome;
}
// os bytes de um arquivo (valem até a próxima chamada), ou 0
const unsigned char *pac_le(int i) {
    if (i < 0 || i >= total) return NULL;
    if (tipo == 2) return L[i].d;
    size_t o = 0, n = 0; mem.p = 0;
    return SzArEx_Extract(&db, &mem.v, i, &bloco, &saida, &saida_n, &o, &n, &A, &A) == SZ_OK ? saida + o : NULL;
}
