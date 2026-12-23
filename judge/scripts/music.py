# Composes the night music. Everything wraps around, so each track loops without a seam.
# Run: pip install numpy scipy, then python3 scripts/music.py OUT_FOLDER, then turn each .wav into public/music/*.mp3 with: ffmpeg -i rain.wav -b:a 96k rain.mp3
import sys, wave, numpy as np
from scipy import signal
SR=44100
out=sys.argv[1]
f=lambda m:440*2**((m-69)/12)

class Track:
    def __init__(s,bpm,beats,seed):
        s.beat=60/bpm; s.n=int(round(beats*s.beat*SR)); s.rng=np.random.default_rng(seed)
        s.dry=np.zeros((2,s.n),np.float32); s.wet=np.zeros((2,s.n),np.float32)
    def add(s,x,beat,gain=1,pan=0,send=.3):
        i=(int(beat*s.beat*SR)+np.arange(len(x)))%s.n
        for ch,g in ((0,np.cos((pan+1)*np.pi/4)),(1,np.sin((pan+1)*np.pi/4))):
            y=(x*gain*g).astype(np.float32); np.add.at(s.dry[ch],i,y); np.add.at(s.wet[ch],i,y*send)
    def noise(s,shape,gain,swell=0,cycles=3):
        """Steady noise with the given spectrum (Hz -> level). It hides taps, so it never drops out."""
        fr=np.fft.rfftfreq(s.n,1/SR); a=shape(np.maximum(fr,1))
        t=np.arange(s.n)/s.n
        for ch in range(2):
            x=np.fft.irfft(a*np.exp(2j*np.pi*s.rng.random(len(fr))),s.n); x/=x.std()
            m=1+swell*(.6*np.sin(2*np.pi*cycles*t+ch*.7)+.4*np.sin(2*np.pi*(2*cycles+1)*t+ch))
            s.dry[ch]+=(x*m*gain).astype(np.float32)
    def done(s,secs,name):
        k=int(secs*2.2*SR); t=np.arange(k)/SR
        y=[]
        for ch in range(2):
            ir=s.rng.standard_normal(k)*np.exp(-6.9*t/secs)*np.minimum(t/.02,1)
            ir=signal.sosfilt(signal.butter(2,[180,5000],'band',fs=SR,output='sos'),ir); ir/=np.sqrt((ir**2).sum())
            w=np.fft.irfft(np.fft.rfft(s.wet[ch],s.n)*np.fft.rfft(ir,s.n),s.n)
            y.append(s.dry[ch]+w)
        y=np.array(y); y/=np.sqrt((y**2).mean())
        y=np.tanh(y*.13)
        # One extra second on both sides: MP3 adds silence at the ends, the player loops inside it.
        y=np.concatenate([y[:,-SR:],y,y[:,:SR]],1)
        with wave.open(f'{out}/{name}.wav','wb') as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y.T*32767*.98).clip(-32767,32767).astype('<i2').tobytes())
        print(name,s.n/SR, 'peak',abs(y).max())

def env(n,a,r):
    t=np.arange(n)/SR; d=n/SR
    return np.sin(np.minimum(t/a,1)*np.pi/2)**2*np.sin(np.minimum((d-t)/r,1).clip(0)*np.pi/2)**2
def pad(note,secs,rng,bright=6,a=2.,r=3.):
    n=int(secs*SR); t=np.arange(n)/SR; x=np.zeros(n)
    for det in (-.07,.0,.06):
        for h in range(1,bright+1):
            x+=np.sin(2*np.pi*f(note+det)*h*t+rng.random()*6.28+.4*np.sin(2*np.pi*(.11+.03*h)*t))/h**1.5
    return x*env(n,a,r)/4
def piano(note,secs=5):
    n=int(secs*SR); t=np.arange(n)/SR; x=np.zeros(n)
    for h in range(1,9):
        fr=f(note)*h*np.sqrt(1+.0004*h*h)
        if fr<9000: x+=np.sin(2*np.pi*fr*t)*np.exp(-t*(.7+.45*h))/h**1.3
    return x*np.minimum(t/.006,1)*np.minimum((secs-t)/.3,1)
