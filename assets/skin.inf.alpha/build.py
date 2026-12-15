"""alpha · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from outbreak import export, INK
from responders import growth


def design(f):
    from alphas import build
    at,coat=build(f,'d89785','674342','392d38','87384a','d87a59')
    growth(f,'armL',f.p['armL']+Vector((.068,.217,-.129)),.152,'9a4348','de6652')
    growth(f,'torso',at(1.211,-.301,.123),.163,'a34449','ea815f')
    # Open, ripped safety vest over the charge rig's exposed chest.
    for k in [-1,1]:
        f.oval('torso','f06922',at(.72,.255,k*.334),(.178,.461,.164),rotation=(k*.16,-k*.52,.06))
        f.bead('torso','ffe184',at(.171,.39,k*.285),at(1.18,.36,k*.351),.033,.048)
        f.bead('torso','ff7c25',at(.13,-.436,k*.26),at(1.178,-.437,k*.216),.079,.083)
        f.oval('torso','774148',at(.883,.383,k*.119),(.04,.051,.157),rotation=(-.47*k,-.23*k,0))


export(__file__, design)
