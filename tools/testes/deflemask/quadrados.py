# Copyright (C) 2026 Luc Niemann - https://github.com/LucNiemann/registro-gamer
# SPDX-License-Identifier: GPL-3.0-or-later
# quadrados.py original.vgm nosso.vgm: tom, volume e ruido do SN76489
import sys
def S(f):
    d=open(f,'rb').read();u=lambda o:int.from_bytes(d[o:o+4],'little');p=0x34+u(0x34);t=0;r=[0]*8;l=0;L=[];k=0
    while p<len(d):
        c=d[p]
        if c==0x66:break
        if c==0x67:p+=7+(u(p+3)&0x7fffffff);continue
        if c==0x50:
            v=d[p+1]
            if v&128:l=v>>4&7;r[l]=(r[l]&0x3f0|v&15) if l in(0,2,4) else v&15
            else:r[l]=(r[l]&15|(v&63)<<4) if l in(0,2,4) else v&15
        w=0
        if c==0x61:w=d[p+1]|d[p+2]<<8
        elif c==0x62:w=735
        elif c==0x63:w=882
        elif c>>4==7:w=(c&15)+1
        elif c>>4==8:w=c&15
        t+=w
        while k*735+300<=t:L.append(list(r));k+=1
        p+={0x4f:2,0x50:2,0x61:3,0x62:1,0x63:1,0x90:5,0x91:5,0x92:6,0x93:11,0x94:2,0x95:5}.get(c,1 if c>>4 in(7,8) else 5 if c>=0xe0 else 4 if c>=0xc0 else 3)
    return L
A,B=S(sys.argv[1]),S(sys.argv[2]);n=min(len(A),len(B))
for x,nm in((0,'tom1'),(2,'tom2'),(4,'tom3')):
    v=x+1;g=[i for i in range(n) if min(A[i][v],B[i][v])<15 and abs(A[i][x]-B[i][x])>max(1,.006*A[i][x])];print(nm,'%.1fs'%(len(g)/60),[(round(i/60,2),A[i][x],B[i][x]) for i in g[::max(1,len(g)//5)]][:6])
for x,nm in((1,'vol1'),(3,'vol2'),(5,'vol3'),(7,'ruido'),(6,'tipo')):
    g=[i for i in range(n) if A[i][x]!=B[i][x]];print(nm,'%.1fs'%(len(g)/60),[(round(i/60,2),A[i][x],B[i][x]) for i in g[::max(1,len(g)//5)]][:6])
