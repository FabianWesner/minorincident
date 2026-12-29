"""Street furniture in metres, Blender +X outwards. LODs preserve profiles."""
import math
from . import sockets

SLATE = 'navy'
BLACK = 'uiDark'
WHITE = 'picketWhite'
OAK = 'woodWarm'
IVORY = 'khakiLight'
STEEL = 'silver'
HONEY = 'schoolBusYellow'


def turned(s, centre, rings, paint, facets=(16,10,8), *, hollow=False):
    """A closed turned casting with a common axis through the stack."""
    x,y,z = centre
    n = facets[s.lod]
    vs = [(x+r*math.cos(2*math.pi*i/n),y+r*math.sin(2*math.pi*i/n),z+h)
          for h,r in rings for i in range(n)]
    start = n*(len(rings)-1)
    fs = [tuple(reversed(range(n))),tuple(range(start,start+n))]
    if hollow:
        fs = [(start+i,start+(i+1)%n,(i+1)%n,i) for i in range(n)]
    for j in range(len(rings)-1):
        for i in range(n):
            a,b = n*j+i,n*j+(i+1)%n
            fs.append((a,b,b+n,a+n))
    return s.mesh('casting',vs,fs,paint)


def post(s, y, h, paint, radius):
    s.box('shaft',(0,y,h*.5),(radius*1.52,radius*1.52,h),paint)
    s.box('drip',(0,y,h-.074),(radius*2,radius*1.57,.097),SLATE)
    turned(s,(0,y,h),[(-.036,radius*.956),(.023,radius*.953),(.086,radius*.36)],paint,(8,8,6))
    if s.lod<2:
        s.box('plinth',(0,y,.166),(radius*1.78,radius*1.64,.332),SLATE)
        s.box('shoe',(0,y,.313),(radius*1.873,radius*1.694,.077),'brass')


def cedar_screen(s):
    """Copper-topped cedar. Open stepped comb breaks up long fence runs."""
    for side in (-1,1):
        post(s,side*1.19,1.709,OAK,.135)
    for h in (.28,1.262):
        s.box('rail',(-.057,0,h),(.084,2.284,.132),'hairChestnut')
    if s.lod == 2:
        for i in range(7):
            s.box('screen',(.015,(i-3)*.318,.755),(.085,.315,1.39),'brass' if i%3==0 else OAK)
    else:
        for i in range(14):
            y=(i-6.5)*.158
            h=1.415+.062*math.cos(y*2.7)
            s.box('stave',(.023,y,.053+h/2),(.07,.151,h),OAK if i%4 else 'brass')
            if not s.lod:
                for z in (.293,1.275):
                    s.tube('tack',(.061,y,z),.014,.016,SLATE,(0,math.pi/2,0))
    s.box('cap',(0,0,1.612),(.172,2.29,.116),OAK)
    s.box('flashing',(0,0,1.67),(.206,2.281,.045),'tealDark')
    if s.lod < 2:
        for i in range(9):
            s.box('comb',(0,(i-4)*.249,1.499),(.057,.085,.157),'hairChestnut')


def wicket(s):
    for k in (-1,1):
        post(s,k*1.217,1.247,WHITE,.126)
        s.box('rail',(-.047,0,.661+k*.362),(.068,2.337,.128),WHITE)
    n=(11,11,9)[s.lod]
    for i in range(n):
        y=((i+.5)/n-.5)*2.221
        h=1.148+.117*y*y
        w=.165 if s.lod<2 else .183
        # The curved top profile is one piece with the stave.
        edge = [(-w/2,.095),(w/2,.095),(w/2,h-.088),(.064,h-.033),(0,h),(-.064,h-.033),(-w/2,h-.088)]
        m=len(edge)
        vs=[(x,y+u,z) for x in (-.023,.048) for u,z in edge]
        faces=[tuple(reversed(range(m))),tuple(range(m,2*m))]
        for j in range(m):
            k=(j+1)%m
            faces.append((j,k,k+m,j+m))
        s.mesh('picket',vs,faces,WHITE)
        if not s.lod:
            for z in (.297,1.029):
                s.tube('nail',(.049,y,z),.016,.009,'brass',(0,math.pi/2,0))


def trestle(s):
    """Folding blue and ivory police rail, amber cells behind a rubber hood."""
    for k in (-1,1):
        y=k*.871
        for sign in (-1,1):
            x=.48*sign
            s.beam('leg',(x,y,.046),(0,y,1.517),.118,WHITE)
            s.box('shoe',(x,y,.079),(.197,.175,.149),SLATE)
        s.tube('axle',(0,y,1.436),.102,.269,SLATE,(math.pi/2,0,0))
        s.tube('socket',(0,y,1.511),.123,.133,BLACK)
        turned(s,(0,y,1.529),[(0,.097),(.19,.109),(.247,.081),(.271,.035)],HONEY)
        if not s.lod:
            for h in (1.605,1.701):
                s.tube('rib',(0,y,h),.113,.02,'windowGlow')
    for h,w,d in ((1.207,2.25,.182),(.561,2.144,.377)):
        s.box('board',(0,0,h),(d,w,.304),'denimBlue')
        for side in (-1,1):
            x=side*(d/2+.011)
            if s.lod<2:
                for sign in (-1,1):
                    s.box('edging',(x,0,h+.131*sign),(.027,w-.041,.022),WHITE)
            for i in range(-3,4):
                mark=s.box('reflector',(x,i*.282,h),(.031,.153,.187),WHITE)
                mark.rotation_euler.x=.438*side


