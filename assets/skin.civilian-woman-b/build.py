"""Lavender blouse with rolled cuffs, ID lanyard and a brass-buckled satchel."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, neighbor, bun, tote


def design(f):
    neighbor(f,'795089','ebccff')
    bun(f,.089,.222,.123,'ffc36d')
    h=f.p['armR'].y
    for k in (-1,1):
        f.cord('torso','ba3444',[(.046,h+.043,k*.108),(.132,h-.071,k*.061),(.135,h-.176,k*.013)],.011)
        f.oval('torso','dcccf4',(.109,h-.02,k*.074),(.017,.068,.035),sides=8,rotation=(k*.466,-.235*k,.238))
    f.loft('torso','af4c51',(.133,h-.216,0),[(-.057,.011,.056),(.059,.011,.056)],sides=8)
    f.loft('torso','fff3cd',(.137,h-.222,0),[(-.046,.012,.049),(.048,.011,.049)],sides=8)
    f.bead('torso','4e96a7',(.149,h-.242,-.03),(.149,h-.242,.03),.008)
    tote(f,'6f3a30','3a2a29')


if __name__ != 'pattern':
    export(__file__,design)
