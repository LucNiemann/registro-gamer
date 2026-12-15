/* Registro Gamer — leitor de módulos para a importação do Tracker/Studio (só na versão do site, rg-extra.wasm).
 * O libxmp abre o módulo (MED, MTM, 669, OKT, STM, ULT, FAR, DBM, PSM, UMX...) e aqui ele vira JSON (padrões, notas,
 * efeitos, instrumentos) + as amostras, que o fmt-import.js passa pelo mesmo motor de tracker do MOD/XM/IT.
 * Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <emscripten.h>
#include "xmp.h"
#include "common.h"

static xmp_context X = NULL;
static char* J = NULL; static size_t JN = 0, JC = 0;
static void put(const char* s) { size_t n = strlen(s); if (JN + n + 1 > JC) { JC = (JN + n + 1) * 2; J = (char*)realloc(J, JC); } memcpy(J + JN, s, n + 1); JN += n; }
static void puts_json(const char* s) { char t[8]; put("\""); for (; *s; s++) { unsigned char c = (unsigned char)*s; if (c == '"' || c == '\\') { t[0] = '\\'; t[1] = c; t[2] = 0; put(t); } else if (c >= 0x20 && c < 0x80) { t[0] = c; t[1] = 0; put(t); } } put("\""); }

EMSCRIPTEN_KEEPALIVE int rgx_xmp_load(const unsigned char* d, int n) {
  if (X) { xmp_release_module(X); xmp_free_context(X); }
  X = xmp_create_context();
  if (xmp_load_module_from_memory(X, (void*)d, n) != 0) { xmp_free_context(X); X = NULL; return -1; }
  return 0;
}
EMSCRIPTEN_KEEPALIVE const char* rgx_xmp_json(void) {
  struct xmp_module_info mi; char t[160]; int i, j, k;
  if (!X) return "";
  xmp_get_module_info(X, &mi);
  struct xmp_module* m = mi.mod; struct context_data* ctx = (struct context_data*)X;
  JN = 0; put("{\"title\":"); puts_json(m->name); put(",\"type\":"); puts_json(m->type);
  snprintf(t, sizeof t, ",\"chn\":%d,\"spd\":%d,\"bpm\":%d,\"len\":%d,\"rst\":%d,\"linear\":%d,\"ord\":[", m->chn, m->spd, m->bpm, m->len, m->rst,
    ctx->m.period_type == PERIOD_LINEAR ? 1 : 0); put(t);
  for (i = 0; i < m->len; i++) { snprintf(t, sizeof t, "%s%d", i ? "," : "", m->xxo[i]); put(t); }
  put("],\"pan\":[");
  for (i = 0; i < m->chn; i++) { snprintf(t, sizeof t, "%s%d", i ? "," : "", m->xxc[i].pan); put(t); }
  put("],\"pats\":[");
  for (i = 0; i < m->pat; i++) {
    struct xmp_pattern* p = m->xxp[i];
    snprintf(t, sizeof t, "%s[%d", i ? "," : "", p ? p->rows : 0); put(t);
    for (j = 0; p && j < m->chn; j++) { snprintf(t, sizeof t, ",%d", p->index[j]); put(t); }
    put("]");
  }
  put("],\"trks\":[");
  for (i = 0; i < m->trk; i++) {
    struct xmp_track* tr = m->xxt[i]; put(i ? ",[" : "[");
    for (j = 0; tr && j < tr->rows; j++) {
      struct xmp_event* e = &tr->event[j];
      snprintf(t, sizeof t, "%s%d,%d,%d,%d,%d,%d,%d", j ? "," : "", e->note, e->ins, e->vol, e->fxt, e->fxp, e->f2t, e->f2p); put(t);
    }
    put("]");
  }
  put("],\"ins\":[");
  for (i = 0; i < m->ins; i++) {
    struct xmp_instrument* in = &m->xxi[i];
    put(i ? ",{\"name\":" : "{\"name\":"); puts_json(in->name);
    snprintf(t, sizeof t, ",\"vol\":%d,\"map\":[", in->vol); put(t);
    for (k = 0; k < XMP_MAX_KEYS; k++) { snprintf(t, sizeof t, "%s%d,%d", k ? "," : "", in->map[k].ins, in->map[k].xpo); put(t); }
    put("],\"sub\":[");
    for (k = 0; k < in->nsm; k++) {
      struct xmp_subinstrument* s = &in->sub[k];
      snprintf(t, sizeof t, "%s[%d,%d,%d,%d,%d]", k ? "," : "", s->vol, s->pan, s->xpo, s->fin, s->sid); put(t);
    }
    put("]}");
  }
  put("],\"smp\":[");
  for (i = 0; i < m->smp; i++) {
    struct xmp_sample* s = &m->xxs[i];
    put(i ? ",{\"name\":" : "{\"name\":"); puts_json(s->name);
    snprintf(t, sizeof t, ",\"len\":%d,\"lps\":%d,\"lpe\":%d,\"flg\":%d}", s->len, s->lps, s->lpe, s->flg); put(t);
  }
  put("]}");
  return J;
}
/* amostra i: ponteiro para os dados (8 ou 16 bits com sinal, conforme flg) */
EMSCRIPTEN_KEEPALIVE const unsigned char* rgx_xmp_sample(int i) {
  struct xmp_module_info mi; if (!X) return NULL; xmp_get_module_info(X, &mi);
  return i >= 0 && i < mi.mod->smp ? mi.mod->xxs[i].data : NULL;
}
