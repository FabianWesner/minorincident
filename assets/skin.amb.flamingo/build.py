"""Canopy and pond · amb.flamingo."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from pond import bird


def design(f):
    bird(f, sick=False)


export(__file__,design)
