"""Campaign pack · inf.dog."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from shepherd import shepherd


def design(f):
    shepherd(f, 'brown')


export(__file__,design)
