"""Gathered curls, linen cardigan and a botanical market tote."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, neighbor, bun, tote


def design(f):
    neighbor(f,'fff5ca','df6f58')
    bun(f,.191,.161,.1,'ffc463')
    h,w=f.p['armR'].y,f.p['hip'].y
    y=f.p['head'].y+.135
    for k in (-1,1):
        f.bead('torso','ffcd64',(-.03,w+.055,-.166),(-.03+k*.067,w+.066,-.196),.017,.041)
        f.oval('torso','fff6e3',(.068,h-.074,k*.121),(.059,.161,.066),sides=10,rotation=(-.27*k,.29*k,0))
        f.cord('torso','eeb276',[(.052,h+.053,k*.094),(.128,h-.066,k*.066),(.122,w+.034,k*.095)],.012)
        for i in range(3 if f.lod < 2 else 1):
            f.oval('head','723e30',(-.074+ i*.056,y-.09+i*.013,.195*k),
                    (.057,.091,.044),-2,8,(-.137*k,.34*k,.565))
    tote(f,'f4c783','ce7538')
    f.cord('torso','27554a',[(-.057,w-.101,-.275),(0,w-.048,-.29),(.03,w+.004,-.276)],.006)
    for k in (-1,1):
        f.oval('torso','2b8871',(.029*k,w-.042+k*.025,-.281),(.029,.013,.008),sides=6,rotation=(0,0,-.719*k))


if __name__ != 'pattern':
    export(__file__,design)
