# Copyright (C) 2026 Luc Niemann - https://github.com/LucNiemann/registro-gamer
# SPDX-License-Identifier: GPL-3.0-or-later
# comparar.py original.vgm outro.vgm: registradores do YM2612/SN76489 quadro a quadro, duracao, laco e DAC
import sys,collections
def R(f):
    d=open(f,'rb').read();u=lambda o:int.from_bytes(d[o:o+4],'little');p=0x34+(u(0x34) or 12);t=0;r={};S=[];k=0;l=0;sn=[0]*8;K=0;dac=0;bk=b'';pt=0;D=collections.Counter();st={}
    loop=u(0x20)
    tot=u(0x18)
    while p<len(d):
        c=d[p]
        if c==0x66:break
        if c==0x67:
            n=u(p+3)&0x7fffffff
            if d[p+2]==0:bk+=d[p+7:p+7+n]
            p+=7+n;continue
        if c in(0x52,0x53):
            a,v=d[p+1],d[p+2]
            if c==0x52 and a==0x28:
                for o in range(4):
                    q=(v&7,o);b=v>>(4+o)&1
                    if b and not st.get(q):r['k%d'%(v&7)]=r.get('k%d'%(v&7),0)+1
                    st[q]=b
            elif a not in(0x2a,0x2b,0x24,0x25,0x26):r[(c&1)<<8|a]=v if a!=0x27 else v&0x40
            if c==0x52 and a==0x2a:D[t//735]+=abs(v-128)
        if c==0xe0:pt=u(p+1)
        if c==0x50:
            v=d[p+1]
            if v&128:l=v>>4&7;sn[l]=(sn[l]&0x3f0|v&15) if l in(0,2,4) else v&15
            else:sn[l]=(sn[l]&15|(v&63)<<4) if l in(0,2,4) else v&15
            r['s%d'%l]=sn[l]
        w=0
        if c==0x61:w=d[p+1]|d[p+2]<<8
        elif c==0x62:w=735
        elif c==0x63:w=882
        elif c>>4==7:w=(c&15)+1
        elif c>>4==8:
            w=c&15
            if pt<len(bk):D[t//735]+=abs(bk[pt]-128);pt+=1
        t+=w
        while k*735+400<=t:S.append(dict(r));k+=1
        p+={0x4f:2,0x50:2,0x61:3,0x62:1,0x63:1,0x90:5,0x91:5,0x92:6,0x93:11,0x94:2,0x95:5}.get(c,1 if c>>4 in(7,8) else 5 if c>=0xe0 else 4 if c>=0xc0 else 3)
    return S,tot,loop,D
A,ta,la,da=R(sys.argv[1]);B,tb,lb,db=R(sys.argv[2])
n=min(len(A),len(B));best=None
for off in range(-3,4):
    C=collections.Counter()
    for i in range(10,n-5,1):
        j=i+off
        if j<0 or j>=len(B):continue
        for x in A[i]:
            if x in B[j] and A[i][x]!=B[j][x]:C[x]+=1
    s=sum(C.values())
    if best is None or s<best[0]:best=(s,off,C)
s,off,C=best
print('dur %.2f/%.2f laco %.2f/%.2f desloc %d dif(quadros x reg) %d de %d'%(ta/44100,tb/44100,la/44100,lb/44100,off,s,sum(len(a) for a in A)),[(hex(k) if isinstance(k,int) else k,v) for k,v in C.most_common(7)],'dac %.2f'%(sum(db[i] for i in range(n))/max(1,sum(da[i] for i in range(n)))))
