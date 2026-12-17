"""Civil defence miniatures. The script actors keep their authored attachment frames."""
import math
from . import sockets
from .heavy_transport import OLIVE, SIDES, letter_side, rolling_wheel
from .motor_pool import coachwork, RED
from .street_furniture import BLACK, WHITE, STEEL, HONEY, turned

AXIAL = (0, math.pi / 2, 0)
LATERAL = (math.pi / 2, 0, 0)


def cab_points(s, seat, sill_x, sill_y):
    sockets.empty('driverSeat', seat, s.root)
    for side, label in zip(SIDES, ('L', 'R')):
        sockets.empty('exit'+label, (sill_x, side*sill_y, 0), s.root)


def lamp_points(s, front, rear):
    sockets.empty('lightsFront', front, s.root)
    sockets.empty('lightsBrake', rear, s.root)


def bowser(s):
    cab_points(s, (2.66,-.5,1.65), 2.6, 1.85)
    lamp_points(s, (5.41,0,1.58), (-5.53,0,1.3))
    s.box('frame', (0,0,.891), (10.91,1.225,.523), BLACK)
    for side in SIDES:
        for x in (-4.2, 4.15):
            rolling_wheel(s, x, side, 1.11, .67, .516)
        s.box('step', (2.35,1.2*side,.811), (1.856,.412,.16), STEEL)
        s.box('step', (2.35,1.129*side,1.114), (1.856,.451,.16), BLACK)
        s.box('hanger', (-.753,side*.964,.884), (3.718,.722,.849), RED)
        s.box('reflector', (-.753,side*1.336,.935), (3.48,.036,.171), WHITE)
    coachwork(s,'cab',[(1.344,1.803,5.46,1.351),(1.621,1.76,5.51,1.408),
                       (2.307,1.76,5.414,1.383),(2.404,1.823,5.376,1.322)], RED)
    coachwork(s,'screen',[(2.397,1.832,5.346,1.304),(3.425,1.882,4.876,1.237)], BLACK)
    coachwork(s,'roof',[(3.379,1.74,5.054,1.416),(3.508,1.74,5.082,1.42),
                        (3.726,1.962,4.834,1.24)], WHITE)
    s.box('lip',(5.438,0,1.132),(.445,2.935,.37),STEEL)
    s.box('grille',(5.47,0,1.832),(.137,1.37,.732),BLACK)
    for side in SIDES:
        s.beam('pillar',(5.283,side*1.248,2.34),(4.845,side*1.193,3.407),.155,RED)
        s.box('pillar',(2.029,side*1.237,2.899),(.309,.13,1.045),RED)
        s.box('marker',(5.481,side*1.061,1.697),(.123,.487,.277),WHITE)
        s.box('mirror',(4.402,side*1.514,2.944),(.238,.124,.512),BLACK)
        s.box('brace',(4.376,side*1.404,2.79),(.114,.27,.112),STEEL)
        s.box('glint',(3.474,side*1.406,2.171),(2.798,.027,.161),WHITE)
    drum = turned(s,(0,0,0),[(-3.321,.759),(-3.16,1.005),(-2.836,1.21),
                  (2.801,1.21),(3.158,1.044),(3.33,.719)], WHITE,(28,16,10))
    drum.location=(-1.952,0,2.625)
    drum.rotation_euler=AXIAL
    s.box('cradle',(-1.92,0,1.435),(6.834,2.729,.227),STEEL)
    s.box('bumper',(-5.347,0,1.114),(.513,2.854,.282),BLACK)
    for x in (-4.563,-3.29,-.624,.654):
        s.tube('binding',(x,0,2.625),1.265,.137,RED,AXIAL)
    for x in (-3.81,.18):
        s.tube('cap',(x,0,3.91),.344,.251,STEEL)
        s.tube('seal',(x,0,4.08),.388,.164,RED)
    for side in SIDES:
        s.box('stripe',(-1.955,side*1.2,2.582),(5.594,.064,.378),RED)
        letter_side(s,'H  0  6',-1.955,1.246*side,2.575,.291,WHITE)
        s.box('tail',(-5.504,side*.978,1.323),(.084,.395,.216),RED)
    if s.lod==2:
        return
    for i in range(6):
        s.box('slat',(5.55,0,1.543+i*.115),(.055,1.193,.043),STEEL)
    for side in SIDES:
        s.box('rail',(-5.342,.414*side,2.614),(.093,.095,2.543),STEEL)
        s.box('post',(3.484,1.282*side,2.912),(.137,.11,1.121),RED)
        for x in (-2.23,-1.087,.168):
            s.box('latch',(x,1.36*side,.795),(.112,.044,.114),BLACK)
    for j in range(7):
        s.box('rung',(-5.331,0,1.589+j*.339),(.088,.821,.078),STEEL)


