"""Front gardens and back yards. All eight ornaments keep their placement bounds."""
import math
from .street_furniture import turned, BLACK, WHITE, STEEL, OAK, HONEY
from .abandoned import wheel, GREEN
from .motor_pool import coachwork, RED
from .evacuation import SIDES

ACROSS = (math.pi/2,0,0)
PINK = 'corgiPink'


def postbox(s):
    """Enamel collection box with an arched hood and drop chute."""
    blue='policeBlue'
    for k in SIDES:
        for j in SIDES:
            s.box('shoe',(j*.253,k*.361,.043),(.136,.172,.086),BLACK)
            s.beam('leg',(j*.253,k*.361,.067),(j*.216,k*.321,.544),.089,blue)
    coachwork(s,'bin',[(.307,-.249,.243,.342),(.386,-.299,.29,.398),
                        (1.095,-.298,.287,.396),(1.142,-.234,.23,.341)],blue,.091)
    # Roll the canopy down to the lip of the slot.
    for y,width,paint in [(0,.865,blue),(-.444,.051,STEEL),(.444,.051,STEEL)]:
        s.tube('hood',(0,y,1.203),.336,width,paint,ACROSS)
    s.box('mouth',(.323,0,1.229),(.045,.709,.104),BLACK)
    s.box('chute',(.297,0,1.141),(.149,.745,.077),blue).rotation_euler.y=.184
    s.box('letter',(.296,0,.79),(.021,.423,.259),WHITE)
    for k in SIDES:
        s.beam('flap',(.309,k*.207,.907),(.309,0,.769),.024,blue)
    if s.lod<2:
        s.box('sill',(.291,0,.447),(.042,.68,.038),STEEL)
        s.box('lock',(.302,-.281,.675),(.042,.062,.083),BLACK)


def kettle(s):
    """Porcelain kettle on three legs, with an ash pan and lifting bail."""
    for k in SIDES:
        wheel(s,-.222,k*.251,.113,.082)
        s.beam('stay',(-.222,k*.251,.123),(-.138,k*.162,.687),.043,STEEL)
        s.beam('brace',(-.222,k*.251,.183),(.278,0,.183),.022,STEEL)
        s.box('lug',(0,k*.386,.832),(.188,.104,.063),BLACK)
    s.beam('leg',(.316,0,.023),(.187,0,.68),.044,STEEL)
    turned(s,(0,0,0),[(.46,.135),(.518,.189),(.538,.125)],STEEL)
    turned(s,(0,0,0),[(.544,.11),(.604,.22),(.708,.31),(.822,.364),
                      (.886,.368),(.977,.321),(1.048,.227),(1.09,.088)],RED)
    s.tube('rim',(0,0,.865),.373,.042,BLACK)
    s.tube('vent',(-.189,.081,1.061),.071,.026,STEEL,(0,-.339,0))
    for k in SIDES:
        s.box('bail',(0,k*.087,1.123),(.046,.024,.104),STEEL)
    s.tube('grip',(0,0,1.166),.035,.243,BLACK,ACROSS)


def keeper(s):
    """Leaning pointed cap, flared beard, boots and brass buckle."""
    for k in SIDES:
        turned(s,(.043,k*.127,0),[(0,.11),(.091,.146),(.156,.076)],BLACK)
        turned(s,(.039,k*.206,.311),[(-.052,.051),(.008,.075),(.067,.041)],'skinWarm')
        s.beam('sleeve',(.039,k*.207,.386),(-.055,k*.103,.544),.147,GREEN)
    turned(s,(-.021,0,0),[(.097,.134),(.22,.203),(.35,.211),(.558,.139)],GREEN)
    s.tube('belt',(-.021,0,.277),.218,.059,BLACK)
    s.box('buckle',(.195,0,.277),(.044,.109,.079),HONEY)
    turned(s,(0,0,0),[(.467,.121),(.621,.204),(.757,.167)],'skinWarm')
    turned(s,(.078,0,0),[(.326,.024),(.471,.112),(.563,.16),(.621,.127)],WHITE)
    for k in SIDES:
        s.tube('eye',(.152,k*.076,.672),.023,.047,BLACK,(0,math.pi/2,0))
    turned(s,(.174,0,.609),[(-.062,.037),(-.012,.077),(.052,.052)],'skinWarm')
    crown=turned(s,(0,0,0),[(.7,.194),(.747,.227),(.819,.186),(1.014,.107),(1.166,.021)],RED)
    for v in crown.data.vertices:
        v.co.x-=max(0,v.co.z-.75)**2*1.04


