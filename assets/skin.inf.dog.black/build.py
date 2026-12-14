"""Campaign pack · inf.dog.black."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from shepherd import shepherd


def design(f):
    shepherd(f, 'black')


export(__file__,design)
