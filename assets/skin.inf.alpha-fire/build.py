"""alpha-fire · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import INK
from responders import crown, GOLD, pads


def design(f):
    from alphas import build
    at,coat=build(f,'ada38b','c95b2f','563239','9e4134','e76e43',helmet=True,sleeves=GOLD)
    crown(f,1.51,'db682f','d6a53c','fire',.009)
    pads(f,1.71,'bf532b',GOLD)
    coat(GOLD,[(.177,1.069,.026),(.306,1.089,.019)])
    coat('673637',[(1.038,1.164,-.009),(1.319,.878,.032)])


export(__file__, design)
