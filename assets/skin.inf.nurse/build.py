"""nurse · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import body
from responders import finish


def design(f):
    at,coat=body(f,.939,.214,'329bac','30718a','eee0c4','713b29','bun',hem_tint='28768a')
    coat('38768a',[(-.21,.921,0),(-.124,.918,.013)])
    p=f.p['head']
    f.oval('head','efdfb9',p+Vector((-.069,.337,.017)),(.152,.078,.184),sides=14,rotation=(0,0,.32))
    for rx,ry,rz in [(.012,.049,.016),(.012,.016,.052)]:
        f.oval('head','bc2a38',p+Vector((.069,.377,.017)),(rx,ry,rz))
    f.oval('head','a2dacc',p+Vector((.185,-.045,0)),(.06,.041,.107))
    for k in (-1,1):
        f.oval('torso','c8f2d6',at(.888,.132,k*.081),(.029,.121,.026),rotation=(k*.61,-.39*k,.304))
    for j in range(3):
        f.oval('torso','86354c',at(.722-j*.117,.111+j*.006,-.113+j*.012),(.021,.068-j*.012,.054-j*.013),rotation=(0,.43,.207))
    f.oval('torso','badbcf',at(.5,.142,.094),(.022,.058,.052),rotation=(0,-.52,.04))
    finish(f,skin='a2b896')


export(__file__, design)
