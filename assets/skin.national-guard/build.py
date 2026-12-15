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
    f.loft('head','77794f',(0,y,0),[(.049,.207,.211),(.092,.219,.225),(.155,.204,.21),
        (.212,.159,.17),(.253,.088,.096),(.266,0,0)],-21,16)
    f.loft('head','47472c',(0,y,0),[(.056,.217,.223),(.082,.222,.229)],-21,16)
    for k in (-1,1):
        f.oval('head','606340',(0,y+.004,k*.189),(.064,.079,.025),-21)
        f.oval('head','b4a675',(.076,y+.164,k*.154),(.077,.034,.018),-21,10,(.41*k,-.51*k,.22))
        f.oval('head','464834',(-.087,y+.144,k*.168),(.067,.041,.016),-21,8,(.4*k,.47*k,.3))
        f.oval('head','989158',(-.063,y+.225,k*.059),(.074,.023,.064),-21)
        f.loft('torso','888055',(.14,h-.212,.067*k),[(-.078,.016,.035),(-.058,.041,.067),(.037,.045,.066),(.054,.028,.06)])
        f.oval('torso','383b26',(.183,h-.192,.067*k),(.009,.013,.012))
    f.oval('head','433e31',(.201,y+.141,0),(.023,.042,.044),-21)
    footwear(f,'b28752','5c472e')


export(__file__,design)
