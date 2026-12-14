"""riot-cop · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import body, INK
from responders import finish, crown, pads, STEEL, CREAM, GOLD, LEATHER


def design(f):
    q=1.086
    at,coat=body(f,q,.264,'243754','27304b',INK,INK,'helmet',bulk=1.07,sleeves=STEEL)
    crown(f,q,'1a2c46',STEEL,'riot')
    coat('485e74',[(.11,1,.019),(.31,1.08,.015),(.836,1.133,.008),(1.035,.959,-.01)])
    coat('26344a',[(.028,.989,.015),(.167,1.056,.018)])
    pads(f,1,'344464',CREAM)
    joint='handL'
    c=f.p[joint]+Vector((.129,-.006,-.013))
    for shade,dx,scale in [(STEEL,0,1),('223453',.039,.924)]:
        f.loft(joint,shade,c+Vector((dx,0,0)),[(y*scale,.047,w*scale) for y,w in [
            (-.402,.184),(-.356,.244),(.346,.244),(.418,.189)]],sides=12)
    f.oval(joint,'98beca',c+Vector((.075,.209,0)),(.03,.065,.181))
    for k in (-1,1):
        f.oval(joint,GOLD,c+Vector((.083,-.116,.065*k)),(.021,.027,.092),rotation=(.44*k,0,0))
    finish(f,gloves=LEATHER)


export(__file__, design)
