"""Abandoned luggage, debris and soft obstructions. All anchors remain local."""
import math
from . import sockets
from .abandoned import fruit, GREEN, BLUE
from .evacuation import SIDES
from .motor_pool import coachwork, RED
from .street_frontages import lettering
from .street_furniture import sack, turned, BLACK, STEEL, WHITE, IVORY, HONEY, OAK


def lost(s):
    """Travel case on its back with double leather straps and luggage tags."""
    coachwork(s,'shell',[(.012,-.687,.201,.25),(.047,-.722,.237,.283),
                         (.298,-.706,.228,.273),(.325,-.681,.206,.245)],RED,.069)
    coachwork(s,'welt',[(.206,-.732,.245,.288),(.236,-.732,.245,.288)],BLACK,.075)
    for k in SIDES:
        x=-.238+k*.256
        s.box('strap',(x,0,.183),(.069,.588,.316),OAK)
        s.box('buckle',(x,-.237,.343),(.085,.071,.032),HONEY)
        s.box('pin',(-.234+k*.091,-.321,.152),(.037,.103,.055),HONEY)
        s.tube('caster',(-.71,k*.196,.113),.059,.047,BLACK,(math.pi/2,0,0))
    s.box('grip',(-.232,-.37,.153),(.209,.037,.053),OAK)
    s.box('ticket',(-.27,-.071,.341),(.181,.124,.021),WHITE,angle=-.184)
    for i,paint in enumerate((BLUE,WHITE,GREEN)):
        s.box('linen',(.518,.263,.084+.15*i),(.516,.453,.156),paint,angle=.162-i*.169)
    s.tube('flask',(.452,-.307,.109),.096,.399,GREEN,(math.pi/2,0,0))
    s.tube('cap',(.452,-.512,.109),.068,.064,STEEL,(math.pi/2,0,0))


def glass(s):
    """Bottle glass in short broken strips with a dark underside and one chipped edge."""
    def piece(x,y,r,angle,z,colour):
        vs=[]
        for scale,h in ((1,.004),(.82,z)):
            for offset,stretch in ((0,1.158),(2.623,1),(3.748,.876)):
                a=angle+offset
                vs.append((x+r*scale*math.cos(a)*stretch,y+r*scale*math.sin(a)*stretch,h))
        if z>.03:  # tip of a snapped bottle neck
            vs[3]=(*vs[3][:2],.08)
        s.mesh('rim',vs,[(0,2,1),(0,1,4,3),(1,2,5,4),(2,0,3,5)],BLACK)
        s.mesh('glass',vs[3:],[(0,1,2)],colour)
        if s.lod==0 and r>.1:
            s.beam('glint',vs[3],vs[4],.006,STEEL)
    for i,(x,y) in enumerate(((.118,-.296),(-.346,.281),(-.461,-.33),(.509,.232),(.212,.552))):
        piece(x,y,.152-i*.01,i+.57,.032,GREEN)
        piece(x+.15,y-.09,.074,i,.021,STEEL)
    for i in range(17):
        angle=i*2.39
        piece(.893*math.cos(angle),.737*math.sin(angle),.09-.019*(i%3),i,.018,STEEL if i%2 else GREEN)


def sign(s):
    """The lower support has folded at a gusset. Top panel hangs from one ear."""
    turned(s,(-.369,0,0),[(0,.393),(.093,.389),(.143,.136),(.211,.108)],BLACK)
    s.tube('mast',(-.369,0,.494),.069,.925,STEEL)
    s.beam('bend',(-.37,0,.913),(-.062,.279,1.927),.126,STEEL)
    s.tube('bolt',(-.369,0,.94),.108,.158,BLACK,(math.pi/2,0,0))
    s.box('plate',(0,.126,1.666),(1.485,.131,.553),HONEY).rotation_euler.y=.154
    s.box('inset',(0,.116,1.666),(1.413,.155,.48),BLUE).rotation_euler.y=.154
    for k in SIDES:
        for i in range(3):
            x=.315*(i-1)
            for j in SIDES:
                s.beam('arrow',(x-.092,.126+.086*k,1.694+.154*j-.153*x),
                       (x+.071,.126+.086*k,1.653-.153*x),.078,WHITE)
    for k in SIDES:
        s.box('strip',(-.369,0,.371+k*.126),(.161,.155,.112),HONEY)


def breach(s):
    """An interrupted sandbag wall with loose sacks knocked into the road."""
    sockets.empty('breachSocket',(0,0,0),s.root)
    for side,name in zip(SIDES,('lineEndLSocket','lineEndRSocket')):
        sockets.empty(name,(side*1.8,0,0),s.root)
        for row in range(3):
            for i in range(1 if row==2 else 2):
                at=((1.617-.694*i+.061*(row%2))*side,.251-.083*row,.139+row*.263)
                sack(s,at,side*(.149*i-.091*row),('khaki',IVORY,'brass')[row])
        sack(s,(side*1.126,-.47,.139),side*.624,IVORY)
        sack(s,(side*.571,.524,.141),-side*.953,'khaki')
        if not s.lod:
            for i in range(4):
                turned(s,(side*(.166+.056*i),.171*math.cos(i),0),[(.002,.063),(.049,.036)],IVORY)


