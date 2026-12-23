# espalha os toques de um .xgm pelos 4 canais (com sobreposição) para testar a mistura
import sys
d=bytearray(open(sys.argv[1],'rb').read());S=(d[0x100]|d[0x101]<<8)*256;p=0x108+S;n=int.from_bytes(d[p-4:p],'little');e=p+n;k=0;o=bytearray(d[p:e]);i=0
while i<len(o):
    c=o[i];h=c>>4;m=(c&15)+1
    if h==5:
        if o[i+1]:o[i]=0x50|(c&12)|k%4;k+=1
        i+=2
    elif c==0:i+=1
    elif h in(1,4):i+=1+m
    elif h in(2,3):i+=1+2*m
    else:break
d[p:e]=o;open(sys.argv[2],'wb').write(d);print(k)
