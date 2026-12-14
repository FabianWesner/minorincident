"""bloated · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import body
from responders import finish, growth


def design(f):
    q=1.054
    at,coat=body(f,q,.32,'d8cfaa','574243','864733','9b562e','waves',bulk=1.23,hem_tint='c9b591')
    coat('9d283e',[(-.417,.767,.167),(-.303,1.072,.174),(.052,1.215,.159),(.418,1.122,.094),(.611,1.012,.045)])
    coat('503037',[(-.402,.886,.166),(-.335,1.069,.177)])
    coat('e3dcb3',[(.386,1.165,.094),(.671,1.089,.046),(.971,.933,.008)])
    for k in [-1,1]:
        f.oval('torso','37364a',at(.765,.226,k*.144),(.045,.206,.051),rotation=(k*.535,-k*.439,.422))
    growth(f,'torso',at(.327,.322,.194),.103,'e8a43f','fbdc59')
    growth(f,'torso',at(.474,.307,-.118),.071,'a9b654','e3da6b')
    growth(f,'armL',f.p['armL']+Vector((.064,.043,-.063)),.085,'c09d43','e3da6b')
    finish(f,skin='99a76e')


export(__file__, design)
