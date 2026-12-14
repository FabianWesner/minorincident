"""Marcus in teal with a saffron dressing and olive chinos."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import pattern, dye, repair, wrap


def design(f):
    pattern(f,'civilian-man-a')
    dye(f,'287890','626135','582f24')
    wrap(f,'armL','f4b52e')
    repair(f)


export(__file__,design)
