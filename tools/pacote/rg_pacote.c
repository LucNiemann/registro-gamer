// Chiptune Player — abre pacotes 7z e lha no navegador (Online Archive). O zip é aberto em JavaScript (rg-online.js).
// Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
// SPDX-License-Identifier: GPL-3.0-or-later
// 7z: LZMA SDK, de Igor Pavlov (domínio público). lha: lhasa, de Simon Howard (ISC).
#include <stdlib.h>
#include <string.h>
#include "7z.h"
#include "7zAlloc.h"
#include "7zCrc.h"
#include "LzmaDec.h"
#include "Lzma2Dec.h"
#include "public/lhasa.h"

static const unsigned char *D; static size_t N; static int tipo, total;
static const ISzAlloc A = { SzAlloc, SzFree };
// ── entrada: o arquivo inteiro na memória (D) ou só alguns trechos dele (o pacote continua no site) ──
typedef struct { ILookInStream v; UInt64 p; } Mem;
static Mem mem;
#define SMAX 64
static struct { UInt64 o; size_t n; unsigned char *d; } S[SMAX]; static int nseg; static double Nr, falta_o, falta_n;   // Nr: tamanho do arquivo no site
static const unsigned char *trecho(size_t *n) {   // o que tem na posição atual (até *n bytes); 0 = falta baixar
    UInt64 t = D ? (UInt64)N : (UInt64)Nr; if (mem.p >= t) { *n = 0; return (const unsigned char *)""; } if (*n > t - mem.p) *n = (size_t)(t - mem.p);
    if (D) return D + mem.p;
    for (int i = nseg - 1; i >= 0; i--) if (mem.p >= S[i].o && mem.p < S[i].o + S[i].n) { size_t r = (size_t)(S[i].o + S[i].n - mem.p); if (*n > r) *n = r; return S[i].d + (mem.p - S[i].o); }
    falta_o = (double)mem.p; falta_n = (double)*n; return NULL;
}
static SRes m_look(ILookInStreamPtr s, const void **b, size_t *n) { (void)s; *b = trecho(n); return *b ? SZ_OK : SZ_ERROR_READ; }
static SRes m_skip(ILookInStreamPtr s, size_t n) { (void)s; mem.p += n; return SZ_OK; }
static SRes m_read(ILookInStreamPtr s, void *b, size_t *n) { (void)s; const unsigned char *q = trecho(n); if (!q) return SZ_ERROR_READ; memcpy(b, q, *n); mem.p += *n; return SZ_OK; }
static SRes m_seek(ILookInStreamPtr s, Int64 *p, ESzSeek o) { (void)s; Int64 t = D ? (Int64)N : (Int64)Nr, q = *p + (o == SZ_SEEK_CUR ? (Int64)mem.p : o == SZ_SEEK_END ? t : 0); if (q < 0 || q > t) return SZ_ERROR_READ; mem.p = (UInt64)q; *p = q; return SZ_OK; }
static CSzArEx db; static UInt32 bloco; static Byte *saida; static size_t saida_n;
// ── lha: tudo aberto de uma vez (são pequenos) ──
#define LMAX 4096
static struct { char *nome; unsigned char *d; size_t n; } L[LMAX];
static char nome[4096];
static int l_read(void *h, void *b, size_t n) { (void)h; size_t r = N - (size_t)mem.p; if (n > r) n = r; memcpy(b, D + mem.p, n); mem.p += n; return (int)n; }
static int l_skip(void *h, size_t n) { (void)h; if (n > N - mem.p) return 0; mem.p += n; return 1; }
static const LHAInputStreamType LT = { l_read, l_skip, NULL };

