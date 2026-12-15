"""mega-alpha-ashen · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import INK
from responders import finish


def design(f):
    from alphas import build, mandible, spines
    at,coat=build(f,'89a6a6','434059',INK,'767391','c3bdb3',mega=True,helmet=True)
    spines(f,at,'767391','c3bdb3',1.22)
    mandible(f,'d0cfc3','352438')


export(__file__, design)
