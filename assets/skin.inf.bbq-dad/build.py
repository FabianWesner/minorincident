"""bbq dad · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from outbreak import export, body, lettering


def design(f):
    at, coat = body(f, 1.24, .385, 'ffe7be', '625059', 'a55828', '793d29', 'beard')
    coat('292839', [(-.31, .916, .066), (-.14, 1, .049), (.37, 1.045, .031), (.747, 1.101, .025)])
    for k in (-1,1):
        f.oval('torso','a94831', at(.865,.265,k*.189),(.04,.165,.074),rotation=(.22*k,-.49*k,.11))
    lettering(f,'torso','GRILL',at(.565,.349),.017,'fff3df')

export(__file__, design)
