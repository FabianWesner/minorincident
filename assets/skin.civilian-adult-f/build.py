"""Floral skirt, tote and curl knot."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import pattern


def design(f):
    pattern(f,'civilian-woman-a')


export(__file__,design)
