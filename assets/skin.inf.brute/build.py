"""brute · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import body
from responders import finish, GOLD, growth


def design(f):
    q=1.37
    at,coat=body(f,q,.403,'ec752b','484052','462f35','483543','worker',bulk=1.538)
    coat('6c4442',[(-.121,.974,.03),(.096,.988,.019)])
    coat('ffda6f',[(.308,1,.021),(.428,1.023,.019)])
    for k in (-1,1):
        f.oval('torso',GOLD,at(.827,.247,k*.204),(.052,.319,.051),rotation=(k*.231,-.662*k,.014))
        j='armL' if k<0 else 'armR'
        f.oval(j,'d3572a',f.p[j]+Vector((0,.042,k*.042)),(.21,.184,.236),rotation=(-.42*k,0,.06))
    growth(f,'armR',f.p['armR']+Vector((.043,.184,.095)),.124,'a05a4a','df8b51')
    growth(f,'foreArmR',f.p['foreArmR']+Vector((.042,.118,.053)),.089,'914456','d76753')
    finish(f,skin='96b79e')


export(__file__, design)
