import sys,wave,numpy as np
from scipy.signal import resample_poly,stft
def R(f):
    w=wave.open(f);x=np.frombuffer(w.readframes(-1),np.int16).reshape(-1,w.getnchannels()).astype(float).mean(1);return resample_poly(x,160,w.getframerate()//100)
def M(x):
    F,T,S=stft(x/np.sqrt((x**2).mean()),16000,nperseg=512,noverlap=352,nfft=1024);P=abs(S)**2
    mel=lambda f:2595*np.log10(1+f/700);e=np.linspace(mel(120),mel(7000),30);m=mel(F);B=np.array([np.maximum(0,np.minimum((m-e[i])/(e[i+1]-e[i]),(e[i+2]-m)/(e[i+2]-e[i+1]))) for i in range(28)]);return 10*np.log10(B@P+1e-7)
def d(a,b):
    A=M(R(a));B=M(R(b));n=min(A.shape[1],B.shape[1]);A=A[:,:n];B=B[:,:n];l=A.max(0);k=l>l.max()-35;A=A[:,k];B=B[:,k];fl=A.max(0)-35;A=np.maximum(A,fl);B=np.maximum(B,fl)
    A=A-A.mean(0);B=B-B.mean(0);return np.sqrt(((A-B)**2).mean())
if __name__=='__main__':
    for x in sys.argv[2:]:print(x,'%.2f'%d(sys.argv[1],x))
