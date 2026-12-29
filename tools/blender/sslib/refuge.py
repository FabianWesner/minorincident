"""Escape landmarks. Mesh positions in local metres. +X faces out to the road."""
import math
from . import sockets
from .street_furniture import turned
from .street_frontages import lettering
from .storefronts import BAKED, BRICK, STONE, INK, GLASS, GILT, display, sail
from .row_houses import bays
from .porch_houses import gable

SIDES = (-1,1)
CELLAR_Y = 1.6


def back_door(s, metal=GILT):
    y = CELLAR_Y
    door=s.joint('door_cellar',(-3.62,1.05,.2))
    for j in range(5):
        s.box('board',(-.045,.109+j*.22,1.19),(.113,.212,2.38),INK,door)
    for z in (.304,1.85):
        s.box('ledger',(-.117,.549,z),(.078,1.042,.122),INK,door)
    for k in SIDES:
        s.box('jamb',(-3.653,y+k*.687,1.48),(.288,.236,2.617),STONE)
        s.box('lantern',(-3.759,y+k*1.14,1.917),(.342,.29,.541),metal)
        for z in (1.618,2.21):
            s.box('shade',(-3.753,y+k*1.14,z),(.39,.362,.089),INK)
        s.beam('knee',(-3.766,y+k*.83,2.49),(-4.324,y+k*.83,3.151),.101,GLASS)
    s.box('threshold',(-3.958,y,.083),(1.142,2.293,.166),STONE)
    s.box('shelter',(-3.64,y,2.846),(.321,2.186,.538),GLASS)
    s.box('canopy',(-4.034,y,3.224),(.94,2.526,.148),INK).rotation_euler.y=-.103
    if s.lod<2:
        lettering(s,'SHELTER',(-3.814,y,2.856),.375,STONE,side=-1)
        for k in SIDES:
            s.box('stud',(-3.819,y+k*.96,2.825),(.049,.073,.079),metal)
    sockets.empty('cellarDoorSocket',(-4.1,y,.2),s.root)


def hardware(s):
    if s.decay in ('w5', 'w6'):
        from .open_shells import hardware_store
        return hardware_store(s)
    s.surface_keys=BAKED
    roof=s.joint('roof')
    s.box('socle',(0,0,.112),(7.188,8.49,.224),STONE)
    s.box('store',(0,0,3.769),(7.133,8.387,7.188),BRICK)
    for z in (.59,3.695,7.255):
        s.box('course',(0,0,z),(7.373,8.535,.189),STONE)
    gable(s,roof,(-3.854,3.918),0,9.088,7.34,2.58,BRICK,INK)
    for k in SIDES:
        bays(s,(0,k*4.194),(0,k),(-2.039,0,2.039),(2.014,5.594))
        bays(s,(k*3.569,0),(k,0),(-2.663,-.739,1.162,3.029),(5.562,))
        display(s,3.64,k*2.355,2.64,top=2.631)
        sail(s,3.63,k*2.363,2.637,2.914,7,GLASS)
        s.box('column',(k*3.524,-4.133,3.682),(.341,.326,7.298),STONE)
    display(s,-3.61,-2.14,2.426,foot=.958,top=2.778,side=-1)
    back_door(s)
    s.box('frame',(3.635,0,1.411),(.289,1.862,2.526),INK)
    display(s,3.819,0,1.612,foot=.357,top=2.388)
    s.box('stoop',(4.274,0,.098),(1.446,2.312,.196),STONE)
    s.box('header',(3.807,0,3.797),(.326,7.644,.897),INK)
    s.box('shelf',(3.827,0,4.257),(.49,7.856,.106),GLASS)
    s.box('chimney',(-1.834,-.572,9.106),(.803,.674,2.962),BRICK)
    s.box('hood',(-1.834,-.572,10.681),(.94,.791,.208),STONE)
    s.box('hanger',(4.574,-3.701,5.637),(2.071,.167,.178),INK)
    s.box('blade',(4.768,-3.702,4.928),(1.583,.236,1.349),GLASS)
    for k in SIDES:
        if s.lod<2:
            sign=lettering(s,'K',(4.788,-3.702+k*.135,4.931),1.158,GILT)
            sign.rotation_euler=(math.pi/2,0,math.pi if k>0 else 0)
    if s.lod<2:
        lettering(s,"KESSLER'S   HARDWARE",(3.985,0,3.811),.618,STONE)
    sockets.empty('shopDoorSocket',(4.9,0,.2),s.root)


