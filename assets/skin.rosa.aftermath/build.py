"""Rosa with rescue braces, black gloves and a tied crown."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import footwear, sides, dye, sweep, cross, neighbor, bun


def design(f):
    neighbor(f,'d53029','fff9e6')
    dye(f,'fff2d6','364361','733621','392e33')
    bun(f,.179,.172,.103,'b91a1e')
    sweep(f,'8d4226')
    h=f.p['armR'].y
    w=f.p['hip'].y
    for side,k in sides:
        f.loft('torso','ca3431',(0,h,k*.103),[(w-h,.022,.034,.1),(-.185,.018,.032,.123),
            (-.078,.02,.033,.123),(.018,.029,.03,.075),(.05,.086,.029,.014)])
        f.oval('shin'+side,'ca8e3b',f.p['shin'+side],(.099,.094,.084))
        f.oval('foot'+side,'2e2f39',f.p['foot'+side],(.094,.102,.085))
    f.loft('hip','372f36',(0,w,0),[(-.037,.14,.204),(.034,.144,.206)])
    f.oval('torso','303034',(.132,h-.13,0),(.033,.06,.099))
    cross(f,.165,h-.131,0,'fff6d8')
    footwear(f,'363241','242332')


export(__file__,design)
