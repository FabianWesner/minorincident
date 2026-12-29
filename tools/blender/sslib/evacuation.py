"""Evacuation structures. The officer decks stay open to the west.
Authored heights refer to the unchanged layout posts. All lengths in metres."""
import json
import math
from pathlib import Path
from . import palette, sockets
from .street_frontages import lettering
from .street_furniture import WHITE, STEEL, HONEY
from .motor_pool import coachwork

DARK = 'navy'
CLOTH = 'apronOlive'
SAND = 'khakiLight'
SIDES = (-1, 1)


def lights(source):
    table = Path(__file__).resolve().parents[3] / 'src/data/lightAnchors.json'
    return json.loads(table.read_text())[source]


def optic(s, source, shape):
    """Retain the per-lens linkage through merging and static batching."""
    pos = source['position']
    lamp = sockets.empty(source['name'], (pos[0], -pos[2], pos[1]), s.root)
    mount = s.joint('head_'+source['name'].split(':')[1])
    shape.parent = mount
    shape.data.materials[0] = palette.mat('windowGlow', True)
    data = {k:v for k,v in source.items() if k not in ('name','position','direction')}
    data.update(emissiveNodes=[mount.name], tiers='all')
    lamp['ss_light'] = json.dumps(data)


def tower(s, cx, cy, covered):
    """Raised observation floor. Open central lane and unobstructed footing."""
    def post(name,x,y,z,w,d,h,colour):
        return s.box(name,(cx+x,cy+y,z),(w,d,h),colour)
    post('walkway',0,0,4.14,2.788,2.785,.24,STEEL)
    for k in SIDES:
        y = 1.2*k
        for j in SIDES:
            x = j*1.2
            post('plinth',x,y,.185,.347,.336,.37,STEEL)
            post('leg',x,y,2.456,.155,.16,4.887,DARK)
            post('collar',x,y,3.892,.263,.236,.361,HONEY)
            if s.lod<2:
                post('foot',x,y,.447,.225,.218,.173,HONEY)
                post('band',x,y,2.265,.221,.221,.144,STEEL)
                post('cap',x,y,4.834,.219,.23,.134,STEEL)
                s.beam('knee',(cx+x,cy+y,3.225),(cx+x*.392,cy+y,4.068),.113,STEEL)
        for j in SIDES:
            if j<0 and s.lod==2:
                continue
            s.beam('angle',(cx-1.159*j,cy+y,.46),(cx+1.159*j,cy+y,3.903),.089,DARK)
            s.beam('web',(cx+y,cy-1.176*j,.464),(cx+y,cy+1.176*j,3.95),.088,DARK)
        post('fascia',0,k*1.349,4.113,2.802,.107,.194,DARK)
        post('handrail',0,k*1.306,4.824,2.704,.104,.101,STEEL)
        post('windbreak',0,k*1.303,4.539,2.631,.065,.445,CLOTH)
        post('banner',0,k*1.333,4.592,1.204,.056,.354,DARK)
        for x in (-.311,0,.311):
            post('rank',x,k*1.364,4.59,.138,.032,.272,HONEY).rotation_euler.y=-.444
        if s.lod<2:
            for i in range(-4,5):
                post('batten',i*.259,k*1.334,4.34,.031,.053,.134,STEEL)
            post('lower-tie',0,y,1.14,2.35,.116,.094,STEEL)
        post('riser',1.553,k*.356,2.144,.079,.076,4.288,DARK)
        for z in (1.318,3.761):
            post('support',1.389,k*.356,z,.454,.084,.093,STEEL)
    rungs = 8 if s.lod==2 else 13
    for i in range(rungs):
        post('step',1.538,0,.239+i*3.871/(rungs-1),.124,.711,.069,HONEY)
    if covered:
        post('cap',0,0,5.712,2.991,2.999,.127,DARK)
        post('rain',0,0,5.82,2.836,2.887,.106,CLOTH)
        for k in SIDES:
            for j in SIDES:
                post('column',j*1.208,k*1.204,5.144,.134,.127,1.125,DARK)
                post('joint',j*1.208,k*1.204,5.603,.203,.203,.159,HONEY)
            post('ridge',0,k*.988,5.893,2.706,.076,.067,SAND)


def lookout(s):
    tower(s,0,0,False)


def boundary(s):
    """Precast walls with flared feet, recessed blue panels and yellow fins."""
    for k in SIDES:
        y = k*4.2
        for x in (-7,-4,-1,2):
            s.box('sole',(x,y,.143),(2.817,1.194,.286),STEEL)
            s.box('concrete',(x,y,1.16),(2.762,.366,2.063),STEEL)
            s.box('cope',(x,y,2.157),(2.807,.498,.142),DARK)
            for j in SIDES:
                side = y+j*.213
                s.box('inset',(x,side,1.42),(2.384,.078,1.094),DARK)
                s.box('stripe',(x,side,.711),(2.475,.081,.097),HONEY)
                for dx in (-1.285,1.285):
                    if s.lod<2:
                        s.beam('brace',(x+dx,y+j*.445,.219),(x+dx,side,1.92),.151,STEEL)
                if s.lod<2 and x in (-7,2):
                    for step in (-1,0,1):
                        for half in SIDES:
                            offset = step*.633+x
                            s.beam('arrow',(offset-.158,y+j*.27,1.424+half*.348),
                                   (offset+.122,y+j*.27,1.425),.125,HONEY)
                elif s.lod<2:
                    sign = lettering(s,'04  /  EVAC' if x==-4 else 'KEEP  CLEAR',
                                     (x,y+j*.263,1.395),.312,WHITE,resolution=2)
                    sign.rotation_euler = (math.pi/2,0,0 if j<0 else math.pi)
        s.box('top-rail',(-2.506,y,2.841),(11.653,.078,.073),DARK)
        for i in range(9):
            x = -8.188+i*1.425
            s.box('stud',(x,y,2.479),(.069,.081,.729),DARK)
            if s.lod < 2:
                for j in SIDES:
                    s.beam('basket',(x,y,2.634),(x+j*.354,y+.108,2.249),.037,STEEL)


