"""Numbered turnout helmet, reinforced knees, reflective V and gloves."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, neighbor


def design(f):
    neighbor(f,'6b3b29','fabc26',True)
    h,y=f.p["armR"].y,f.p['head'].y+.135
    # Mask cylinder and straps run with the torso, even on a fall.
    f.loft('torso','b7702d',(-.195,h,0),[(-.359,.047,.051),(-.32,.081,.099),
                                       (-.061,.081,.099),(-.021,.067,.067),(.004,.033,.036)],sides=12)
    for dz in (-.287,-.105):
        f.loft('torso','332e32',(-.195,h+dz,0),[(-.023,.094,.108),(.023,.094,.108)],sides=12)
    for name,k in [('L',-1),('R',1)]:
        f.cord('torso','ffca31',[(-.059,h+.019,k*.13),(-.121,h-.083,k*.086),(-.134,h-.17,0)],.024)
        f.cord('head','b72417',[(.189,y+.143,k*.127),(.098,y+.233,k*.128),(-.016,y+.284,k*.067),
                                     (-.142,y+.228,k*.11),(-.222,y+.146,k*.109)],.021,-21)
        f.cord('torso','493431',[(.139,h-.248,.044*k),(.108,h-.057,.126*k),(.008,h+.041,.137*k),(-.172,h-.096,.083*k)],.022)
        leg='shin'+name
        a,b=f.p[leg],f.p['foot'+name]
        f.oval(leg,'453b3a',(a.x+.049,a.y,a.z),(.042,.088,.074),sides=8)
        f.bead(leg,'ffd847',a.lerp(b,.43),a.lerp(b,.559),.083,.081,sides=10)
        f.bead(leg,'fff2c6',a.lerp(b,.465),a.lerp(b,.519),.084,.083,sides=10)
    f.loft('head','342633',(.229,y+.193,0),[(-.084,0,0),(-.053,.019,.079),(.061,.018,.081),(.097,.018,.034)],-21,10)
    # Raised numerals are part of the shield, on the same head joint.
    if f.lod < 2:
        for i,k in enumerate((-1,1)):
            def at(z,v):
                return (.249,y+.194+v,.026*k+z)
            for v in [-.034,0,.034]:
                f.bead('head','ffd66b',at(-.016,v),at(.016,v),.006,role=-21)
            f.bead('head','ffd66b',at(-.016,.034),at(-.016,0),.006,role=-21)
            z=.016 if i else -.016
            f.bead('head','ffd66b',at(z,0),at(z,-.034),.006,role=-21)


export(__file__,design)
