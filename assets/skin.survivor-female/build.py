"""High ponytail, coral raglan sleeves, appliqué heart and rolled shorts."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from wardrobe import daypack, crown, high_tops, protection


def design(f):
    daypack(f, True)
    crown(f, True)
    for k in (-1,1):
        f.oval('pony1','df2635',(-.238,1.346,k*.079),(.051,.052,.059))
        f.oval('torso','df2433',(.131,.835,.026*k),(.012,.04,.036),sides=12)
        # Follow the same bend as the three main locks. Different lengths
        # give the tip a broken edge without leaving a gap at the crown.
        f.loft('pony3','7d3b27',(-.325,1.36,k*.07),[
            (-.208+.026*k,0,0,-.144,k*.025),(-.137,.038,.023,-.11,k*.041),
            (-.067,.059,.038,-.086,k*.039),(.007,.071,.04,-.045,k*.036),
            (.069,.055,.044,-.017),(.11,0,0,.026,-k*.016)])
    f.loft('torso','df2433',(.13,.81,0),[
        (-.058,0,0,-.008),(-.03,.011,.029,-.004),(.012,.012,.057),(.028,.01,.042)])
    high_tops(f)
    protection(f,True)


export(__file__,design)
