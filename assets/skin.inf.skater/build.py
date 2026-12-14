"""Seaglass hoodie with a split draw collar and padded elbows."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from outbreak import body


def design(f):
    at, coat = body(f,.94,.214,'425468','493956','bb483f','843928','knit',sleeves='3d4455',ragged=False)
    f.loft('head','a1303e',f.p['head'],[(.173,.263,.263),(.237,.276,.269),(.262,.253,.251),(.354,.216,.213,-.034),(.42,.113,.132,-.068),(.449,0,0,-.083)],sides=16)
    f.loft('head','e54549',f.p['head'],[(.168,.255,.251),(.19,.274,.261),(.242,.274,.263)],sides=16)
    f.loft('torso','e0d9c9',at(.493,.114),[(-.201,.017,.089),(.042,.077,.105),(.205,.012,.101)])
    coat('236069',[(.899,1.105,-.023),(1.153,1.04,-.048),(1.324,.84,-.044)])
    f.oval('torso','52b3a5',at(.854,-.16),(.139,.157,.211))
    for k,side in [(-1,'L'),(1,'R')]:
        f.oval('foreArm'+side,'463543',f.p['foreArm'+side],(.095,.111,.092))
        f.oval('torso','ffde88',at(.976,.083,k*.086),(.023,.026,.026))


export(__file__, design)
