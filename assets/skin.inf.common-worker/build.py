"""common worker · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from outbreak import body


def design(f):
    at, coat = body(f, 1.07, .242, '414664', '404058', '362d37', '42322b', 'worker', True)
    # A skewed, torn necktie, with the collar visible from the back.
    coat('ead6af', [(.961, .98, -.016), (1.055, .96, -.015), (1.144, .68, -.018)])
    f.loft('torso', 'bf3639', at(.87, .175), [
        (-.268, 0, 0, .068, -.082), (-.209, .022, .047, .052, -.072),
        (-.051, .022, .026, .016), (0, .038, .046)])


export(__file__, design)
