// Registro Gamer — acesso aos registradores da Paula do sc68 (rgn/sc68_mapa.c)
#pragma once
typedef struct emu68_s emu68_t;
extern "C" const unsigned char* rg_sc68_mapa(emu68_t* em, const unsigned char** mem);   // os 256 registradores e a memória do 68000
extern "C" unsigned rg_sc68_ini[4], rg_sc68_tam[4];   // de onde a voz começou a tocar
