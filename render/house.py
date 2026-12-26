import cv2
from PIL import Image, ImageDraw
from scene import BOX, CYL, DRAFT, RBOX, RCYL, Scene, np, render, rot
AMB,MOON,SUN,BED,STUDY,KITCHEN,LIVING,ALARM,AGENTS,EPH,WHEEL,HOME,PRINT,CELLAR=0,1,2,11,12,13,14,15,16,17,18,19,20,21
NL=22
Z=-44.8
PX=8.5
X0,X1,Y0,Y1=-58,158,-30,92
W=int((X1-X0)*PX)
H=int((Y1-Y0)*PX)
EYE=(48.5,34,330)
def sundir(i): # nine places from sunrise to sunset
    f=i/8
    a=np.radians(-74+148*f)
    e=np.radians(11+30*np.sin(np.pi*f))
    return (np.sin(a)*np.cos(e),np.sin(e),(.42+.58*np.cos(a))*np.cos(e))
def angle(i):
    return -50+100*i/8
def wood(w,h,n,seed=3):
    r=np.random.default_rng(seed)
    a=np.ones((h,w),np.float32)
    k=h//n
    for i in range(n):
        off=r.integers(0,w)
        base=np.repeat(r.uniform(.8,1.05,w//160+2),160)[:w+160]
        row=np.roll(base,off)[:w]
        g=cv2.GaussianBlur(r.normal(0,1,(k,w)).astype(np.float32),(0,0),9,sigmaY=.8)*.35
        a[i*k:(i+1)*k]=row+g
        a[i*k:i*k+2]*=.55
    return np.clip(a,.3,1.2)
def materials(s):
    s.mat('wall',.60,.02,.85)
    s.mat('ceil',.68,.02,.9)
    s.mat('cut',.86,.03,.7)
    s.mat('floor',.34,.04,.42)
    s.mat('stone',.30,.03,.7)
    s.mat('roof',.07,.04,.5)
    s.mat('ground',.17,.02,.9)
    s.mat('earth',.055,.02,.9)
    s.mat('base',.09,.03,.7)
    s.mat('white',.74,.04,.4)
    s.mat('grey',.38,.04,.5)
    s.mat('dim',.16,.04,.5)
    s.mat('dark',.045,.045,.38)
    s.mat('black',.015,.05,.3)
    s.mat('oak',.27,.04,.45)
    s.mat('cloth',.50,.02,.95)
    s.mat('sofa',.20,.02,.95)
    s.mat('metal',0,.62,.32,metal=1)
    s.mat('tree',.30,.02,.95)
    s.mat('fur',.72,.02,.95)
    s.mat('sky',.02,.05,.12,el=AMB,e=1.05)
    s.mat('glass',.012,.06,.12)
def window(s,x,y,w,h):
    s.box('white',x-.7,y-.7,Z,w+1.4,h+1.4,.5)
    s.box('sky',x,y,Z+.25,w,h,.32,bev=0)
    s.box('white',x+w/2-.3,y,Z+.4,.6,h,.4)
    s.box('white',x-1,y-1.3,Z,w+2,.7,1.6)
def lamp(s,name,l,x,top,e,clip,z=-20,drop=5.2):
    s.rod('black',(x,top,z),(x,top-drop,z),.09)
    s.cyl('dark',(x,top-drop-1.1,z),3.4,2.4,top=.9,bev=.15)
    s.mat(name,.7,.02,.5,el=l,e=e*1.15)
    s.sph(name,(x,top-drop-2.75,z),1.1)
    s.light(2,l,(x,top-drop-2.75,z),r=1.14,e=e,clip=clip)
def books(s,x,y,z,w,seed,d=2.2):
    r=np.random.default_rng(seed)
    q=x
    while q<x+w:
        t=r.uniform(.45,.95)
        h=r.uniform(2.6,4.2)
        s.box(['white','grey','dim','dark','cloth'][r.integers(5)],q,y,z,t,h,d,bev=.06)
        q+=t+.04
def shell(s):
    s.tex('wood',wood(1400,700,14))
    T=1.5
    for y,m in ((46.9,'floor'),(22.9,'floor'),(-1.4,'floor'),(-25.6,'stone')):
        s.box('ceil',0,y,-46,97,1.2,45.9,bev=0)
        if m=='floor':
            s.prim(BOX,'floor',(48.5,y+1.35,-23),(48.5,.15,22.95),tex='wood',face=1)
        else:
            s.box(m,0,y+1.2,-46,97,.4,45.9,bev=0)
        s.box('cut',-.0,y,-.1,97,1.5 if m=='floor' else 1.6,.35,bev=.08)
    for x in (0,95.5,47.75):
        lo=-25.6 if x!=47.75 else 0
        s.box('wall',x,lo,-46,T,48.4-lo,45.9,bev=0)
        s.box('cut',x,lo,-.1,T,48.4-lo,.36,bev=.08)
    s.box('wall',0,0,-46,97,48.4,1.2,bev=0)
    s.box('stone',0,-25.6,-46,97,25.6,1.2,bev=0)
    for x in (1.5,49.25): # skirting boards
        for y in (.25,24.4):
            s.box('white',x,y,Z,46.2,1.1,.35,bev=.05)
    # roof
    a=34.2
    L=66.6
    n=np.radians(a)
    for sg in (1,-1):
        cx=48.5-sg*(54.6/2)
        cy=47.2+37.1/2
        R=rot(0,0,sg*a)
        o=np.array([-sg*np.sin(n),np.cos(n),0])*1.2
        s.prim(BOX,'roof',(cx+o[0]*1.9,cy+o[1]*1.9,-23.2),(L/2+.6,.45,26.4),r=R,bev=.12)
        s.prim(BOX,'ceil',(cx+o[0]*.9,cy+o[1]*.9,-23.5),(L/2,.75,23.4),r=R,bev=0)
        s.prim(BOX,'cut',(cx+o[0]*.95,cy+o[1]*.95,.1),(L/2,.78,.18),r=R,bev=.08)
        for i in range(17):
            s.prim(BOX,'roof',(cx+o[0]*2.3+np.cos(n)*(i-8)*4,cy+o[1]*2.3+sg*np.sin(n)*(i-8)*4,-23.2),(.12,.12,26.4),r=R)
    for i in range(37):
        y=48.4+i
        w=(84-y)*1.4695+1.3
        s.box('wall',48.5-w,y,-46,2*w,1.02,1.2,bev=0)
    s.prim(BOX,'roof',(48.5,86.3,-23.2),(1.5,1.5,26.6),r=rot(0,0,45),bev=.12)
    s.prim(BOX,'cut',(48.5,84.6,.1),(1.25,1.25,.16),r=rot(0,0,45),bev=.05)
    s.box('cut',47.6,81.0,-.1,1.8,3.2,.3,bev=.05)
    s.box('ceil',47.6,81.4,-46,1.8,2.6,45.9,bev=0)
    for x in (17,80):
        s.box('oak',x-.6,48.4,-44,1.2,(84.5-48.4)-abs(x-48.5)*.68-2.6,1.2)
    s.box('oak',17,62.2,-44,63,1.2,1.2)
def plate(s):
    for x,w in ((-54,54),(97,57)):
        s.box('ground',x,-1.2,-66,w,1.2,66.1,bev=.1)
        s.box('earth',x,-3.2,-66,w,2.0,66.1,bev=.1)
        s.box('cut',x,-.42,-.1,w,.42,.34,bev=.06)
    s.box('ground',-1,-1.2,-66,99,1.2,20)
def tree(s,x,z,h,r,seed):
    q=np.random.default_rng(seed)
    s.rod('oak',(x,0,z),(x,h-r*.6,z),.45)
    s.sph('tree',(x,h,z),r)
    for i in range(26):
        d=q.normal(size=3)
        d/=np.linalg.norm(d)
        s.sph('tree',(x+d[0]*r*.62,h+d[1]*r*.62,z+d[2]*r*.62),r*q.uniform(.38,.52))
def bedroom(s):
    y=24.4
    clip=((1.5,y-.2,-46),(47.7,46.95,.4))
    window(s,14,y+9.5,12,9)
    lamp(s,'bulb1',BED,24,46.9,34,clip)
    s.box('oak',2,y,-40,1.3,11,25)
    s.box('oak',3,y+1.6,-39.4,25,2,23.8)
    [s.box('oak',a,y,b,1,2,1) for a in (4,26.4) for b in (-39,-17)]
    s.rbox('white',3.4,y+3.4,-39,24.2,3.6,23,1.2)
    s.rbox('cloth',11,y+4.2,-39.8,17.4,3.7,24.6,1.5)
    s.rbox('cloth',10,y+6.7,-39.6,4.2,1.7,24.2,.8)
    for z in (-38,-27):
        s.rbox('white',4,y+6.4,z,5.4,2.6,9.6,1.2,rr=rot(0,0,-14))
    s.prim(RCYL,'cloth',(36,y+.25,-13),(8.5,.3,0),bev=.25)
    s.box('oak',32,y+1,-40,12,6.4,11)
    [s.box('dark',32.5+i*5.7,y+1.7,-29,5.2,5,.3) for i in (0,1)]
    [s.box('black',a,y,b,.7,1.2,.7) for a in (32.5,42.7) for b in (-39.5,-30)]
    # alarm clock, larger than life so it can be seen
    c=(38,y+7.4,-34.4)
    s.prim(RCYL,'black',(c[0],c[1]+1.55,c[2]),(2.75,1.55,2.56),bev=.15)
    s.cyl('dark',(c[0],c[1]+1.8,c[2]+2.8),.8,.5,r=rot(90),bev=.1)
    s.cyl('black',(c[0],c[1]+3.3,c[2]),2.5,.5,top=2.1)
    s.mat('shade',.6,.03,.5,el=ALARM,e=6.5)
    s.prim(RCYL,'shade',(c[0],c[1]+5.4,c[2]),(3.0,1.9,0),bev=.4)
    for d in ((0,0,1),(1,0,0),(-1,0,0),(0,0,-1)):
        p=np.array(c)+np.array([0,5.4,0])+np.array(d)*3.1
        s.area(ALARM,p,p+np.array(d),4.4,3.4,8.0,clip=clip)
    s.area(ALARM,(c[0],c[1]+7.4,c[2]),(c[0],c[1]+9,c[2]),4.6,4.6,8.0,clip=clip)
    s.box('dark',30,y+11,Z,6.4,8.4,.5)
    s.box('cloth',30.7,y+11.7,Z+.1,5,7,.45)
    books(s,40.9,y+7.4,-39,2.2,4)
def study(s):
    y=24.4
    clip=((49.2,y-.2,-46),(95.6,46.95,.4))
    window(s,56,y+11.5,9,7.5)
    lamp(s,'bulb2',STUDY,66,46.9,34,clip)
    s.box('oak',53,y+9.2,-41,27,.9,17)
    [s.box('black',a,y,b,.7,9.2,.7) for a in (53.4,78.8) for b in (-40.5,-25)]
    s.box('white',72,y+2,-40,7,7.2,13)
    [s.box('grey',72.3,y+2.4+i*2.25,-27,6.4,2,.25) for i in range(3)]
    # laptop
    im=Image.new('F',(400,260),.10)
    d=ImageDraw.Draw(im)
    r=np.random.default_rng(2)
    for i in range(9):
        x=26+[0,1,1,2,2,1,0,1,1][i]*24
        for k in range(r.integers(2,5)):
            w=r.integers(24,80)
            d.rounded_rectangle([x,24+i*25,x+w,35+i*25],5,fill=1.)
            x+=w+12
    s.tex('code',np.asarray(im))
    s.mat('screen',.02,.05,.15,el=AGENTS,e=5,etex=1)
    s.rbox('metal',61.2,y+10.1,-35,11,.5,7.4,.2)
    R=rot(-12)
    s.push((66.7,y+10.6,-35.2),R)
    s.rbox('metal',-5.6,0,-.45,11.2,7.4,.5,.2)
    s.prim(BOX,'screen',(0,3.75,.1),(5.2,3.35,.04),tex='code',face=2)
    s.pop()
    s.area(AGENTS,(66.7,y+14.3,-34.6),(66.7,y+13,-20),10,6.4,3.0,clip=clip)
    s.cyl('white',(76.5,y+11.1,-31),.9,1.9,bev=.1)
    books(s,54,y+10.1,-40,5.5,9)
    # chair, seen from the side
    s.push((53.8,y,-13),rot(0,-68,0),.92)
    s.cyl('black',(0,3,0),.5,6)
    [s.rod('black',(0,.9,0),(np.cos(a)*3.8,.5,np.sin(a)*3.8),.32) for a in np.arange(5)*1.2566]
    s.rbox('dim',-3.6,6,-3.6,7.2,1.4,7.2,.6)
    s.rbox('dim',-3.5,8.4,3.0,7,8,1.2,.55,rr=rot(8))
    s.pop()
    s.box('oak',69,y+16.6,Z,10,.6,3.4)
    books(s,69.4,y+17.2,Z+.4,8.6,12,2.6)
    # 3D printer
    s.box('white',82,y,-39,12.4,8.4,14)
    [s.box('grey',82.4+i*5.9,y+.6,-25,5.7,7.4,.25) for i in (0,1)]
    s.box('dark',82.6,y+8.4,-38,11.2,1.5,11.6)
    s.rbox('metal',83.7,y+10.6,-37,9,.5,9,.15)
    [s.box('metal',a,y+9.9,-33,.8,11.6,.8) for a in (82.8,92.8)]
    s.box('metal',82.8,y+21,-33,10.8,.8,.8)
    s.box('metal',83.2,y+17.2,-32.5,10,.7,.7)
    s.box('dark',87.2,y+16,-32.6,2.6,2.6,2)
    s.cyl('metal',(88.5,y+15.7,-31.6),.3,.7)
    s.cyl('dim',(88.2,y+23.2-1.0,-32.6),2.0,1.2,r=rot(90,0,0),bev=.1)
    s.mat('part',.5,.03,.5,el=PRINT,e=2.6)
    s.prim(RCYL,'part',(88.4,y+13.1,-32.2),(2.1,2.25,0),bev=.3)
    s.mat('tip',.5,.03,.5,el=PRINT,e=9)
    s.sph('tip',(88.5,y+15.35,-31.6),.35)
    for d in ((0,.15,1),(1,0,0),(-1,0,0)):
        p=np.array([88.4,y+13.4,-32.2])+np.array(d)*2.4
        s.area(PRINT,p,p+np.array(d),3.4,4,5.5,clip=clip)
def kitchen(s):
    y=.2
    clip=((1.5,y-.3,-46),(47.7,22.95,.4))
    lamp(s,'bulb3',KITCHEN,36,22.9,32,clip)
    n=700
    im=Image.new('F',(n,n),.05)
    d=ImageDraw.Draw(im)
    for i in range(12):
        d.pieslice([6,6,n-6,n-6],i*30,(i+1)*30,fill=.80 if i%2 else .07)
    for i in range(12):
        a=np.radians(i*30)
        d.line([n/2,n/2,n/2+np.cos(a)*n/2,n/2+np.sin(a)*n/2],fill=.5,width=3)
    s.tex('wheel',np.asarray(im))
    s.mat('wheel',1,.045,.3)
    c=(13.5,y+12.2,Z+1.6)
    R=rot(90)
    s.mat('halo',.5,.03,.5,el=WHEEL,e=7)
    s.cyl('halo',(c[0],c[1],Z+.8),8.55,.5,r=R)
    s.cyl('metal',(c[0],c[1],c[2]),8.2,.8,r=R,bev=.2)
    s.cyl('wheel',(c[0],c[1],c[2]+.25),7.7,.6,r=R,tex='wheel')
    s.cyl('metal',(c[0],c[1],c[2]+.7),1.1,.9,r=R,bev=.25)
    s.prim(CYL,'black',(c[0],c[1]+8.1,c[2]+.6),(.95,1.1,.05),r=rot(0,0,180))
    for i in range(12):
        a=np.radians(i*30)
        u=np.array([np.cos(a),np.sin(a),0])
        p=np.array([c[0],c[1],Z+1.4])+u*8.9
        s.area(WHEEL,p,p+u*.7+np.array([0,0,-.7]),3.6,.8,20,clip=clip)
    p=(c[0],c[1]+1,Z+16)
    s.area(WHEEL,p,c,2,2,7,clip=((4,y+2,-46),(23,22.9,-42.6)))
    s.prim(RCYL,'oak',(13,y+8.4,-19),(7.6,.45,0),bev=.2)
    s.cyl('black',(13,y+4,-19),.5,8)
    s.prim(RCYL,'black',(13,y+.35,-19),(4,.35,0),bev=.2)
    for x,a in ((3.5,90),(22.5,-90)):
        s.push((x,y,-19),rot(0,a,0))
        s.rbox('dim',-2.8,5,-2.8,5.6,.8,5.6,.35)
        s.rbox('dim',-2.8,6.4,-3.2,5.6,6.6,.7,.3)
        [s.rod('black',(q,0,w),(q*.85,5,w*.85),.22) for q in (-2.6,2.6) for w in (-2.6,2.6)]
        s.pop()
    s.prim(RCYL,'white',(13.4,y+9.5,-19),(2.4,.7,0),bev=.5)
    [s.sph('grey',(13.4+q,y+10.6,-19+w),.95) for q,w in ((-1,.3),(.9,.5),(0,-1),(.1,.9))]
    s.box('white',27,y+1,-44.8,20.5,8.6,12)
    s.box('black',27,y,-44.8,20.5,1,11)
    [s.box('grey',27.2+i*5.1,y+1.3,-32.8,4.8,8,.25) for i in range(4)]
    [s.box('black',28+i*5.1,y+8.3,-32.4,3.2,.2,.35) for i in range(4)]
    s.box('dark',26.8,y+9.6,-45,20.9,.7,12.8)
    s.box('white',27,y+16.2,-44.8,8,5.6,6)
    s.box('metal',36,y+15.6,-44.8,6.4,1.2,7)
    s.box('metal',38,y+16.8,-44.8,2.4,6,3)
    s.box('white',43,y+16.2,-44.8,4.6,5.6,6)
    s.cyl('metal',(39.2,y+11.9,-38.5),2.5,2.9,bev=.2)
    s.cyl('metal',(39.2,y+13.45,-38.5),2.6,.3,bev=.1)
    s.sph('black',(39.2,y+13.9,-38.5),.35)
    s.cyl('dim',(30.4,y+11.4,-38),1.1,2.4,bev=.15)
    s.cyl('white',(33,y+11,-39),.9,1.5,bev=.1)
def living(s):
    y=.2
    clip=((49.2,y-.3,-46),(95.6,22.95,.4))
    window(s,83,y+10.2,9.5,8)
    lamp(s,'bulb4',LIVING,66,22.9,32,clip,z=-17)
    s.rbox('sofa',52,y+1.4,-41,25,4.2,14.5,.8)
    s.rbox('sofa',52,y+3,-43,25,9.4,4.5,1.3)
    [s.rbox('sofa',a,y+1.4,-41.5,3.3,7.4,15.4,1.1) for a in (51,74.7)]
    [s.rbox('sofa',54.4+i*6.75,y+5,-39,6.6,2.6,12.6,.9) for i in range(3)]
    s.rbox('white',55,y+7.4,-37.4,5,4.8,1.9,.9,rr=rot(-14,0,8))
    s.rbox('dim',70,y+7.4,-37.4,4.8,4.6,1.9,.9,rr=rot(-14,0,-9))
    [s.box('black',a,y,b,.7,1.5,.7) for a in (52.5,75.8) for b in (-41,-28)]
    s.prim(RCYL,'cloth',(65,y+.25,-15),(13,.3,0),bev=.25)
    s.prim(RCYL,'oak',(65,y+4.2,-15),(5.6,.4,0),bev=.2)
    [s.rod('black',(65+np.cos(a)*3.8,y,-15+np.sin(a)*3.8),(65+np.cos(a)*2.4,y+4,-15+np.sin(a)*2.4),.2) for a in (.5,2.6,4.7)]
    s.box('white',62.5,y+4.6,-17,3.4,.5,4.4)
    s.box('oak',80,y+1.4,-40,14.5,6,11)
    [s.box('dark',80.3+i*7.1,y+1.8,-29.1,6.8,5.2,.25) for i in (0,1)]
    [s.box('black',a,y,b,.6,1.5,.6) for a in (80.6,93.4) for b in (-39.5,-30)]
    # launchpad: 64 pads, some lit while music is on
    s.mat('pad',.42,.04,.4)
    s.mat('padon',.6,.04,.4,el=LIVING,e=2.4)
    r=np.random.default_rng(6)
    s.push((87,y+7.6,-33.5),rot(38))
    s.rbox('black',-4.9,0,-4.9,9.8,.8,9.8,.25)
    for i in range(8):
        for j in range(8):
            s.box('padon' if r.random()<.24 else 'pad',-4.4+i*1.12,.8,-4.4+j*1.12,.92,.28,.92,bev=.1)
    s.pop()
    for x,w in ((55,5),(61.4,7),(70,5)):
        s.box('dark',x,y+14,Z,w,5.6,.4)
        s.box('cloth',x+.5,y+14.5,Z+.1,w-1,4.6,.35)
def attic(s):
    y=48.4
    c=(48.5,63.5)
    R=rot(90)
    s.cyl('white',(c[0],c[1],Z+.2),8.2,.7,r=R,bev=.15)
    s.cyl('sky',(c[0],c[1],Z+.4),7.2,.6,r=R)
    s.box('white',c[0]-.25,c[1]-7.2,Z+.5,.5,14.4,.5)
    s.box('white',c[0]-7.2,c[1]-.25,Z+.5,14.4,.5,.5)
    # telescope on its tripod
    h=(48.5,y+10.6,-20)
    [s.rod('oak',(48.5+np.cos(a)*6,y,-20+np.sin(a)*5.4),h,.36) for a in (.6,2.55,4.7)]
    s.sph('metal',h,.95)
    s.push((h[0],h[1]+1.5,h[2]),rot(0,24,30))
    s.cyl('white',(1,0,0),1.75,15,r=rot(0,0,-90),top=1.9,bev=.15)
    s.cyl('metal',(8.9,0,0),2.25,2.6,r=rot(0,0,-90),bev=.2)
    s.cyl('dark',(-7.4,0,0),1.2,2.4,r=rot(0,0,-90),bev=.1)
    s.cyl('dark',(-9,.0,0),.7,1.6,r=rot(0,0,-90))
    s.cyl('dark',(-2,2.3,0),.5,5,r=rot(0,0,-90))
    s.mat('lens',.5,.03,.4,el=EPH,e=9)
    s.cyl('lens',(10.25,0,0),2.0,.25,r=rot(0,0,-90))
    s.cyl('lens',(5.6,0,0),1.98,.35,r=rot(0,0,-90))
    s.cyl('lens',(-6.1,0,0),1.86,.35,r=rot(0,0,-90))
    s.sph('lens',(-9.9,0,0),.5)
    s.light(2,EPH,(13.5,0,0),r=1.2,e=34)
    s.light(2,EPH,(-11.2,0,1.2),r=.6,e=30)
    s.pop()
    s.area(EPH,(48.5,y+3,-6),h,7,3,6)
    for x,w,hh,z in ((20,9,6,-38),(23,6,4.4,-27),(70,8,7,-38),(78.6,6.6,4.4,-36)):
        s.box('oak',x,y,z,w,hh,8,bev=.2)
        s.box('cloth',x+w/2-.7,y+.01,z+7.95,1.4,hh,.12,bev=0)
    s.box('cloth',71,y+7,-37,6,3.6,6)
def cellar(s):
    y=-24
    s.mat('tube',.6,.02,.5,el=CELLAR,e=7)
    s.rod('tube',(30,-2.7,-17),(46,-2.7,-17),.35)
    s.box('white',29,-2.3,-18,18,.9,2)
    s.area(CELLAR,(38,-3.2,-17),(38,-9,-17),16,.9,34)
    s.rod('tube',(64,-2.7,-17),(80,-2.7,-17),.35)
    s.box('white',63,-2.3,-18,18,.9,2)
    s.area(CELLAR,(72,-3.2,-17),(72,-9,-17),16,.9,34)
    s.rbox('white',6,y+7,-44.8,12,11.5,4.4,.6)
    s.box('black',8.6,y+13.6,-40.45,6.8,3,.15)
    s.mat('led2',.5,.02,.5,el=CELLAR,e=5)
    [s.box('led2',9.2+i*1.2,y+14.6,-40.3,.8,.9-.1*i,.1,bev=0) for i in range(5)]
    s.box('metal',6.6,y+6.2,-43.6,10.8,.8,2.4)
    [s.cable('black',[(8+i*2.6,y+6.4,-42.6),(8+i*2.6,y+3.4,-42.6),(10+i*2.6,y+1.4+i*.3,-42),(24,y+1+i*.4,-42),(38,y+1+i*.4,-41)],.28,n=5) for i in range(3)]
    s.rod('metal',(1.6,-4,-43),(95.4,-4,-43),.5)
    s.rod('metal',(1.6,-5.5,-43.4),(95.4,-5.5,-43.4),.35)
    s.rod('metal',(12,-4,-43),(12,y+18.5,-43),.35)
    [s.box('metal',a,y,b,.6,17,.6) for a in (21.4,34) for b in (-43.6,-34)]
    r=np.random.default_rng(4)
    for k in range(3):
        s.box('grey',21.2,y+3+k*5.2,-44,13.6,.5,10.6)
        q=22.2
        while q<32.6:
            w=r.uniform(1.8,3.6)
            h=r.uniform(2,4)
            s.box(['oak','white','dim','dark'][r.integers(4)],q,y+3.5+k*5.2,-41,w,h,r.uniform(4,6.4),bev=.12)
            q+=w+.35
    # server rack
    x,w,h,z,d=38.6,21,20.6,-36,20
    s.box('black',x,y,z,w,.9,d)
    s.box('black',x,y+h-.7,z,w,.7,d)
    [s.box('black',a,y,b,1,h,1) for a in (x,x+w-1) for b in (z,z+d-1)]
    s.box('dark',x,y,z,.25,h,d)
    s.box('dark',x+w-.25,y,z,.25,h,d)
    s.box('dark',x,y,z,w,h,.3)
    s.mat('led',.6,.02,.5,el=HOME,e=16)
    s.mat('ledg',.5,.02,.5,el=HOME,e=3.2)
    r=np.random.default_rng(11)
    u=y+1.4
    for k,(hh,kind) in enumerate(((3.6,'disk'),(3.6,'disk'),(1.7,'vent'),(3.6,'disk'),(1.7,'sw'),(1.7,'sw'),(1.7,'vent'))):
        s.box('dark' if kind!='sw' else 'dim',x+1.1,u,z+2,w-2.2,hh-.18,d-3.2,bev=.08)
        f=z+d-1.2
        if kind=='disk':
            for i in range(8):
                s.box('black',x+1.7+i*1.95,u+.3,f,1.75,hh-.8,.3,bev=.08)
                s.box('metal',x+1.95+i*1.95,u+.55,f+.3,.18,hh-1.3,.12,bev=0)
                s.box('led',x+2.9+i*1.95,u+hh-1.05,f+.3,.34,.34,.12,bev=0)
            s.box('led',x+w-3.2,u+.6,f,1.1,.4,.25,bev=0)
            s.box('ledg',x+1.4,u-.12,f+.05,w-2.8,.10,.2,bev=0)
        elif kind=='vent':
            for i in range(22):
                s.box('black',x+1.8+i*.72,u+.3,f,.34,hh-.8,.05,bev=0)
            s.box('led',x+w-2.9,u+.6,f,.7,.4,.2,bev=0)
        else:
            for i in range(12):
                s.box('black',x+1.8+i*1.32,u+.3,f,1.05,.75,.05,bev=0)
                s.box('led',x+2.1+i*1.32,u+1.14,f,.4,.2,.12,bev=0) if r.random()<.75 else None
        u+=hh
    for i in range(5):
        s.cable('cloth' if i%2 else 'dim',[(x+2.4+i*2.6,u-3.4,z+d-.9),(x+3+i*2.6,u-4.6-i*.3,z+d+.9),(x+5+i*2.4,u-2.4,z+d+.2),(x+6+i*2.2,u-.9-1.2*(i%2),z+d-.7)],.16,n=5)
    s.area(HOME,(x+w/2,y+10,z+d+.3),(x+w/2,y+9,z+d+9),w-3,17,2.7)
    [s.area(HOME,(a,y+10,z+d/2),(a+o,y+10,z+d/2),14,17,1.6) for a,o in ((x-.3,-5),(x+w+.3,5))]
    s.cable('black',[(x+4,y+h,-30),(x+4,y+h+1.4,-32),(x+3,-3.4,-40),(x+3,-1.6,-42)],.3)
    # battery bank
    for i in range(4):
        a=66.6+i*7.1
        s.rbox('white',a,y+1,-41,6.4,15.4,11,.5)
        s.box('black',a+.2,y,-40.6,6,1.1,10.2)
        s.box('grey',a+1,y+2,-30,4.4,8.4,.12)
        s.box('black',a+2.3,y+12,-30,1.8,2.9,.14)
        for k in range(4):
            s.box('led2',a+2.6,y+12.25+k*.66,-29.86,1.2,.42,.1,bev=0) if k<4-i%4*0 else None
        s.cable('black',[(a+3.2,y+16.4,-36),(a+3.2,y+18,-37),(a+1.5,y+19,-41),(a+1.5,-4.5,-42.6)],.3,n=5)
def garden(s):
    tree(s,112,-46,27,9.5,3)
    tree(s,131,-52,20,7.5,5)
    tree(s,-44,-54,23,8,7)
    tree(s,-6,-59,15,4.6,8)
    # hutch and rabbit
    s.push((133,0,-23))
    [s.box('oak',a,0,b,.9,4,.9) for a in (0,13.4) for b in (0,8)]
    s.box('oak',0,4,0,14.3,.8,9)
    s.box('oak',0,4,0,14.3,8,.6)
    s.box('oak',0,4,0,.7,8,9)
    s.box('oak',13.6,4,0,.7,8,9)
    s.box('oak',7,4.8,8.3,6.8,7,.5)
    s.prim(BOX,'roof',(7.1,12.8,4.2),(8.2,.4,6),r=rot(9))
    [s.rod('metal',(1+i*.75,4.8,8.6),(1+i*.75,11.8,8.6),.06) for i in range(9)]
    [s.rod('metal',(.6,5.6+i*.9,8.6),(7,5.6+i*.9,8.6),.05) for i in range(7)]
    s.pop()
    s.push((116,0,-9),rot(0,-30,0),1.25)
    s.prim(RBOX,'fur',(0,2.1,0),(3,2.05,1.9),bev=1.85)
    s.sph('fur',(-1.4,2.3,0),2.15)
    s.sph('fur',(3.0,3.9,0),1.45)
    s.sph('fur',(4.0,3.5,0),.85)
    [s.push((2.6,5,z),rot(0,0,16)) or s.prim(RBOX,'fur',(0,1.6,0),(.52,1.9,.26),bev=.25) or s.pop() for z in (-.62,.62)]
    s.sph('white',(-3.5,2.6,0),.85)
    [s.sph('black',(3.75,4.25,z),.2) for z in (-1.12,1.12)]
    s.rbox('fur',1.6,0,-1.5,2.6,.9,1.1,.42)
    s.rbox('fur',1.6,0,.4,2.6,.9,1.1,.42)
    s.pop()
def tracker(s,a,accent=3):
    n=(520,640)
    t=np.full((n[1],n[0]),.018,np.float32)
    for i in range(6):
        for j in range(8):
            x0,y0=14+i*82,16+j*76
            t[y0:y0+72,x0:x0+78]=.045
            for q in (20,39,58):
                t[y0:y0+72,x0+q:x0+q+2]=.20
            t[y0:y0+72:9,x0:x0+78]=.07
    s.tex('cells',t)
    s.mat('cells',1,.05,.10)
    s.mat('frame',0,.6,.35,metal=1)
    s.mat('edge',.5,.03,.5,el=accent,e=8)
    s.push((-24,0,-24))
    s.box('stone',-4.5,0,-4.5,9,1.2,9,bev=.2)
    s.cyl('metal',(0,8,0),.95,15)
    s.rbox('dark',-2.2,13.2,-2.2,4.4,3.4,4.4,.4)
    s.box('white',-3.2,4,1,2.6,4.4,1.8,bev=.15)
    s.cable('black',[(-1.9,4.1,2),(-1.6,2,2.4),(3,.4,3.6),(12,.2,8),(24,.2,12)],.22,n=6)
    s.push((0,17.4,0),rot(34)@rot(0,0,-a))
    s.cyl('metal',(0,0,0),.75,20,r=rot(90))
    s.box('metal',-11,.5,-7,22,.7,.8)
    s.box('metal',-11,.5,6.4,22,.7,.8)
    s.box('frame',-13.4,1.2,-15.6,26.8,1.0,31.2,bev=.12)
    s.prim(BOX,'cells',(0,2.24,0),(12.9,.05,15.1),tex='cells',face=1)
    for x,z,w,d in ((-13.75,-15.9,.4,31.8),(13.35,-15.9,.4,31.8),(-13.75,-16,27.5,.4),(-13.75,15.6,27.5,.4)):
        s.box('edge',x,1.35,z,w,.62,d,bev=0)
    for p,q,w in (((0,1.6,16.4),(0,1,30),26),((0,1.6,-16.4),(0,1,-30),26),((14.1,1.6,0),(30,.6,0),30),((-14.1,1.6,0),(-30,.6,0),30)):
        s.area(accent,p,q,w,1.0,14)
    s.pop()
    s.pop()
def common(s,suns,skyl=0,sunbase=SUN):
    s.env(skyl,1.0,.55,.10)
    s.light(0,1,(-.62,.62,-.46),r=.12,e=2.6)
    s.light(0,1,(.80,.42,-.30),r=.16,e=1.0)
    s.light(0,1,(-.75,.5,.43),r=.2,e=.16)
    for k,i in enumerate(suns):
        s.light(0,sunbase+k,sundir(i),r=.035,e=4.2)
    s.window(EYE,(X0,Y0,0),(X1-X0,0,0),(0,Y1-Y0,0))
def main_scene():
    s=Scene(NL)
    materials(s)
    common(s,range(9))
    shell(s)
    plate(s)
    garden(s)
    bedroom(s)
    study(s)
    kitchen(s)
    living(s)
    attic(s)
    cellar(s)
    return s
def tracker_scene(i,a=None):
    s=Scene(4)
    materials(s)
    common(s,[i])
    shell(s)
    plate(s)
    tree(s,-44,-54,23,8,7)
    tree(s,-6,-59,15,4.6,8)
    tracker(s,angle(i) if a is None else a)
    return s
if __name__=="__main__":
    k=.5 if DRAFT else 1
    render(main_scene(),'house',int(W*k),int(H*k),8 if DRAFT else 64)
