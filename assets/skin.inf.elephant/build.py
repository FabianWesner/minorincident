"""Zoo trail · inf.elephant."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from savanna import elephant


def design(f):
    elephant(f, sick=True)


export(__file__,design)
