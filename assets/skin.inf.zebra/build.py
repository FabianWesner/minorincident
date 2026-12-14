"""Zoo trail · inf.zebra."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from savanna import zebra


def design(f):
    zebra(f, sick=True)


export(__file__,design)
