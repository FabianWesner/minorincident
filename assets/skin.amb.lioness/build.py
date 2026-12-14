"""Enclosure study · amb.lioness."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from cats import cat


def design(f):
    cat(f, male=False, sick=False)


export(__file__,design)
