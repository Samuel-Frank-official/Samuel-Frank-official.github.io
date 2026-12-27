"""Turns the finished layers into small grey pictures and writes js/pictures.js."""
import json
import cv2
from PIL import Image
from scene import HERE, load, np, os
SITE=os.environ.get("SITE",os.path.dirname(HERE))
D=SITE+"/img/render"
os.makedirs(D,exist_ok=True)
Q=84
out={}
def save(a,name,q=None,lossless=False):
    im=Image.fromarray(a).convert('L').convert('RGB')
    fn=f"{D}/{name}.webp"
    im.save(fn,lossless=lossless,quality=q or Q,method=6)
    return os.path.getsize(fn)
def code(L,scale):
    return np.clip((np.maximum(L,0)/scale)**(1/2.2)*255+.5,0,255).astype(np.uint8)
CAP={'bed':.7,'study':.7,'kitchen':.7,'living':.7,'alarm':4.5,'laptop':3.4,'telescope':5,'wheel':8,'server':3.6,'printer':2.6,'cellar':3,'moon':.6,'glow':5,'led':5,'light':1e9}
def layer(L,name,crop=True,top=99.97):
    s=float(min(CAP.get(name.split('-')[-1],1e9),max(1e-4,np.percentile(L[L>1e-6],top)*1.05 if (L>1e-6).any() else 1)))
    a=code(L,s)
    h,w=a.shape
    x0,y0,x1,y1=0,0,w,h
    if crop:
        m=cv2.GaussianBlur(a,(0,0),2)>7
        ys=np.where(m.any(1))[0]
        xs=np.where(m.any(0))[0]
        if len(ys):
            x0,y0,x1,y1=max(0,xs[0]-8),max(0,ys[0]-8),min(w,xs[-1]+9),min(h,ys[-1]+9)
        if (x1-x0)*(y1-y0)>.9*w*h:
            x0,y0,x1,y1=0,0,w,h
    b=save(a[y0:y1,x0:x1],name)
    r=[f"img/render/{name}.webp",round(s,4)]
    if (x0,y0,x1,y1)!=(0,0,w,h):
        r+=[int(x0),int(y0),int(x1-x0),int(y1-y0)]
    print(f"{name:18s} {b//1024:4d} KB scale {s:.3f} {r[2:]}")
    return r
def house():
    from house import W
    import tracker as T
    a=load('house')
    h,w,_=a.shape
    k=w/W
    R=[int(round(q*k)) for q in T.R]
    pad=max(4,int(12*k))
    names=['amb','moon']+[f'sun{i}' for i in range(9)]+['bed','study','kitchen','living','alarm','laptop','telescope','wheel','server','printer','cellar']
    L={n:layer(a[...,i],'house-'+n) for i,n in enumerate(names)}
    save(np.clip(a[...,-1]*255+.5,0,255).astype(np.uint8),'house-mask',90)
    ts=[load(f'tracker{i}') for i in range(9)]
    th,tw=ts[0].shape[:2]
    ts=[np.pad(t,((pad,pad),(pad,pad),(0,0)),mode='edge') for t in ts]
    at=lambda f:np.vstack([np.hstack([f(ts[r*3+c]) for c in range(3)]) for r in range(3)])
    T4={n:layer(at(lambda t:t[...,i]),'tracker-'+n,crop=False) for i,n in enumerate(['amb','moon','sun','glow'])}
    save(at(lambda t:np.clip(t[...,-1]*255+.5,0,255).astype(np.uint8)),'tracker-mask',90)
    return dict(w=w,h=h,mask="img/render/house-mask.webp",layers=L,tiles=dict(cols=3,pad=pad,x=R[0],y=R[1],w=tw,h=th,mask="img/render/tracker-mask.webp",layers=T4))
def simple(files,names,cut=1):
    L={}
    for f,ns in zip(files,names):
        a=load(f)
        a=a[:int(a.shape[0]*cut)]
        h,w,_=a.shape
        for i,n in ns.items():
            L[n]=layer(a[...,i] if not isinstance(i,tuple) else sum(a[...,j]*q for j,q in i),n)
    return dict(w=w,h=h,layers=L)
if __name__=="__main__":
    out['HOUSE']=house()
    out['LAMP']=simple(['lamp'],[{0:'lamp-key',1:'lamp-rim',2:'lamp-light'}],.955)
    out['BOARD']=simple(['board1','board0'],[{0:'board-usb',1:'board-usb-led'},{0:'board-solo',1:'board-solo-led'}])
    os.makedirs(SITE+"/js",exist_ok=True)
    with open(SITE+"/js/pictures.js","w") as f:
        f.write("/* Written by render/encode.py: one grey picture per lamp, its brightness and where it sits */\n")
        for k,v in out.items():
            f.write(f"const {k} = {json.dumps(v)};\n")
