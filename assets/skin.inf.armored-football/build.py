"""armored-football · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import body, INK
from responders import finish, crown, pads, CREAM


def design(f):
    q=1.16
    at,coat=body(f,q,.328,'a92e3d','283b49',INK,INK,'helmet',bulk=1.23,sleeves=CREAM,low=.041)
    coat('f2dcbc',[(.276,1.016,.031),(.822,1.171,.008),(1.095,1.011,-.014)])
    coat(CREAM,[(.094,.986,.014),(.17,.976,.014)])
    crown(f,q,'bb323a',CREAM,'football',.041)
    pads(f,1.349,CREAM,'a92e3d')
    # Two broad numerals, visible on both sides of the jersey.
    for k in (-1,1):
        for j in (-1,1):
            f.oval('torso','aa2f35',at(.576,.265*k+.019,.061*j),(.04,.137,.03),rotation=(0,-.157*k*j,.026))
    finish(f,gloves='293441')


export(__file__, design)
