"""Chestnut flat cap and a ribbed V neck with a diamond knit."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, neighbor


def design(f):
    neighbor(f,'854133','edc894')
    h,y=f.p['armR'].y,f.p['head'].y+.135
    f.loft('head','5d3c37',(0,y,0),[(.066,.232,.23),(.122,.239,.237)],-21,16)
    f.oval('head','5e382d',(.19,y+.105,0),(.119,.021,.201),-21,12,(0,0,-.122))
    f.loft('head','a26235',(0,y,0),[(.093,.204,.221),(.135,.273,.266,.017),(.204,.221,.236,-.038),
             (.237,.148,.176,-.068),(.264,.032,.052,-.079)],-21,16,(0,0,-.1))
    f.oval('head','54332c',(-.079,y+.274,0),(.029,.016,.03),-21,6)
    for k in (-1,1):
        f.bead('torso','a4683e',(.067,h+.038,k*.086),(.139,h-.104,0),.028,.013)
        f.oval('head','dad1b6',(.169,y+.051,k*.091),(.021,.017,.062),0,8,(.16*k,.485*k,0))
        if f.lod<2:
            f.cord('head','c88a52',[(.239,y+.109,k*.151),(.133,y+.166,k*.16),(-.079,y+.274,0)],.005,-21)
    for j in range(-1,2):
        x,z=.13-.023*j*j,.084*j
        f.loft('torso','fcb25e' if j==0 else 'df7050',(x,h-.207,z),
               [(-.073,0,0),(.0,.012,.046),(.073,0,0)],sides=4,rotation=(0,-.42*j,0))


if __name__ != 'pattern':
    export(__file__,design)
