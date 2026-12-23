import sys,numpy as np
def R(f):
    d=open(f,'rb').read();u=lambda o:int.from_bytes(d[o:o+4],'little');p=0x34+(u(0x34) or 12);t=0;pt=0;bk=b'';ev=[];en=0
    while p<len(d):
        c=d[p]
        if c==0x66:break
        if c==0x67:
            n=u(p+3)
            if d[p+2]==0:bk+=d[p+7:p+7+n]
            p+=7+n;continue
        w=0
        if c==0x52 and d[p+1]==0x2a:ev.append((t,d[p+2]))
        if c==0xe0:pt=u(p+1)
        if c==0x61:w=d[p+1]|d[p+2]<<8
        elif c==0x62:w=735
        elif c==0x63:w=882
        elif c>>4==7:w=(c&15)+1
        elif c>>4==8:
            w=c&15;ev.append((t,bk[pt]));pt+=1
        t+=w
        p+={0x4f:2,0x50:2,0x61:3,0x62:1,0x63:1}.get(c,1 if c>>4 in(7,8) else 5 if c>=0xe0 else 4 if c>=0xc0 else 3)
    x=np.full(t+1,128,np.float32);T=[a for a,_ in ev]+[t+1]
    for i,(a,v) in enumerate(ev):x[a:T[i+1]]=v
    return x-128
a=R(sys.argv[1]);b=R(sys.argv[2]);n=min(len(a),len(b));a=a[:n];b=b[:n]
best=None;s=slice(0,min(n,44100*120))
A=np.fft.rfft(a[s],2**23);B=np.fft.rfft(b[s],2**23);c=np.fft.irfft(A*np.conj(B));k=int(np.argmax(c));k=k-2**23 if k>2**22 else k
b=np.roll(b,k)
sm=lambda x:np.convolve(x,np.ones(9)/9,'same')
print('atraso',k,'correl %.4f'%np.corrcoef(sm(a),sm(b))[0,1],'nivel %.3f'%(np.sqrt((b**2).mean())/np.sqrt((a**2).mean())),'picos',a.min(),a.max(),b.min(),b.max())
W=22050;k=[(np.sqrt(((sm(a)[i:i+W]-sm(b)[i:i+W])**2).mean()),i/44100) for i in range(0,n-W,W)]
print(sorted(k,reverse=True)[:6])
