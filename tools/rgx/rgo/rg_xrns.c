/* Registro Gamer — Renoise (.xrns): o xrns-player de Christopher Hines (domínio público), com as funções que o rgo.cpp usa
   Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-3.0-or-later */
#include <stdio.h>
#include <stdlib.h>
#undef printf
#define printf(...) ((void)0)
float rg_xrns_ganho[64];
#include "xrns/xrns_player.c"
struct rg_xrns_info { double dur; int faixas; const char *titulo, *autor; };
void rg_xrns_dados(XRNSPlaybackState *x, struct rg_xrns_info *i) {
  xrns_document *d = x->xdoc; double l = 0; for (unsigned p = 0; p < d->PatternSequenceLength; p++) l += d->PatternPool[d->PatternSequence[p].PatternIdx].NumberOfLines;
  i->dur = d->BeatsPerMin > 0 && d->LinesPerBeat > 0 ? l * 60.0 / d->BeatsPerMin / d->LinesPerBeat : 0; i->titulo = d->SongName; i->autor = d->Artist;
  int n = 0; for (unsigned t = 0; t < d->NumTracks && t < 64; t++) if (!d->Tracks[t].bIsGroup) n = (int)t + 1; i->faixas = n;
}
const char *rg_xrns_faixa(XRNSPlaybackState *x, int t) { return t >= 0 && t < (int)x->xdoc->NumTracks ? x->xdoc->Tracks[t].Name : 0; }
int rg_xrns_grupo(XRNSPlaybackState *x, int t) { return t >= 0 && t < (int)x->xdoc->NumTracks ? x->xdoc->Tracks[t].bIsGroup : 1; }
int rg_xrns_parou(XRNSPlaybackState *x) { return x->bSongStopped; }
int rg_xrns_som(XRNSPlaybackState *x, float *o, int n) {
  int q = xrns_query_available_samples(x); if (q < n) xrns_do_n_samples(x, n - q, 0);
  q = xrns_query_available_samples(x); if (q > n) q = n; if (q > 0) { xrns_produce_samples(x, (unsigned)q, o); xrns_done_producing_samples(x, (unsigned)q); } return q;
}
/* as notas que tocam agora: [faixa, coluna, nota, instrumento, há quantos segundos] */
int rg_xrns_notas(XRNSPlaybackState *x, double *o, int max) {
  int n = xrns_prepare_active_notes(x); if (n > max) n = max;
  for (int i = 0; i < n; i++) { xrns_sampler_info *s = &x->ActiveSamplers[i]; o[i * 5] = s->Track; o[i * 5 + 1] = s->Col; o[i * 5 + 2] = s->NoteID; o[i * 5 + 3] = s->InstrumentID; o[i * 5 + 4] = s->SecondsPlayingFor; }
  return n;
}
