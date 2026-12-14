"""Mia in a coral print dress with a mended cardigan."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import pattern, sides, dye, wrap


def design(f):
    pattern(f,'civilian-woman-a')
    dye(f,'eb514a','b33938','79392a')
    wrap(f,'foreArmL')
    y=f.p['hip'].y
    for i in range(-2,3):
        x=.148-.011*i*i
        f.oval('torso','ffe0bb',(x,y-.063+.039*(i%2),.079*i),(.017,.018,.019),sides=8)


export(__file__,design)
