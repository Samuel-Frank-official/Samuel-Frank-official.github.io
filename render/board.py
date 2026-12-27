from PIL import Image, ImageDraw, ImageFont
from scene import BOX, DRAFT, RBOX, Scene, np, render, rot
def font(px):
    return ImageFont.truetype("DejaVuSans.ttf",px)
PX=20
def pcb():
    W,H=int(101.6*PX),int(53.3*PX)
    im=Image.new('F',(W,H),.030)
    d=ImageDraw.Draw(im)
    rng=np.random.default_rng(5)
    def P(x,z):
        return (x*PX,(53.3-z)*PX)
    # copper runs under the lacquer: buses that leave the chip and turn by 45 degrees
    for k in range(24):
        for side in (1,-1):
            x=46.6+k*.5
            y=26.6+side*8.5
            z1=26.6+side*(12+abs(k-12)*.35)
            tx=20+k*3.2 if side>0 else 28+k*2.7
            z2=48 if side>0 else 5
            d.line([P(x,y),P(x,z1),P(tx,z1+side*min(8,abs(tx-x))*.4),P(tx,z2)],fill=.052,width=5)
    for k in range(20):
        z=21.6+k*.5
        d.line([P(61.5,z),P(66+abs(k-10)*.5,z),P(88,10+k*1.7),P(95,10+k*1.7)],fill=.052,width=5)
        d.line([P(44,z),P(40-abs(k-10)*.5,z),P(24,14+k*1.1),P(17,14+k*1.1)],fill=.052,width=4)
    for _ in range(170):
        x,z=rng.uniform(16,92),rng.uniform(7,46)
        r=.33*PX
        c=P(x,z)
        d.ellipse([c[0]-r,c[1]-r,c[0]+r,c[1]+r],fill=.10)
        r*=.5
        d.ellipse([c[0]-r,c[1]-r,c[0]+r,c[1]+r],fill=.01)
    w=.62
    def T(x,z,s,px,a='lm',rot_=0):
        f=font(int(px*PX))
        if rot_: 
            t=Image.new('F',(int(f.getlength(s))+8,int(px*PX*1.4)),0)
            ImageDraw.Draw(t).text((4,2),s,font=f,fill=1.)
            t=t.rotate(rot_,expand=1)
            m=np.asarray(t)
            A=np.array(im)
            X,Y=map(int,P(x,z))
            h,q=m.shape
            y0=max(0,Y-h//2)
            A[y0:y0+h,X:X+q]=A[y0:y0+h,X:X+q]*(1-m[:A.shape[0]-y0])+w*m[:A.shape[0]-y0]
            im.paste(Image.fromarray(A))
            return
        d.text(P(x,z),s,font=f,fill=w,anchor=a)
    for i in range(10):
        T(18.6+2.54*i,46.3,str(13-i) if 13-i>7 else ['GND','5V','IN'][i-6] if i<9 else '7',1.25,'mm')
    for i in range(8):
        T(46.6+2.54*i,46.3,str(7-i),1.25,'mm')
        T(69.4+2.54*i,46.3,str(14+i),1.25,'mm')
    for i in range(8):
        T(28+2.54*i,6.6,['','','3V3','5V','GND','GND','VIN',''][i],1.0,'mm')
        T(50.8+2.54*i,6.6,'A%d'%i,1.2,'mm')
        T(73.6+2.54*i,6.6,'A%d'%(8+i),1.2,'mm')
    T(67,37.5,'SOLAR',3.0)
    T(67,33.6,'TRACKER',3.0)
    T(70.3,16.6,'ON',1.5)
    T(24,40.6,'EAST',1.3)
    T(33,40.6,'WEST',1.3)
    d.line([P(20,42.2),P(38,42.2)],fill=w,width=4)
    d.rectangle([*P(43.2,35.4),*P(61.8,17.8)],outline=w,width=4)
    for x,z in ((15.2,50.8),(90.2,50.8),(14,2.5),(96.5,2.5)):
        c=P(x,z)
        r=2.6*PX
        d.ellipse([c[0]-r,c[1]-r,c[0]+r,c[1]+r],fill=.45)
        r=1.6*PX
        d.ellipse([c[0]-r,c[1]-r,c[0]+r,c[1]+r],fill=.004)
    return np.asarray(im)
def chip():
    im=Image.new('F',(560,560),.022)
    d=ImageDraw.Draw(im)
    for y,t,p in ((190,'SOLAR TRACKER',50),(262,'FIRMWARE V5',50),(334,'EAST TO WEST',38),(396,'400 CHECKS PASSED',34)):
        d.text((70,y),t,font=font(p),fill=.24,anchor='lm')
    d.ellipse([66,84,106,124],fill=.012)
    return np.asarray(im)
def sock(n,m=1):
    a=np.full((m*40,n*40),.03,np.float32)
    for i in range(n):
        for j in range(m):
            a[j*40+11:j*40+29,i*40+11:i*40+29]=.002
            a[j*40+8:j*40+11,i*40+8:i*40+32]=.055
            a[j*40+29:j*40+32,i*40+8:i*40+32]=.055
    return a
def build(usb=True):
    s=Scene(3)
    G=.5
    s.mat('pcb',1,.05,.30)
    s.mat('edge',.14,.04,.5)
    s.mat('chip',1,.05,.42)
    s.mat('blk',.02,.045,.42)
    s.mat('sock',1,.045,.45)
    s.mat('tin',.0,.5,.4,metal=1)
    s.mat('steel',0,.6,.28,metal=1)
    s.mat('gold',0,.55,.3,metal=1)
    s.mat('smd',.02,.05,.3)
    s.mat('cer',.32,.04,.4)
    s.mat('led',.75,.05,.3,el=1,e=40)
    s.mat('ledoff',.7,.05,.3)
    s.mat('table',.05,.045,.36)
    s.mat('rub',.025,.04,.5)
    s.mat('wire',.3,.04,.42)
    s.mat('wire2',.08,.04,.42)
    s.mat('relay',.10,.05,.28)
    s.mat('hole',.002,0,.9)
    s.tex('pcb',pcb())
    s.tex('chip',chip())
    for n,m in ((8,1),(10,1),(2,18)):
        s.tex(f's{n}{m}',sock(n,m))
    s.prim(RBOX,'table',(0,-16,0),(1200,8,700),bev=2)
    s.push(t=(-50.8,0,26.65)) # board coordinates: x to the right, z to the back is negative
    B=lambda m,x,y,z,w,h,d,**k: s.box(m,x-w/2,y,-z-d/2,w,h,d,**k)
    s.box('edge',0,-1.6,-53.3,101.6,1.55,53.3,bev=.12)
    s.prim(BOX,'pcb',(50.8,-.03,-26.65),(50.75,.03,26.6),tex='pcb',face=1)
    for x,z in ((15,50),(90,50),(14,3),(96,3)):
        s.cyl('blk',(x,-4.8,-z),2.6,6.4)
    # main chip with 100 legs
    B('blk',52.5,.25,26.6,14,1.1,14,bev=.25)
    s.prim(BOX,'chip',(52.5,1.37,-26.6),(6.8,.03,6.8),tex='chip',face=1)
    for i in range(25):
        o=-6+i*.5
        for sx in (1,-1):
            B('tin',52.5+o,.02,26.6+sx*7.9,.24,.12,1.0,bev=.03)
            B('tin',52.5+o,.05,26.6+sx*7.35,.24,.55,.2,bev=.03)
            B('tin',52.5+sx*7.9,.02,26.6+o,1.0,.12,.24,bev=.03)
            B('tin',52.5+sx*7.35,.05,26.6+o,.2,.55,.24,bev=.03)
    H=8.5
    def header(x,z,n,m=1):
        w,d=(n*2.54,m*2.54)
        B('blk',x+w/2-1.27,0,z,w,H,2.5 if m==1 else d,bev=.2)
        s.prim(BOX,'sock',(x+w/2-1.27,H+.02,-z),(w/2-.08,.02,(1.2 if m==1 else d/2-.08)),tex=f's{n}{m}',face=1)
    header(18.6,50.6,10)
    header(46.6,50.6,8)
    header(69.4,50.6,8)
    header(28,2.6,8)
    header(50.8,2.6,8)
    header(73.6,2.6,8)
    header(94.4,27,2,18)
    # sockets
    B('tin',2.2,.1,38.1,16.4,10.8,12,bev=.35)
    B('hole',-6.02,1.3,38.1,.1,8.4,9.4,bev=0)
    B('blk',5.2,0,7.6,13.6,10.9,9,bev=.5)
    s.cyl('hole',(-1.62,6.4,-7.6),3.1,.1,r=rot(0,0,90))
    # parts
    for x in (17.5,24.6):
        s.cyl('blk',(x,.5,-11.5),3.6,1,bev=.2)
        s.cyl('tin',(x,3.6,-11.5),3.15,5.4,bev=.5)
        B('smd',x-1.9,6.31,11.5,1.6,.04,4.2,bev=0)
    B('smd',31.6,0,12.6,6.5,1.7,3.6,bev=.2)
    B('tin',31.6,0,15.4,3,.3,1.8,bev=.1)
    s.prim(RBOX,'tin',(18.6,2,-28.5),(5.4,1.9,2.2),bev=1.85)
    s.prim(RBOX,'tin',(41.0,.9,-17.5),(1.6,.8,1.25),bev=.3)
    B('blk',23.2,0,34.2,5,.9,5,bev=.12)
    B('tin',86.5,0,38,6,3.4,6,bev=.3)
    s.cyl('blk',(86.5,4,-38),1.75,1.6,bev=.3)
    for i in range(3):
        for j in range(2):
            s.prim(BOX,'gold',(66.5+i*2.54,4.2,-(24.6+j*2.54)),(.32,4.2,.32),bev=.1)
    B('blk',69.04,0,25.87,7.6,2.5,5.1,bev=.2)
    rng=np.random.default_rng(8)
    for x,z in [(31+i*2.2,30+j*3) for i in range(4) for j in range(2)]+[(66+i*2.4,12.5) for i in range(5)]+[(64+i*2.3,42.2) for i in range(6)]+[(43+i*2.2,12.2) for i in range(6)]+[(25+i*2.4,20.5) for i in range(5)]:
        r=rng.random()<.5
        B('cer' if r else 'smd',x,0,z,.9,.55,1.7,bev=.08)
        B('tin',x,0,z+.78,.95,.58,.35,bev=.08)
        B('tin',x,0,z-.78,.95,.58,.35,bev=.08)
    # light emitting diodes: ON glows, the others wait
    for i,(x,z) in enumerate(((67.4,16.6),(27.4,38.6),(30.4,38.6),(36.5,38.6))):
        B('led' if i==0 else 'ledoff',x,.02,z,2.0,.9,1.2,bev=.2)
        B('tin',x-1.2,0,z,.5,.5,1.2)
        B('tin',x+1.2,0,z,.5,.5,1.2)
    s.light(2,1,(67.4,1.55,-16.6),r=1.0,e=170)
    # power plug, always in
    X=rot(0,0,90)
    s.cyl('rub',(-13.5,6.4,-7.6),5.2,20,r=X,bev=.8)
    s.cyl('tin',(-3.0,6.4,-7.6),2.7,3,r=X)
    for i in range(5):
        s.cyl('blk',(-24.6-i*2.2,6.4,-7.6),4.0-i*.3,1.4,r=X,bev=.3)
    s.cable('rub',[(-24,6.4,-7.6),(-42,5.6,-7.4),(-70,-2,-2),(-110,-6,14),(-170,-6,40)],2.3)
    if usb:
        s.prim(RBOX,'tin',(-9.5,6.6,-38.1),(4.6,3.9,4.2),bev=.4)
        s.prim(RBOX,'rub',(-25,6.6,-38.1),(12.5,5.2,6.2),bev=1.6)
        for i in range(6):
            s.cyl('blk',(-38.8-i*2.1,6.6,-38.1),4.0-i*.22,1.3,r=X,bev=.3)
        s.cable('rub',[(-38,6.6,-38.1),(-58,6,-39),(-90,-1,-50),(-140,-5.5,-78),(-230,-5.5,-110)],2.6)
    # jumper wires to the relay board in the back
    for i in (0,1,2,4,5,7):
        x=46.6+2.54*i
        m='wire' if i%3==0 else 'wire2'
        s.box('blk',x-1.12,H-.2,-51.7,2.24,9,2.24,bev=.35)
        s.cable(m,[(x,H+8.5,-50.6),(x+.5+i*.3,H+15+i%3*2,-55-i),(x+8+i*1.5,H+11+i%2*4,-82-i*2),(x+16+i*2.2,H-2,-118),(x+20+i*2.4,-1,-150)],.62,n=8)
    s.box('edge',58,-8+1.4,-212,72,1.6,60)
    for i in range(2):
        s.box('relay',64+i*32,-5,-204,16,16,20,bev=.4)
        s.box('relay',82+i*30,-5,-202,8,9,26,bev=.3)
    s.pop()
    s.area(0,(40,190,-230),(0,0,0),320,150,4.4,seen='soft')
    s.area(0,(-300,170,60),(-20,0,0),90,220,3.2,seen='softb')
    s.cam((-104,82,112),(-13,2.2,0),24.5,1.6,lens=2.0)
    return s
if __name__=="__main__":
    W,H,n=(900,562,8) if DRAFT else (1760,1100,128)
    for usb in (1,0):
        render(build(bool(usb)),f'board{usb}',W,H,n)