// ── um bloco do 7z aberto aos poucos, conforme chega (LZMA, LZMA2 ou sem compressão) ──
static struct { int bloco, met; CLzma2Dec z; Byte *o; size_t cap, pos; UInt64 entra, total; } B = { -1 };
static void b_fecha(void) { if (B.bloco >= 0) { if (B.met == 2) Lzma2Dec_FreeProbs(&B.z, &A); if (B.met == 1) LzmaDec_FreeProbs(&B.z.decoder, &A); free(B.o); } memset(&B, 0, sizeof B); B.bloco = -1; }
void pac_fecha(void) {
    b_fecha(); for (int i = 0; i < nseg; i++) free(S[i].d); nseg = 0;
    if (tipo == 1) { SzArEx_Free(&db, &A); if (saida) ISzAlloc_Free(&A, saida); saida = NULL; }
    if (tipo == 2) for (int i = 0; i < total; i++) { free(L[i].nome); free(L[i].d); }
    free((void *)D); D = NULL; Nr = 0; tipo = total = 0;
}
// lê a lista do 7z. -2 = falta um trecho (pac_falta_o / pac_falta_n), -1 = não deu
int pac_lista(void) {
    CrcGenerateTable(); mem.v.Look = m_look; mem.v.Skip = m_skip; mem.v.Read = m_read; mem.v.Seek = m_seek; mem.p = 0; falta_n = 0;
    SzArEx_Init(&db); bloco = 0xFFFFFFFF; saida = NULL; saida_n = 0;
    if (SzArEx_Open(&db, &mem.v, &A, &A) != SZ_OK) { SzArEx_Free(&db, &A); return falta_n ? -2 : -1; }
    tipo = 1; return total = (int)db.NumFiles;
}
// pacote que continua no site: só o tamanho dele; os trechos chegam por pac_trecho (d fica com a gente)
void pac_remoto(double n) { pac_fecha(); Nr = n; }
int pac_trecho(double o, unsigned char *d, int n) { if (nseg == SMAX) { free(S[0].d); memmove(S, S + 1, sizeof S[0] * (SMAX - 1)); nseg--; } S[nseg].o = (UInt64)o; S[nseg].d = d; S[nseg++].n = (size_t)n; return nseg; }
double pac_falta_o(void) { return falta_o; }
double pac_falta_n(void) { return falta_n; }
static UInt64 b_de, b_ate;   // onde o arquivo pedido está dentro do bloco aberto
// prepara o arquivo i: 1 = dá para abrir aos poucos (pac_pede / pac_alimenta), 0 = precisa do bloco inteiro (b_entra..b_entra+b_total), 2 = vazio, -1 = erro
static double bi_o, bi_n;
double pac_bloco_o(void) { return bi_o; }
double pac_bloco_n(void) { return bi_n; }
int pac_prepara(int i) {
    if (tipo != 1 || i < 0 || i >= total) return -1;
    UInt32 f = db.FileToFolder[i]; if (f == (UInt32)-1) return 2;
    UInt64 un = SzAr_GetFolderUnpackSize(&db.db, f), ini = db.UnpackPositions[db.FolderToFile[f]];
    UInt32 ps = db.db.FoStartPackStreamIndex[f], pe = db.db.FoStartPackStreamIndex[f + 1];
    b_de = db.UnpackPositions[i] - ini; b_ate = db.UnpackPositions[i + 1] - ini;
    bi_o = (double)(db.dataPos + db.db.PackPositions[ps]); bi_n = (double)(db.db.PackPositions[pe] - db.db.PackPositions[ps]);
    if (B.bloco == (int)f) return 1;
    CSzFolder fo; CSzData sd; sd.Data = db.db.CodersData + db.db.FoCodersOffsets[f]; sd.Size = db.db.FoCodersOffsets[f + 1] - db.db.FoCodersOffsets[f]; const Byte *base = sd.Data;
    if (SzGetNextFolderItem(&fo, &sd) != SZ_OK) return -1;
    if (fo.NumCoders != 1 || fo.NumPackStreams != 1) return 0;
    const CSzCoderInfo *c = &fo.Coders[0]; int m = c->MethodID == 0x30101 ? 1 : c->MethodID == 0x21 ? 2 : c->MethodID == 0 ? 3 : 0; if (!m) return 0;
    b_fecha();
    if (m == 1) { LzmaDec_CONSTRUCT(&B.z.decoder); if (LzmaDec_AllocateProbs(&B.z.decoder, base + c->PropsOffset, c->PropsSize, &A) != SZ_OK) return -1; LzmaDec_Init(&B.z.decoder); }
    if (m == 2) { Lzma2Dec_CONSTRUCT(&B.z); if (c->PropsSize != 1 || Lzma2Dec_AllocateProbs(&B.z, base[c->PropsOffset], &A) != SZ_OK) return -1; Lzma2Dec_Init(&B.z); }
    B.bloco = (int)f; B.met = m; B.total = un; return 1;
}
// quanto do pacote já entrou neste bloco (o próximo trecho começa em pac_bloco_o + isto); < 0 = o arquivo pedido já saiu
double pac_pede(void) { return B.pos >= b_ate ? -1 : (double)B.entra; }
double pac_andou(void) { return b_ate ? (double)B.pos / (double)b_ate : 1; }
// mais um trecho do bloco (na ordem). 0 = ok
int pac_alimenta(const unsigned char *d, int n) {
    size_t quer = (size_t)b_ate; if (b_ate > 600u << 20) return -2;
    if (B.cap < quer) { Byte *o = realloc(B.o, quer); if (!o) return -2; B.o = o; B.cap = quer; }
    CLzmaDec *l = &B.z.decoder; l->dic = B.o; l->dicBufSize = B.cap; size_t k = 0;
    while (k < (size_t)n && B.pos < B.cap) {
        SizeT m = (size_t)n - k; ELzmaStatus st; SRes r = SZ_OK; size_t antes = B.pos;
        if (B.met == 3) { if (m > B.cap - B.pos) m = B.cap - B.pos; memcpy(B.o + B.pos, d + k, m); B.pos += m; }
        else { r = B.met == 1 ? LzmaDec_DecodeToDic(l, B.cap, d + k, &m, LZMA_FINISH_ANY, &st) : Lzma2Dec_DecodeToDic(&B.z, B.cap, d + k, &m, LZMA_FINISH_ANY, &st); B.pos = l->dicPos; }
        if (r != SZ_OK) return -1;
        k += m; if (!m && B.pos == antes) break;
    }
    B.entra += k; return 0;   // (o que sobrou do trecho volta no próximo: pac_pede diz de onde)
}
const unsigned char *pac_saiu(int i) { if (B.pos < b_ate) return NULL; if (SzBitWithVals_Check(&db.CRCs, i) && CrcCalc(B.o + b_de, (size_t)(b_ate - b_de)) != db.CRCs.Vals[i]) return NULL; return B.o + b_de; }
// d fica com a gente (vem de malloc). Devolve quantos arquivos, ou -1
int pac_abre(unsigned char *d, int n) {
    pac_fecha(); D = d; N = (size_t)n; mem.p = 0;
    if (n > 32 && !memcmp(d, "7z\xBC\xAF\x27\x1C", 6)) { int k = pac_lista(); if (k < 0) pac_fecha(); return k; }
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
