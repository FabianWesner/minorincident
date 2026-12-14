"""Mottled cover, webbing, chin pads and field pouches."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import crop_hair, footwear, dye, utility, neighbor


def design(f):
    neighbor(f,'6a7044','e7c475',True)
    crop_hair(f)
    dye(f,'838665','635f43','534234','39332b')
    utility(f,'747349','414535','c0ad78')
    y=f.p['head'].y+.135
    h=f.p['armR'].y
    f.loft('head','77794f',(0,y,0),[(.046,.237,.251),(.097,.257,.274),(.177,.237,.248),
        (.258,.19,.207),(.292,.108,.13),(.31,0,0)],-21,16)
    f.loft('head','47472c',(0,y,0),[(.058,.253,.269),(.093,.265,.279)],-21,16)
    for k in (-1,1):
        f.oval('head','606340',(0,y+.004,k*.22),(.077,.101,.038),-21)
        f.oval('head','b4a675',(.091,y+.197,k*.178),(.094,.042,.022),-21,10,(.41*k,-.51*k,.22))
        f.oval('head','464834',(-.104,y+.169,k*.19),(.081,.059,.02),-21,8,(.4*k,.47*k,.3))
        f.oval('head','989158',(-.077,y+.252,k*.072),(.093,.037,.082),-21)
        f.loft('torso','888055',(.14,h-.212,.067*k),[(-.078,.016,.035),(-.058,.041,.067),(.037,.045,.066),(.054,.028,.06)])
        f.oval('torso','383b26',(.183,h-.192,.067*k),(.009,.013,.012))
    f.oval('head','433e31',(.238,y+.166,0),(.027,.059,.058),-21)
    footwear(f,'b28752','5c472e')


export(__file__,design)
