// Registro Gamer: as escritas nos chips viram VGM (nada é emulado aqui)
#pragma once
#include <cstdint>
struct OPL { int32_t ch_out[15]; }; struct OPLL { int32_t ch_out[14]; }; struct SCC { int x; };
extern "C" void rgm_esc(int chip, int reg, int val);   // 0 Y8950, 1 YM2413, 2 SCC
static OPL RGM_OPL; static OPLL RGM_OPLL; static SCC RGM_SCC;
static inline OPL* OPL_new(uint32_t, uint32_t) { return &RGM_OPL; } static inline void OPL_reset(OPL*) {} static inline void OPL_delete(OPL*) {} static inline int16_t OPL_calc(OPL*) { return 0; } static inline void OPL_writeReg(OPL*, uint32_t r, uint8_t v) { rgm_esc(0, (int)r, v); }
static inline OPLL* OPLL_new(uint32_t, uint32_t) { return &RGM_OPLL; } static inline void OPLL_reset(OPLL*) {} static inline void OPLL_delete(OPLL*) {} static inline int16_t OPLL_calc(OPLL*) { return 0; } static inline void OPLL_writeReg(OPLL*, uint32_t r, uint8_t v) { rgm_esc(1, (int)r, v); }
#define SCC_STANDARD 0
static inline SCC* SCC_new(uint32_t, uint32_t) { return &RGM_SCC; } static inline void SCC_reset(SCC*) {} static inline void SCC_delete(SCC*) {} static inline void SCC_set_type(SCC*, uint32_t) {} static inline int16_t SCC_calc(SCC*) { return 0; } static inline void SCC_write(SCC*, uint32_t a, uint32_t v) { rgm_esc(2, (int)a, (int)v); }
