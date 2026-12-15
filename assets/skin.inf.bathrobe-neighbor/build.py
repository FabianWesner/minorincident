"""bathrobe neighbor · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from outbreak import export, body


def design(f):
    at, coat = body(f, 1, .261, '496399', '405489', '99546a', 'c8c0be', 'robe')
    coat('445684', [(-.427, 1.14, .009), (-.253, 1.071, .016), (.264, .97, .015)])
    coat('e8dada', [(.092, 1.026, .016), (.219, 1, .016)])
    for k in (-1,1):
        f.oval('torso','c3c4db',at(.81,.17,k*.083),(.052,.182,.061),rotation=(k*.49,-k*.19,.15))


    for t in (.33,.57,.79):
        coat('8496bf',[(t,1.08,0),(t+.026,1.09,0)])
    for k in (-1,1):
        f.bead('torso','d6ceca',at(.18,.21,0),at(-.38,.26,k*.086),.038,.023)

export(__file__, design)
