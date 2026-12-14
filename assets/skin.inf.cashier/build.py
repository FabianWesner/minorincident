"""cashier · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from outbreak import body


def design(f):
    at, coat = body(f, .91, .191, 'ffe6bb', '493d50', 'b42f37', '673324', 'bun')
    coat('b52736', [(-.36, .86, .034), (-.19, 1.02, .014), (.32, .99, .015), (.57, 1.075, .011)])
    f.oval('torso', 'c4323a', at(.64, .135), (.052,.15,.12))
    f.oval('torso', 'ffbd31', at(.77,.179,.063),(.014,.028,.052),rotation=(.15,0,-.16))


export(__file__, design)
