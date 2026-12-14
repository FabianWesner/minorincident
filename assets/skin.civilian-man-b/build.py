"""Sunset patch, blue trucker cap and a short beard above a mustard hoodie."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, neighbor


def design(f):
    neighbor(f,'a04429','ffdda1',True)
    h=f.p['armR'].y
    y=f.p['head'].y+.135
    f.cord('torso','f9c767',[(-.166,h+.063,-.107),(-.214,h+.02,0),(-.166,h+.063,.107)],.016)
    f.loft('head','233952',(-.015,y,0),[(.076,.251,.232),(.166,.25,.23),(.231,.214,.203),
                                               (.264,.143,.144),(.286,.055,.061)],-21,16)
    f.oval('head','203552',(.189,y+.079,0),(.199,.023,.228),-21,14,(0,0,-.077))
    f.oval('head','fdf0cf',(.197,y+.174,0),(.046,.108,.184),-21,14,(0,0,.257))
    f.oval('head','e5582b',(.24,y+.181,0),(.014,.059,.069),-21,12,(0,0,.21))
    f.bead('head','fcb83a',(.251,y+.174,-.067),(.251,y+.174,.067),.012,role=-21)
    f.bead('head','293956',(.254,y+.156,-.06),(.254,y+.156,.06),.011,role=-21)
    f.oval('head','294464',(-.015,y+.283,0),(.034,.024,.036),-21,8)
    # Round the jaw but leave a clear window for the changing mouth.
    f.oval('head','5e3020',(.099,y-.155,0),(.089,.053,.133),-5,10)
    for k in (-1,1):
        f.oval('head','67372c',(.107,y-.106,k*.119),(.062,.075,.061),-5,10,(k*.46,.354*k,-.255))
        f.oval('head','5d352b',(.088,y-.044,k*.161),(.046,.089,.033),-5,8)
        f.oval('head','693120',(.196,y-.069,k*.044),(.014,.016,.047),-5,8,(.038*k,.373*k,0))
        if f.lod < 2:
            f.cord('head','49768c',[(-.22,y+.121,k*.115),(-.148,y+.235,k*.116),(-.041,y+.282,0)],.006,-21)


if __name__ != 'pattern':
    export(__file__,design)
