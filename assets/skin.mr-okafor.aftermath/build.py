"""Mr Okafor in favourite argyle and a bandaged sleeve."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import pattern, dye, wrap


def design(f):
    pattern(f,'civilian-elderly')
    dye(f,'892f3e','957452',complexion='895134')
    wrap(f,'armR',stain=False)


export(__file__,design)
