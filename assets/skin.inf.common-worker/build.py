"""common worker · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from outbreak import export, body


def design(f):
    at, coat = body(f, 1.07, .242, '414664', '404058', '362d37', '42322b', 'worker')
    # A skewed, torn necktie, with the collar visible from the back.
    coat('ead6af', [(.961, .98, -.016), (1.055, .96, -.015), (1.144, .68, -.018)])
    f.loft('torso', 'bf3639', at(.87, .175), [
        (-.268, 0, 0, .068, -.082), (-.209, .022, .047, .052, -.072),
        (-.051, .022, .026, .016), (0, .038, .046)])


    f.loft('torso','fff1dd',at(.54,.18),[(-.21,.027,.072),(.045,.037,.103),(.19,.012,.099)])
    for k in (-1,1):
        f.bead('torso','ad182a',at(.78,.21,.067*k),at(.39,.202,.048*k),.023,.008)

export(__file__, design)
