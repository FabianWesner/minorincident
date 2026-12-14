"""Ambulance crew, poppy red medical pack and butter yellow safety bands."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import neighbor, dye, bun, sweep, footwear, cross, sides


def design(f):
    neighbor(f,'244a70','f0d7b6')
    dye(f,'f8ecd5','27395b','633128','448999')
    bun(f,.191,.157,.103,'e44332')
    sweep(f,'753423')
    y=f.p['armR'].y
    f.loft('torso','cb3b36',(-.149,y-.139,0),[
        (-.163,.066,.132),(-.127,.106,.166),(.107,.102,.173),(.178,.069,.119)])
    f.oval('torso','a52f36',(-.237,y-.164,0),(.049,.112,.125))
    cross(f,-.284,y-.164,0,'fff5d9')
    for side,k in sides:
        a,b=f.p['arm'+side],f.p['foreArm'+side]
        f.loft('arm'+side,'ffe07b',a.lerp(b,.533),[(-.032,.094,.093),(.011,.096,.095)])
        f.loft('torso','d33b36',(0,y,k*.094),[(-.241,.022,.03,.117),
            (-.13,.027,.036,.122),(.018,.04,.034,.075),(.051,.114,.036,-.007),(.057,.048,.03,-.013)])
    f.oval('torso','d33730',(.146,y-.117,.09),(.022,.058,.053))
    cross(f,.167,y-.117,.09,'fff5d9')
    footwear(f,'342737','241e30')


export(__file__, design)
