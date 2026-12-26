"""Describes a scene and hands it to the tracer. y points up, z towards the viewer."""
import numpy as np, subprocess, os, struct, sys
HERE=os.path.dirname(os.path.abspath(__file__))
BUILD=os.path.join(HERE,"build")
os.makedirs(BUILD,exist_ok=True)
DRAFT="draft" in sys.argv # quick and noisy, half the size
BOX,SPH,CYL,CAP,RBOX,RCYL=range(6)
I=np.eye(3)
def rot(ax=0,ay=0,az=0):
    ax,ay,az=np.radians([ax,ay,az])
    cx,sx,cy,sy,cz,sz=np.cos(ax),np.sin(ax),np.cos(ay),np.sin(ay),np.cos(az),np.sin(az)
    return np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
class Scene:
    def __init__(s,layers):
        s.L=[f"layers {layers}"]
        s.nl=layers
        s.m={}
        s.tx={}
        s.T=np.eye(4)
        s.st=[]
    def push(s,t=(0,0,0),r=I,k=1.0):
        s.st.append(s.T.copy())
        M=np.eye(4)
        M[:3,:3]=r*k
        M[:3,3]=t
        s.T=s.T@M
    def pop(s):
        s.T=s.st.pop()
    def mat(s,name,kd=.5,ks=.04,rough=.5,metal=0,el=-1,e=0,etex=0,nocam=0,efunc=0):
        i=s.m.setdefault(name,len(s.m))
        s.L.append(f"mat {i} {kd} {ks} {rough} {metal} {el} {e} {etex} {nocam} {efunc}")
    def tex(s,name,a):
        a=np.asarray(a,np.float32)
        fn=f"{BUILD}/tex_{name}.bin"
        with open(fn,'wb') as f:
            f.write(struct.pack('ii',a.shape[1],a.shape[0]))
            f.write(a.tobytes())
        s.tx[name]=len(s.tx)
        s.L.append(f"tex {fn}")
    def prim(s,t,mat,c,h,r=I,bev=0,tex=None,face=2):
        k=np.linalg.norm(s.T[:3,0])
        R=(s.T[:3,:3]/k)@r
        c=s.T[:3,:3]@np.array(c,float)+s.T[:3,3]
        h=np.array(h,float)*k
        q=R.T.flatten()
        s.L.append(f"p {t} {s.m[mat]} {-1 if tex is None else s.tx[tex]} {face} {bev*k:.5g} "+" ".join(f"{x:.6g}" for x in [*c,*h,*q]))
    # box by corner + size
    def box(s,mat,x,y,z,w,h,d,bev=.15,**k):
        s.prim(BOX,mat,(x+w/2,y+h/2,z+d/2),(w/2,h/2,d/2),bev=bev,**k)
    def rbox(s,mat,x,y,z,w,h,d,r,rr=I):
        s.prim(RBOX,mat,(x+w/2,y+h/2,z+d/2),(w/2,h/2,d/2),bev=min(r,w/2*.99,h/2*.99,d/2*.99),r=rr)
    def cyl(s,mat,c,rad,h,r=I,top=None,bev=0,**k):
        s.prim(CYL,mat,c,(rad,h/2,rad if top is None else top),r=r,bev=bev,**k)
    def sph(s,mat,c,rad):
        s.prim(SPH,mat,c,(rad,rad,rad))
    def rod(s,mat,a,b,rad):
        a=np.array(a,float)
        b=np.array(b,float)
        d=b-a
        l=np.linalg.norm(d)
        if l<1e-6:
            return s.sph(mat,a,rad)
        y=d/l
        x=np.cross(y,[0,0,1.])
        if np.linalg.norm(x)<1e-3:
            x=np.cross(y,[1.,0,0])
        x/=np.linalg.norm(x)
        z=np.cross(x,y)
        s.prim(CAP,mat,(a+b)/2,(rad,l/2,rad),r=np.array([x,y,z]).T)
    def cable(s,mat,pts,rad,n=10): # Catmull-Rom through the points
        p=[np.array(q,float) for q in pts]
        p=[2*p[0]-p[1]]+p+[2*p[-1]-p[-2]]
        prev=None
        for i in range(1,len(p)-2):
            for j in range(n+1):
                t=j/n
                q=.5*((2*p[i])+(-p[i-1]+p[i+1])*t+(2*p[i-1]-5*p[i]+4*p[i+1]-p[i+2])*t*t+(-p[i-1]+3*p[i]-3*p[i+1]+p[i+2])*t**3)
                if prev is not None and np.linalg.norm(q-prev)>1e-6:
                    s.rod(mat,prev,q,rad)
                prev=q
    def light(s,t,l,p,u=(0,0,0),v=(0,0,0),r=0,e=1,clip=None):
        lo,hi=((-1e9,)*3,(1e9,)*3) if clip is None else clip
        if clip is not None:
            a=np.array([s.T[:3,:3]@np.array(q,float)+s.T[:3,3] for q in clip])
            lo,hi=a.min(0),a.max(0)
        k=np.linalg.norm(s.T[:3,0])
        R=s.T[:3,:3]
        if t!=0:
            p=R@np.array(p,float)+s.T[:3,3]
            u=R@np.array(u,float)
            v=R@np.array(v,float)
            r=r*k
        s.L.append(f"l {t} {l} "+" ".join(f"{x:.6g}" for x in [*p,*u,*v,r,e,*lo,*hi,0]))
    def area(s,l,p,t,w,h,e,clip=None,seen=None):
        p=np.array(p,float)
        f=np.array(t,float)-p
        f/=np.linalg.norm(f)
        x=np.cross([0,1,0],f)
        if np.linalg.norm(x)<1e-3:
            x=np.array([1.,0,0])
        x/=np.linalg.norm(x)
        y=np.cross(f,x)
        s.light(1,l,p,x*w/2,y*h/2,e=e,clip=clip)
        if seen:
            s.mat(seen,0,0,1,el=l,e=e,nocam=1)
            s.prim(BOX,seen,p-f*.5,(w/2,h/2,.2),r=np.array([x,y,f]).T)
    def env(s,l,top,hor,bot):
        s.L.append(f"env {l} {top} {hor} {bot}")
    def cam(s,eye,target,fovy,aspect,lens=0,up=(0,1,0)):
        e=np.array(eye,float)
        t=np.array(target,float)
        f=t-e
        d=np.linalg.norm(f)
        f/=d
        x=np.cross(f,up)
        x/=np.linalg.norm(x)
        y=np.cross(x,f)
        h=2*d*np.tan(np.radians(fovy)/2)
        w=h*aspect
        o=t-x*w/2-y*h/2
        s.window(e,o,x*w,y*h,lens)
        s.view=(e,o,x*w,y*h,f)
    def window(s,e,o,u,v,lens=0):
        s.L.append("cam "+" ".join(f"{q:.7g}" for q in [*e,*o,*u,*v,lens]))
def render(s,name,W,H,spp,crop=None,it=4,sl=4.0):
    open(f"{BUILD}/{name}.txt","w").write("\n".join(s.L)+"\n")
    a=[f"{BUILD}/tracer",f"{BUILD}/{name}.txt",f"{BUILD}/{name}.raw",str(W),str(H),str(spp)]+([str(q) for q in crop] if crop else [])
    subprocess.run(a,check=True)
    subprocess.run([f"{BUILD}/denoise",f"{BUILD}/{name}.raw",f"{BUILD}/{name}.dn",str(it),str(sl)],check=True)
    return load(name)
def load(name,ext="dn"):
    with open(f"{BUILD}/{name}.{ext}","rb") as f:
        w,h,c=struct.unpack('iii',f.read(12))
        return np.fromfile(f,np.float32).reshape(h,w,c)
