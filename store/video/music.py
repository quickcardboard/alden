# The video's music and sounds, made from scratch (no samples). 120 bpm; times match scenes.html.
import sys,wave
import numpy as np
R=44100;D=30.0;N=int(R*D);rng=np.random.default_rng(7)
f=lambda m:440*2**((m-69)/12)
dry=np.zeros((2,N+R*3));wet=np.zeros((2,N+R*3))
def put(x,t,g,pan=0,rv=.2):
    i=int(t*R)
    if i>=N:return
    x=x[:dry.shape[1]-i];l,r=np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)
    for c,k in((0,l),(1,r)): dry[c,i:i+len(x)]+=x*g*k;wet[c,i:i+len(x)]+=x*g*k*rv
def pluck(m,d=1.1,br=.5):   # plucked string, for the ukulele
    p=R/f(m);n=int(p);b=rng.uniform(-1,1,n);b=br*b+(1-br)*np.roll(b,1);b-=b.mean();o=[];y=b
    for _ in range(int(d*R/n)+1): o.append(y);y=.4985*(y+np.roll(y,1))
    y=np.concatenate(o)[:int(d*R)];q=np.interp(np.arange(len(y))*(n+.5)/p,np.arange(len(y)),y)  # tune it
    return q*np.minimum(1,np.arange(len(y))[::-1]/(.05*R))
def mal(m,d=.9):            # marimba / toy piano
    t=np.arange(int(d*R))/R;w=2*np.pi*f(m)*t
    return (np.sin(w)*np.exp(-5*t)+.35*np.sin(4*w)*np.exp(-16*t)+.12*np.sin(9.2*w)*np.exp(-40*t))*np.minimum(1,t/.002)
def bell(m,d=1.4):
    t=np.arange(int(d*R))/R;w=2*np.pi*f(m)*t
    return (np.sin(w)+.5*np.sin(2.76*w)*np.exp(-6*t)+.3*np.sin(2*w))*np.exp(-4*t)*np.minimum(1,t/.002)
def bass(m,d=.42):
    t=np.arange(int(d*R))/R;w=2*np.pi*f(m)*t
    return (np.sin(w)+.3*np.sin(2*w)+.1*np.sin(3*w))*np.exp(-3.5*t)*np.minimum(1,t/.006)*np.minimum(1,(d-t)/.04)
def noise(d,lo,hi,k):
    n=int(d*R);X=np.fft.rfft(rng.normal(size=n));q=np.fft.rfftfreq(n,1/R);X[(q<lo)|(q>hi)]=0;x=np.fft.irfft(X,n);return x/np.abs(x).max()*np.exp(-k*np.arange(n)/R)
def kick():
    t=np.arange(int(.22*R))/R;return np.sin(2*np.pi*(52*t+3.2*(1-np.exp(-28*t))))*np.exp(-15*t)
def slide(a,b,d,k=8):
    t=np.arange(int(d*R))/R;q=a*(b/a)**(t/d);return np.sin(2*np.pi*np.cumsum(q)/R)*np.exp(-k*t)*np.minimum(1,t/.004)
CH={'C':([67,72,76,79],36),'G':([67,71,74,79],43),'Am':([69,72,76,81],45),'F':([69,72,77,81],41)}
bars=['C','G','Am','F','C','G','F','G','C','G','Am','F','G','C','C']
E=.25;sw=lambda k:k*E+(.03 if k%2 else 0)
snap=noise(.09,1500,5200,55);sh=noise(.06,6500,15000,70)
for b,c in enumerate(bars):
    t0=b*2.0;ch,ro=CH[c];last=b==14
    for k,(g,up) in {0:(.9,0),2:(.75,0),3:(.5,1),5:(.55,1),6:(.75,0),7:(.45,1)}.items():
        if last and k:break
        for i,n in enumerate(ch[::-1] if up else ch): put(pluck(n,2.2 if last else .75),t0+sw(k)+i*(.03 if last else .011),.115*g,-.35,.25)
    if b>=2 and not last:
        for k,n in((0,ro),(3,ro+7 if ro<43 else ro-5),(4,ro),(6,ro+12 if ro<40 else ro)): put(bass(n),t0+sw(k),.27,0,.03)
        for k in(0,4): put(kick(),t0+k*E,.36,0,.02)
        for k in range(8): put(sh,t0+sw(k),.055 if k%2 else .03,.4,.1)
    if not last:
        for k in(2,6): put(snap,t0+k*E,.15 if b>=2 else .11,.12,.35)
