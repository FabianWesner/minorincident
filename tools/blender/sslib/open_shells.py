"""Street blocks after an upper floor has come down. Solid masonry piers
surround real voids, with some floor plates left on the party walls."""
import math
from random import Random

from . import sockets
from .municipal import entrance
from .precinct import CLAY, INK, STONE, GLASS
from .street_frontages import lettering

ASH = 'asphalt'
OAK = 'woodWarm'
BOND = {'pal_brick', 'pal_backpackTeal'}
SIDES = (-1, 1)


def rubble(s, rng, x, y, height, rx, ry, count):
    """Large broken tiles down low and warm, distinct bricks on the ridge."""
    count = (count, count//2, count//4)[s.lod]
    for i in range(count):
        u,v = rng.uniform(-1,1), rng.uniform(-1,1)
        size = rng.uniform(.22,.54)
        lift = .115 + height*max(0,1-u*u-v*v)
        block = s.box('masonry',(x+rx*u,y+ry*v,lift),
                      (size*1.52,size,.23+size*.22),(CLAY,ASH,INK,STONE,CLAY)[i%5],
                      angle=rng.uniform(-1.48,1.48))
        block.rotation_euler.y=rng.uniform(-.57,.57)


class Elevation:
    """Coordinates along the wall, above grade and out from its face."""
    def __init__(self,s,normal,origin):
        self.s = s
        self.a,self.b = normal
        self.x,self.y = origin

    def block(self,u,z,t,w,h,d,paint,name='pier',lean=0):
        pos=(self.x+self.a*t-self.b*u,self.y+self.b*t+self.a*u,z)
        part=self.s.box(name,pos,(d,w,h),paint,angle=math.atan2(self.b,self.a))
        part.rotation_euler.x=lean
        return part

    def breach(self,u,z,span,hand):
        """A stair-step end, exposed brick headers and the remains of a rafter."""
        for j in range(3):
            width = span*(.94-.25*j)
            self.block(u+hand*(span-width)*.5,z+.155+j*.321,-.162,
                       width,.314,.322,CLAY,'bond')
        if self.s.lod<2:
            for j in range(4):
                self.block(u+hand*(j-1.6)*span*.209,z+.038+j*.128,.028,
                           .258,.113,.123,ASH,'header')
            self.block(u,z+.687,-.302,min(2.4,span+.174),.113,.15,INK,'split beam',.49*hand)

    def storey(self,u,z,span,height,seed):
        # The glazing is missing. Dark jambs, the occasional broken
        # lower sash and a plank across the void catch the raking sun.
        gap = span*.55
        sill = .704
        aperture = height-1.16
        side = (span-gap)/2
        for sign in SIDES:
            self.block(u+sign*(gap+side)*.5,z+height/2,-.188,
                       side-.012,height-.015,.372,CLAY)
        self.block(u,z+sill/2,-.195,gap+.005,sill,.347,CLAY)
        self.block(u,z+height-.214,-.18,gap+.003,.427,.355,ASH)
        self.block(u,z+sill,.016,gap+.288,.139,.501,STONE,'sill')
        if self.s.decay == 'w6' and seed%4==1:
            self.block(u,z+sill+aperture*.37,-.443,gap+.017,aperture*.74,.105,INK,'burned reveal')
            self.block(u,z+sill+aperture*.23,-.352,gap*.84,aperture*.36,.058,OAK,'charred panel',.21)
        elif seed%3==0:
            self.block(u,z+1.034,-.157,gap+.017,.554,.123,GLASS,'pane')
        if self.s.lod==2:
            return
        self.block(u,z+height-.474,.004,gap+.351,.205,.474,STONE,'lintel')
        self.block(u-gap/2,z+sill+aperture/2,.016,.083,aperture,.132,INK,'jamb')
        if seed%4==0:
            self.block(u,z+1.476,.217,gap+.671,.21,.091,OAK,'barricade',.379)
        elif seed%3:
            self.block(u-.164,z+.551+aperture/2,-.02,.067,aperture-.202,.108,INK,'mullion',-.136)
        if self.s.lod==0 and seed%5<2:
            for j in range(3):
                self.block(u+gap/2+.189+j*.071,z+.916+j*.148,.011,.078,.073,.105,INK,'impact')


def courses(wall, width, heights, level, pitch, offset=0):
    """Vary the number of standing bays, independently of collision."""
    span = width/len(heights)
    for i,n in enumerate(heights):
        u = (i+.5)*span-width/2
        for j in range(n):
            wall.storey(u,level+j*pitch,span,pitch,i*7+j*3+offset)
        wall.breach(u,level+n*pitch,span-.024,1 if i < len(heights)//2 else -1)


def split_decks(s, roof, width, length, levels, pitch, base):
    """A surviving rear stair core, exposed joists and two tilted floor slabs."""
    s.box('hearth',(0,0,.129),(width-.32,length-.32,.258),ASH)
    s.box('inner',(-width*.19,.01,base/2),(.23,length-.74,base),INK)
    # After the fire the outer joists have given way. Only the bays over
    # the stair remain level. Broken chords hang from the rear floor plates.
    if s.decay == 'w6':
        for k in SIDES:
            x,y = -width*.24,k*length*.19
            top = base + (levels-1)*pitch
            s.beam('sagging lintel',(x,y,top-.12),(width*.24,y*.43,1.116),.283,INK)
            s.beam('lost flight',(width*.24,y*.43,1.116),(x,-y*.78,.22),.33,ASH)
    for j in range(levels):
        z=base+pitch*j
        w=width*(.69 if j==0 else .44)
        run=length*(.878 if j==0 else .467)
        if s.decay == 'w6' and j>0:
            run *= .72
            w *= .8
        cy=(length-run)*.385
        s.box('floor',(-width/2+w/2+.179,cy,z-.079),(w,run,.153),ASH,roof)
        for k in range(3 if s.lod==2 else 6):
            y=(k+.5)*run/(3 if s.lod==2 else 6)-run/2+cy
            beam=s.box('joist',(.116,y,z-.291),(width*(.604+.053*(k%4)),.151,.238),INK)
            if s.decay == 'w6' and j>0:
                beam.rotation_euler.y=.32+.105*(k%3)
                beam.location.z-=.73
                beam.location.x-=.62
            elif k%3==0:
                beam.rotation_euler.y=.134
    for y in (-length*.34,length*.04):
        s.box('fall',(.13,y,1.617),(4.38,1.072,.246),ASH).rotation_euler.y=.708
    for x in (-width*.31,width*.15):
        s.beam('rafter',(x,-length*.409,.243),(x+.95,-length*.052,base+.029),.204,OAK)


def stack(s, x,y,h):
    s.box('flue',(x,y,h/2),(.774,.921,h),CLAY)
    s.box('cowl',(x,y,h-.133),(.893,1.063,.252),ASH)
    s.box('soot',(x,y,h+.011),(.601,.744,.042),INK)


def apartment(s,tall):
    s.surface_keys=BOND
    roof=s.joint('roof')
    pitch=2.81
    base=3.176
    split_decks(s,roof,9.05,12.06,4 if tall else 3,pitch,base)
    entrance(s,4.5,4.98 if tall else 5.15,11.16 if tall else 8.99)
    upper=[4,3,1,1,0] if tall else [0,1,1,2,3]
    front=Elevation(s,(1,0),(4.51,0))
    courses(front,12.03,upper,base,pitch)
    for k in SIDES:
        side=Elevation(s,(0,k),(0,6.03*k))
        lines=[2,2,1] if tall else [1,2,1]
        courses(side,8.243,lines,base,pitch,k)
        for j in range(3):
            side.storey((j-1)*2.738,.034,2.724,3.126,j+1)
        for u in (1.937,4.647):
            front.storey(k*u,.034,2.665,3.125,int(u)+k)
    rear=Elevation(s,(-1,0),(-4.54,0))
    courses(rear,12.014,[2,2,1,0] if tall else [1,0,2,1],base,pitch)
    for j in range(4):
        rear.storey((j-1.5)*2.994,.034,2.989,3.118,j)
    front.block(0,2.942,-.151,1.157,.421,.362,CLAY)
    front.block(0,2.858,.344,3.308,.178,.842,GLASS,'veranda',-.071)
    for k,level in enumerate(upper):
        if not level or k%2:continue
        y=(k-2)*2.406
        front.block(y,3.626,.38,2.274,.149,.997,STONE,'deck')
        for u in (-1.038,.018,1.041):
            front.block(y+u,4.157,.816,.069,1.064,.071,INK,'post')
        front.block(y,4.642,.821,2.232,.105,.113,INK,'rail',.13)
    stack(s,-3.119,4.472,17.704 if tall else 12.813)
    rubble(s,Random(733+int(tall)),3.674,4.371 if tall else -4.311,.36,1.53,1.207,24)


def shopfront(s,wall,y,name,colour,skew,offset):
    """Marquee lettering and the strip of cloth still on the frame."""
    for k in SIDES:
        wall.block(y+2.434*k,1.796,-.235,.337,3.376,.457,CLAY)
        wall.block(y+2.421*k,.441,-.201,.326,.806,.562,STONE)
        wall.block(y+2.427*k,2.822,.012,.339,.191,.672,STONE)
    wall.block(y,3.402,-.121,4.987,1.019,.392,ASH)
    wall.block(y,3.496,.104,4.907,.708,.222,colour,'fascia')
    wall.block(y,3.094,.181,4.991,.084,.307,STONE,'shelf')
    wall.block(y-.531,.326,-.19,3.37,.62,.528,CLAY)
    wall.block(y-.53,.68,-.122,3.46,.111,.664,STONE)
    wall.block(y,2.383,-.29,4.629,.12,.258,INK)
    for k in (-2.03,-.87,1.014):
        wall.block(y+k,1.491,-.25,.101,1.683,.211,INK,'frame')
    for j in (0,1):
        wall.block(y-.54,1.263+j*.526,.037+j*.105,3.757,.206,.091,OAK,'barricade',skew*(-1)**j)
    if s.lod==2:
        return
    lettering(s,name,(4.83,y,3.491),.563,STONE)
    for j in range(10):
        u=y+(j-4.5)*.443
        if j in (offset+2,offset+3):
            continue
        torn = j == offset+1
        z=2.21 if torn else 2.682
        paint=colour if j%2==0 else STONE
        wall.block(u,z,.438,.437,.116,1.211,paint,'cloth').rotation_euler.y=1.28 if torn else .247
        wall.block(u,z-(.561 if torn else .204),.626 if torn else 1.029,.432,.19,.063,paint)
    if not s.lod:
        wall.block(y-.611,2.58,-.11,3.199,.295,.168,GLASS)
        for k in (-1.9,-1.23,.17,.81):
            wall.block(y+k,2.577,.019,.053,.364,.103,INK)


def shopping_row(s):
    s.surface_keys=BOND
    roof=s.joint('roof')
    split_decks(s,roof,9.12,16,2,2.64,3.922)
    front=Elevation(s,(1,0),(4.603,0))
    courses(front,15.791,[2,2,1,0,1,1],3.932,2.621)
    for k in SIDES:
        side=Elevation(s,(0,k),(.07,8.03*k))
        for j in range(3):
            side.storey((j-1)*2.751,.021,2.731,3.79,j)
        courses(side,8.253,[2,1,0],3.924,2.643,k)
    rear=Elevation(s,(-1,0),(-4.468,0))
    courses(rear,15.716,[1,0,1,2],3.916,2.642,4)
    for i,(name,paint,back) in enumerate((('FERN',GLASS,-4.8),('BAKERY',CLAY,-.4),('VINYL',INK,5.6))):
        y=(i-1)*5.2
        sockets.empty(f'shop{i+1}DoorSocket',(4.7,y+1.55,.2),s.root)
        sockets.empty(f'rear{i+1}DoorSocket',(-4.75,back,.2),s.root)
        shopfront(s,front,y,name,paint,.233-.059*i,2*i)
        rear.storey(-y,.025,5.187,3.873,i)
        rear.block(-back,1.435,-.149,1.69,2.807,.28,INK)
        if s.lod<2:
            rear.block(-back,1.121,.162,2.043,.321,.167,OAK,'bar',.1*i-.124)
            rear.block(-back,2.981,.079,2.192,.18,.772,STONE)
    rubble(s,Random(546),3.566,.67,.671,1.154,1.991,35)


def hardware_store(s):
    """Keep the back-door hinge and shelter canopy clear of the breach."""
    from .refuge import back_door
    s.surface_keys=BOND
    roof=s.joint('roof')
    split_decks(s,roof,7.17,8.4,1,3.12,3.578)
    rear=Elevation(s,(-1,0),(-3.561,0))
    front=Elevation(s,(1,0),(3.594,0))
    courses(front,8.346,[0,1,1],3.659,3.067)
    courses(rear,8.306,[1,1,0],3.657,3.071)
    for k in SIDES:
        side=Elevation(s,(0,k),(0,4.226*k))
        courses(side,6.287,[1,0],3.667,3.072,2)
        for j in SIDES:
            side.storey(1.561*j,.018,3.092,3.579,j)
        front.storey(2.506*k,.017,3.112,3.613,k)
    rear.storey(1.869,.029,4.378,3.592,4)
    rear.block(1.931,1.284,.277,3.109,.228,.146,OAK,'plank',-.262)
    rear.block(1.877,1.724,.391,2.52,.184,.128,OAK,'plank',.436)
    rear.block(-3.239,1.835,-.281,1.735,3.551,.569,CLAY)
    rear.block(-1.6,3.281,-.266,1.671,.719,.463,ASH)
    back_door(s,ASH)
    front.block(0,1.649,-.06,2.062,3.174,.252,INK)
    front.block(0,3.236,.079,7.816,.852,.33,GLASS)
    front.block(0,.098,.719,2.312,.196,1.436,STONE)
    s.box('hanger',(4.499,-3.638,4.644),(2.108,.158,.196),INK)
    s.box('blade',(4.645,-3.669,3.782),(1.618,.237,1.54),GLASS)
    if s.lod<2:
        lettering(s,'KESSLER',(3.852,0,3.239),.74,STONE)
        lettering(s,'HARDWARE',(-3.695,-1.519,3.495),.422,STONE,side=-1)
    stack(s,-1.834,-.572,10.728)
    rubble(s,Random(84),-3.078,-2.61,.417,.98,1.48,30)
    sockets.empty('shopDoorSocket',(4.9,0,.2),s.root)
