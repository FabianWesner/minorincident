"""Emergency shelter, lying."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import shelter, wrap


def design(f):
    shelter(f,'448698','3d302a')
    wrap(f,'foreArmL',stain=False)


export(__file__,design)