def metro(s):
    """Sunken steps under a vault of sea glass on paired iron ribs."""
    roof=s.joint('roof')
    damaged=s.decay in ('w5', 'w6')
    s.box('landing',(2.742,0,.605),(1.084,4.742,1.21),STONE)
    s.box('foundation',(-2.772,0,.578),(.971,4.753,1.156),STONE)
    for i,top in enumerate((.801,.403)):
        s.box('step',(3.495+.485*i,0,top/2),(.484,4.078,top),STONE)
    for i in range(8):
        top=1.15-.125*i
        x=1.941-.559*i
        s.box('stair',(x,0,top/2),(.558,2.411,top),INK)
        s.box('nosing',(x+.214,0,top),(.127,2.406,.046),STONE)
    for k in SIDES:
        s.box('cheek',(0,k*1.798,.597),(6.491,1.199,1.194),BRICK)
        s.box('stone',(0,k*1.819,1.231),(6.527,1.206,.119),STONE)
        y=k*1.812
        for x in (-2.742,-1.021,.739,2.551):
            turned(s,(x,y,1.284),[(0,.157),(.228,.158),(.281,.101),(2.65,.093),(2.794,.167)],INK)
            if s.lod<2:
                s.tube('ferrule',(x,y,2.289),.116,.124,GILT)
                s.beam('knee',(x,y,3.443),(x,y*.651,4.057),.094,INK)
        for z in (1.381,2.051,4.096):
            s.box('rail',(-.092,y,z),(5.583,.112,.098),INK)
        if s.lod<2:
            for i in range(18):
                s.box('upright',(-2.595+i*.296,y,1.711),(.048,.051,.741),INK)
        s.beam('handrail',(-2.093,k*1.103,.98),(2.151,k*1.103,2.079),.071,GILT)
        s.tube('lamp',(2.609,y,3.721),.205,.412,GILT)
        if damaged:
            s.box('channel',(2.43,k*1.442,2.411),(.219,.176,2.389),INK)
            s.box('serviceTile',(-.064,k*1.189,.699),(4.396,.061,.942),STONE)
            s.box('routeLine',(-.051,k*1.143,.94),(4.277,.044,.159),GLASS)
            for x in (-1.71,.136,1.816):
                s.box('downlight',(x,k*1.12,.744),(.428,.083,.162),GILT)
            s.box('louvre',(2.937,y,1.454),(.337,.496,.325),INK)
            for j in range(3):
                s.box('vent',(3.104,y,1.364+.087*j),(.037,.371,.038),GILT)
            for z,x in ((.403,4.162),(.802,3.681),(1.212,3.222)):
                s.box('caution',(x,k*1.033,z+.003),(.118,1.72,.026),GILT)
    count=(16,10,6)[s.lod]
    def arc(x,j,z=0):
        theta=math.pi*j/count
        return (x,-2.131*math.cos(theta),4.061+1.092*math.sin(theta)+z)
    for i in range(count):
        # Glazing has fallen in along the rear half. Leave the leading
        # rib and the outer shoulders intact to frame the open stair.
        rear=-3.029
        if damaged and count*.14<i<count*.87:
            rear=(1.376,-.098,1.401,1.408)[i%4]
            if s.decay == 'w6':
                rear=2.84-.35*(i%3)
        verts=[arc(x,j,a) for a in (-.068,0) for x,j in
               ((rear,i),(2.916,i),(2.916,i+1),(rear,i+1))]
        panel=s.mesh('vault',verts,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],GLASS)
        panel.parent=roof
        for x in (-3.03,-1.559,-.101,1.403,2.921):
            rib=s.beam('ridge',arc(x,i),arc(x,i+1),.101,INK)
            rib.parent=roof
    s.box('strip',(2.615,0,3.747),(.141,3.582,.621),INK)
    if damaged:
        s.box('blind',(2.57,0,4.415),(.192,2.98,1.262),INK)
        s.box('enamel',(2.693,0,4.157),(.131,3.598,.981),GLASS)
        for k in SIDES:
            s.box('border',(2.782,0,4.141+k*.466),(.127,3.64,.073),GILT)
        lettering(s,'M E T R O',(2.792,0,4.014),.668,STONE,resolution=3)
        if s.lod<2:
            lettering(s,'F A I R H A V E N',(2.792,0,4.436),.262,GILT,resolution=2)
    elif s.lod<2:
        lettering(s,'LAKESHORE',(2.701,0,3.782),.447,STONE)
    for i,colour in enumerate((INK,GILT,GLASS)):
        sign=turned(s,(0,0,0),[(0,.71-.069*i),(.163,.71-.069*i)],colour,(30,20,12))
        sign.location=(2.72+i*.126,0,5.723)
        sign.rotation_euler.y=math.pi/2
    lettering(s,'M',(3.157,0,5.747),1.103,STONE)
    shutter=s.joint('shutter',(2.43,0,1.2))
    n=8 if s.lod else 16
    for i in range(n):
        s.box('shutter',(0,0,1.2+(i+.5)*2.31/n),(.09,2.839,2.31/n-.006),STONE,shutter)
    s.box('handle',(.065,0,1.284),(.059,.475,.089),STONE,shutter)
    if damaged:
        for i in range(5):
            s.box('brace',(.053,0,1.42+.434*i),(.047,2.747,.04),STONE,shutter)
    for name,p in [('shutterSocket',(2.43,0,1.2)),('entranceSocket',(4.6,0,0)),
                   ('stairTopSocket',(2,0,1.2)),('stairBottomSocket',(-1.9,0,.15))]:
        sockets.empty(name,p,s.root)


