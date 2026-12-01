import numpy as np,wave,sys
def L(f):
    w=wave.open(f);r=w.getframerate();d=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).astype(float).reshape(-1,2).mean(1);return d,r
x,r=L(sys.argv[1]);y,_=L(sys.argv[2])
def env(z):
    h=256; e=np.array([np.abs(z[i:i+h]).mean() for i in range(0,len(z)-h,h)]); d=np.maximum(0,np.diff(e)); return d
ex=env(x);ey=env(y); fr=r/256
out=[]
for s in range(2,int(min(len(ex),len(ey))/fr)-6,4):
    a=ex[int(s*fr):int((s+4)*fr)]
    best=-1;bl=0
    for lag in range(-40,41):
        b=ey[int(s*fr)+lag:int((s+4)*fr)+lag]
        if len(b)!=len(a): continue
        c=np.dot(a,b)/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9)
        if c>best: best=c;bl=lag
    out.append('%ds:%+.0fms(%.2f)'%(s,bl*256/r*1000,best))
print(' '.join(out))
