"""Street furniture with functional blade, light and wire attachment positions."""
import math
from .evacuation import SIDES, lights, optic
from .street_furniture import turned, BLACK, STEEL, WHITE, HONEY, OAK
from . import palette
from .motor_pool import tyre

BRASS = 'brass'
IRON = 'tealDark'
GREEN = 'tealLight'
RED = 'survivorRed'


def pedestal(s, radius, height):
    rings = [(0,1),(.12,1),(.17,.855),(.49,.731),(.61,.691),(.75,.569),(1,.434)]
    turned(s,(0,0,0),[(a*height,r*radius) for a,r in rings],IRON)
    for h,r in ((.189,.859),(.676,.679),(.933,.484)):
        s.tube('ferrule',(0,0,h*height),radius*r,.044,BRASS)
    if s.lod<2:
        for i in range(6):
            a = math.tau*i/6
            s.tube('bolt',(radius*.887*math.cos(a),radius*.887*math.sin(a),.128*height),radius*.066,.048,STEEL)


def lantern(s):
    """Octagonal crown and splayed iron ribs about the original light."""
    pedestal(s,.318,.811)
    turned(s,(0,0,0),[(.751,.109),(.929,.084),(2.461,.064),(2.648,.107),
                       (2.771,.136),(2.883,.208),(2.941,.219)],IRON)
    s.tube('flag',(0,0,2.964),.238,.057,BRASS)
    for z in (.818,1.016,2.486,2.659):
        s.tube('band',(0,0,z),.116,.046,BRASS)
    optic(s,lights('prop.street-lamp')[0],turned(s,(0,0,0),[(2.986,.182),(3.433,.262)],WHITE,(12,8,8)))
    turned(s,(0,0,0),[(3.398,.272),(3.461,.308),(3.514,.281),(3.578,.187),
                       (3.629,.114),(3.768,.052)],IRON)
    s.tube('drip',(0,0,3.456),.321,.042,BRASS)
    turned(s,(0,0,0),[(3.681,.081),(3.747,.046),(3.801,.074),(3.861,.019)],BRASS)
    for k in SIDES:
        for j in SIDES:
            s.beam('rib',(.129*k,.129*j,2.956),(.191*k,.191*j,3.467),.036,IRON)
    if s.lod<2:
        for k in SIDES:
            s.beam('scroll',(0,k*.054,2.483),(0,k*.227,2.735),.039,IRON)
            s.beam('tip',(0,k*.227,2.735),(0,k*.107,2.885),.035,BRASS)


def post(s):
    """Fallback lettering sits behind district-specific enamel atlas faces."""
    from .street_frontages import lettering
    pedestal(s,.17,.582)
    s.tube('post',(0,0,1.395),.067,1.738,IRON)
    for z in (.61,1.912,2.04):
        s.tube('band',(0,0,z),.091,.055,BRASS)
    s.beam('stiffener',(0,0,1.732),(0,.414,2.167),.057,IRON)
    s.beam('stiffener',(0,0,1.732),(0,-.414,2.167),.057,IRON)
    for z in (2.265,2.65):
        s.box('enamel',(-.007,0,z),(.198,1.29,.349),GREEN)
        for k in SIDES:
            lettering(s,'MAIN ST' if z<2.5 else 'PARK AVE',(-.007+k*.104,0,z),.195,WHITE,side=k)
            s.box('lip',(-.009,0,z+k*.174),(.218,1.303,.029),BRASS)
            s.box('end',(-.01,k*.644,z),(.212,.056,.346),IRON)
    s.tube('ball',(0,0,2.847),.058,.096,BRASS)


def hydrant(s):
    profile = [(0,.26),(.084,.269),(.134,.21),(.25,.189),(.694,.182),
               (.732,.218),(.82,.209),(.916,.172),(.973,.098)]
    turned(s,(0,0,0),profile,RED)
    for z,r in ((.106,.26),(.733,.237),(.788,.21)):
        s.tube('rim',(0,0,z),r,.038,BRASS)
    s.tube('bolt',(0,0,1.009),.091,.137,BRASS)
    for x,y in ((1,0),(0,1),(-1,0),(0,-1)):
        direction=(0,math.pi/2,0) if x else (math.pi/2,0,0)
        s.tube('socket',(x*.22,y*.22,.524),.14,.167,RED,direction)
        s.tube('ring',(x*.283,y*.283,.524),.119,.043,BRASS,direction)
        s.tube('cap',(x*.311,y*.311,.524),.068,.039,IRON,direction)
    if s.lod<2:
        for i in range(8):
            a = math.tau*i/8
            s.tube('lug',(.211*math.cos(a),.211*math.sin(a),.773),.023,.058,IRON)


def mast(s):
    """The sagging service cables meet opposite ends of each insulator rake."""
    s.asymmetric_front = True
    turned(s,(0,0,0),[(0,.207),(.51,.198),(4.86,.132),(7.119,.096)],OAK)
    for z in (.323,.676,4.717):
        s.tube('collar',(0,0,z),.213,.097,IRON)
    s.box('case',(-.246,0,4.062),(.338,.518,.859),STEEL)
    # Local +Y along the cable spans, +X across them after the quarter turn.
    for low,high,x in ((6.28,6.93,.2),(5.68,6.31,.12),(5.22,5.88,-.34)):
        for h,y,dx in ((low,2.32,x),(high,-.71,.12)):
            z = h-.128
            s.box('crossarm',(dx/2,y/2,z-.109),(.16,abs(y)+.143,.136),OAK)
            s.beam('bracket',(0,0,z-.758),(dx/2,y*.713,z-.12),.065,IRON)
            s.tube('insulator',(dx,y,z+.08),.085,.211,WHITE)
            s.box('support',(dx*.561,y,z-.111),(abs(dx)+.179,.134,.152),IRON)
            if s.lod<2:
                for dz in (.042,.123):
                    s.tube('glass',(dx,y,z+dz),.117,.04,GREEN)
    s.box('meter',(.286,0,2.273),(.262,.288,.421),STEEL)
    s.box('window',(.411,0,2.298),(.031,.217,.254),IRON)
    if s.lod<2:
        for i in range(6):
            s.box('step',(0,.047,1.227+.417*i),(.666,.076,.068),IRON)


