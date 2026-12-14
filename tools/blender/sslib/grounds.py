"""Fittings for outdoor public paths and the road beyond the park."""
import math
from .lodbox import lens
from .garden import bough
from .street_furniture import turned
from .street_frontages import lettering

CEDAR='woodWarm'
BARK='hairChestnut'
PINE='backpackTealDark'
GREEN='backpackTeal'
STONE='khakiLight'
GOLD='schoolBusYellow'
SIDES=(-1,1)


def panel(s):
    """Fence sections are vertically stretched by the host. One pier per
    section keeps adjoining 2.38 m modules free of overlapping end posts."""
    s.box('shoe',(0,0,.065),(2.38,.29,.13),BARK)
    s.box('coping',(0,0,.137),(2.38,.37,.038),STONE)
    s.box('cap',(0,0,.935),(2.38,.19,.068),CEDAR)
    s.box('keeper',(-.965,0,.553),(.253,.25,1.08),CEDAR)
    s.box('base',(-.965,0,.136),(.46,.64,.27),STONE)
    s.box('bronze',(-.965,0,1.059),(.355,.36,.115),PINE)
    for i in range(1,7):
        s.box('pale',(i*.334-1.024,0,.547),(.038,.062,.77),PINE)
    for z in (.234,.833):
        s.box('rail',(0,0,z),(2.378,.083,.047),PINE)
    if s.lod<2:
        s.box('flashing',(-.965,0,.996),(.336,.347,.031),GOLD)
        s.box('collar',(-.965,0,.314),(.378,.418,.077),BARK)
        for side in SIDES:
            s.box('stud',(-.965,side*.14,.707),(.081,.031,.042),STONE)
            s.box('batten',(0,side*.092,.96),(2.38,.042,.021),BARK)
    if not s.lod:
        for i in range(6):
            x=i*.334-.691
            s.beam('knee',(x,0,.709),(x+.166,0,.823),.03,PINE)
            s.beam('knee',(x+.166,0,.823),(x+.331,0,.709),.03,PINE)
            s.box('tip',(x,0,.844),(.086,.119,.034),CEDAR)
        turned(s,(-.965,0,1.11),[(0,.131),(.015,.072)],GOLD,(8,6,6))


def plinth(s):
    s.box('foot',(0,0,.132),(3.534,.497,.26),BARK)
    s.box('face',(0,0,.991),(3.422,.354,1.601),CEDAR)
    s.box('cap',(0,0,1.825),(3.54,.53,.207),STONE)
    for i in SIDES:
        s.box('pier',(i*1.52,0,.937),(.356,.54,1.757),BARK)
        if s.lod<2:
            s.box('band',(i*1.52,0,1.652),(.411,.552,.101),STONE)
    if not s.lod:
        for y in SIDES:
            for j in range(5):
                for i in range(4):
                    x=-1.047+.662*i+.103*(j%2)
                    s.box('ashlar',(x,y*.162,.423+.291*j),(.641,.101,.268),BARK if (i+j*2)%7==0 else CEDAR)


def leadwood(s):
    """Lightning-struck tree with a climbing fork."""
    scorched = s.decay == 'burned'
    trunk, limbs = ('uiDark','pantsDark') if scorched else (BARK,CEDAR)
    bough(s,[(0,0,.01,.461),(.12,0,.932,.295),(-.132,.135,2.1,.27),
             (.095,.042,3.291,.19),(.036,.278,3.685,.187),(-.3,.326,4.955,.112)],trunk)
    for i,(x,y) in enumerate(((1.54,.41),(-1.73,-.64),(-.77,1.62),(.56,-1.621))):
        h=1.097+i*.459
        bough(s,[(0,0,h,.222),(.38*x,.38*y,h+.541,.135),
                 (.84*x,.84*y,h+.773,.103),(x,y,h+1.691,.062)],limbs)
        if s.lod != 2 and not scorched:
            bough(s,[(.41*x,.41*y,h+.577,.103),(.554*x,.56*y,h+1.398,.055),
                     (.854*x,.874*y,h+1.529,.041)],trunk)
            bough(s,[(0,0,.701,.252),(.25*x,.242*y,.197,.16),
                     (.672*x,.637*y,.094,.084)],limbs)
    if not s.lod:
        for i in range(8 if scorched else 11):
            a=i*math.tau/11
            x,y=math.cos(a),math.sin(a)
            bough(s,[(x*.35,y*.35,.055,.095),(x*.294+.03,y*.276,.602,.062),
                     (x*.251+.052,y*.247,1.14+.078*i,.04)],limbs)


