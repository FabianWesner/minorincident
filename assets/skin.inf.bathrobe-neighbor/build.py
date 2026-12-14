"""bathrobe neighbor · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from outbreak import body


def design(f):
    at, coat = body(f, 1, .261, '695474', '463b55', '99546a', 'bd7641', 'robe', True)
    coat('47385a', [(-.427, 1.14, .009), (-.253, 1.071, .016), (.264, .97, .015)])
    coat('ab748c', [(.092, 1.026, .016), (.219, 1, .016)])
    for k in (-1,1):
        f.oval('torso','b68192',at(.81,.17,k*.083),(.052,.182,.061),rotation=(k*.49,-k*.19,.15))


export(__file__, design)