def drawers(s,x,y,z,width,count):
    """Drawer unit, with the top drawer ajar."""
    s.box('case',(x,y,z+.155*count),(.585,width,.31*count),OAK)
    for row in range(count):
        extent = .126 if row == count-1 else .018
        h = z+.155+.31*row
        s.box('drawer',(x+.279+extent*.5,y,h),(.091+extent,width-.072,.259),IVORY)
        s.box('handle',(x+.338+extent,y,h),(.056,.179,.039),HONEY)


def desk(s):
    """Freestanding school desk and a knocked-over stool."""
    for side in SIDES:
        y=side*1.004
        for x in (-.375,.279):
            s.tube('foot',(x,y,.427),.041,.844,BLACK)
            s.tube('ferrule',(x,y,.053),.068,.106,STEEL)
        s.box('crossbar',(-.033,y,.267),(.663,.048,.057),BLACK)
    s.box('apron',(-.366,0,.644),(.113,2.079,.372),OAK)
    s.box('top',(-.044,0,.865),(.989,2.493,.126),OAK)
    s.box('deskmat',(-.014,-.476,.933),(.591,.938,.023),GREEN)
    drawers(s,-.082,.77,.93,.694,1)
    seat = turned(s,(0,0,0),[(-.052,.309),(-.036,.332),(.028,.331),(.066,.295)],RED)
    seat.location=(.443,-.704,.34)
    seat.rotation_euler.y=math.pi/2
    for side in SIDES:
        for i in SIDES:
            s.beam('leg',(.44,-.704+i*.169,.34+side*.176),
                   (-.285,-.704+i*.219,.34+side*.205),.051,BLACK)


def barricade(s):
    """Settee dragged across the lane, wedged in with a dresser and loose timber."""
    drawers(s,-1.233,-.317,0,.872,4)
    s.box('chest',(-1.217,-.347,1.363),(.627,.792,.29),BLUE,angle=.144)
    s.box('sofa',(.341,0,.269),(2.503,1.045,.271),GREEN)
    s.box('back',(.341,.472,.762),(2.386,.226,.88),GREEN).rotation_euler.x=-.136
    for k in SIDES:
        for i in SIDES:
            turned(s,(.341+1.084*k,.397*i,0),[(0,.068),(.183,.092)],OAK)
        s.box('arm',(.341+k*1.108,0,.538),(.324,1.063,.523),GREEN)
        s.tube('roll',(.341+k*1.108,0,.811),.182,1.112,GREEN,(math.pi/2,0,0))
        s.box('cushion',(.341+k*.468,-.134,.486),(.92,.827,.226),IVORY)
        s.box('piping',(.341+k*.468,-.545,.488),(.9,.026,.031),OAK)
        s.box('pillow',(.342+k*.454,.236,.866),(.894,.293,.647),IVORY).rotation_euler.x=-.186
    s.box('rail',(.283,-.659,.639),(2.633,.107,.116),OAK).rotation_euler.y=-.086
    for k in SIDES:
        s.beam('brace',(.318+k*1.145,-.661,.092),(.318-k*.266,-.667,.772),.109,HONEY)
    s.box('duffel',(.067,.629,.247),(.931,.467,.436),BLUE,angle=.162)
    for k in SIDES:
        s.box('strap',(.067+k*.212,.629+k*.034,.246),(.064,.484,.454),OAK,angle=.162)


def sale(s):
    """A picked-over open rack and a shelf dropped across the pavement."""
    for x in (-.984,.984):
        s.box('post',(x,.831,.992),(.073,.084,1.984),BLACK)
        s.box('leg',(x,.517,.051),(.098,.822,.102),BLACK)
        s.beam('bracket',(x,.836,.892),(x,.286,1.232),.046,STEEL)
    s.box('crown',(0,.834,1.854),(2.131,.129,.294),RED)
    if s.lod<2:
        letters = lettering(s,'S A L E',(0,.759,1.846),.323,WHITE)
        letters.rotation_euler=(math.pi/2,0,0)
    for i,z in enumerate((.234,.689,1.264)):
        s.box('rack',(0,.547,z),(1.967,.678,.054),STEEL)
        s.box('lip',(0,.199,z+.045),(1.943,.032,.112),OAK)
        for j in range(3):
            s.box('tag',((j-1)*.674,.179,z+.038),(.138,.018,.071),WHITE)
        if i!=1:
            for j in range(3):
                fruit(s,(i-1)*(.864-.219*j),.333,z+.106,HONEY if j==2 else RED)
    s.box('shelf',(.021,-.384,.056),(1.919,.684,.081),IVORY,angle=.208)
    for i in range(7):
        x=.892*math.sin(1.37*i)
        y=-1.173+.387*math.cos(i*2.381)
        fruit(s,x,y,.083,HONEY if i%2 else RED)
    s.box('crate',(-.438,-.46,.286),(.451,.586,.389),OAK,angle=.141)
    s.box('label',(-.396,-.746,.31),(.271,.046,.157),WHITE,angle=.141)