def tracks(s, side, paint):
    y = side * 1.231
    strip=coachwork(s,'track',[(.004,-2.783,2.733,.375),(.492,-3.591,3.535,.395),
                               (.921,-3.583,3.468,.389),(1.282,-3.25,3.199,.368)],BLACK)
    strip.location.y=y
    for i in range(-3,4):
        x=i*.924
        s.tube('spool',(x,y+side*.396,.583),.441,.062,paint,LATERAL)
        s.tube('boss',(x,y+side*.436,.583),.191,.043,BLACK,LATERAL)
        if not s.lod:
            s.tube('nut',(x,y+side*.459,.583),.098,.041,STEEL,LATERAL)
    if s.lod < 2:
        for i in range(13):
            s.box('tread',(-2.575+.426*i,y,.092),(.159,.793,.128),STEEL)
    s.box('skirt',(-.02,y,1.311),(6.602,.811,.402),paint)
    for i in range(-3,4):
        if s.decay and i in (-2,1,2):
            continue
        s.box('panel',(i*.916,side*1.631,1.427),(.836,.081,.394),paint if i%2 else STEEL)
        if not s.lod:
            s.box('latch',(i*.916,side*1.647,1.498),(.209,.077,.064),BLACK)


def crawler(s):
    """Tracked armour with a seized, drooping turret on the wreck."""
    lamp_points(s,(3.3,0,1.3),(-3.42,0,.85))
    paint=BLACK if s.decay else OLIVE
    trim='hairChestnut' if s.decay else HONEY
    coachwork(s,'hull',[(.408,-3.228,2.728,1.007),(.896,-3.679,3.725,1.214),
                        (1.199,-3.711,3.706,1.493),(1.769,-3.32,2.347,1.488)],paint)
    for side in SIDES:
        tracks(s,side,paint)
        s.box('running-light',(3.262,side*.972,1.405),(.245,.343,.193),trim)
        s.box('rear-light',(-3.677,side*.93,1.049),(.083,.328,.185),BLACK if s.decay else RED)
        s.box('pennant',(1.32,side*.918,1.772),(.307,.862,.042),trim)
    upper=s.joint('turret',(-.25,0,1.72))
    hood=coachwork(s,'hood',[(0,-1.882,1.49,1.133),(.334,-2.049,1.637,1.344),
                              (1.034,-1.679,1.083,1.128),(1.158,-1.487,.972,.978)],paint,.31)
    hood.parent=upper
    s.tube('cap',(-.457,0,1.314),.631,.343,paint,parent=upper)
    if s.decay:
        # Blown hatch, scorched opening and torn armour reveal a hot core.
        s.tube('rim',(-.457,0,1.498),.596,.059,trim,parent=upper)
        s.tube('opening',(-.457,0,1.533),.507,.04,BLACK,parent=upper)
        s.tube('lid',(-1.184,0,1.415),.581,.094,paint,(0,-.52,.23),parent=upper)
        for i in range(5):
            s.box('embers',(-.72+i*.119,.135*math.sin(4*i),1.559+.004*i),(.073,.365,.034),RED,upper,angle=i*.7)
    else:
        s.tube('lid',(-.457,0,1.475),.677,.106,paint,parent=upper)
        s.box('crest',(-.408,0,1.636),(.647,.271,.292),paint,upper)
    for k in SIDES:
        s.box('stowage',(-1.544,k*.988,.84),(.555,.493,.58),paint,upper)
        if s.decay:
            for i in range(5):
                x=.38*i-.91
                s.box('scorch',(x,k*(1.263+.01*i),.552),(.223,.111,.49+.23*math.sin(i)),BLACK,upper).rotation_euler.y=.37
                s.box('torn skirt',(x+1.62,k*(1.654+.008*i),1.39),(.363,.089,.51),trim).rotation_euler.y=.27*i
            continue
        s.box('badge',(-.211,k*1.271,.575),(.433,.063,.321),WHITE,upper)
        if s.lod<2:
            s.box('number',(.23,k*1.278,.572),(.137,.068,.296),WHITE,upper)
            s.box('loop',(-.967,k*1.137,1.031),(.597,.109,.126),paint,upper)
    prop=s.joint('gun')
    prop.parent=upper
    prop.location=(1.55,0,.4)
    sockets.empty('muzzle',(4.66,0,0),prop)
    silhouette=turned(s,(0,0,0),[(0,.324),(.602,.345),(.758,.184),(3.886,.151),
                                 (4.013,.236),(4.382,.236),(4.624,.173)],BLACK)
    silhouette.rotation_euler=AXIAL
    silhouette.parent=prop
    if s.decay:
        # Buckled engine cover and split armour over a hot engine bay.
        for i in range(6):
            x=-3.13+.231*i
            s.box('engine vent',(x,0,1.79),(.133,1.58,.052),trim if i%2 else RED)
            s.box('peeled deck',(x,.17,1.85+.08*(i%3)),(.18,1.39,.097),paint).rotation_euler.x=.27*(i%3-1)
        for k in SIDES:
            for i in range(4):
                flap=s.box('breach',(.19+i*.29,k*.84,1.115),(.253,.51,.079),trim,upper)
                flap.rotation_euler.y=.24+i*.21
        upper.rotation_euler.z=.17
        upper.rotation_euler.x=-.09
        prop.rotation_euler.y=.41
    if s.lod<2:
        for i in range(9):
            s.box('grating',(-2.604+.143*(i-4),0,1.793),(.061,1.855,.063),BLACK)
        for side in SIDES:
            s.tube('bag',(-2.743,side*1.269,1.797),.273,.864,STEEL,AXIAL)
            s.box('stripe',(-2.674,side*1.227,2.059),(.178,.194,.051),trim)


