"""The teal cap has gold stitching and a short adjusting strap."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, postal

def design(f):
    postal(f,'ffca58','abd8cd')
    f.bead('head','ffd15a',(-.234,1.31,-.056),(-.234,1.31,.056),.018)
    f.bead('head','784130',(-.237,1.31,.016),(-.237,1.31,.042),.022)

export(__file__,design)
