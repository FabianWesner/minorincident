"""Old gold varsity sleeves, sea green book bag and side curls."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from outbreak import body


def design(f):
    at, coat = body(f, .953, .194, '2e948f', '4b3651', 'd08041', '432637', 'waves', sleeves='f2a330',ragged=False)
    coat('ffce52', [(.865,1.076,-.01),(1.029,.962,-.011)])
    f.loft('torso','23404f',at(.55,-.168),[
        (-.202,.061,.099),(-.138,.118,.165),(.114,.129,.167),(.188,.09,.121),(.202,.026,.097)])
    f.oval('torso','368688',at(.412,-.274),(.056,.102,.136))
    f.oval('torso','ffc644',at(.406,-.321),(.016,.043,.039))
    for k in (-1,1):
        f.oval('torso','295662',at(.774,.094,k*.121),(.046,.124,.031),rotation=(k*.16,0,.18))


export(__file__, design)
