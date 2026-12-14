"""A tousled forelock over blue safety goggles and a teal work shirt."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, neighbor


def design(f):
    neighbor(f,'30888a','edf9e9')
    h,y=f.p['armR'].y,f.p['head'].y+.135
    f.bead('torso','187881',(-.133,h-.157,0),(-.131,h-.049,0),.019)
    f.bead('torso','187881',(-.132,h-.101,-.06),(-.132,h-.101,.06),.019)
    f.loft('head','384052',(0,y,0),[(.086,.222,.228),(.134,.222,.226)],-21,16)
    f.bead('head','36516c',(.212,y+.131,-.065),(.212,y+.131,.065),.031,role=-21)
    for k in (-1,1):
        for x,color,r in [(0,'245266',.094),(.022,'aecbc8',.084),(.036,'4695a3',.076)]:
            f.oval('head',color,(x+.177,y+.136,k*.105),(.041,r*.804,r),-21,12,
                    rotation=(.04*k,-.49*k,.231))
        f.bead('head','d9f9e3',(.253,y+.149,.074*k),(.23,y+.167,.122*k),.009,role=-21)
        f.cord('torso','147b81',[(.071,h+.008,k*.131),(.137,h-.089,k*.094),(.144,h-.224,k*.022)],.012)
    for i in range(-1,2):
        f.oval('head','753c30',(.061,y+.222,.093*i),(.097,.066,.085),-2,8,(-.683,.07,-.322*i))


export(__file__,design)
