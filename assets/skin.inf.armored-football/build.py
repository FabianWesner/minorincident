"""armored-football · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from outbreak import export, body, INK, lettering
from responders import finish, crown, pads, CREAM


def design(f):
    q=1.16
    at,coat=body(f,q,.328,'a92e3d','283b49',INK,INK,'helmet',bulk=1.23,sleeves=CREAM,low=.041)
    coat('c52231',[(.276,1.016,.031),(.822,1.171,.008),(1.095,1.011,-.014)])
    coat(CREAM,[(.094,.986,.014),(.17,.976,.014)])
    crown(f,q,CREAM,'c42b2b','football',.041)
    pads(f,1.349,'c83239',CREAM)
    # Two broad numerals, visible on both sides of the jersey.
    for k in (-1,1):
        lettering(f,'torso','86',at(.62,.292*k+.018),.036,CREAM,k)
    o=f.p['head']
    for h in (.014,.08):
        f.bead('head',CREAM,o+Vector((.354,h,-.153)),o+Vector((.354,h,.153)),.014)
    for k in (-1,1):
        f.bead('head',CREAM,o+Vector((.35,.012,k*.121)),o+Vector((.35,.134,k*.122)),.013)
    finish(f,gloves='293441')


export(__file__, design)
