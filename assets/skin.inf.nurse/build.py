"""nurse · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from outbreak import export, body
from responders import finish


def design(f):
    at,coat=body(f,.939,.214,'fff4e9','ecbca7','eee0c4','713b29','bun',hem_tint='fff4e9')
    coat('b6282c',[(-.21,.921,0),(-.124,.918,.013)])
    p=f.p['head']
    f.oval('head','fffcfa',p+Vector((.027,.338,.017)),(.152,.078,.184),sides=14,rotation=(0,0,.32))
    for rx,ry,rz in [(.019,.059,.02),(.019,.02,.062)]:
        f.oval('head','bc2a38',p+Vector((.165,.378,.017)),(rx,ry,rz))
    coat('fff2ea',[(-.53,1.34,.01),(-.21,1.11,0),(.04,1,0)])
    for k in (-1,1):
        f.oval('torso','c8f2d6',at(.888,.132,k*.081),(.029,.121,.026),rotation=(k*.61,-.39*k,.304))
    for j in range(3):
        f.oval('torso','86354c',at(.722-j*.117,.111+j*.006,-.113+j*.012),(.021,.068-j*.012,.054-j*.013),rotation=(0,.43,.207))
    f.oval('torso','badbcf',at(.5,.142,.094),(.022,.058,.052),rotation=(0,-.52,.04))
    finish(f,skin='f5bcaa')


export(__file__, design)
