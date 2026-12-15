/* Registro Gamer: interface simples do tocador do HivelyTracker para o rgx.cpp (os tipos do replay.h ficam só aqui) */
#include <stdint.h>
#include "types.h"
#include "replay.h"
void hvl_play_irq( struct hvl_tune *ht );
static int iniciado = 0;
void* rghvl_open(const uint8_t* d, uint32_t n, int rate) { if (!iniciado) { hvl_InitReplayer(); iniciado = 1; } return hvl_reset((uint8*)d, n, 2, (uint32)rate, 0); }
void rghvl_free(void* t) { if (t) hvl_FreeTune((struct hvl_tune*)t); }
int rghvl_subsongs(void* t) { return ((struct hvl_tune*)t)->ht_SubsongNr + 1; }
int rghvl_init(void* t, int s) { return hvl_InitSubsong((struct hvl_tune*)t, (uint32)s) ? 1 : 0; }
int rghvl_frame_len(void* t, int rate) { int m = ((struct hvl_tune*)t)->ht_SpeedMultiplier; if (m < 1) m = 1; return rate / 50 / m * m; }	/* o quadro inteiro (m tiques) */
void rghvl_frame(void* t, int16_t* st) { hvl_DecodeFrame((struct hvl_tune*)t, (int8*)st, (int8*)(st + 1), 4); }
void rghvl_tick(void* t) { hvl_play_irq((struct hvl_tune*)t); }
int rghvl_ended(void* t) { return ((struct hvl_tune*)t)->ht_SongEndReached; }
int rghvl_channels(void* t) { return ((struct hvl_tune*)t)->ht_Channels; }
int rghvl_speed(void* t) { int m = ((struct hvl_tune*)t)->ht_SpeedMultiplier; return m > 0 ? m : 1; }
int rghvl_hively(void* t) { struct hvl_tune* h = (struct hvl_tune*)t; return h->ht_Version >= 1 || h->ht_Channels > 4; }
const char* rghvl_name(void* t) { return ((struct hvl_tune*)t)->ht_Name; }
