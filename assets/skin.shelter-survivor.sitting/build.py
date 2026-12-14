"""Emergency shelter, sitting."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import shelter


def design(f):
    shelter(f,'e9a323','874325')
    f.oval('head','723427',(.106,f.p['head'].y-.016,0),(.089,.043,.125))


export(__file__,design)