put(bass(36,1.6),28,.3)
_=None
M=[[76,_,79,_,81,_,79,_],[74,_,79,_,74,_,_,_],
 [72,_,76,79,81,_,79,_],[81,79,76,_,77,_,74,_],[76,_,79,_,84,_,79,76],
 [74,_,79,_,83,_,79,_],[81,_,84,81,79,_,77,_],[74,76,79,_,83,_,_,_],
 [84,_,79,76,79,_,84,_],[83,_,79,_,86,_,83,_],[84,_,81,79,81,_,76,_],
 [77,_,81,_,84,_,81,_],[79,81,83,_,86,_,_,_],
 [84,_,79,_,76,79,84,_],[88,_,_,_,_,_,_,_]]
for b,l in enumerate(M):
    for k,n in enumerate(l):
        if n: put(mal(n),b*2+sw(k),.2,.25,.4); 
        if n and 8<=b<14 and k%4==0: put(mal(n-(3 if CH[bars[b]][1]==45 else 5)),b*2+sw(k),.08,.35,.4)
for i,n in enumerate([72,76,79,84,88,91]): put(bell(n,2),28+i*.06,.07,-.2+i*.1,.5)
# sounds that match the picture
put(slide(180,620,.28),.4,.2,.3)                                             # pop up
for t in(4,10,14,18,22,26): put(noise(.35,500,3000,9)*np.minimum(1,np.arange(int(.35*R))/(.12*R)),t,.07,0,.3)
tick=noise(.018,1800,6000,240)
for a,s in((4.7,'Slept really well'),(6.95,'Dentist Friday 3pm')):
    for i,c in enumerate(s):
        if c!=' ': put(tick,a+(i+1)*.05,.085+.02*(i%3),-.1,.05)
for t,n in((5.65,84),(7.95,86)): put(bell(n,.8),t,.09,.2,.4);put(bell(n+5,.9),t+.08,.09,.2,.4)
put(slide(300,900,.2,12),14.7,.14,.3)
for i,n in enumerate((84,86,91)): put(slide(500,1100,.09,20),19+i,.15,.2);put(bell(n,.9),19+i+.04,.1,.2,.4)
for i in range(3): put(slide(350+90*i,900+160*i,.13,15),22.5+i*.25,.15,.1+i*.2)
for t in(26.3,26.8): put(slide(180,620,.26),t,.17,.2)
ir=rng.normal(size=(2,int(1.1*R)))*np.exp(-5.5*np.arange(int(1.1*R))/R);ir[:,:200]=0
L=1<<int(np.ceil(np.log2(dry.shape[1]+ir.shape[1])))
mix=dry.copy()
for c in(0,1):
    y=np.fft.irfft(np.fft.rfft(wet[c],L)*np.fft.rfft(ir[c],L),L)[:mix.shape[1]];mix[c]+=y/np.sqrt((ir[c]**2).sum())*.55
mix=mix[:,:N];t=np.arange(N)/R;mix*=np.minimum(1,(D-t)/.6);mix-=mix.mean(1,keepdims=True)
mix=np.tanh(mix/np.percentile(np.abs(mix),99.9)*.95);mix*=.89/np.abs(mix).max()
w=wave.open(sys.argv[1],'wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(R);w.writeframes((mix.T*32767).astype('<i2').tobytes());w.close()
r=[np.sqrt((mix[:,int(a*R):int((a+2)*R)]**2).mean()) for a in range(0,30,2)];print('level per bar',np.round(r,3))
# tuning check: the plucked string against the note asked for
for m in(67,76,81):
    x=pluck(m,1.5);X=np.abs(np.fft.rfft(x*np.hanning(len(x)),1<<18));q=np.fft.rfftfreq(1<<18,1/R);z=(q>f(m)*.9)&(q<f(m)*1.1);print(m,'cents off',round(1200*np.log2(q[z][X[z].argmax()]/f(m)),1))
