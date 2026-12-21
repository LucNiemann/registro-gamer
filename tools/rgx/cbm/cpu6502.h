/* Registro Gamer: 6502 (NMOS, instruções documentadas) para o motor dos PRG do VIC-20, PET e Plus/4. */
#ifndef RG_CPU6502_H
#define RG_CPU6502_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef struct {
  uint16_t pc; uint8_t a, x, y, s, p;
  uint8_t (*rd)(void* u, uint16_t a);
  void (*wr)(void* u, uint16_t a, uint8_t v);
  void* u;
  int jammed;
} rg6502;
void rg6502_reset(rg6502* c, uint16_t pc);
/* executa uma instrução; devolve os ciclos */
int rg6502_step(rg6502* c);
#ifdef __cplusplus
}
#endif
#endif
