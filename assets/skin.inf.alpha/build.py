"""alpha · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import INK
from responders import growth


def design(f):
    from alphas import build
    at,coat=build(f,'a49a87','af9785','392d38','87384a','d87a59')
    growth(f,'armL',f.p['armL']+Vector((.068,.217,-.129)),.152,'9a4348','de6652')
    growth(f,'torso',at(1.211,-.301,.123),.163,'a34449','ea815f')
    for k in [-1,1]:
        f.oval('torso','774148',at(.883,.383,k*.119),(.04,.051,.157),rotation=(-.47*k,-.23*k,0))


export(__file__, design)
