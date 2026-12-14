"""Sam in a field cap with a canvas vest and bound knee."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import crop_hair, footwear, dye, cap, utility, wrap, neighbor


def design(f):
    neighbor(f,'4a4b39','d1ab60')
    crop_hair(f)
    dye(f,'847a52','615851','50352b')
    utility(f,'666448','4d423a','bd8653')
    cap(f,'6b6647','494b31')
    wrap(f,'shinL','fff4d5',False)
    y=f.p['head'].y+.135
    f.oval('head','512e27',(.093,y-.15,0),(.09,.06,.142))
    for k in (-1,1):
        f.oval('head','5e3a2a',(.11,y-.117,k*.12),(.059,.069,.061))
    footwear(f,'794833','3b2c25')


export(__file__,design)
