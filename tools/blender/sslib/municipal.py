"""Civic square architecture. +X is the public entrance, dimensions in metres."""
import math
from . import sockets
from .precinct import CLAY, GLASS, GOLD, INK, STONE, arcade, walls
from .street_frontages import lettering
from .street_furniture import turned

BRASS = 'brass'
CLOCK_HEIGHT = 9.92
ENTRY_HEIGHT = .25
HALL = (0, 0, 9.8, 15.49, 8.29)


def entrance(s, front, depth, cutaway, width=1.2, *, hinge=None):
    """Align the leaf, approach and reveal with the district's existing anchors."""
    half = width / 2
    for name, pos in (
        ('doorway', (front, 0, ENTRY_HEIGHT)), ('nav_entry', (depth, 0, ENTRY_HEIGHT)),
        ('roof_cutaway', (0, 0, cutaway)), ('stairwell', (2.5, 0, .35)),
    ):
        sockets.empty(name, pos, s.root)
    door = s.joint('door_front', (front - .25 if hinge is None else hinge, -half, ENTRY_HEIGHT))
    s.box('leaf', (0, half, 1.15), (.124, width, 2.3), INK, door)
    for k in (-1, 1):
        s.box('reveal', (front-.071, k*(half+.07), 1.42), (.494,.143,2.4), STONE)
        if s.lod < 2:
            for z in (.52, 1.61):
                s.box('raisedField', (.068, half+k*.26, z), (.043, .392, .842), INK, door)
    s.box('lintel', (front, 0, 2.65), (.44, width+.56, .215), STONE)
    s.box('knob', (.108, width-.153, 1.03), (.092,.104,.26), INK, door)


def civic_clock(s):
    """Stepped tympanum with a clock and a deep projecting rake."""
    def pediment(x, base, span, peak, paint):
        verts = [(xx, y, z) for xx in (x-.19,x) for y,z in
                 ((-span,base), (span,base), (0,peak))]
        s.mesh('pediment', verts, [(2,1,0),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)], paint)

    pediment(6.65, 8.71, 4.12, 11.76, STONE)
    pediment(6.688, 8.9, 3.43, 11.41, CLAY)
    for k in (-1,1):
        rake = 6.68 + k*.004
        bead = rake + .147
        s.beam('rake', (rake, k*4.22, 8.72), (rake, 0, 11.86), .24, STONE)
        s.beam('bead', (bead, k*4.14, 8.85), (bead, 0, 11.93), .083, INK)
    for i, (r, paint) in enumerate(((1.04,STONE),(.958,BRASS),(.872,INK))):
        face = turned(s, (0,0,0), [(0,r),(.077,r)], paint, (32,20,12))
        face.rotation_euler.y = math.pi/2
        face.location = (6.687+.059*i, 0, CLOCK_HEIGHT)
    if s.lod < 2:
        for i in range(12):
            angle = i*math.pi/6
            tick = s.box('hour',(6.894,.72*math.sin(angle),CLOCK_HEIGHT+.72*math.cos(angle)),
                         (.046,.061,.16 if i%3==0 else .094), GOLD)
            tick.rotation_euler.x = -angle
    for y,h in ((-.4,.233),(.31,.543)):
        s.beam('hand',(6.908,0,CLOCK_HEIGHT),(6.908,y,CLOCK_HEIGHT+h),.073,STONE)


