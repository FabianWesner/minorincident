"""Emergency shelter, bandaged."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import wrap, shelter


def design(f):
    shelter(f,'eda82d')
    wrap(f,'armR')
    wrap(f,'foreArmR',stain=False)


export(__file__,design)