def bell(note,secs=8):
    n=int(secs*SR); t=np.arange(n)/SR; x=np.zeros(n)
    for r,g,d in ((.5,.5,.35),(1,1,.5),(1.19,.6,.7),(1.5,.35,.9),(2,.6,1.1),(2.74,.3,1.8),(3.76,.18,2.6)):
        x+=g*np.sin(2*np.pi*f(note)*r*t)*np.exp(-t*d)
    return x*np.minimum(t/.004,1)*np.minimum((secs-t)/.5,1)
def pluck(note,secs,rng):
    # Karplus-Strong string
    p=int(round(SR/f(note))); n=int(secs*SR); burst=np.zeros(n); burst[:p]=signal.lfilter([.4],[1,-.6],rng.uniform(-1,1,p))
    a=np.zeros(p+2); a[0]=1; a[p]=-.4985; a[p+1]=-.4985
    return signal.lfilter([1],a,burst)*np.minimum((secs-np.arange(n)/SR)/.3,1)
def drum(fr,secs=1.2,click=.15,rng=None):
    n=int(secs*SR); t=np.arange(n)/SR
    x=np.sin(2*np.pi*(fr*t+fr*.06*(1-np.exp(-t*30))*1.5))*np.exp(-t*5)
    x+=.35*np.sin(2*np.pi*fr*2.3*t)*np.exp(-t*11)
    return x+click*rng.standard_normal(n)*np.exp(-t*70)
def bow(note,secs,rng,a=.03):
    n=int(secs*SR); t=np.arange(n)/SR
    x=sum(signal.sawtooth(2*np.pi*f(note+d)*t+rng.random()*6) for d in (-.05,.06))
    x=signal.sosfilt(signal.butter(2,[160,2600],'band',fs=SR,output='sos'),x)
    return x*env(n,a,secs*.6)
band=lambda lo,hi,tilt:(lambda x:(x/1000)**tilt/np.sqrt(1+(lo/x)**6)/np.sqrt(1+(x/hi)**6))

def rain():
    s=Track(60,64,1)
    s.noise(band(500,9000,-.45),.62,.07)
    s.noise(band(90,400,-.5),.22,.15,2)
    for _ in range(1500): # single drops
        n=int(.03*SR); t=np.arange(n)/SR
        s.add(np.sin(2*np.pi*s.rng.uniform(1500,5200)*t)*np.exp(-t*s.rng.uniform(120,300))*np.minimum(t/.001,1),s.rng.random()*64,.35*s.rng.random()**2,s.rng.uniform(-.9,.9),.3)
    for i,ch in enumerate([(45,57,60,64),(41,53,57,60),(38,53,57,62),(40,52,56,59)]*2):
        for k,m in enumerate(ch): s.add(pad(m,11,s.rng,5),i*8-1,.36 if k else .4,(k-1.5)/3,.7)
    for b,m in [(0,76),(2,72),(3.5,71),(5,69),(9,72),(11,69),(13,65),(16,74),(18.5,69),(21,65),(24,71),(26,68),(28.5,64),(32,76),(33,77),(35,72),(37,69),(41,69),(42,72),(45,77),(48,74),(50,77),(52.5,69),(56,68),(58,71),(60.5,64)]:
        s.add(piano(m),b,.75,.2*np.sin(b),.8)
    s.done(3.2,'rain')

