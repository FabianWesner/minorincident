"""suburban mom · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import tote
from outbreak import export, body


def design(f):
    at, coat = body(f, 1.09, .234, 'f67898', 'ae927c', 'd66457', 'ab5430', 'waves')
    coat('ee7297', [(-.37, 1.48, .029), (-.26, 1.38, .025), (.146, .984, .017)])
    coat('702e4a', [(.092, 1.033, .018), (.206, .996, .016)])
    for k in (-1,1):
        f.oval('torso', 'ffdf8a', at(.11,.192,.041*k), (.029,.035,.059), rotation=(k*.44,0,0))


    tote(f,'99562a','5d3229')

export(__file__, design)
