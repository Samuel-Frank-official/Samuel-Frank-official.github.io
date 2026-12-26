from scene import CYL, DRAFT, RBOX, RCYL, Scene, np, render, rot
def build():
    s=Scene(3)
    s.mat('base',.022,.045,.5)
    s.mat('cap',.035,.05,.38)
    s.mat('hole',.002,.0,.9)
    s.mat('shade',.55,.04,.42,el=2,e=1.0,efunc=1)
    s.mat('table',.17,.05,.36)
    s.mat('wall',.52,.02,.9)
    s.push(r=rot(0,-17,0))
    s.prim(RCYL,'base',(0,30,0),(55,30,51.2),bev=2.6)
    s.cyl('base',(0,65,0),50,10,top=42)
    s.prim(RCYL,'shade',(0,103.5,0),(60,37.5,0),bev=7)
    Z=rot(90)
    s.cyl('base',(0,37,52),17.6,2.4,r=Z,bev=.7)
    s.cyl('cap',(0,37,57.2),15,12,r=Z,bev=1.6)
    s.prim(RBOX,'cap',(-6,13,51.6),(7,3.5,.8),bev=.7)
    s.cyl('cap',(9.5,13,51.6),3.5,1.6,r=Z,bev=.5)
    n=0
    for j in range(18):
        y=9+j*2.6*.866
        for i in range(133):
            a=np.radians(-90+25+(i+.5*(j%2))*2.71)   # from the front edges around the back
            x,z=np.cos(a),-np.sin(a)
            ang=np.degrees(np.arctan2(x,z))
            if abs(ang)<34 or abs(ang)>135:
                continue
            nrm=np.array([x,0,z])
            R=np.array([np.cross([0,1,0],nrm),nrm,[0,1,0]]).T
            s.prim(CYL,'hole',(x*54.96,y,z*54.96),(.8,.12,.8),r=R)
            n+=1
    s.pop()
    s.prim(RBOX,'table',(0,-12,-40),(1500,12,190),bev=5)
    s.box('wall',-2000,-600,-232,4000,2400,10,bev=0)
    C=((-900,-30,-150),(900,400,400))
    s.area(0,(-430,300,150),(0,60,0),170,380,8,seen='soft',clip=C)
    s.area(1,(300,230,-215),(0,70,0),130,330,26,seen='soft2',clip=C)
    s.L.append(f"shade 0 103.5 0 58.4 -10 37.5 .3")
    s.light(3,2,(0,103.5,0),v=(0,37.5,0),r=60,e=1.0)
    s.cam((0,168,700),(0,62,0),17.5,1.6,lens=6)
    return s
if __name__=="__main__":
    W,H,n=(700,438,8) if DRAFT else (1760,1100,128)
    render(build(),'lamp',W,H,n)
