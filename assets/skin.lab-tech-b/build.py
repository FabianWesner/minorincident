"""Netted bun and pleated surgical mask tucked under the chin."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, neighbor, bun


def design(f):
    neighbor(f,'74426a','ffc788')
    bun(f,.201,.132,.115,'daecd7',True)
    h,y=f.p['armR'].y,f.p['head'].y+.135
    for k in (-1,1):
        f.cord('torso','874a77',[(.041,h+.035,k*.108),(.124,h-.07,k*.055),(.139,h-.16,0)],.011)
        f.cord('head','fcffed',[(.019,y-.019,.226*k),(.081,y-.082,.185*k),(.119,y-.166,.116*k)],.007)
    f.oval('head','5dbebc',(.112,y-.19,0),(.085,.056,.17),sides=14,rotation=(0,0,.314))
    for j in range(2 if f.lod < 2 else 1):
        f.cord('head','abeee2',[(.157,y-.161-.022*j,-.129),(.197,y-.174-.022*j,0),
                            (.157,y-.161-.022*j,.129)],.008)


export(__file__,design)