def message(s,x,side):
    # Five-pixel rows of the amber sign. Give the lamps dark separation
    # at near and middle range and a steady silhouette in the far tier.
    glyphs = {
        'S':(15,16,16,14,1,1,30),'T':(31,4,4,4,4,4,4),
        'O':(14,17,17,17,17,17,14),'P':(30,17,17,30,16,16,16),
        'H':(17,17,17,31,17,17,17),'E':(31,16,16,30,16,16,31),
        'R':(30,17,17,30,20,18,17),
    }
    radius = (.034,.036,.041)[s.lod]
    vs,fs = [],[]
    for z,label in ((2.687,'STOP'),(2.023,'HERE')):
        for letter,ch in enumerate(label):
            for row,mask in enumerate(glyphs[ch]):
                for col in range(5):
                    if mask & (16 >> col):
                        y = ((letter-1.5)*6+col-2)*.091
                        h = z+(3-row)*.084
                        n = len(vs)
                        for j,k in ((-1,-1),(1,-1),(1,1),(-1,1)):
                            vs.append((x,side*(y+j*radius),h+k*radius))
                        fs.append((n,n+1,n+2,n+3))
    face=s.mesh('display',vs,fs,HONEY)
    face.data.materials[0] = palette.mat('windowGlow',True)
    board = s.joint('amber'+str(side))
    board['decorativeEmissive'] = True
    face.parent=board


def trailer(s):
    """Portable message board on its own caster and two outriggers."""
    for k in SIDES:
        tyre(s,-.39,k*1.133,.399,.296,k)
        s.box('runner',(.092,k*.68,.469),(1.945,.099,.156),BLACK)
        s.box('fender',(-.393,k*1.137,.857),(1.193,.379,.073),HONEY)
        for j in SIDES:
            s.tube('jack',(.891*j,k*.926,.309),.048,.585,STEEL)
            s.tube('pad',(.891*j,k*.926,.043),.116,.073,BLACK)
            s.box('outrigger',(j*.881,k*.509,.451),(.119,.976,.149),STEEL)
    s.box('drawbar',(.862,0,.371),(1.976,.138,.169),STEEL)
    s.box('box',(-.246,0,.746),(1.566,1.546,.476),HONEY)
    s.box('cover',(-.221,0,.976),(1.628,1.623,.119),BLACK)
    s.tube('column',(-.292,0,1.26),.108,.742,STEEL)
    s.box('housing',(-.332,0,2.354),(.277,2.536,1.642),HONEY)
    for k in SIDES:
        x = -.332+.151*k
        s.box('board',(x,0,2.354),(.075,2.421,1.54),BLACK)
        message(s,x+k*.052,k)
        for j in SIDES:
            s.box('cheek',(x,j*1.17,2.351),(.116,.073,1.435),STEEL)
            s.box('outrigger-band',(.899*j,k*.926,.281),(.124,.132,.076),RED)
            s.tube('side-light',(x+k*.059,j*1.141,1.729),.053,.052,RED,(0,math.pi/2,0))
        s.box('lock',(.445,k*.773,.77),(.201,.057,.18),BLACK)
        s.tube('warning',(-.312,k*1.103,3.18),.112,.141,HONEY)
        s.box('strut',(-.824,k*.68,.971),(.122,.144,.271),BLACK)
        s.beam('leg',(-.817,k*.649,1.047),(-.384,k*.274,1.518),.077,STEEL)
        s.beam('fork',(.667,k*.734,.507),(1.615,0,.371),.102,BLACK)
        for j in range(4):
            s.box('stud',(.291-j*.319,k*1.306,.832),(.154,.034,.063),WHITE)
    if s.lod<2:
        for i in range(5):
            s.box('grill',(.586,.06+.183*i-.419,.76),(.085,.069,.271),BLACK)
    s.box('hood',(-.351,0,3.158),(.449,2.624,.059),STEEL)


def flowers(s,w,d,h,n):
    s.box('box',(0,0,h/2),(w,d,h),OAK)
    s.box('soil',(0,0,h),(.892*w,d-.047,.048),BLACK)
    for k in SIDES:
        s.box('lip',(k*w*.46,0,h),(.061,d,.054),WHITE)
        for j in SIDES:
            s.box('corner',(k*w*.457,j*(d*.5-.057),h*.51),(.065,.098,h),IRON)
    for i in range(n):
        y = (i+.5-n/2)*(d-.104)/n
        x = math.cos(i*2.7)*w*.218
        z = h+.077+.032*math.sin(i*1.53)
        bush = turned(s,(x,y,h),[(0,w*.244),(.112,w*.281),(.181,w*.125)],'foliage',(10,8,6))
        bush.scale.y=.772
        for j in range(3):
            dx=x+.093*math.cos(i+j*2.12)
            dy=y+.103*math.sin(i+j*2.12)
            tone=(RED,HONEY,WHITE)[(i+j)%3]
            s.tube('petal',(dx,dy,z+.082),.067,.073,tone)
            if s.lod < 2 or i==1:
                s.tube('bud',(dx,dy,z+.117),.032,.041,HONEY if tone!=HONEY else WHITE)


def bed(s):
    flowers(s,.942,2.136,.438,10)


def window(s):
    flowers(s,.549,1.263,.178,6)
