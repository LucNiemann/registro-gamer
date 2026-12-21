/* Registro Gamer: 6502 (NMOS) compacto: as 151 instruções documentadas, com os ciclos (mais 1 ao cruzar página nas
   leituras indexadas e nos desvios tomados). Escrito para o motor dos PRG do Tracker (VIC-20, PET, Plus/4). */
#include "cpu6502.h"

#define RD(a) c->rd(c->u,(uint16_t)(a))
#define WR(a,v) c->wr(c->u,(uint16_t)(a),(uint8_t)(v))
enum { FC=1, FZ=2, FI=4, FD=8, FB=16, FU=32, FV=64, FN=128 };

static void nz(rg6502* c, uint8_t v) { c->p=(uint8_t)((c->p&~(FN|FZ))|(v&FN)|(v?0:FZ)); }
static void push(rg6502* c, uint8_t v) { WR(0x100|c->s,v); c->s--; }
static uint8_t pop(rg6502* c) { c->s++; return RD(0x100|c->s); }

void rg6502_reset(rg6502* c, uint16_t pc) { c->pc=pc; c->a=c->x=c->y=0; c->s=0xFD; c->p=FU|FI; c->jammed=0; }

static void adc(rg6502* c, uint8_t m) {
  unsigned a=c->a, r;
  if (c->p&FD) {
    unsigned lo=(a&15)+(m&15)+(c->p&FC), hi;
    if (lo>9) lo+=6;
    hi=(a>>4)+(m>>4)+(lo>15);
    c->p&=~(FV|FN|FZ|FC);
    if (!((a+m+(c->p&FC))&0xff)) c->p|=FZ;
    if (hi&8) c->p|=FN;
    if (~(a^m)&(a^(hi<<4))&0x80) c->p|=FV;
    if (hi>9) hi+=6;
    if (hi>15) c->p|=FC;
    c->a=(uint8_t)((lo&15)|(hi<<4));
    return;
  }
  r=a+m+(c->p&FC);
  c->p&=~(FV|FC);
  if (~(a^m)&(a^r)&0x80) c->p|=FV;
  if (r>0xff) c->p|=FC;
  c->a=(uint8_t)r; nz(c,c->a);
}
static void sbc(rg6502* c, uint8_t m) {
  if (c->p&FD) {
    unsigned a=c->a, b=c->p&FC?0:1;
    int lo=(int)(a&15)-(int)(m&15)-(int)b, hi=(int)(a>>4)-(int)(m>>4);
    unsigned r=a-m-b;
    if (lo<0) { lo-=6; hi--; }
    if (hi<0) hi-=6;
    c->p&=~(FV|FN|FZ|FC);
    if (r<0x100) c->p|=FC;
    if (!(r&0xff)) c->p|=FZ;
    if (r&0x80) c->p|=FN;
    if ((a^m)&(a^r)&0x80) c->p|=FV;
    c->a=(uint8_t)((lo&15)|((hi&15)<<4));
    return;
  }
  adc(c,(uint8_t)~m);
}
static void cmp(rg6502* c, uint8_t r, uint8_t m) { unsigned t=(unsigned)r-m; c->p=(uint8_t)((c->p&~FC)|(r>=m?FC:0)); nz(c,(uint8_t)t); }

