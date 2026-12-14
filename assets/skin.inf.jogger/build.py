"""jogger · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from outbreak import body


def design(f):
    at, coat = body(f, .958, .182, 'd73146', '3b3645', 'ed5143', '9e5632', 'runner')
    coat('f58a67', [(.043, .98, .01), (.14, .97, .01)])
    for side in ['L','R']:
        a,b = f.p['foreArm'+side],f.p['hand'+side]
        f.oval('foreArm'+side,'fb493e',a.lerp(b,.55),(.072,.048,.077))


export(__file__, design)
