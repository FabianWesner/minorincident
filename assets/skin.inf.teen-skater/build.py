"""Backwards baseball cap, torn charcoal shirt and check slip-ons."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from outbreak import export, body
from mathutils import Vector


def design(f):
    at, coat = body(f,.884,.191,'484253','334661','ce3e37','402734','knit',ragged=False)
    head = f.p['head']+Vector((.012,0,0))
    f.loft('head','d02127',head,[(.219,.243,.235),(.326,.223,.227,-.03),
        (.398,.162,.169,-.086),(.419,.084,.093,-.159),(.418,0,0,-.196)],sides=16)
    f.loft('head','f32836',head,[(.161,.251,.238),(.177,.263,.25),(.255,.26,.253),(.27,.242,.245)],sides=16)
    f.oval('head','fff6cb',head+Vector((.217,.215,.086)),(.028,.031,.048))
    f.loft('torso','ebe4d9',at(.52,.135),[(-.21,.021,.079),(-.084,.043,.088),(.066,.046,.122),(.184,.009,.071)])
    f.oval('torso','93313d',at(.51,.175,.038),(.018,.057,.036),rotation=(0,.06,.26))
    for side in ['L','R']:
        for i in [-1,1]:
            f.oval('foot'+side,'efd6b9',f.p['foot'+side]+Vector((.075,.012,.046*i)),(.026,.023,.024))


    f.oval('head','a51a25',head+Vector((-.245,.195,0)),(.181,.032,.17))
    coat('44415b',[(.88,1.05,0),(1.2,1.08,-.041),(1.3,.86,-.056)])

export(__file__, design)