def canopy(s):
    """An arched field shelter at the original 3.6 by 2.6 metre tent."""
    x,y = -.8,-6.6
    frame = [(.0,1.255),(1.528,1.355),(2.178,1.212),(2.554,.849),(2.827,.319)]
    canvas = coachwork(s,'canvas',[(z,-2.61,1.012,w) for z,w in frame],CLOTH,.198)
    canvas.location.y = y
    for sx in (-2.418,-.8,.839):
        for side in SIDES:
            for (a,w),(b,v) in zip(frame, frame[1:]):
                s.beam('rib',(sx,y+side*w,a+.05),(sx,y+side*v,b+.043),.128,SAND)
        s.box('ridge',(sx,y,2.868),(.124,.689,.124),SAND)
    s.box('flap',(1.026,y,1.064),(.071,1.644,2.091),DARK)
    s.tube('valance',(1.063,y,2.13),.162,2.027,SAND,(math.pi/2,0,0))
    if s.lod<2:
        for j in SIDES:
            s.box('strap',(1.179,y+.652*j,2.124),(.099,.094,.349),DARK)
            for i in (-1,1):
                s.box('cross',(x,y+j*1.369,1.016),(.683 if i==1 else .166,.094,.166 if i==1 else .683),WHITE)
        s.box('floor',(1.285,y,.05),(.631,1.626,.1),STEEL)


def road_gate(s):
    """Gate arm follows the same local X rotation about the layout hinge."""
    s.box('gate-base',(-6,-1.8,.16),(.749,.697,.32),STEEL)
    s.box('gate-drive',(-6,-1.8,.786),(.496,.508,1.239),HONEY)
    s.box('housing',(-6,-1.8,1.378),(.552,.538,.193),DARK)
    gate=s.joint('gateArm',(-6,-1.8,1.18))
    s.box('arm',(0,1.8,0),(.16,3.7,.18),WHITE,gate)
    for y in (.32,1.098,1.871,2.639,3.41):
        s.box('band',(0,y,0),(.176,.332,.193),DARK,gate)
    for k in SIDES:
        s.tube('hinge',(-6+k*.25,-1.8,1.18),.163,.095,STEEL,(0,math.pi/2,0))
        bag_wall(s,k*2.664)


def bag_wall(s,centre):
    # Taper the ends into the neighbouring bag to leave soft scallops in silhouette.
    layers, count = ((3,9),(3,9),(2,7))[s.lod]
    profile = (
        [(-.146,.69),(-.056,.996),(.061,1.012),(.149,.711)],
        [(-.146,.711),(.014,1.023),(.149,.739)],
        [(-.182,.823),(.196,.987)],
    )[s.lod]
    for layer in range(layers):
        for i in range(count):
            angle = math.tau*(i+layer*.45)/count
            length = 2.98/count
            x = -3.7+1.006*math.cos(angle)
            y = centre+.815*math.sin(angle)
            bag = coachwork(s,'sack',[(z,-length*f,length*f,.266*f) for z,f in profile],SAND,.148)
            bag.location=(x,y,(.196 if s.lod==2 else .156)+layer*.748/layers+.008*math.sin(angle))
            bag.rotation_euler.z=angle+math.pi/2


def clearance(s):
    """Four individually addressable work lamps and a double-sided sign."""
    for light in lights('kit.army-checkpoint'):
        x,z,negative_y = light['position']
        y = -negative_y
        s.tube('mast',(x,y,z/2),.093,z,DARK)
        s.box('foot',(x,y,.283),(.379,.392,.566),STEEL)
        s.box('visor',(x,y,z+.118),(.786,.906,.206),DARK)
        s.box('wing',(x,y,z+.243),(.711,.761,.092),HONEY)
        lens = s.box('lens',(x,y,z-.015),(.751,.765,.106),WHITE)
        optic(s,light,lens)
    for z in (3.662,4.998):
        s.box('beam',(0,0,z),(.223,6.167,.151),DARK)
    s.box('frame',(0,0,4.351),(.286,5.42,1.371),HONEY)
    for k in SIDES:
        s.box('enamel',(k*.154,0,4.344),(.084,5.291,1.239),DARK)
        lettering(s,'EVAC   04',(k*.206,0,4.463),.824,WHITE,side=k,resolution=2)
        s.box('bar',(k*.207,0,3.963),(.067,4.332,.079),HONEY)
        if s.lod<2:
            s.beam('brace',(0,2.91*k,2.726),(0,1.917*k,3.697),.137,DARK)


def lane(s):
    boundary(s)
    tower(s,4.3,3.5,True)
    canopy(s)
    road_gate(s)
    clearance(s)