def bird(s):
    """Bent wire leg and continuous S neck of a pink lawn flamingo."""
    s.tube('stake',(-.109,0,.334),.022,.668,BLACK)
    s.beam('knee',(.033,.039,.672),(-.021,.067,.327),.031,BLACK)
    s.beam('shin',(-.021,.067,.327),(.303,.074,.419),.031,BLACK)
    body=turned(s,(0,0,0),[(-.15,.048),(-.028,.137),(.074,.131),(.137,.04)],PINK)
    body.scale.x=2.16
    body.location=(-.141,0,.722)
    for k in SIDES:
        wing=turned(s,(0,0,0),[(-.085,.024),(-.009,.095),(.077,.067)],'corgiTongue')
        wing.scale=(2.18,.442,1)
        wing.location=(-.192,k*.094,.747)
        wing.rotation_euler.y=.289
    neck=turned(s,(0,0,0),[(.724,.077),(.817,.069),(.919,.046),(.998,.051),
               (1.085,.053),(1.178,.072),(1.211,.111),(1.277,.083),(1.312,.027)],PINK)
    for v in neck.data.vertices:
        v.co.x+=.145+.088*math.sin(13*(v.co.z-.724))
    for k in SIDES:
        s.tube('eye',(.168,k*.097,1.237),.022,.026,BLACK,ACROSS)
    s.beam('beak',(.219,0,1.237),(.373,0,1.203),.087,HONEY)
    s.beam('tip',(.361,0,1.206),(.427,0,1.117),.07,BLACK)



def hose(s):
    """Portable drum with brass crank and hanging end."""
    s.tube('shaft',(-.036,0,.427),.095,.772,BLACK,ACROSS)
    for k in SIDES:
        y=k*.337
        s.tube('rim',(-.036,y,.427),.345,.052,GREEN,ACROSS)
        for t in range(5):
            phi=math.tau*t/5
            s.beam('spoke',(-.036,y*1.092,.427),
                   (-.036+.291*math.cos(phi),y*1.092,.427+.291*math.sin(phi)),.03,STEEL)
        s.tube('skid',(0,k*.389,.029),.031,.849,BLACK,(0,math.pi/2,0))
        for j in SIDES:
            s.beam('stay',(j*.319,k*.382,.037),(-.036,k*.369,.434),.044,BLACK)
        s.beam('loop',(-.036,y,.43),(-.426,y,.842),.042,BLACK)
    for i in range(-4,5):
        roll=turned(s,(0,0,0),[(-.036,.25),(0,.287),(.036,.25)],HONEY)
        roll.rotation_euler.x=math.pi/2
        roll.location=(-.036,i*.071,.427)
    s.tube('grip',(-.426,0,.842),.037,.724,GREEN,ACROSS)
    s.beam('hose',(.223,-.103,.453),(.358,-.154,.093),.058,HONEY)
    s.beam('coupler',(.358,-.154,.093),(.422,-.233,.064),.087,GREEN)


def sprayer(s):
    """Arched brass sprinkler bar and twin runners."""
    for k in SIDES:
        s.tube('rail',(0,k*.311,.038),.036,1.199,GREEN,(0,math.pi/2,0))
        s.tube('skid',(k*.48,0,.063),.041,.624,STEEL,ACROSS)
        s.tube('head',(k*.473,0,.152),.129,.151,GREEN,(0,math.pi/2,0))
    s.tube('feed',(0,0,.164),.045,1.16,HONEY,(0,math.pi/2,0))
    for j in range(-5,6):
        s.tube('jet',(.073*j,0,.24),.021,.099,BLACK)


def laundry(s):
    """Cotton towels. Give each a windward slope and a hanging scallop."""
    for k in SIDES:
        s.tube('stone',(0,k*1.311,.092),.082,.184,STEEL)
        s.tube('pole',(0,k*1.311,1.053),.046,1.998,OAK)
        s.beam('rope',(0,k*1.312,1.954),(0,0,1.807),.021,BLACK)
    for i,paint in enumerate((WHITE,RED,HONEY,GREEN)):
        y=(i-1.5)*.622
        height=1.806+.113*abs(y)
        for k in SIDES:
            s.box('pin',(0,y+k*.19,height+.018*k*(1 if i>=2 else -1)),(.044,.045,.116),OAK)
        n=(12,8,5)[s.lod]
        vs=[]
        for row in range(4):
            t=row/3
            for j in range(n+1):
                u=j/n
                v=y+.532*(u-.5)
                z=1.807+.112*abs(v)-t*(.906+.145*math.cos(i)+.026*math.sin(math.tau*u))
                x=t*.271+.034*math.sin(5.5*math.pi*u+i)
                vs.append((x,v,z))
        for row in range(3):
            edges=[]
            for j in range(n):
                a=row*(n+1)+j
                q=(a,a+n+1,a+n+2,a+1)
                edges.extend((q,q[::-1]))
            s.mesh('linen',vs,edges,WHITE if row==1 and i>0 else paint)


def rug(s):
    """Coiled runner with a trailing hem and two woven bands."""
    strip='cardiganRose'
    s.box('hem',(.163,0,.028),(.552,1.144,.054),strip)
    s.tube('bolt',(-.167,0,.253),.253,1.14,RED,ACROSS)
    for k in SIDES:
        for y in (.491,.387):
            s.tube('weave',(-.167,k*y,.253),.261,.047,HONEY,ACROSS)
            s.box('band',(.216,k*y,.056),(.433,.047,.016),HONEY)
        for r,paint in [(.181,strip),(.136,RED),(.087,strip),(.049,BLACK)]:
            s.tube('warp',(-.167,k*(.586-r*.077),.253),r,.019,paint,ACROSS)
