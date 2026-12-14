"""Waterfront parish with a ribbed lantern, pierced belfry and rose lights."""
import math
from . import sockets
from .municipal import entrance
from .porch_houses import gable
from .precinct import CLAY, GLASS, GOLD, INK, STONE, arcade, arch
from .street_furniture import turned

SIDES = (-1,1)
BELL_X = 6.85
VESTRY = -5.9


def rose(s,front,centre):
    """Radial leadwork on the tower and west wall."""
    side=1 if front>0 else -1
    for i,(r,paint) in enumerate(((1.226,STONE),(1.11,INK),(.951,GLASS),(.362,GOLD))):
        light=turned(s,(0,0,0),[(0,r),(.092,r)],paint,(32,20,12))
        light.rotation_euler.y=side*math.pi/2
        light.location=(front+side*i*.062,0,centre)
    for i in range(8):
        u=i*math.pi/4
        dy,dz=math.sin(u),math.cos(u)
        x=front+side*.239
        s.beam('spoke',(x,dy*.28,centre+dz*.28),(x,dy*1.092,centre+dz*1.092),.082,STONE)
        if s.lod<2:
            petal=turned(s,(0,0,0),[(0,.149),(.062,.149)],GOLD,(12,8,6))
            petal.rotation_euler.y=side*math.pi/2
            petal.location=(front+side*.19,.68*math.cos(u+.393),centre+.68*math.sin(u+.393))


def lantern(s,roof):
    for k in SIDES:
        for j in (-1,1):
            x,y=BELL_X+k*1.536,j*1.574
            s.box('shaft',(x,y,5.442),(.365,.402,10.759),STONE)
            s.box('pillar',(x,y,12.436),(.472,.436,3.126),STONE)
            if s.lod<2:
                for z in (10.606,11.331,13.631):
                    s.box('bead',(x,y,z),(.552,.546,.153),INK)
    for h,w,t,colour in ((9.302,3.695,.16,STONE),(10.979,3.744,.261,STONE),
                                       (11.149,3.619,.113,INK),(13.805,3.917,.289,STONE),
                                       (13.988,3.802,.123,INK)):
        s.box('cornice',(BELL_X,0,h),(w,w,t),colour)
    for k in SIDES:
        s.box('keystone',(BELL_X+k*1.918,0,13.791),(.117,.356,.488),STONE)
        s.box('capstone',(BELL_X,k*1.948,13.789),(.386,.134,.511),STONE)
    # Bell and clapper seen through the arched openings between the piers.
    turned(s,(BELL_X,0,11.841),[(0,.842),(.118,.851),(.371,.612),(.91,.462),(1.118,.221)],GOLD)
    s.tube('clapper',(BELL_X,0,12.506),.128,2.127,INK)
    for axis in (0,1):
        for k in SIDES:
            for i in range(3 if s.lod<2 else 1):
                offset=k*(1.518+.018*i)
                at=(BELL_X+offset,0) if axis else (BELL_X,offset)
                dims=(.166,2.97) if axis else (2.971,.158)
                s.box('shutter',(*at,13.469-.204*i),(*dims,.127),GLASS)
    # Square eave transitioning to a tall copper needle.
    for z,r,h,q in ((14.015,2.093,.762,1.065),(14.767,1.067,2.237,.113)):
        vs=[(BELL_X+m*size,n*size,v) for size,v in ((r,z),(q,z+h))
            for m,n in ((-1,-1),(1,-1),(1,1),(-1,1))]
        cap=s.mesh('spire',vs,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],GLASS)
        cap.parent=roof
    s.box('finial',(BELL_X,0,17.465),(.113,.132,1.22),STONE,roof)
    s.box('cross',(BELL_X,0,17.679),(.128,.824,.119),STONE,roof)


