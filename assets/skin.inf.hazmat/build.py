"""hazmat · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import body, INK
from responders import finish, pack, CREAM, STEEL, LEATHER


def design(f):
    q=1.04
    at,coat=body(f,q,.251,'f9c339','eea12f',LEATHER,INK,'helmet',sleeves=LEATHER)
    pack(f,at,q,CREAM,True)
    o=f.p['head']
    for tint,dx,y,r in [('ffcb35',-.018,.153,.289),(LEATHER,.033,.151,.224)]:
        f.oval('head',tint,o+Vector((dx,y,0)),(r*.794,r,r),sides=14)
    for k in [-1,1]:
        f.oval('head',STEEL,o+Vector((.21,.059,k*.151)),(.073,.073,.073))
        f.oval('head',LEATHER,o+Vector((.233,.063,k*.16)),(.062,.065,.067))
    f.oval('head',LEATHER,o+Vector((.272,.014,0)),(.079,.081,.153))
    f.oval('head','b14c2b',o+Vector((.324,.007,0)),(.055,.058,.068))
    # Charcoal front zipper and the diagonal tape at the shoulder.
    for i in (-1,1):
        f.oval('torso',LEATHER,at(.789,.151,i*.134),(.031,.135,.043),rotation=(i*.39,-.55*i,.23))
    f.oval('torso',LEATHER,at(.512,.177),(.038,.183,.022),rotation=(0,0,-.275))
    coat(LEATHER,[(.119,.96,.012),(.203,.97,.014)])
    finish(f,gloves=LEATHER)


export(__file__, design)
