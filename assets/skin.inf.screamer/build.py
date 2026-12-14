"""screamer · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import body
from responders import finish


def design(f):
    at,coat=body(f,1.052,.23,'f3e5c4','9c887e','a95043','65354a','scream',hem_tint='ddcaba')
    coat('ddcaba',[(-.43,1.19,.01),(-.21,1.094,.008),(.42,1.009,.014)])
    coat('993740',[(.284,1.041,.014),(.372,1.019,.011)])
    for k in (-1,1):
        f.oval('torso','973b47',at(.852,.153,k*.062),(.038,.136,.047),rotation=(k*.355,-k*.313,.067))
    for j in [-1,0,1]:
        f.loft('torso','e2c197',at(-.418,.171-.032*abs(j),.13*j),
            [(-.112+j*.052,0,0,.041),(.025,.027,.077),(.089,.021,.058)],sides=7)
    finish(f,skin='bcc48d')


export(__file__, design)
