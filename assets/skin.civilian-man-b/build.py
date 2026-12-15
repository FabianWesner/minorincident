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
    f.loft('head','396084',(-.015,y,0),[(.076,.229,.215),(.142,.217,.207),(.206,.177,.169),
                                               (.252,.115,.111),(.269,.046,.048)],-21,16)
    f.oval('head','203552',(.176,y+.079,0),(.169,.023,.186),-21,14,(0,0,-.077))
    f.oval('head','fdf0cf',(.169,y+.155,0),(.043,.089,.147),-21,14,(0,0,.257))
    f.oval('head','e5582b',(.21,y+.163,0),(.014,.059,.069),-21,12,(0,0,.21))
    f.bead('head','fcb83a',(.221,y+.156,-.067),(.221,y+.156,.067),.012,role=-21)
    f.bead('head','293956',(.224,y+.138,-.06),(.224,y+.138,.06),.011,role=-21)
    f.oval('head','e59e44',(-.015,y+.267,0),(.034,.024,.036),-21,8)
    # Round the jaw but leave a clear window for the changing mouth.
    f.oval('head','5e3020',(.099,y-.155,0),(.089,.053,.133),-5,10)
    for k in (-1,1):
        f.oval('head','67372c',(.107,y-.106,k*.119),(.062,.075,.061),-5,10,(k*.46,.354*k,-.255))
        f.oval('head','5d352b',(.088,y-.044,k*.161),(.046,.089,.033),-5,8)
        f.oval('head','693120',(.196,y-.069,k*.044),(.014,.016,.047),-5,8,(.038*k,.373*k,0))
        if f.lod < 2:
            f.cord('head','90b7c5',[(-.206,y+.109,k*.109),(-.143,y+.207,k*.115),(-.032,y+.27,0)],.006,-21)


if __name__ != 'pattern':
    export(__file__,design)