OAK = 'woodWarm'
LIME = 'khakiLight'
IRON = 'uiDark'
FLOOR = .3


def steps(s):
    """The back wall at -3.30 and fifteen stair nosings match the landing."""
    for i in range(15):
        h=FLOOR+2.8*(i+1)/15
        x=1.5-(i+.5)*.32
        s.box('step',(x,-1.8,h/2),(.319,1.044,h),OAK)
        if s.lod<2:
            s.box('nose',(x+.121,-1.8,h),(.084,1.074,.042),LIME)
        if i%3==0:
            s.box('post',(x,-1.249,h+.412),(.081,.099,.847),IRON)
    s.beam('rail',(1.58,-1.249,1.205),(-2.87,-1.249,3.795),.112,OAK)
    for i in range(8):
        h=.562+.353*i
        s.box('retaining',(1.201-.605*i,-2.628,h/2),(.604,.549,h),BRICK)
    door=s.joint('door_cellar',(-3.36,-.4,FLOOR))
    for i in range(8):
        s.box('stave',(0,.1+.2*i,1.148),(.111,.198,2.293),OAK,door)
    for z in (.451,1.07,1.988):
        s.box('batten',(.07,.8,z),(.066,1.571,.109),OAK,door)
    for y in (-.6,1.4):
        s.box('jamb',(-3.389,y,1.403),(.332,.361,2.657),OAK)
        s.box('socket',(-3.195,y,1.351),(.201,.217,.138),IRON)
    s.box('header',(-3.369,.4,2.715),(.354,2.48,.204),OAK)


def stores(s):
    for x in (-2.983,-1.369,.216):
        for y in (1.758,2.21):
            s.box('upright',(x,y,1.408),(.078,.08,2.241),IRON)
    for z in (.49,1.112,1.815):
        s.box('plank',(-1.38,1.975,z),(3.304,.589,.086),OAK)
        for i in range(4):
            x=-2.579+i*.791
            s.box('box',(x,1.913,z+.247),(.676,.484,.413),LIME if i%2 else BRICK)
            if s.lod<2:
                s.box('seal',(x,1.905,z+.261),(.112,.511,.424),OAK)
                s.box('label',(x-.129,1.658,z+.244),(.158,.021,.104),STONE)
    for x,y in ((2.67,1.53),(3.419,1.115),(3.43,2.02)):
        turned(s,(x,y,FLOOR),[(0,.314),(.158,.356),(.536,.398),(.903,.361),(1.044,.326)],OAK)
        for z,r in ((.108,.355),(.467,.401),(.899,.371)):
            turned(s,(x,y,FLOOR),[(z,r),(z+.086,r+.014)],IRON)
        s.tube('bung',(x+.103,y+.044,1.355),.061,.059,LIME)