def rotors(s):
    main=s.joint('mainRotor',(-.3,0,3.99))
    s.tube('boss',(0,0,.038),.275,.277,BLACK,parent=main)
    for i in range(4):
        a=i*math.pi/2
        blade=s.box('rotor',(2.414*math.cos(a),2.414*math.sin(a),0),
                    (4.829,.213,.057),BLACK,main,a)
        blade.rotation_euler.x=.125
    tail=s.joint('tailRotor',(-5.59,.25,2.72))
    s.tube('pin',(0,.123,0),.118,.203,BLACK,LATERAL,tail)
    for i in range(2):
        fan=s.box('fan',(0,.129,0),(1.975,.069,.151),BLACK,tail)
        fan.rotation_euler.y=i*math.pi/2


def undercarriage(s):
    for side in SIDES:
        s.tube('skid',(-.143,side*1.11,.087),.087,3.862,BLACK,AXIAL)
        s.beam('toe',(1.738,side*1.11,.091),(2.106,side*1.11,.297),.135,BLACK)
        for x in (-1.374,1.137):
            s.beam('leg',(x,side*.673,.801),(x,side*1.11,.101),.143,BLACK)
        s.box('board',(-.248,side*1.147,.537),(1.382,.484,.083),OLIVE)
        suffix='R' if side<0 else ''
        pod=s.joint('doorGun'+suffix,(0,.95*side,1.38))
        s.box('pod',(.114,.23*side,0),(.762,.413,.363),BLACK,pod)
        s.tube('prop',(.883,.111*side,.02),.113,1.078,BLACK,AXIAL,pod)
        sockets.empty('muzzle'+suffix,(1.43,0,.02),pod)


def windhover(s):
    cab_points(s,(1,.4,1.5),.1,1.6)
    lamp_points(s,(2.3,0,.72),(-5.97,0,4.24))
    rotors(s)
    undercarriage(s)
    coachwork(s,'belly',[(.414,-1.547,1.524,.572),(.616,-1.794,2.139,.917),
                         (1.127,-2.337,2.686,1.194),(1.486,-2.468,2.681,1.218)],OLIVE,.834)
    coachwork(s,'glass',[(1.45,-1.747,2.647,1.191),(1.918,-1.777,2.423,1.192),
                         (2.496,-1.687,1.742,1.004)],BLACK,.723)
    coachwork(s,'crown',[(2.426,-2.221,1.941,1.086),(2.634,-2.009,1.607,1.032),
                         (2.878,-1.877,.846,.765)],OLIVE,.437)
    coachwork(s,'back',[(1.147,-2.39,-1.116,1.021),(1.783,-2.559,-1.233,1.143),
                         (2.638,-2.069,-.976,.896)],OLIVE,.432)
    boom=turned(s,(0,0,0),[(0,.172),(.425,.204),(4.295,.593)],OLIVE)
    boom.location=(-6.221,0,2.667)
    boom.rotation_euler.y=math.pi/2+.189
    s.beam('tail',(-5.627,0,2.611),(-6.017,0,4.111),.351,OLIVE)
    s.box('warning',(-6.018,0,4.212),(.387,.251,.18),HONEY)
    s.box('wing',(-5.095,0,2.564),(.591,2.816,.138),OLIVE)
    s.tube('mast',(-.3,0,3.386),.163,1.103,BLACK)
    s.tube('gearbox',(-.3,0,3.081),.537,.467,OLIVE)
    s.tube('spot',(2.36,0,.889),.185,.238,WHITE,AXIAL)
    s.beam('frame',(2.646,0,1.461),(1.818,0,2.467),.131,OLIVE)
    for k in SIDES:
        s.beam('post',(.773,k*1.178,1.408),(.739,k*1.014,2.536),.143,OLIVE)
        s.box('slider',(-.361,k*1.136,1.718),(1.675,.209,1.55),OLIVE)
        s.box('pane',(-.348,k*1.249,1.927),(1.337,.068,.736),BLACK)
        s.box('band',(-.364,k*1.243,1.213),(1.702,.061,.196),HONEY)
        s.tube('cowl',(-.699,k*.655,2.905),.379,1.928,OLIVE,AXIAL)
        s.tube('intake',(.266,k*.655,2.91),.286,.111,BLACK,AXIAL)
        if s.lod==2:
            continue
        s.tube('collar',(-1.691,k*.651,2.902),.307,.29,BLACK,AXIAL)
        s.box('grip',(.273,k*1.269,1.463),(.248,.085,.081),WHITE)
        s.box('runner',(-.653,k*1.178,2.467),(2.431,.136,.068),BLACK)
        s.box('tip',(-5.095,k*1.371,2.561),(.611,.098,.167),HONEY)
        for j in range(4):
            s.box('vent',(-1.26+.117*j,k*1.008,2.964),(.067,.082,.241),BLACK)
