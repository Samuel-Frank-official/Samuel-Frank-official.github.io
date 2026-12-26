from house import H, PX, W, tracker_scene
from scene import DRAFT, render
R=[0,int((92-37)*PX),int(58*PX),int((92+6)*PX)] # the part of the picture where the tracker moves
if __name__=="__main__":
    k=.5 if DRAFT else 1
    for i in range(9):
        render(tracker_scene(i),f'tracker{i}',int(W*k),int(H*k),8 if DRAFT else 128,crop=[int(round(q*k)) for q in R])
