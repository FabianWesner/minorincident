"""Corgi, with a folded red bib, cream piping and tapered medical panniers."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export

def design(f):
    for i,(x,y,z) in enumerate(f.verts):
        if f.names[f.owner[i]] == 'packSocket' and abs(z)>.2:
            squeeze=max(0,(.474-y)/.17)
            f.verts[i]=(-.17+(x+.17)*(1-squeeze*.2),y+.042*squeeze,z*(1-squeeze*.075))
    for k in (-1,1):
        # The bib sits clear of the collar on the moving neck.
        f.bead('body','bd1d3b',(.373,.433,.164*k),(.492,.286,0),.057,.011)
        f.bead('body','ff5238',(.429,.433,.145*k),(.493,.309,0),.036,.016)
        f.cord('packSocket','c4f4d0',[(-.336,.659,k*.394),(-.303,.671,k*.404),(-.02,.671,k*.404),(.036,.636,k*.395)],.012)
        f.bead('packSocket','fab346',(-.34,.546,k*.418),(-.296,.545,k*.418),.013)
        if f.lod<2:
            f.bead('body','fff4db',(.438,.43,.13*k),(.501,.306,0),.009)
            for x in (-.356,.017):
                f.bead('packSocket','134959',(x,.518,k*.389),(x,.418,k*.387),.015)
    f.bead('packSocket','134959',(-.28,.725,0),(-.09,.725,0),.026)
    f.bead('packSocket','ffb747',(-.24,.748,0),(-.128,.748,0),.018)

export(__file__,design)
