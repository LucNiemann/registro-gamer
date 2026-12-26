// Registro Gamer: tocador de DSF (Dreamcast Sound Format) para o Chiptune Player, sobre o Highly Theoretical
// (AICA do Dreamcast + ARM7, de Neill Corlett; ht/dcsound.c e ht/arm.c). Mesmo caminho do SSF (rgssf.c): o JavaScript
// carrega os arquivos na ordem do psflib (_lib, o próprio arquivo, _lib2...) e chama dsf_add_psf para cada um;
// dsf_render devolve áudio estéreo 16 bits. O AICA tem 64 canais (o SCSP do Saturn tem 32).
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
#include <zlib.h>
#include "ht/emuconfig.h"
#include "ht/dcsound.h"
#include "ht/arm.h"
#include "ht/yam.h"

static void* ds=NULL;   // (estado do Dreamcast)
static int inited=0;
static int outRate=44100;
static int16_t src[2*4096];
static uint32_t srcN=0, srcPos=0;
static double frac=0.0;   // reamostragem 44100 -> taxa da saída
static int16_t last[2]={0,0};

static uint32_t le32(const uint8_t* p) { return p[0]|(p[1]<<8)|(p[2]<<16)|((uint32_t)p[3]<<24); }

void dsf_begin(void) {
  // (o dcsound_init desta versão do Highly Theoretical é vazio: quem monta a tabela de condições do ARM7 é o arm_init,
  // chamado pelo sega.c no original)
  if (!inited) { dcsound_init(); arm_init(); yam_init(); inited=1; }
  if (ds) free(ds);
  ds=malloc(dcsound_get_state_size());
  dcsound_clear_state(ds);
  yam_enable_dry(dcsound_get_yam_state(ds),1);
  yam_enable_dsp(dcsound_get_yam_state(ds),1);
  srcN=srcPos=0; frac=0.0; last[0]=last[1]=0;
}

// um arquivo .dsf/.minidsf/.dsflib inteiro (PSF versão 0x12); devolve 0 se deu certo
int dsf_add_psf(const uint8_t* f, int len) {
  if (len<16 || memcmp(f,"PSF",3)!=0 || f[3]!=0x12) return -1;
  uint32_t rsv=le32(f+4), prg=le32(f+8);
  if (16ULL+rsv+prg>(unsigned)len) return -2;
  if (!prg) return 0;
  uLongf cap=prg*4+65536;
  uint8_t* exe=NULL;
  for (;;) {
    exe=(uint8_t*)realloc(exe,cap);
    uLongf got=cap;
    int z=uncompress(exe,&got,f+16+rsv,prg);
    if (z==Z_BUF_ERROR && cap<(32u<<20)) { cap*=2; continue; }
    if (z!=Z_OK) { free(exe); return -3; }
    cap=got;
    break;
  }
  if (cap>=5) {
    uint32_t at=le32(exe);
    uint32_t n=cap-4;
    if (at<0x800000) { if (at+n>0x800000) n=0x800000-at; dcsound_upload_to_ram(ds,at,exe+4,n); }
  }
  free(exe);
  return 0;
}

int dsf_start(int rate) {
  if (!ds) return -1;
  outRate=rate>0?rate:44100;
  srcN=srcPos=0; frac=0.0;
  return 0;
}

static int fill(void) {
  uint32_t n=4096;
  sint32 r=dcsound_execute(ds,0x7fffffff,src,&n);
  if (r<0) return -1;
  srcN=n; srcPos=0;
  return (int)n;
}

// quadros estéreo (2 x int16 cada) na taxa pedida em dsf_start
int dsf_render(int16_t* buf, int frames) {
  if (!ds) return 0;
  double step=44100.0/outRate;
  for (int i=0; i<frames; i++) {
    while (frac>=1.0) {
      if (srcPos>=srcN) { int k=0; while (srcPos>=srcN && k<8) { if (fill()<0) { memset(buf+i*2,0,(frames-i)*4); return i; } k++; } if (srcPos>=srcN) { memset(buf+i*2,0,(frames-i)*4); return i; } }
      last[0]=src[srcPos*2]; last[1]=src[srcPos*2+1]; srcPos++;
      frac-=1.0;
    }
    if (srcPos>=srcN) { int k=0; while (srcPos>=srcN && k<8) { if (fill()<0) break; k++; } }
    int16_t nl=srcPos<srcN?src[srcPos*2]:last[0], nr=srcPos<srcN?src[srcPos*2+1]:last[1];
    buf[i*2]=(int16_t)(last[0]+(nl-last[0])*frac);
    buf[i*2+1]=(int16_t)(last[1]+(nr-last[1])*frac);
    frac+=step;
  }
  return frames;
}

// canais calados (bit por canal do AICA: lo = canais 1-32, hi = 33-64)
extern uint64 yam_rg_mute;
void dsf_mute(uint32_t lo, uint32_t hi) { yam_rg_mute=((uint64)hi<<32)|lo; }
extern float yam_rg_ganho[64]; extern uint64 yam_rg_ganhos;
void dsf_ganho(int i, float g) { if (i < 0 || i > 63) return; yam_rg_ganho[i] = g; if (g == 1.0f) yam_rg_ganhos &= ~((uint64)1 << i); else yam_rg_ganhos |= (uint64)1 << i; }
