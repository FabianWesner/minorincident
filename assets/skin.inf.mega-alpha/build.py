"""mega-alpha · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import INK
from responders import finish


def design(f):
    from alphas import build, mandible, spines
    at,coat=build(f,'83a59c','572e40',INK,'973953','deb487',mega=True,helmet=True)
    spines(f,at,'973953','deb487',1)
    mandible(f,'edd3b3','352438')


export(__file__, design)
