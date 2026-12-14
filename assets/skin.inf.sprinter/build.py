"""Track captain with a gold sweatband and torn running bib."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from outbreak import body
from mathutils import Vector


def design(f):
    at, coat = body(f,.94,.177,'353750','343041','ffb51c','3a2738','headband',ragged=False)
    f.loft('head','fda71e',f.p['head'],[(.157,.258,.242),(.22,.259,.246),(.232,.255,.237)],sides=16)
    f.oval('head','462733',f.p['head']+Vector((-.006,.286,0)),(.218,.131,.218),sides=14)
    coat('d63c36',[(.153,.971,.01),(.27,.95,.011)])
    f.loft('torso','f4ecd0',at(.62,.136),[(-.075,.017,.089),(.072,.016,.088)],rotation=(0,0,.117))
    for k in (-1,1):
        f.oval('torso','42546b',at(.62,.149,k*.029),(.011,.043,.014))


export(__file__, design)
