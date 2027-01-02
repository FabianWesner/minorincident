"""Service equipment, ambulance and the cut ends of a road across a gully."""
import math
from .ring import mark
from . import sockets
from .heavy_transport import fascia, letter_side, lorry_cab, rolling_stock
from .motor_pool import coachwork, RED, GLASS
from .street_furniture import STEEL, WHITE, BLACK, HONEY, SLATE
from .street_frontages import lettering

SIDES = (-1, 1)


def skip(s):
    """Welded, tapering bin with two corrugated moulded lids and fork slots."""
    paint = 'foliageDark'
    coachwork(s, 'tub', [(.285,-.494,.494,1.091),(.399,-.525,.525,1.115),
                         (1.576,-.618,.618,1.245)], paint, .103)
    coachwork(s, 'rim', [(1.501,-.654,.654,1.29),(1.603,-.654,.654,1.29)], STEEL)
    for k in SIDES:
        y = k*.657
        s.box('lid', (0,y,1.693), (1.369,1.295,.178), BLACK)
        for j in range(-2,3):
            s.box('rib',(0,y+j*.237,1.807),(1.162,.111,.134),SLATE)
        for u in SIDES:
            x = u*.419
            s.tube('castor',(x,k*.945,.154),.154,.121,BLACK,(math.pi/2,0,0))
            if s.lod < 2:
                s.tube('hub',(x,k*1.014,.154),.078,.072,STEEL,(math.pi/2,0,0))
                s.box('fork',(x,k*.879,.235),(.142,.075,.216),STEEL)
        s.box('slot',(0,k*1.19,1.157),(.89,.214,.231),SLATE)
        s.box('opening',(0,k*1.301,1.158),(.818,.027,.161),BLACK)
        s.box('plate',(k*.609,0,1.031),(.043,.469,.318),WHITE)
        if s.lod == 0:
            for j in (-1,1):
                s.box('tape',(k*.623,j*.959,1.396),(.061,.301,.097),HONEY)
                for i in range(3):
                    a=j*(.382+i*.308)
                    s.beam('reinforcement',(k*.514,a,.393),(k*.619,a,1.496),.066,paint)
            for i in range(3):
                s.box('stencil',(k*.638,0,.958+i*.064),(.021,.312,.032),SLATE)


def pump(s):
    """Enamel dispenser with recessed clocks, a cable loop and two stanchions."""
    coachwork(s,'foot',[(0,-.339,.339,.692),(.144,-.338,.338,.69)],BLACK)
    coachwork(s,'column',[(.13,-.26,.26,.417),(1.44,-.26,.26,.417)],RED)
    coachwork(s,'display',[(1.36,-.279,.279,.47),(2.479,-.298,.298,.487)],WHITE)
    coachwork(s,'crown',[(2.44,-.31,.31,.527),(2.674,-.31,.31,.527),
                         (2.746,-.247,.247,.49)],RED)
    for k in SIDES:
        s.box('panel',(k*.291,0,1.957),(.056,.764,.676),SLATE)
        s.box('lcd',(k*.319,0,2.073),(.026,.628,.221),BLACK)
        if s.lod == 0:
            sign=lettering(s,'5.79',(k*.337,0,2.078),.157,WHITE)
            sign.rotation_euler=(math.pi/2,0,k*math.pi/2)
            for j in range(3):
                s.box('octane',(k*.326,j*.207-.207,1.808),(.028,.171,.118),[HONEY,RED,STEEL][j])
        s.tube('anchor',(0,k*.514,2.231),.063,.178,STEEL,(math.pi/2,0,0))
        hose=[(0,k*.553,2.24),(-.122,k*.658,2.174),(-.124,k*.665,.49),
              (-.06,k*.645,.331),(.107,k*.61,.297),(.217,k*.583,.43),(.23,k*.55,1.38)]
        for a,b in zip(hose,hose[1:]):
            s.beam('hose',a,b,.054,BLACK)
        s.beam('handle',hose[-1],(.091,k*.445,1.589),.113,HONEY)


def ambulance(s):
    """The shoulder wreck retains the original seat and door anchors."""
    rolling_stock(s,-3.3,3.217,[-1.95,2.254],.52,1.038,.302)
    lorry_cab(s,1.351,1.847,1.683,1.063,WHITE,True)
    nose=2.93 if s.decay else 3.156
    coachwork(s,'nose',[(.869,2.041,3.142,1.009),(1.477,2.06,3.101,1.026),
                        (1.693,2.094,nose,.94)],WHITE)
    fascia(s,3.16,1.094,1.231,.632,WHITE,bool(s.decay))
    coachwork(s,'box',[(.715,-3.247,.477,1.109),(.842,-3.25,.477,1.171),
                       (3.029,-3.25,.477,1.171),(3.164,-3.161,.381,1.063)],WHITE)
    for k in SIDES:
        y = k*1.171
        s.box('belt',(-1.403,y,1.623),(3.541,.052,.319),RED)
        s.box('stripe',(-1.41,y,1.376),(3.489,.048,.077),HONEY)
        s.mesh('aid', *mark((-.407,y,2.349), .727, .068, 'Y', (24,16,12)[s.lod]), 'backpackTeal')
        for x in (-2.889,.14):
            s.box('flasher',(x,k*.84,3.231),(.376,.269,.282),RED)
        s.box('mirror',(1.918,k*1.278,2.067),(.16,.18,.291),BLACK)
        s.beam('arm',(1.957,k*.998,1.816),(1.918,k*1.28,2.023),.068,STEEL)
        s.box('back',(-3.263,k*.509,1.94),(.122,.951,2.06),STEEL)
        s.box('glass',(-3.322,k*.509,2.47),(.036,.727,.582),GLASS)
        if s.lod<2:
            letter_side(s,'RESCUE',-1.973,k*1.192,2.31,.323,SLATE)
            for x in (-2.687,-1.47,-.282):
                s.box('locker',(x,y,1.076),(.891,.067,.411),STEEL)
                s.box('pull',(x,k*1.21,1.127),(.211,.036,.069),BLACK)
            for j in range(6):
                s.box('chevron',(-3.341,k*.51,1.078+.141*j),(.025,.811,.114),HONEY if j%2 else RED).rotation_euler.x=k*.094
        if s.decay:
            for j in range(4):
                s.beam('split',(1.071,y*.858,2.013),(1.48+j*.166,y*.924,1.77+j*.214),.052,BLACK)
            s.box('fold',(-2.086,y,1.924),(1.07,.15,.227),BLACK,angle=.134*k)
    for key,loc in [('driverSeat',(1,-.47,1.68)),('exitL',(1.12,-1.6,0)),('exitR',(1.12,1.6,0))]:
        sockets.empty(key,loc,s.root)



