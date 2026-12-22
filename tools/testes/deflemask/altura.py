# Copyright (C) 2026 Luc Niemann - https://github.com/LucNiemann/registro-gamer
# SPDX-License-Identifier: GPL-3.0-or-later
# altura.py original.vgm nosso.vgm [cents]
# trechos (>1 quadro ou 2) com altura diferente por operador (a4/a0 etc.) entre dois VGMs, mostrando valor
import sys,math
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
def f(s,h,l):
    a,b=s.get(h),s.get(l)
    return None if a is None or b is None else ((a&7)<<8|b)*2**(a>>3&7)
C={'FM1':(0xa4,0xa0),'FM2':(0xa5,0xa1),'op4':(0xa6,0xa2),'op3':(0xac,0xa8),'op1':(0xad,0xa9),'op2':(0xae,0xaa),'FM4':(0x1a4,0x1a0),'FM5':(0x1a5,0x1a1),'FM6':(0x1a6,0x1a2)}
A,B=R(sys.argv[1]),R(sys.argv[2]);n=min(len(A),len(B));m=float(sys.argv[3]) if len(sys.argv)>3 else 20
for k,(h,l) in C.items():
    runs=[];i=0
    def d(i):
        x,y=f(A[i],h,l),f(B[i],h,l)
        return 0 if not x or not y else 1200*math.log2(y/x)
    while i<n:
        if abs(d(i))>m:
            j=i;mx=0
            while j<n and abs(d(j))>m:mx=max(mx,d(j),key=abs);j+=1
            runs.append((j-i,round(i/60,2),round(mx)));i=j
        else:i+=1
    print(k,'%.1fs'%(sum(r[0] for r in runs)/60),len(runs),'1os',[r[1:] for r in runs[:5]],'maiores',[(round(r[0]/60,2),)+r[1:] for r in sorted(runs)[-4:]])
