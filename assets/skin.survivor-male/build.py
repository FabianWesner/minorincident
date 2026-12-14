"""Wind-swept crown, varsity jacket, raised hood and utility trousers."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from wardrobe import daypack, crown, high_tops, protection


def design(f):
    daypack(f, False)
    crown(f, False)
    f.oval('torso','eee4d3',(-.078,.958,0),(.123,.085,.189),sides=16)
    f.loft('torso','fff3db',(0,0,0),[
        (.606,.012,.062,.133),(.654,.014,.058,.129),
        (.722,.014,.05,.111),(.866,.015,.057,.127),(.932,.023,.071,.097)])
    for side,k in [('L',-1),('R',1)]:
        f.oval('torso','ffefd5',(.038,.953,k*.081),(.097,.049,.067),rotation=(0,0,-.32))
        f.oval('torso','e2cbb8',(-.052,.979,k*.114),(.103,.057,.058),rotation=(0,0,-.28))
        f.loft('arm'+side,'f7e9d4',f.p['arm'+side],[
            (-.159,.063,.062),(-.141,.076,.073),(-.098,.088,.083),(-.072,.081,.082)],
            rotation=(-.36*k,0,.32))
        f.oval('leg'+side,'6a5a44',(.016,.46,k*.19),(.067,.068,.033))
        f.oval('leg'+side,'95734d',(.02,.49,k*.207),(.064,.021,.022))
    high_tops(f)
    protection(f,False)


export(__file__,design)
