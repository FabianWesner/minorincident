"""White medical cap, winged shoulder embroidery, red ponytail ribbon."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, postal

def design(f):
    postal(f, '138788', 'fff3c9')
    for k in (-1,1):
        f.bead('pony1','c52138',(-.221,1.328,0),(-.228,1.349,k*.093),.02,.049)
        f.bead('pony1','ee4141',(-.226,1.324,0),(-.26,1.265,k*.094),.023,.014)
    f.bead('pony1','ffac43',(-.258,1.327,0),(-.223,1.328,0),.025)

export(__file__,design)