int rg6502_step(rg6502* c) {
  uint8_t op, t; uint16_t ad=0; int cy=2, x=0;
  if (c->jammed) return 2;
  op=RD(c->pc++);
  /* modos de endereçamento: calcula ad */
#define IMM() ad=c->pc++
#define ZP() ad=RD(c->pc++)
#define ZPX() ad=(uint8_t)(RD(c->pc++)+c->x)
#define ZPY() ad=(uint8_t)(RD(c->pc++)+c->y)
#define ABS() ad=(uint16_t)(RD(c->pc)|(RD(c->pc+1)<<8)); c->pc+=2
#define ABX() ad=(uint16_t)(RD(c->pc)|(RD(c->pc+1)<<8)); c->pc+=2; x=((ad&0xff)+c->x)>0xff; ad=(uint16_t)(ad+c->x)
#define ABY() ad=(uint16_t)(RD(c->pc)|(RD(c->pc+1)<<8)); c->pc+=2; x=((ad&0xff)+c->y)>0xff; ad=(uint16_t)(ad+c->y)
#define IZX() t=(uint8_t)(RD(c->pc++)+c->x); ad=(uint16_t)(RD(t)|(RD((uint8_t)(t+1))<<8))
#define IZY() t=RD(c->pc++); ad=(uint16_t)(RD(t)|(RD((uint8_t)(t+1))<<8)); x=((ad&0xff)+c->y)>0xff; ad=(uint16_t)(ad+c->y)
#define BR(cond) { int8_t o=(int8_t)RD(c->pc++); cy=2; if (cond) { uint16_t n=(uint16_t)(c->pc+o); cy+=1+((n&0xff00)!=(c->pc&0xff00)); c->pc=n; } return cy; }
  /* grupos de leitura: ORA AND EOR ADC LDA CMP SBC com os 8 modos */
  switch (op) {
    case 0x00: c->pc++; push(c,(uint8_t)(c->pc>>8)); push(c,(uint8_t)c->pc); push(c,c->p|FB|FU); c->p|=FI; c->pc=(uint16_t)(RD(0xFFFE)|(RD(0xFFFF)<<8)); return 7;
    case 0x40: c->p=(uint8_t)((pop(c)&~FB)|FU); c->pc=pop(c); c->pc|=(uint16_t)(pop(c)<<8); return 6;
    case 0x60: c->pc=pop(c); c->pc|=(uint16_t)(pop(c)<<8); c->pc++; return 6;
    case 0x20: ABS(); c->pc--; push(c,(uint8_t)(c->pc>>8)); push(c,(uint8_t)c->pc); c->pc=ad; return 6;
    case 0x4C: ABS(); c->pc=ad; return 3;
    case 0x6C: { ABS(); c->pc=(uint16_t)(RD(ad)|(RD((ad&0xff00)|((ad+1)&0xff))<<8)); return 5; }
    case 0x08: push(c,c->p|FB|FU); return 3;
    case 0x28: c->p=(uint8_t)((pop(c)&~FB)|FU); return 4;
    case 0x48: push(c,c->a); return 3;
    case 0x68: c->a=pop(c); nz(c,c->a); return 4;
    case 0x10: BR(!(c->p&FN)); case 0x30: BR(c->p&FN); case 0x50: BR(!(c->p&FV)); case 0x70: BR(c->p&FV);
    case 0x90: BR(!(c->p&FC)); case 0xB0: BR(c->p&FC); case 0xD0: BR(!(c->p&FZ)); case 0xF0: BR(c->p&FZ);
    case 0x18: c->p&=~FC; return 2; case 0x38: c->p|=FC; return 2; case 0x58: c->p&=~FI; return 2; case 0x78: c->p|=FI; return 2;
    case 0xB8: c->p&=~FV; return 2; case 0xD8: c->p&=~FD; return 2; case 0xF8: c->p|=FD; return 2;
    case 0xAA: c->x=c->a; nz(c,c->x); return 2; case 0x8A: c->a=c->x; nz(c,c->a); return 2;
    case 0xA8: c->y=c->a; nz(c,c->y); return 2; case 0x98: c->a=c->y; nz(c,c->a); return 2;
    case 0xBA: c->x=c->s; nz(c,c->x); return 2; case 0x9A: c->s=c->x; return 2;
    case 0xE8: c->x++; nz(c,c->x); return 2; case 0xCA: c->x--; nz(c,c->x); return 2;
    case 0xC8: c->y++; nz(c,c->y); return 2; case 0x88: c->y--; nz(c,c->y); return 2;
    case 0xEA: return 2;
    /* LDX/LDY/STX/STY/CPX/CPY/BIT */
    case 0xA2: IMM(); c->x=RD(ad); nz(c,c->x); return 2; case 0xA6: ZP(); c->x=RD(ad); nz(c,c->x); return 3;
    case 0xB6: ZPY(); c->x=RD(ad); nz(c,c->x); return 4; case 0xAE: ABS(); c->x=RD(ad); nz(c,c->x); return 4;
    case 0xBE: ABY(); c->x=RD(ad); nz(c,c->x); return 4+x;
    case 0xA0: IMM(); c->y=RD(ad); nz(c,c->y); return 2; case 0xA4: ZP(); c->y=RD(ad); nz(c,c->y); return 3;
    case 0xB4: ZPX(); c->y=RD(ad); nz(c,c->y); return 4; case 0xAC: ABS(); c->y=RD(ad); nz(c,c->y); return 4;
    case 0xBC: ABX(); c->y=RD(ad); nz(c,c->y); return 4+x;
    case 0x86: ZP(); WR(ad,c->x); return 3; case 0x96: ZPY(); WR(ad,c->x); return 4; case 0x8E: ABS(); WR(ad,c->x); return 4;
    case 0x84: ZP(); WR(ad,c->y); return 3; case 0x94: ZPX(); WR(ad,c->y); return 4; case 0x8C: ABS(); WR(ad,c->y); return 4;
    case 0xE0: IMM(); cmp(c,c->x,RD(ad)); return 2; case 0xE4: ZP(); cmp(c,c->x,RD(ad)); return 3; case 0xEC: ABS(); cmp(c,c->x,RD(ad)); return 4;
    case 0xC0: IMM(); cmp(c,c->y,RD(ad)); return 2; case 0xC4: ZP(); cmp(c,c->y,RD(ad)); return 3; case 0xCC: ABS(); cmp(c,c->y,RD(ad)); return 4;
    case 0x24: ZP(); t=RD(ad); goto bit; case 0x2C: ABS(); t=RD(ad); cy=4; goto bit2;
    bit: cy=3; bit2: c->p=(uint8_t)((c->p&~(FN|FV|FZ))|(t&(FN|FV))|((t&c->a)?0:FZ)); return cy;
    /* STA */
    case 0x85: ZP(); WR(ad,c->a); return 3; case 0x95: ZPX(); WR(ad,c->a); return 4; case 0x8D: ABS(); WR(ad,c->a); return 4;
    case 0x9D: ABX(); WR(ad,c->a); return 5; case 0x99: ABY(); WR(ad,c->a); return 5;
    case 0x81: IZX(); WR(ad,c->a); return 6; case 0x91: IZY(); WR(ad,c->a); return 6;
    default: break;
  }
  /* grupo 1 (cc=01): ORA AND EOR ADC (STA já) LDA CMP SBC */
  if ((op&3)==1) {
    uint8_t m;
    switch ((op>>2)&7) {
      case 0: IZX(); cy=6; break; case 1: ZP(); cy=3; break; case 2: IMM(); cy=2; break; case 3: ABS(); cy=4; break;
      case 4: IZY(); cy=5+x; break; case 5: ZPX(); cy=4; break; case 6: ABY(); cy=4+x; break; default: ABX(); cy=4+x; break;
    }
    m=RD(ad);
    switch (op>>5) {
      case 0: c->a|=m; nz(c,c->a); break; case 1: c->a&=m; nz(c,c->a); break; case 2: c->a^=m; nz(c,c->a); break;
      case 3: adc(c,m); break; case 5: c->a=m; nz(c,c->a); break; case 6: cmp(c,c->a,m); break; case 7: sbc(c,m); break;
      default: break;
    }
    return cy;
  }
  /* grupo 2 (cc=10): ASL ROL LSR ROR (acumulador e memória), INC DEC */
  if ((op&3)==2) {
    int mode=(op>>2)&7, k=op>>5; uint8_t m, o;
    if (mode==2 && k<4) {
      m=c->a;
      switch (k) { case 0: o=(uint8_t)(m<<1); c->p=(uint8_t)((c->p&~FC)|(m>>7)); break;
                   case 1: o=(uint8_t)((m<<1)|(c->p&FC)); c->p=(uint8_t)((c->p&~FC)|(m>>7)); break;
                   case 2: o=(uint8_t)(m>>1); c->p=(uint8_t)((c->p&~FC)|(m&1)); break;
                   default: o=(uint8_t)((m>>1)|((c->p&FC)<<7)); c->p=(uint8_t)((c->p&~FC)|(m&1)); break; }
      c->a=o; nz(c,o); return 2;
    }
    if (k==4||k==5) { c->jammed=1; return 2; }   /* (já tratados acima: STX/LDX) */
    switch (mode) { case 1: ZP(); cy=5; break; case 3: ABS(); cy=6; break; case 5: ZPX(); cy=6; break; case 7: ABX(); cy=7; break; default: c->jammed=1; return 2; }
    m=RD(ad);
    switch (k) { case 0: o=(uint8_t)(m<<1); c->p=(uint8_t)((c->p&~FC)|(m>>7)); break;
                 case 1: o=(uint8_t)((m<<1)|(c->p&FC)); c->p=(uint8_t)((c->p&~FC)|(m>>7)); break;
                 case 2: o=(uint8_t)(m>>1); c->p=(uint8_t)((c->p&~FC)|(m&1)); break;
                 case 3: o=(uint8_t)((m>>1)|((c->p&FC)<<7)); c->p=(uint8_t)((c->p&~FC)|(m&1)); break;
                 case 6: o=(uint8_t)(m-1); break; default: o=(uint8_t)(m+1); break; }
    WR(ad,o); nz(c,o); return cy;
  }
  c->jammed=1;   /* instrução não documentada: para */
  return 2;
}
