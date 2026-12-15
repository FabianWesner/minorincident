"""Diamond club jacket, tomato bill and cream piping."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from outbreak import export, body, COVER
from atelier import linear
from mathutils import Vector


def design(f):
    at, coat = body(f, 1, .236, 'eae3cb', '393445', 'b7463c', '76382c', 'cap', sleeves='cb423d',ragged=False)
    for i,role in enumerate(f.roles):
        if role == COVER:
            f.colors[i*3:i*3+3] = linear('e41e2b')
    f.oval('head','fff0c1',f.p['head']+Vector((.246,.21,0)),(.03,.053,.051))
    coat('b43b3a', [(.011,.96,.01),(.102,.963,.01)])
    f.oval('torso','a73035',at(.77,.15,-.098),(.03,.065,.051),rotation=(0,.54,0))
    f.oval('torso','e41e2b',at(.77,.171,-.11),(.015,.041,.034),rotation=(0,.54,0))


    f.oval('head','fff3df',f.p['head']+Vector((.157,.279,0)),(.073,.092,.146),COVER)

export(__file__, design)
