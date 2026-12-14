"""Dale in denim coveralls with pockets, curls and sleeve dressing."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import dye, sweep, wrap, neighbor


def design(f):
    neighbor(f,'203452','9abdd5')
    dye(f,'46689b','304c78','4d2e27')
    wrap(f,'foreArmL')
    sweep(f,'553126')
    y=f.p['armR'].y
    for k in (-1,1):
        f.loft('torso','365887',(.112,y-.135,.076*k),[(-.052,.014,.038),(.029,.023,.047),(.044,.014,.053)])
        f.oval('torso','d7af5f',(.135,y-.119,.076*k),(.009,.01,.011))


export(__file__,design)
