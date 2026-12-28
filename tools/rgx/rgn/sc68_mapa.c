/* Registro Gamer - os registradores da Paula do sc68, para a importacao. Copyright (C) 2026 Luc Niemann - GPL-3.0-or-later */
#include "emu68/emu68.h"
#include "io68/io68.h"
#include "io68/paulaemul.h"
unsigned rg_sc68_ini[4], rg_sc68_tam[4];
extern unsigned char * rg_paula_map;
const unsigned char* rg_sc68_mapa(emu68_t* em, const unsigned char** mem) { if (!em) return 0; *mem = em->mem; return rg_paula_map; }