def coneflower(s):
    for k in SIDES:
        x=.164*k
        h=.222+.071*k
        s.beam('stem',(0,0,.005),(x,0,h),.023,'foliageDark')
        turned(s,(x,0,h),[(0,.061),(.035,.097),(.057,.044)],GOLD,(10,6,4))
        turned(s,(x,0,h),[(.056,.044),(.073,.029)],BARK,(8,5,4))
        for j in SIDES:
            lens(s.body,'leaf',(.083*k,j*.068,.128),(.038,.061,.071),'foliage',(8,6,4)[s.lod])
    if not s.lod:
        for j in range(7):
            a=j*math.tau/7
            for k in SIDES:
                s.box('petal',(.164*k+.072*math.cos(a),.072*math.sin(a),.261+.071*k),(.081,.041,.018),STONE,angle=a)


def forecourt(s):
    # The fuel stop carries a backlit wing sign on the corner of the service canopy.
    s.box('pad',(0,0,.13),(10.324,10.48,.26),'sidewalk')
    s.box('office',(-3.192,0,1.917),(3.879,9.664,3.501),STONE)
    s.box('roof',(-3.019,0,3.762),(4.263,10.038,.372),PINE)
    for k in SIDES:
        s.box('display',(-1.227,k*2.716,1.785),(.166,3.827,1.654),PINE)
        s.box('entry',(-1.211,k*.391,1.537),(.166,.736,2.68),GREEN)
        s.box('aisle',(2,k*2.642,.352),(2.339,1.363,.247),STONE)
        s.box('column',(2,k*2.642,2.413),(.412,.53,4.128),PINE)
        for j in SIDES:
            x=2+j*.701
            s.box('pump',(x,k*2.642,.97),(.612,.741,.974),'survivorRed')
            s.box('count',(x,k*2.642,1.704),(.63,.744,.548),STONE)
            if s.lod<2:
                s.box('display',(x+j*.314,k*2.642,1.745),(.041,.463,.218),PINE)
                s.box('guard',(x,k*2.642,2.015),(.672,.788,.13),'survivorRed')
        for x in (-.81,4.519):
            s.tube('bollard',(x,k*3.217,.713),.111,1.012,GOLD)
    s.box('canopy',(1.788,0,4.446),(6.653,9.566,.313),STONE)
    s.box('stripe',(1.788,0,4.789),(6.741,9.758,.463),'survivorRed')
    s.box('band',(1.788,0,5.069),(6.735,9.749,.092),GOLD)
    s.tube('mast',(3.247,4.648,3.65),.15,7.23,PINE)
    s.box('blade',(3.396,4.579,6.821),(3.312,.391,1.67),PINE)
    if s.lod!=2:
        for k in SIDES:
            s.box('wings',(3.396,4.579,6.821+k*.716),(3.306,.441,.106),GOLD)
        label=lettering(s,'FUEL',(3.396,4.364,6.821),1,STONE)
        label.rotation_euler.z-=math.pi/2
        for i in range(11):
            s.box('standing seam',(1.78,-4.5+.9*i,5.144),(6.67,.053,.092),STONE)
        for i in range(-4,5):
            s.box('mullion',(-1.106,i,1.742),(.088,.098,1.806),STONE)
