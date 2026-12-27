/* Registro Gamer — rg-goat.wasm: música do GoatTracker (.sng) vira .sid
 * O trabalho é do próprio GoatTracker 2 (Lasse Öörni, GPL 2 ou posterior): o gt2reloc, que monta a música com o tocador 6502
 * dele. Aqui ficam só as funções de tela, teclado e arquivo do editor, que a conversão não usa (ou usa pelo sistema de arquivos
 * da memória). O .sid toca e é importado pelos caminhos que já existem.
 * Copyright (C) 2026 Luc Niemann — SPDX-License-Identifier: GPL-2.0-or-later */
#include <stdio.h>
#include <string.h>
static FILE *arq;
int io_openlinkeddatafile(unsigned char *p) { return 1; }
int io_open(char *nome) { char n[80]; snprintf(n, sizeof n, "/%s", nome); arq = fopen(n, "rb"); return arq ? 1 : -1; }
int io_lseek(int h, int o, int de) { fseek(arq, o, de); return (int)ftell(arq); }
unsigned io_read8(int h) { return (unsigned)fgetc(arq) & 255; }
void io_close(int h) { if (arq) fclose(arq); arq = NULL; }
unsigned fread8(FILE *f) { int c = fgetc(f); return c < 0 ? 0 : (unsigned)c; }
void fwrite8(FILE *f, unsigned d) { fputc((int)(d & 255), f); }
void fwritele16(FILE *f, unsigned d) { fputc((int)(d & 255), f); fputc((int)(d >> 8 & 255), f); }
unsigned char datafile[4], sidreg[64];
int key, rawkey, shiftpressed, shiftonlypressed;
void editstring(char *b, int n) {}
void incrementtime(void) {}
void resettime(void) {}
void sound_flush(void) {}
void sound_suspend(void) {}
void undoAreaSetCheckForChange(int a, int b, int c) {}
void undoInitAllAreas(void) {}
void updateUndoBuffer(int a) {}

/* /m.sng (já gravado na memória) → /m.sid */
#include <emscripten.h>
int gt2_main(int argc, char **argv);
EMSCRIPTEN_KEEPALIVE int gt_sid(void) { char *a[] = { "gt2reloc", "/m.sng", "/m.sid", 0 }; return gt2_main(3, a); }
