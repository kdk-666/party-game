import numpy as np, subprocess, wave
SR=44100
rng=np.random.default_rng(7)
def band(noise, lo, hi):
    F=np.fft.rfft(noise); f=np.fft.rfftfreq(len(noise),1/SR)
    F[(f<lo)|(f>hi)]=0; return np.fft.irfft(F,len(noise))
def norm(x,peak=.9): return x/np.max(np.abs(x))*peak
def save(name,x):
    x=(np.clip(x,-1,1)*32767).astype('<i2')
    with wave.open(f'/tmp/{name}.wav','wb') as w: w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR);w.writeframes(x.tobytes())
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f'/tmp/{name}.wav','-b:a','96k',f'/tmp/party-game/games/sword_parry/client/audio/{name}.mp3'],check=True)
def t(d): return np.linspace(0,d,int(SR*d),endpoint=False)
# swing: 대역을 낮은 곳에서 높은 곳으로 옮기는 바람 소리
d=.32; n=rng.standard_normal(int(SR*d)); tt=t(d)
bands=[(300,900),(700,1800),(1400,3200),(2500,5000)]
out=np.zeros_like(n)
for i,(lo,hi) in enumerate(bands):
    c=i/(len(bands)-1)*d*.8+.05; w=np.exp(-((tt-c)/.07)**2)
    out+=band(n,lo,hi)*w
env=np.sin(np.pi*np.clip(tt/d,0,1))**1.5
save('swing',norm(out*env,.8))
# clash: 쇠 울림 + 부딪히는 순간 잡음
d=.7; tt=t(d); x=np.zeros_like(tt)
for f,a,dec in [(1250,1,7),(1960,.8,9),(2930,.7,11),(4100,.5,14),(5600,.35,18)]:
    x+=a*np.sin(2*np.pi*f*tt+rng.uniform(0,6))*np.exp(-dec*tt)
nz=band(rng.standard_normal(len(tt)),2000,9000)*np.exp(-tt/.02)
x=norm(x,.7)+norm(nz,.6)*.8
x[:60]*=np.linspace(0,1,60)
save('clash',norm(x,.85))
# slash: 빠르게 베는 쉭 + 묵직한 타격
d=.35; tt=t(d); n=rng.standard_normal(len(tt))
sh=band(n,1500,9000)*np.exp(-tt/.07)*(1-np.exp(-tt/.004))
thud=np.sin(2*np.pi*(140-90*tt)*tt)*np.exp(-tt/.08)
ring=np.sin(2*np.pi*2400*tt)*np.exp(-tt/.12)*.15
save('slash',norm(norm(sh,.7)+norm(thud,.6)*.8+ring,.85))