def storehouse(s,roof):
    """The basement island doubles as a garden outbuilding until the cutaway opens."""
    def part(name,p,d,paint=IRON):
        return s.box(name,p,d,paint,roof)
    part('felt',(0,0,3.892),(8.793,6.789,.219))
    for k in SIDES:
        part('fascia',(k*4.348,0,3.756),(.102,6.771,.241),OAK)
        part('barge',(0,k*3.304,3.753),(8.646,.155,.237),OAK)
        part('return',(k*4.245,-.007,2.008),(.169,6.441,3.619))
        part('gable',(.024,k*3.177,2.001),(8.493,.19,3.591))
    for i in range(-6,7):
        part('seam',(i*.676,0,4.007),(.057,6.677,.063))
    for i in range(-4,5):
        part('post',(i*1.058,-3.276,1.951),(.123,.101,3.476),OAK)
    for y in (-2.98,-1.92,-.94,.94,1.92,2.98):
        part('pier',(-4.332,y,1.919),(.121,.174,3.433),OAK)
    for z in (.438,2.68,3.418):
        part('rail',(.01,-3.294,z),(8.641,.119,.133),OAK)
        part('rail',(-4.363,.021,z),(.096,6.414,.133),OAK)
    for x in (-2.15,2.15):
        part('board',(x,-3.287,1.556),(1.916,.061,2.07),OAK)
        part('frame',(x,-3.325,2.042),(1.636,.067,.853))
        part('centre',(x,-3.361,2.022),(.096,.049,.838),OAK)
    if s.lod<2:
        for i in range(-3,4):
            part('slat',(-4.377,.004,1.494+i*.241),(.066,1.91,.198),OAK)
        for k in SIDES:
            part('drain',(4.299*k,-3.321,1.914),(.103,.116,3.443))


def cellar(s):
    """Cutaway on the camera side. Full brick piers and a clerestory behind the cast."""
    roof=s.joint('roof')
    s.box('slab',(0,0,.112),(8.793,6.771,.224),IRON)
    for i in range(18):
        s.box('floorboard',(0,(i-8.5)*.369,.258),(8.644,.364,.084),OAK if i%4 else LIME)
    s.box('backing',(4.16,.093,1.93),(.443,6.493,3.545),IRON)
    s.box('return',(.052,2.994,1.894),(8.419,.597,3.391),IRON)
    s.box('footing',(0,-3.079,.383),(8.706,.484,.482),BRICK)
    s.box('side',(-3.978,.02,.494),(.735,6.081,.694),BRICK)
    pitch=.359 if s.lod<2 else .536
    for j in range(9 if s.lod<2 else 6):
        z=.518+j*pitch
        for i in range(8):
            u=i-.457*(j%2)
            tone=LIME if (3*i+5*j)%7 in (3,6) else BRICK
            s.box('header',(3.976,-2.727+u*.802,z),(.264,.791,pitch-.011),tone)
            s.box('brick',(-3.52+u*.984,2.761,z),(.962,.278,pitch-.014),tone)
    for y in (-2.783,2.538):
        s.box('pier',(3.793,y,1.973),(.292,.31,3.489),OAK)
    s.box('apron',(3.829,.022,2.92),(.207,2.618,1.002),OAK)
    s.box('daylight',(3.691,0,2.917),(.116,2.382,.794),LIME)
    for i in range(5):
        s.box('iron',(3.621,(i-2)*.461,2.904),(.069,.052,.916),IRON)
    s.box('sill',(3.62,0,2.447),(.442,2.756,.151),LIME)
    for h in (1.923,2.156):
        s.tube('pipe',(1.095,2.475,h),.066,4.997,IRON,(0,math.pi/2,0))
    steps(s)
    stores(s)
    storehouse(s,roof)
    # The wall bracket leaves the view from the stair to the door open.
    s.box('bracket',(-.68,2.139,3.319),(.163,1.24,.148),IRON)
    s.beam('strut',(-.68,2.617,2.814),(-.68,1.741,3.312),.085,IRON)
    s.tube('cord',(-.68,1.666,3.038),.019,.6,IRON)
    turned(s,(-.68,1.666,2.648),[(0,.281),(.041,.312),(.154,.092),(.253,.087)],LIME)
    for name,p in [('cellarDoorSocket',(-3.2,.4,.3)),('braceSocket',(-3.1,.4,1.35)),
                   ('stairBottomSocket',(1.9,-1.8,.3)),('stairTopSocket',(-2.9,-1.8,3.1)),
                   ('bulbSocket',(-.68,1.666,2.51))]:
        sockets.empty(name,p,s.root)
