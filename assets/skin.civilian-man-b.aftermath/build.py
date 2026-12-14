"""Hoodie and wrapped wrist."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import pattern, repair, wrap


def design(f):
    pattern(f,'civilian-man-b')
    repair(f)
    wrap(f,'foreArmL')


export(__file__,design)
