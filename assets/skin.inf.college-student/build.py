"""Twin tails, school blouse, tie and flared navy pleats."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from outbreak import export, body


def design(f):
    at, coat = body(f, .953, .194, 'ffefe6', '4b3651', 'd08041', '432637', 'twins',ragged=False)
    coat('442c46', [(.865,1.076,-.01),(1.029,.962,-.011)])
    f.loft('torso','23404f',at(.55,-.168),[
        (-.202,.061,.099),(-.138,.118,.165),(.114,.129,.167),(.188,.09,.121),(.202,.026,.097)])
    f.oval('torso','368688',at(.412,-.274),(.056,.102,.136))
    f.oval('torso','ffc644',at(.406,-.321),(.016,.043,.039))
    for k in (-1,1):
        f.oval('torso','295662',at(.774,.094,k*.121),(.046,.124,.031),rotation=(k*.16,0,.18))


    coat('333250',[(-.53,1.47,0),(-.39,1.37,0),(.07,1.02,0)])
    f.bead('torso','dc2032',at(.92,.16),at(.23,.179,.047),.041,.024)
    for k in range(-2,3):
        f.bead('torso','53517c',at(.016,.143,.055*k),at(-.51,.21-.022*k*k,.096*k),.015,.026)

export(__file__, design)
