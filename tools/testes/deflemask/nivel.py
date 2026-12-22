# Copyright (C) 2026 Luc Niemann - https://github.com/LucNiemann/registro-gamer
# SPDX-License-Identifier: GPL-3.0-or-later
# nivel.py original.vgm nosso.vgm [tolerancia de TL]: trechos com nivel/timbre diferente por registrador do YM2612
import sys
import collections
def R(f):
    d=open(f,'rb').read();u=lambda o:int.from_bytes(d[o:o+4],'little');p=0x34+u(0x34);t=0;r={};S=[];k=0
    while p<len(d):
        c=d[p]
        if c==0x66:break
        if c==0x67:p+=7+(u(p+3)&0x7fffffff);continue
        if c in(0x52,0x53):r[(c&1)<<8|d[p+1]]=d[p+2]
        w=0
        if c==0x61:w=d[p+1]|d[p+2]<<8
        elif c==0x62:w=735
        elif c==0x63:w=882
        elif c>>4==7:w=(c&15)+1
        elif c>>4==8:w=c&15
        t+=w
        while k*735+300<=t:S.append(dict(r));k+=1
        p+={0x4f:2,0x50:2,0x61:3,0x62:1,0x63:1,0x90:5,0x91:5,0x92:6,0x93:11,0x94:2,0x95:5}.get(c,1 if c>>4 in(7,8) else 5 if c>=0xe0 else 4 if c>=0xc0 else 3)
    return S
def cmp(a,b,mn=1,q=4):
    A,B=R(a),R(b);n=min(len(A),len(B));tt=0
    for reg in[x|h for h in(0,256) for op in(0x40,0x44,0x48,0x4c) for x in(op,op+1,op+2)]+[h|x for h in(0,256) for x in list(range(0x30,0x3f))+list(range(0x50,0x6f))+list(range(0x70,0x8f))+[0xb0,0xb1,0xb2,0xb4,0xb5,0xb6]if x&3!=3]:
        lim=mn if 0x40<=(reg&255)<0x50 else 0
        runs=[];i=0
        while i<n:
            x,y=A[i].get(reg),B[i].get(reg)
            if x is not None and y is not None and abs(x-y)>lim:
                j=i
                while j<n and abs(A[j].get(reg)-B[j].get(reg))>lim:j+=1
                if j-i>=q:runs.append((j-i,round(i/60,2),hex(x),hex(y)))
                i=j
            else:i+=1
        if runs:
            tt+=sum(r[0] for r in runs);print(hex(reg),'%.1fs'%(sum(r[0] for r in runs)/60),len(runs),'1os',[r[1:] for r in runs[:4]],'maiores',[(round(r[0]/60,1),)+r[1:] for r in sorted(runs)[-2:]])
    print('TOTAL %.1fs'%(tt/60))
cmp(sys.argv[1],sys.argv[2],int(sys.argv[3]) if len(sys.argv)>3 else 1)
