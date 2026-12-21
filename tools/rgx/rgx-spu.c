/* Registro Gamer: no site, o motor rgx usa o SPU do Highly Experimental (../rip-src/he) só para o formato SPU; o que o
   rgpsx.c define no programa (vozes caladas e os ganchos da importação do PSF) fica aqui, sem efeito */
unsigned rg_voice_mask = 0xFFFFFF;
unsigned rg_voice_mask2[2] = { 0xFFFFFF, 0xFFFFFF };
void rg_psx_spu(const unsigned char* ram, unsigned a, unsigned short d) { (void)ram; (void)a; (void)d; }
void rg_psx_spu2(const unsigned char* ram, unsigned core, unsigned a, unsigned short d) { (void)ram; (void)core; (void)a; (void)d; }
