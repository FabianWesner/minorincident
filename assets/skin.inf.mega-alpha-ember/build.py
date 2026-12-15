"""mega-alpha-ember · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import INK
from responders import finish


def design(f):
    from alphas import build, mandible, spines
    at,coat=build(f,'acbc90','b74325',INK,'da5e28','ffad4b',mega=True,helmet=True)
    spines(f,at,'da5e28','ffad4b',0.85)
    mandible(f,'ffd486','352438')


export(__file__, design)
