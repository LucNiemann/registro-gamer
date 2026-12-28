// Registro Gamer: em vez de tocar, guarda o NSF/GBS montado (o player tem o próprio motor)
#pragma once
#include <cstdint>
struct Music_Emu; typedef const char* gme_err_t;
void rgm_guarda(const void*, long, const char*);
static inline gme_err_t gme_open_data(const void* d, long n, Music_Emu** o, int) { *o = nullptr; rgm_guarda(d, n, *(const char*)d == 'G' ? "gbs" : "nsf"); return "convertido"; }
static inline void gme_delete(Music_Emu*) {} static inline void gme_ignore_silence(Music_Emu*, int) {} static inline gme_err_t gme_start_track(Music_Emu*, int) { return "x"; } static inline gme_err_t gme_play(Music_Emu*, int, short*) { return "x"; }
