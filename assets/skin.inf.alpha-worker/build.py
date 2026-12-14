"""alpha-worker · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import INK
from responders import crown, GOLD, growth


def design(f):
    from alphas import build
    at,coat=build(f,'97a170','746953','3c3042','9a6944','e7a548',helmet=True)
    crown(f,1.51,'ffb529','fff183','site',.009)
    for k in (-1,1):
        f.oval('torso',GOLD,at(.716,.358,k*.176),(.077,.358,.062),rotation=(k*.315,-k*.58,.011))
    growth(f,'armR',f.p['armR']+Vector((.12,.144,.114)),.121,'a45b3f','e39551')


export(__file__, design)