def cone(s):
    s.box('rubber',(0,0,.041),(.48,.48,.082),BLACK)
    turned(s,(0,0,0),[(.054,.211),(.104,.21),(.31,.144)],'corgiOrange')
    turned(s,(0,0,0),[(.305,.146),(.453,.101)],WHITE)
    turned(s,(0,0,0),[(.45,.104),(.589,.061),(.634,.06),(.646,.041)],'corgiOrange')
    if s.lod < 2:
        s.tube('bore',(0,0,.645),.031,.006,BLACK)
        s.tube('foot',(0,0,.092),.218,.026,'redDark')


def cast_barrier(s):
    """Waisted concrete profile with cast feet and a pair of steel lifting loops."""
    edge=[(-.36,.018),(.36,.018),(.36,.212),(.169,.491),(.123,.824),
          (.086,.864),(-.086,.864),(-.123,.824),(-.169,.491),(-.36,.212)]
    n=len(edge)
    vs=[(x,y,z) for x in (-1.5,1.5) for y,z in edge]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    for i in range(n):
        j=(i+1)%n
        faces.append((i,j,n+j,n+i))
    s.mesh('casting',vs,faces,'sidewalk')
    s.box('sill',(0,0,.117),(2.98,.732,.081),'asphalt')
    for k in (-1,1):
        s.box('shoe',(k*1.039,0,.057),(.358,.714,.114),'denim')
        s.box('handle',(k*.81,0,.881),(.217,.074,.138),SLATE)
        s.box('paint',(0,k*.148,.622),(2.949,.046,.202),HONEY)
        for j in range(-5,6,2 if s.lod==2 else 1):
            b=s.box('chevron',(j*.252,k*.179,.62),(.126,.024,.193),BLACK)
            b.rotation_euler.y=k*.45
        for j in (-1,1):
            s.box('catEye',(j*1.318,k*.141,.793),(.233,.052,.061),WHITE)


def sandbags(s):
    """Staggered courses of pillow shapes, pinched ends and exposed pallet runners."""
    for y in (-.448,0,.448):
        s.box('skid',(0,y,.063),(1.344,.136,.126),'khakiSeam')
    for i in range(5):
        s.box('plank',((i-2)*.279,0,.137),(.263,1.158,.048),OAK)
    for row in range(4):
        for i in range(2):
            for j in range(2):
                at=((i-.5)*.684,(j-.5)*.569,.284+row*.239)
                yaw=.138*math.sin(i*3+j*7+row*2)
                sack(s,at,yaw,(IVORY,'khaki','brass','khaki')[(row+i+j)%4])


def sack(s, at, yaw, shade):
    # Draw softened elliptical corners even in the middle tier.
    n=(16,12,10)[s.lod]
    rings=[(-.129,.761),(-.084,.952),(-.009,1.008),(.023,1.024),(.104,.915),(.14,.666)]
    if s.lod == 1: rings.pop(2)
    if s.lod == 2: rings=[rings[0],rings[1],rings[4],rings[-1]]
    vs=[]
    for z,scale in rings:
        for i in range(n):
            t=math.pi*2*(i+.5)/n
            def pinch(v):
                return math.copysign(abs(v)**.536,v)*scale
            vs.append((.355*pinch(math.cos(t)),.298*pinch(math.sin(t)),z+.019*math.sin(3*t+yaw)))
    fs=[tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))]
    for j in range(len(rings)-1):
        for i in range(n):
            a,b=j*n+i,j*n+(i+1)%n
            fs.append((a,b,b+n,a+n))
    obj=s.mesh('hessian',vs,fs,shade)
    obj.location=at
    obj.rotation_euler.z=yaw
    if s.lod<2:
        x,y,z=at
        for sign in (-1,1):
            # Folded mouth stitched across the pulled-in end.
            dist = .343*sign
            p = (x+dist*math.cos(yaw),y+dist*math.sin(yaw),z+.017)
            s.box('fold',p,(.051,.473,.038),'khakiSeam',angle=yaw)


def dispatch_desk(s):
    """Trestle with a map, clipboard and desk radio, leaving the pickup clear."""
    s.box('top',(0,0,.884),(2,.8,.108),'denimBlue')
    for sign in (-1,1):
        x=sign*.801
        for k in (-1,1):
            s.beam('strut',(x,k*.316,.034),(x,-k*.313,.861),.056,STEEL)
            s.box('shoe',(x,k*.312,.041),(.116,.115,.082),SLATE)
        s.box('edging',(0,sign*.393,.891),(1.977,.025,.032),HONEY)
        s.tube('hinge',(x,0,.45),.075,.102,SLATE,(0,math.pi/2,0))
    s.box('chart',(-.334,0,.949),(.656,.427,.02),WHITE,angle=.11)
    s.box('case',(-.794,.145,.997),(.251,.28,.155),SLATE)
    if s.lod<2:
        for i in range(4):
            s.box('key',(-.88+.055*i,.155,1.074),(.029,.125,.014),STEEL)
        for i in range(3):
            s.box('axis',(-.386,.09*i-.1,.962),(.323,.012,.008),'denimBlue',angle=.11)
    sockets.empty('pickupSocket',(.32,0,1.1),s.root)
