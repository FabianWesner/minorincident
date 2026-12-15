"""alpha-hoodie · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import INK
from responders import finish


def design(f):
    from alphas import build
    at,coat=build(f,'968878','167277','343447','714b66','af9589',helmet=True,sleeves='1a4b57')
    o=f.p['head']
    f.oval('head','15777b',o+Vector((-.093,.232,0)),(.399,.432,.43),sides=16)
    f.oval('head','26a29e',o+Vector((.087,.441,0)),(.317,.212,.367),sides=15,rotation=(0,0,-.47))
    for k in [-1,1]:
        f.oval('head','208985',o+Vector((.026,.108,k*.307)),(.191,.297,.109),rotation=(k*-.289,0,.36))
    coat('14535d',[(.189,1.018,.021),(.32,1.1,.017)])


export(__file__, design)