def broken_nave(s, roof):
    # The crossing is open to the sky. A run of tiles and the last tie
    # beam fetched up against the far row of pews.
    gable(s,roof,(-8.04,-5.24),0,10.292,5.478,2.691,CLAY,GLASS)
    for k in SIDES:
        y=k*4.841
        s.box('endAisle',(-6.19,y,2.767),(2.93,.347,5.51),CLAY)
        arcade(s,(0,k*5.014),(0,k),(k*6.124,) if k>0 else (), (1.774,))
        heights = (3.85,2.82,1.314,.7,.41,.62,1.68,1.07,2.27,3.8,4.52)
        for i,h in enumerate(heights):
            x=-4.17+i*1.12
            if s.decay == 'w6' and 2 <= i <= 8:
                h *= .48
            ch=h*(1 if k<0 else .86)
            s.box('splitBay',(x,y,.258+ch/2),(1.116,.366+.018*(i%3),ch),CLAY)
            if s.lod<2:
                s.box('shale',(x+.147*k,y,.28+ch),(.564,.423,.216),STONE,angle=i*.073)
        for i,x in enumerate((-5.17,-2.636,.309,3.229,6.247)):
            h=(5.57,3.46,2.92,4.15,5.55)[i]
            if s.decay == 'w6' and i in (1,2):
                h *= .42
            s.box('rib',(x,y,h/2),(.46,.538,h),INK)
            end=(x-.382*k,k*(3.74 if i in (1,2) else .01),h+(.5 if i in (1,2) else 2.45))
            s.beam('rafter',(x,y,h-.051),end,.249,GLASS).parent=roof
        s.beam('fracture',(6.34,y,5.497),(.31,y*.63,.45),.272,INK)
        for i in range(5):
            s.box('pew',(-4.4+i*1.39,2.1*k,.69),(.483,2.459,.632),INK,angle=.12*i*k)
    for i in range(4):
        slab=s.box('fall',(-2.04+1.24*i,2.27,1.46+i*.203),(1.142,4.443,.181),GLASS)
        slab.rotation_euler=(.39+i*.06,.097*i,-.063*i)
    s.beam('tie',(-4.184,-2.39,.437),(4.86,3.03,3.06),.256,INK)


def nave(s,roof):
    gable(s,roof,(-8.04,8.034),0,10.292,5.478,2.691,CLAY,GLASS)
    # Standing seams across the long copper runs catch the low western sun.
    for k in SIDES:
        for i in range(-9,10,2 if s.lod==2 else 1):
            x=i*.836
            seam=s.beam('rib',(x,k*.041,8.243),(x,k*5.146,5.575),.083,GLASS)
            seam.parent=roof
        s.box('verge',(0,k*5.084,5.514),(16.139,.091,.119),STONE,roof)


def parish(s):
    s.surface_keys={'pal_'+paint for paint in (CLAY,GOLD,GLASS)}
    roof=s.joint('roof')
    s.box('course',(-.302,0,.136),(17.388,10.518,.272),STONE)
    s.box('narthex',(8.671,0,.101),(.625,3.74,.202),STONE)
    s.box('rear',(-7.571,0,2.823),(.46,9.99,5.492),CLAY)
    ruin=s.decay in ('w5', 'w6')
    if ruin:
        broken_nave(s,roof)
    else:
        nave(s,roof)
    rose(s,-7.805,4.686)
    for k in SIDES:
        if not ruin:
            s.box('aisle',(.014,k*4.841,2.767),(15.362,.347,5.51),CLAY)
        s.box('wainscot',(-.034,k*5.004,.673),(15.61,.269,.718),STONE)
        s.box('return',(7.61,k*3.36,2.797),(.335,3.307,5.47),CLAY)
        s.box('side',(BELL_X,k*1.546,5.487),(3.287,.297,10.864),CLAY)
        s.box('pier',(8.388,k*1.29,1.417),(.472,.77,2.484),CLAY)
        side_bays=tuple(-k*t for t in (-4.084,-1.152,1.746,4.62))
        if not ruin:
            arcade(s,(0,k*5.014),(0,k),side_bays,(1.774,))
        arcade(s,(7.775,0),(1,0),(k*3.424,),(1.625,))
        for x in (-7.576,-2.636,.309,3.229,7.317):
            s.box('buttress',(x,k*5.066,2.135),(.426,.554,4.251),STONE)
            s.box('cap',(x,k*5.056,4.229),(.527,.578,.194),INK)
        if not ruin:
            s.box('flashing',(0,k*5.129,5.082),(15.846,.229,.217),INK)
        for z in (3.256,10.384):
            s.box('band',(BELL_X,k*1.574,z),(3.344,.355,.183),STONE)
        arcade(s,(BELL_X,k*1.695),(0,k),(0,),(7.207,))
    s.box('upperWest',(5.313,0,9.416),(.326,3.108,3.047),CLAY)
    s.box('upperEast',(8.449,0,6.757),(.331,3.13,8.252),CLAY)
    entrance(s,8.72,9,9.66,1.6,hinge=8.6)
    arch(s,(8.62,0,2.807),(1,0),1.83,1.095,.182,STONE)
    arch(s,(8.78,0,2.812),(1,0),1.56,.926,.078,GLASS)
    rose(s,8.621,6.891)
    lantern(s,roof)
    s.box('sideDoor',(VESTRY,-5.157,1.458),(1.207,.357,2.473),INK)
    s.box('light',(VESTRY,-5.342,1.793),(.752,.094,.712),GOLD)
    for name,y,z in [('vestry_door',-5.35,.25),('vestry_hide',-3.5,.25),('sign_of_life',-5.35,1.7)]:
        sockets.empty(name,(VESTRY,y,z),s.root)