def columns(s):
    for i in range(3):
        s.box('step', (5.64-i*.108,0,.043+.083*i), (2.53-i*.214,8.48-i*.33,.086), STONE)
    for y in (-3.29,-2.14,2.14,3.29):
        if s.decay in ('w5', 'w6') and y == -3.29:
            turned(s,(6.14,y,0),[(.43,.39),(.64,.39),(.78,.28),(1.6,.264)],STONE)
            s.box('plinth',(6.14,y,.403),(.905,.905,.379),INK)
            s.beam('splinter',(6.14,y,7.598),(6.09,y-.127,6.532),.466,STONE)
            s.tube('drum',(5.974,-5.837,.351),.328,3.567,STONE,(1.554,0,.219))
            continue
        rings = [(.43,.39),(.64,.39),(.78,.28),(7.04,.214),(7.24,.35),(7.46,.36)]
        if s.lod == 0:
            rings[2:2] = [(.65,.31),(.712,.35),(.757,.35)]
            rings[-2:-2] = [(7.056,.29),(7.141,.29)]
        turned(s,(6.14,y,0),rings,STONE,(12,10,6))
        s.box('plinth',(6.14,y,.403),(.905,.905,.379),INK)
        s.box('capital',(6.14,y,7.47),(.87,.87,.17),STONE)
        if s.lod < 2:
            s.tube('collar',(6.14,y,.91),.306,.092,BRASS)
            s.tube('fillet',(6.14,y,6.917),.262,.093,BRASS)
    for h, w, thick, paint in [(7.66,8.07,.27,STONE),(8.076,7.8,.59,INK),
                                 (8.414,8.23,.134,BRASS),(8.622,8.46,.286,STONE)]:
        depth = 2.09 if paint == INK else 2.148 if paint == BRASS else 2.207
        s.box('entablature',(5.81,0,h),(depth,w,thick),paint)
    if s.lod < 2:
        lettering(s,'C I V I C   C E N T R E',(6.87,0,8.07),.511,STONE)
        for i in range(-10,11):
            s.box('dentil',(6.83,i*.358,7.7),(.163,.19,.139),STONE)


def relief_banners(s):
    for k in (-1,1):
        y = k*5.61
        s.box('staff',(5.255,y,7.91),(.141,3.162,.138),BRASS)
        s.box('standard',(5.221,y,4.957),(.09,2.502,5.876),INK)
        s.box('hem',(5.272,y,2.19),(.072,2.51,.154),BRASS)
        for side in (-1,1):
            s.box('piping',(5.278,y+side*1.164,4.98),(.051,.052,5.63),GOLD)
            s.beam('crest',(5.317,y+side*.626,5.82),(5.317,y,6.39),.167,STONE)
        s.box('crestBase',(5.317,y,5.58),(.096,.876,.69),STONE)
        s.box('door',(5.383,y,5.498),(.057,.256,.512),INK)
        if s.lod < 2:
            lettering(s,'SAFE',(5.313,y,4.491),.716,STONE)
            lettering(s,'ZONE',(5.313,y,3.84),.716,STONE)
            lettering(s,'-  03  -',(5.313,y,2.777),.376,GOLD)


def lantern(s):
    # The octagonal drum and ribbed copper cap break the long roofline
    # on approach. At street height warm lights show between the posts.
    x = 1.11
    turned(s,(x,0,0),[(8.58,2.3),(9.23,2.3),(9.36,2.09),(9.69,1.82)],STONE,(8,8,8))
    turned(s,(x,0,0),[(9.69,1.647),(11.8,1.647)],GOLD,(8,8,8))
    profile = [(11.787,2.118),(12.063,2.118),(12.22,1.869),(12.91,1.649),
               (13.538,1.207),(14.107,.388),(14.21,.172)]
    turned(s,(x,0,0),profile,GLASS,(24,16,8))
    for j in range(8):
        a,b = math.cos(j*math.pi/4), math.sin(j*math.pi/4)
        s.tube('mullion',(x+a*1.66,b*1.66,10.748),.183,2.212,STONE)
        if not s.lod:
            for (h,r),(hh,rr) in zip(profile[2:],profile[3:]):
                s.beam('rib',(x+a*r,b*r,h),(x+a*rr,b*rr,hh),.072,BRASS)
    turned(s,(x,0,0),[(14.17,.23),(14.51,.086),(14.694,.235),(14.866,.104),(15.35,.025)],BRASS)


