"""delivery driver · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from outbreak import body


def design(f):
    at, coat = body(f, 1.022, .254, '294e8b', '404353', 'bc4835', '513332', 'cap')
    coat('e44334', [(.72, 1.078, .006), (.934, 1.049, -.009)])
    f.loft('torso', '213455', at(.48,-.236), [
        (-.163,.095,.161),(-.107,.143,.202),(.172,.127,.201),(.214,.089,.148)])
    f.oval('torso','dd8540',at(.54,-.352),(.029,.067,.088))


export(__file__, design)
