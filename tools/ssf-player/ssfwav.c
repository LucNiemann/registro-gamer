// teste nativo: ssfwav saida.wav segundos arq1 [arq2 ...] (na ordem de carga: _lib primeiro)
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
void ssf_begin(void); int ssf_add_psf(const uint8_t*,int); int ssf_start(int); int ssf_render(int16_t*,int);
int main(int argc,char** argv){
  if(argc<4){fprintf(stderr,"uso\n");return 1;}
  ssf_begin();
  for(int i=3;i<argc;i++){FILE* f=fopen(argv[i],"rb");fseek(f,0,2);long n=ftell(f);fseek(f,0,0);uint8_t* b=malloc(n);fread(b,1,n,f);fclose(f);int r=ssf_add_psf(b,n);if(r){fprintf(stderr,"erro %d em %s\n",r,argv[i]);return 2;}free(b);}
  ssf_start(44100);
  int total=atoi(argv[2])*44100; int16_t* o=malloc(total*4); ssf_render(o,total);
  FILE* w=fopen(argv[1],"wb"); uint32_t ds=total*4, v; 
  fwrite("RIFF",1,4,w); v=36+ds; fwrite(&v,4,1,w); fwrite("WAVEfmt ",1,8,w); v=16; fwrite(&v,4,1,w);
  uint16_t s=1; fwrite(&s,2,1,w); s=2; fwrite(&s,2,1,w); v=44100; fwrite(&v,4,1,w); v=44100*4; fwrite(&v,4,1,w); s=4; fwrite(&s,2,1,w); s=16; fwrite(&s,2,1,w);
  fwrite("data",1,4,w); fwrite(&ds,4,1,w); fwrite(o,4,total,w); fclose(w); return 0; }