def gallery_breach(s):
    # The clerks' gallery has lost its west wall. Keep the portico,
    # clock and lantern on the bearing wall, above the old thresholds.
    roof=s.joint('roof')
    s.box('vestibule',(4.765,0,5.424),(.27,8.018,5.828),CLAY)
    s.box('rear',(-4.736,.033,4.176),(.328,15.417,8.292),CLAY)
    s.box('roof',(0,.058,8.516),(9.928,7.906,.398),INK,roof)
    s.box('parapet',(-4.84,0,8.377),(.503,15.826,.496),STONE)
    for k in (-1,1):
        s.box('doorWing',(4.758,2.38*k,1.403),(.282,3.498,2.444),CLAY)
        s.box('gallery',(0,k*3.072,3.862),(9.677,5.986,.284),INK)
        s.box('edge',(0,k*6.034,3.832),(9.412,.214,.381),STONE)
        s.box('bracing',(2.777,k*3.741,4.259),(.483,.47,8.25),STONE)
        s.box('header',(4.731,k*5.743,7.942),(.422,3.684,.544),INK)
        s.box('catch',(4.749,k*7.376,4.186),(.522,.542,8.227),CLAY)
        s.box('seat',(4.776,k*5.891,.636),(.391,3.52,.796),CLAY)
        # One torn standard still bears the top half of the shelter emblem.
        length=2.84 if k>0 else .76
        s.box('staff',(5.089,k*5.72,7.91),(.312,3.394,.138),BRASS)
        for i in range(7):
            h=length-(.38,.22,.07,.29,.12,.34,.58)[i]
            s.box('cloth',(5.136+.018*(i%2),k*5.72+.346*(i-3),7.88-h/2),
                  (.092,.343,h),INK)
        if k>0:
            for j in (-1,1):
                s.beam('crest',(5.224,5.72+j*.692,6.397),(5.224,5.72,7.018),.169,STONE)
            s.box('crestBase',(5.221,5.72,6.089),(.087,.895,.732),STONE)
        for i,h in enumerate((7.91,5.6,4.396,2.896,1.627,.753,1.046,4.18)):
            if s.decay == 'w6' and 1 <= i < 7:
                h *= .48
            x=-4.115+i*1.173
            y=k*(7.484+.036*(i%3))
            s.box('breast',(x,y,.213+h/2),(1.171,.348,h),CLAY)
            if s.lod<2:
                s.box('shear',(x+.27,y,.339+h),(.586,.37,.352),STONE,angle=.118*i)
            if i%2==0:
                s.beam('spar',(x,k*3.56,8.603),(x-.082*i,k*7.58,h+.074),.201,INK).parent=roof
        s.box('fallenEave',(.11,6.676*k,2.074),(7.87,1.477,.261),INK,angle=.039*k).rotation_euler.y=.428
    if s.lod<2:
        arcade(s,(-4.9,0),(-1,0),(-6,-3.6,-1.2,1.2,3.6,6),(.98,4.94))


def municipal(s):
    s.surface_keys = {'pal_'+token for token in (CLAY,GLASS,GOLD,'asphalt')}
    ruin = s.decay in ('w5', 'w6')
    if ruin:
        gallery_breach(s)
    else:
        walls(s,HALL,1.22,2.63,s.body,s.joint('roof'))
    s.box('base',(0,0,.116),(10.05,15.77,.232),STONE)
    entrance(s,4.9,6.04,8.68)
    for k in (-1,1):
        if not ruin:
            arcade(s,(0,k*7.745),(0,k),(-3.16,-1.051,1.051,3.16),(.94,4.94))
            s.box('belt',(0,k*7.77,3.898),(9.89,.217,.254),STONE)
        for h in (1.38,4.82):
            s.box('porchLight',(5.08,k*1.37,h),(.366,.281,.624),GOLD)
            s.box('cap',(5.08,k*1.37,h+.32),(.426,.399,.093),INK)
    rear = (-6,-3.6,-1.2,1.2,3.6,6)
    if not ruin and s.lod < 2:
        arcade(s,(-4.9,0),(-1,0),rear,(.98,4.94))
    elif not ruin:
        s.box('belt',(-4.99,0,3.898),(.217,15.48,.254),STONE)
        for i,y in enumerate(rear):
            for h in (1.97,5.93):
                s.box('reveal',(-4.94,y,h),(.091,1.42,1.99),INK)
                s.box('sill',(-5.01,y,h-.94),(.22,1.58,.15),STONE)
                s.box('rearLight',(-4.99,y,h),(.091,1.22,1.77),GOLD if i%3==1 else GLASS)
    arcade(s,(4.9,0),(1,0),(-3.09,3.09),(.99,4.91))
    arcade(s,(4.9,0),(1,0),(0,),(4.91,))
    columns(s)
    civic_clock(s)
    if not ruin:
        relief_banners(s)
    lantern(s)
