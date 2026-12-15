"""Bloodied track shirt and a faded two-tone baseball cap."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from outbreak import export, body
from mathutils import Vector
from responders import stains


def design(f):
    at, coat = body(f,.94,.177,'f8e9de','343041','db423b','3a2738','headband',ragged=False)
    o=f.p['head']
    f.oval('head','95404b',o+Vector((.018,.259,0)),(.211,.146,.213),sides=14)
    f.oval('head','e7c7b1',o+Vector((.154,.285,0)),(.094,.107,.166),sides=12)
    f.oval('head','712938',o+Vector((.2,.213,0)),(.16,.021,.18),sides=12)
    coat('b33431',[(.103,.971,.01),(.17,.95,.011)])
    stains(f)


export(__file__, design)
