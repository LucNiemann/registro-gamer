/* Registro Gamer: o mínimo do SDL que o motor de som do klystron (snd/ e lib/ksnd.c) usa, sem precisar do SDL */
#pragma once
#include <stdint.h>
#include <string.h>
#include <stdio.h>
typedef uint8_t Uint8; typedef int8_t Sint8; typedef uint16_t Uint16; typedef int16_t Sint16;
typedef uint32_t Uint32; typedef int32_t Sint32; typedef uint64_t Uint64; typedef int64_t Sint64;
#define SDL_SwapLE16(x) (x)
#define SDL_SwapLE32(x) (x)
#define SDL_SwapLE64(x) (x)
static inline Uint32 SDL_GetTicks(void) { return 0; }
static inline void SDL_Delay(Uint32 ms) { (void)ms; }
static inline const char* SDL_GetError(void) { return ""; }
typedef struct SDL_mutex SDL_mutex;
static inline SDL_mutex* SDL_CreateMutex(void) { return 0; }
static inline void SDL_DestroyMutex(SDL_mutex* m) { (void)m; }
static inline int SDL_LockMutex(SDL_mutex* m) { (void)m; return 0; }
static inline int SDL_UnlockMutex(SDL_mutex* m) { (void)m; return 0; }
#define AUDIO_S16SYS 0x8010
typedef struct SDL_AudioSpec { int freq; Uint16 format; Uint8 channels; Uint8 silence; Uint16 samples; Uint32 size; void (*callback)(void*, Uint8*, int); void* userdata; } SDL_AudioSpec;
static inline int SDL_OpenAudio(SDL_AudioSpec* d, SDL_AudioSpec* o) { (void)d; (void)o; return -1; }
static inline void SDL_PauseAudio(int p) { (void)p; }
static inline void SDL_CloseAudio(void) {}
