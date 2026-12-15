"""delivery driver · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from outbreak import export, body


def design(f):
    at, coat = body(f, 1.022, .254, '294e8b', '404353', 'bc4835', '513332', 'cap')
    coat('e44334', [(.72, 1.078, .006), (.934, 1.049, -.009)])
    f.loft('torso', 'e98b39', at(.48,-.236), [
        (-.163,.095,.161),(-.107,.143,.202),(.172,.127,.201),(.214,.089,.148)])
    f.oval('torso','be3124',at(.54,-.352),(.029,.067,.088))


    f.loft('head','ffbd39',f.p['head'],[(.21,.018,.062,.243),(.29,.012,.009,.222)],sides=6)
    for k in (-1,1):
        f.oval('torso','bb2328',at(.61,-.368,k*.055),(.018,.031,.033))

export(__file__, design)
