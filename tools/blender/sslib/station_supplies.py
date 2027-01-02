"""Fittings in the service alcoves, facing positive X."""
import math
from .ring import mark
from . import sockets, palette
from .subway_fixtures import light

INK, JADE, IVORY, GOLD = 'uiDark', 'backpackTeal', 'khakiLight', 'schoolBusYellow'


def beacon(s):
    s.box('endPlate',(-.045,0,.36),(.055,.38,.72),INK)
    s.box('plinth',(.011,0,.36),(.09,.318,.633),JADE)
    for h in (.151,.568):
        s.tube('socket',(.088,0,h),.127,.084,IVORY)
    core=s.tube('globe',(.089,0,.358),.095,.36,'sirenRed')
    core.data.materials.clear()
    core.data.materials.append(palette.mat('sirenRed',True))
    for k in (-1,1):
        s.box('shield',(.179,k*.076,.358),(.025,.025,.401),INK)
        if s.lod<2:
            for z in (.063,.657):
                s.tube('nut',(-.013,k*.135,z),.021,.03,IVORY,(0,math.pi/2,0))
    for z in (.223,.498):
        s.box('strap',(.205,0,z),(.028,.216,.039),JADE)
    light(s,'emergency',(.23,0,.36),'light_siren_red','metro-emergency','damaged','emi_sirenRed')
    sockets.empty('mountSocket',(-.075,0,.36),s.root)


def cold_case(s):
    s.box('foam',(0,0,.333),(.507,.8,.617),JADE)
    s.box('reinforced',(0,0,.063),(.532,.82,.126),INK)
    s.box('rim',(0,0,.605),(.537,.83,.089),INK)
    s.box('lid',(0,0,.711),(.528,.821,.143),IVORY)
    for k in (-1,1):
        s.box('hinge',(0,k*.207,.872),(.066,.069,.203),INK)
        for side in (-1,1):
            s.box('latch',(.249*k,side*.294,.616),(.045,.069,.214),GOLD)
            if s.lod<2:
                s.box('shoe',(.23*k,side*.369,.136),(.078,.081,.208),INK)
        face=k*.257
        s.box('badge',(face,0,.348),(.026,.335,.325),IVORY)
        s.mesh('firstAid', *mark((k*.274,0,.348), .207, .019, count=(20,16,12)[s.lod]), JADE)
    s.box('grip',(0,0,.966),(.083,.493,.063),GOLD)
