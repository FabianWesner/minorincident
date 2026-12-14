"""bbq dad · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from outbreak import body


def design(f):
    at, coat = body(f, 1.24, .385, 'ffe7be', '625059', 'a55828', '793d29', 'beard')
    coat('292839', [(-.31, .916, .066), (-.14, 1, .049), (.37, 1.045, .031), (.747, 1.101, .025)])
    for k in (-1,1):
        f.oval('torso','a94831', at(.865,.265,k*.189),(.04,.165,.074),rotation=(.22*k,-.49*k,.11))
    # Burger embroidery on the bib, visible above the fold at a distance.
    for y, shade, radius in [(.57,'ffb848',.046),(.5,'91b44c',.015),(.442,'b6503b',.023),(.395,'f2a638',.021)]:
        f.oval('torso',shade,at(y,.341),(.02,radius,.105),sides=9)


export(__file__, design)
