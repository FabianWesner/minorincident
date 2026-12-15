"""jogger · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from outbreak import export, body


def design(f):
    at, coat = body(f, .958, .182, 'f74588', '3b3645', 'fa4d93', '9e5632', 'runner')
    coat('f58a67', [(.043, .98, .01), (.14, .97, .01)])
    for side in ['L','R']:
        a,b = f.p['foreArm'+side],f.p['hand'+side]
        f.oval('foreArm'+side,'fb348e',a.lerp(b,.55),(.072,.048,.077))



export(__file__, design)
