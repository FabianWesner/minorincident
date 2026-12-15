"""alpha-suit · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import INK
from responders import finish


def design(f):
    from alphas import build
    at,coat=build(f,'968b80','354363','2d354b','603750','b0696a',sleeves='b3afa7')
    f.oval('torso','c8c0af',at(.909,.362),(.068,.271,.171),rotation=(0,0,-.047))
    f.oval('torso','953b4b',at(.759,.404),(.052,.274,.064),rotation=(.122,0,.126))
    for k in (-1,1):
        f.oval('torso','4a5e7d',at(.881,.341,.196*k),(.067,.321,.081),rotation=(.54*k,-.57*k,.012))
        f.loft('torso','354363',at(-.079,-.26,k*.138),[(-.449,0,0,-.214),(-.233,.041,.134,-.143),(.072,.093,.198)],sides=7)


export(__file__, design)
