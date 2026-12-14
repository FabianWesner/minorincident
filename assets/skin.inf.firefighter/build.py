"""firefighter · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import body, INK
from responders import finish, crown, grip, pack, STEEL, LEATHER, GOLD


def design(f):
    q=1.02
    at, coat=body(f,q,.282,'bc8246','936038',LEATHER,INK,'helmet',sleeves=GOLD,low=.038)
    coat(GOLD,[(.118,.964,.014),(.226,.942,.014)])
    coat(LEATHER,[(.044,.957,.013),(.113,.966,.014)])
    coat('a13327',[(.937,1.063,-.004),(1.142,.912,.012),(1.221,.637,.015)])
    coat(GOLD,[(.554,1.027,.007),(.64,1.048,.007)])
    for k in [-1,1]:
        f.oval('torso',LEATHER,at(.742,.168,k*.146),(.041,.189,.052),rotation=(k*.302,-k*.51,.136))
        f.oval('torso',GOLD,at(.69,.204,k*.148),(.026,.046,.039),rotation=(0,-k*.52,.016))
    pack(f,at,q,STEEL)
    crown(f,q,'cd342a',GOLD,'fire',.038)
    grip(f,'handR',q,'bd3423')
    finish(f,gloves=LEATHER)


export(__file__, design)