def abutment(s):
    """The two independent supporting walls outside the 16 m moving deck."""
    floor = -5.5
    for side in SIDES:
        x = side*8.46
        s.box('cheek',(x,0,-2.81),(.901,15.01,5.38),'sidewalk')
        s.box('bed',(x,0,-.339),(.983,14.979,.564),SLATE)
        for bank in SIDES:
            y = bank*6.66
            s.box('shaft',(x,y,-2.027),(1.54,1.426,6.91),'sidewalk')
            s.box('cap',(x,y,1.445),(1.668,1.602,.31),WHITE)
            s.box('warning',(x,y,.896),(1.582,1.496,.385),HONEY)
            s.box('sill',(side*13.53,y,.138),(9.14,.648,.294),'sidewalk')
            for i in range(4):
                xpost=side*(9.749+i*2.519)
                s.box('post',(xpost,y,.59),(.168,.206,1.088),SLATE)
                if s.lod<2:
                    s.box('foot',(xpost,y,.312),(.319,.298,.118),STEEL)
                    s.box('marker',(xpost,y-bank*.161,1.005),(.118,.056,.134),HONEY)
            for h in (.552,.981):
                s.box('rail',(side*13.532,y-bank*.113,h),(8.965,.185,.126),STEEL)
            if s.lod<2:
                for i in range(6):
                    z=floor+.411+i*.763
                    s.box('ashlar',(x-side*.441,y,z),(.882,1.379,.694),WHITE if i%2 else STEEL)
        for i in range(-4,5):
            y=i*1.292
            s.box('seat',(x-side*.396,y,-.731),(.713,.894,.484),STEEL)
            if s.lod<2:
                s.beam('knee',(x,y,-2.17),(x-side*.707,y,-.593),.279,SLATE)
            if s.lod==0:
                for j in SIDES:
                    s.tube('nut',(x-side*.789,y+.236*j,-.697),.091,.161,BLACK,(0,math.pi/2,0))
        for i in range(3):
            y=side*(i*2.413-2.43)
            s.box('spall',(side*(6.767-i*.683),y,-4.517-i*.213),
                  (1.127,2.77,.739),'sidewalk',angle=side*(.35+.19*i)).rotation_euler.y=side*.382
    for key,loc in [('debrisOrigin',(-7,0,2.2)),('smokeSocket',(0,0,floor+1)),('explosionSocket',(1.5,0,floor+1.5))]:
        sockets.empty(key,loc,s.root)


def crossbuck(s):
    """The signal towers straddle the central 4.30 m stretch zone.
    The driving view fits that middle to the width of the current lane."""
    s.box('ballast',(0,0,.203),(2.817,10.8,.406),BLACK)
    for j in range(-7,8):
        s.box('tie',(0,j*.714,.454),(2.564,.289,.098),'woodWarm')
    for k in SIDES:
        s.box('rail',(k*.791,0,.562),(.121,10.788,.112),STEEL)
        for t in (0,1):
            s.box('infill',(k*(.337+t*.779),0,.511),(.651,4.291,.164),SLATE)
        x,y=k*2.412,-k*2.862
        s.box('base',(x,y,.353),(.791,.753,.706),STEEL)
        s.tube('shaft',(x,y,1.972),.071,2.833,STEEL)
        s.box('motor',(x,y,1.062),(.408,.451,.572),HONEY)
        for j in SIDES:
            z=2.541
            v=y+j*.232
            s.tube('casing',(x,v,z),.217,.245,BLACK,(0,math.pi/2,0))
            s.tube('lens',(x+k*.147,v,z),.147,.082,'sirenRed',(0,math.pi/2,0))
            s.beam('crossbuck',(x+j*.046,y-.581,3.271-.392*j),
                   (x+j*.046,y+.581,3.271+.392*j),.132,WHITE)
            for i in range(2):
                if s.lod==2:break
                u=x+k*.123
                for direction in SIDES:
                    t=.298+i*.112
                    s.box('tip',(u,y+t*direction,3.271+j*t*direction*.675),
                          (.071,.093,.132),RED).rotation_euler.x=.594*j
        for i in range(7):
            s.box('mast',(x+.273*k,y,1.512+.212*i),(.141,.129,.218),RED if i%2 else WHITE)
        s.box('case',(k*3.351,-k*3.19,.844),(.724,.896,1.688),STEEL)
        if s.lod<2:
            s.box('badge',(k*3.713,-k*3.19,1.264),(.019,.482,.321),HONEY)
            for i in range(5):
                s.box('slot',(k*3.709,-k*3.19,.637+.078*i),(.019,.631,.034),SLATE)
