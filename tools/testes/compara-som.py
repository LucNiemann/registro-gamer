import numpy as np,wave,sys
def load(fn):
    w=wave.open(fn); return np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).astype(float).reshape(-1,2),w.getframerate()
x,r=load('/tmp/mx/s_orig.wav')
N=8192
def spec(z,n): return np.array([np.abs(np.fft.rfft(z[i:i+N]*np.hanning(N))) for i in range(0,n-N,r)])
for f in sys.argv[1:]:
    y,_=load(f); n=min(len(x),len(y))
    res=[]
    for ch in (0,1):
        A=spec(x[:,ch],n);B=spec(y[:,ch],n)
        res.append(np.mean([np.dot(a,b)/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9) for a,b in zip(A,B)]))
    side=lambda z: np.sqrt(((z[:n,0]-z[:n,1])**2).mean())/np.sqrt(((z[:n,0]+z[:n,1])**2).mean())
    print(f,'parecido L %.3f R %.3f'%tuple(res),'RMS %.0f'%np.sqrt((y**2).mean()),'pico %d'%np.abs(y).max(),'clip %.3f%%'%(100*np.mean(np.abs(y)>=32760)),'largura %.2f (orig %.2f)'%(side(y),side(x)))