def wind():
    s=Track(60,64,2)
    s.noise(band(300,3500,-.7),.5,.22,3); s.noise(band(1800,8000,-.3),.3,.12,5)
    n=int(.9*SR); t=np.arange(n)/SR
    for c,(fr,pan) in enumerate(((4300,-.6),(4650,.7),(3900,.1))): # crickets
        chirp=np.sin(2*np.pi*fr*t)*np.clip(np.sin(2*np.pi*(17+c)*t),0,1)**2*env(n,.12,.3)
        for b in np.arange(c*.45,64,1.6+[0,.4,0][c]*0): s.add(chirp,b,.3*s.rng.uniform(.6,1),pan,.2)
    for i,ch in enumerate([(38,50,57,65),(36,48,55,64),(34,46,53,62),(33,45,57,61)]*2):
        for k,m in enumerate(ch): s.add(pad(m,11.5,s.rng,4),i*8-1.5,.42,(k-1.5)/3,.7)
    def flute(note,secs):
        n=int(secs*SR); t=np.arange(n)/SR; v=.12*np.sin(2*np.pi*4.8*t)*np.minimum(t/1.,1)
        ph=2*np.pi*np.cumsum(f(note+v))/SR
        air=signal.sosfilt(signal.butter(2,[f(note)*.9,f(note)*3],'band',fs=SR,output='sos'),s.rng.standard_normal(n))
        return (np.sin(ph)+.28*np.sin(2*ph)+.1*np.sin(3*ph)+.12*air)*env(n,.18,.7)
    for b,m,d in [(1,69,3),(4,74,1.5),(5.5,72,3.5),(10,67,2),(12,69,4),(18,70,2),(20,69,1.5),(21.5,65,4),(26,64,2),(28,61,1.5),(29.5,64,3),(34,74,3),(37,77,1.5),(38.5,76,3),(43,72,2),(45,67,4),(50,65,2),(52,70,1.5),(53.5,69,4),(58,64,2),(60,61,3.5)]:
        s.add(flute(m,d+.6),b,.42,-.15,.9)
    s.done(3.8,'forest')

def castle():
    s=Track(72,96,3)
    s.noise(band(700,8000,-.5),.42,.1,4)
    ch=[(45,57,60,64),(45,57,60,65),(45,56,59,64),(45,57,60,64),(41,53,57,60),(38,53,57,62),(40,52,56,62),(40,52,56,59)]
    for i in range(24):
        c=ch[(i%8)]
        for k,m in enumerate(c): s.add(pad(m,4.8,s.rng,7,1.2,1.6),i*4-.4,.24,(k-1.5)/3,.5)
        for j,k in enumerate((0,2,1,3,2,1,3,2)): # quiet strings, always moving
            s.add(bow((c[k] if k else c[1])+12,.42,s.rng),i*4+j*.5,(.5 if j%4==0 else .34),.45 if j%2 else -.45,.5)
        hat=s.rng.standard_normal(int(.09*SR)); hat=signal.sosfilt(signal.butter(2,4500,'high',fs=SR,output='sos'),hat)*np.exp(-np.arange(len(hat))/SR*45)
        for j in range(16): s.add(hat,i*4+j*.25,.3 if j%4==2 else .17,.3,.15)
        s.add(drum(62,rng=s.rng),i*4,1.1,0,.4); s.add(drum(62,rng=s.rng),i*4+.6,.7,0,.4)
        if i%4==0: s.add(bell([57,53,52][i//4%3]),i*4,.5,.2,.9)
    s.done(3,'castle')

def fire():
    s=Track(66,88,4)
    s.noise(band(400,7500,-.6),.45,.12,5)
    for _ in range(1700): # crackle: tiny knocks, much like tapping on glass
        n=int(s.rng.uniform(.004,.03)*SR); x=s.rng.standard_normal(n)*np.exp(-np.arange(n)/n*5)
        s.add(signal.lfilter([1],[1,-.4],x),s.rng.random()*88,1.1*s.rng.random()**3+.08,s.rng.uniform(-.6,.6),.15)
    scale=[45,48,50,52,55,57,60,62,64,67,69]
    for i in range(11):
        for m in ((33,45,52),(31,43,50),(36,48,55),(33,45,52))[i%4]: s.add(pad(m,10,s.rng,8,2,3),i*8-1,.42,0,.5)
    for i in range(22):
        for b,g in ((0,1),(1.5,.55),(2,.8),(3.25,.4),(3.5,.5)): s.add(drum(78 if b in(0,2) else 104,.9,.25,s.rng),i*4+b,g*.95,-.2,.35)
    k=5
    for i in range(22):
        for b in ((0,.75,1.5,2.5,3),(0,1,1.5,2.75))[i%2]:
            k=int(np.clip(k+s.rng.choice([-2,-1,-1,1,1,2]),0,10)); 
            if i%11==0 and b==0:k=5
            s.add(pluck(scale[k]+12,2.6,s.rng),i*4+b,.95,.25,.5)
    s.done(1.8,'campfire')
for g in (rain,wind,castle,fire): g()
