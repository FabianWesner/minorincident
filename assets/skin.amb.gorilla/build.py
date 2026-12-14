"""Canopy and pond · amb.gorilla."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from primates import primate


def design(f):
    primate(f, small=False, sick=False)


export(__file__,design)
