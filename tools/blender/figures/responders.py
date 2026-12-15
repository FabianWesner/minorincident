"""Shared cloth, protective equipment and sculpted silhouettes for the second wave."""
from math import sin
from mathutils import Vector
from atelier import linear
from outbreak import SKIN, HAIR, DENIM, PLUM, INK, limb, lettering

GOLD = 'ffd45e'
STEEL = '567187'
LEATHER = '40333f'
CREAM = 'ffebc5'


def finish(f, skin='edb59c', gloves=None):
    """Fixed costume colours, including the protective gloves over the hand bones."""
    # Irregular scuffs travel with the underlying upper arm. Place them in
    # the sleeve cross-section, clear of the fingers and the elbow blend.
    if f.lod < 2:
        for j in ('armL','armR'):
            points=[Vector(f.verts[i]) for i,v in enumerate(f.owner) if v==f.names.index(j)]
            a=f.p[j]
            n=Vector((.57,.72 if j=='armR' else .411,1 if j=='armR' else -1)).normalized()
            peak=max(points,key=lambda p:(p-a).dot(n))
            center=peak.lerp(a,.11)
            r=min(.091,max(.047,(peak-a).length*.28))
            for i in [0,-1,1]:
                loc=center+Vector((.535*i,-.277*i,.18*i))*r
                z=r*(1-.35*i*i)
                f.oval(j,'792d40' if i<=0 else 'a73737',loc,(z*.73,z,z*.771),sides=7)
    pigment = {SKIN:linear(skin)}
    hands = {f.names.index(j) for j in ('handL','handR')}
    for i,role in enumerate(f.roles):
        if role in (SKIN, HAIR, DENIM):
            f.roles[i] = 0
            if role in pigment:
                rgb = linear(gloves) if gloves and f.owner[i] in hands else pigment[role]
                f.colors[i*3:i*3+3] = rgb

    if f.id not in ('inf.construction-worker', 'inf.crawler'):
        stains(f)


def stains(f):
    """Paint the outside of the uniform and trailing hand in joint space."""
    blood = linear('941229')
    for i,owner in enumerate(f.owner):
        joint = f.names[owner]
        if joint not in ('armL','armR','handR','torso','legL','foreArmL'):
            continue
        x,y,z = Vector(f.verts[i]) - f.p[joint]
        if x < 0 and joint == 'torso':
            continue
        # A diagonal fan across the apron with smaller drops at the cuffs.
        fleck = sin(81*x+37*y)*sin(67*z-29*y)
        trail = abs(z-.43*y+.08+.036*sin(42*y+16*x))
        if (joint == 'torso' and trail < .048) or fleck > .59:
            f.colors[i*3:i*3+3] = blood


def crown(f, q, color, trim, kind, low=0):
    """Rolled brim, fitted liner and a crest following the arc of the shell."""
    center=f.p['head']+Vector((.034,-.023-low,0))*q
    def p(i,j,k=0):
        return center+Vector((i,j,k))*q
    def shell(tint, rings, sides=18):
        f.loft('head',tint,center,[tuple(x*q for x in ring) for ring in rings],0,sides)
    def dome(tint, loc, radii, rot=(0,0,0)):
        f.oval('head',tint,p(*loc),tuple(r*q for r in radii),0,13,rot)
    guard=kind in ('riot','football')
    if not guard:
        shell(color,[(.22,.322,.281,-.038),(.236,.362,.298,-.049),(.25,.345,.283,-.046),(.268,.257,.244)])
        shell(LEATHER,[(.216,.308,.273,-.039),(.227,.34,.29,-.048)])
    else:
        dome(color,(-.114,.165),(.178,.237,.267))
        for k in (-1,1):
            dome(color,(-.014,.157,k*.215),(.171,.143,.065))
            dome(trim,(-.016,.134,k*.258),(.068,.065,.028))
            dome(INK,(-.016,.134,k*.274),(.043,.043,.023))
        dome(LEATHER,(.161,.238),(.124,.041,.219))
    shell(color,[(.225,.249,.252,-.015),(.27,.264,.259,-.016),(.36,.229,.222,-.023),
                 (.426,.148,.157,-.025),(.446,.063,.078,-.027),(.45,0,0,-.027)])
    dome(trim,(-.013,.301),(.27,.161,.048 if guard else .026))
    if kind=='fire':
        dome('983137',(-.024,.334),(.252,.132,.052))
        dome(LEATHER,(.225,.323),(.051,.107,.095),(0,0,.24))
        dome(GOLD,(.247,.317),(.044,.086,.073),(0,0,.24))
        dome('742127',(.278,.315),(.024,.068,.083),(0,0,.24))
        lettering(f,'head','23',p(.304,.317),.019*q,CREAM)
    if kind=='riot':
        dome(STEEL,(.181,.27),(.144,.041,.235),(0,0,.16))
        dome('9fb9c2',(.214,.297),(.116,.018,.193),(0,0,.155))
    if kind=='football':
        # The face guard hides the chest from the follow camera.
        dome('ae192a',(.243,.318),(.047,.088,.106),(0,0,.32))
        lettering(f,'head','86',p(.293,.318),.024*q,CREAM)
        for k in (-1,1):
            f.bead('head',LEATHER,p(.059,.122,.247*k),p(.273,.04,.143*k),.029*q)
        dome('cc2f34',(.25,-.011),(.062,.04,.179))


def pack(f, at, q, shade, twin=False):
    for k in (-1,1) if twin else (0,):
        center=at(.43,-.265*q,k*.098*q)
        r=.103 if twin else .146
        def can(col, rows):
            f.loft('torso',col,center,[(h*q,r*w*q,r*w*q) for h,w in rows],0,12)
        can(shade,[(-.252,.53),(-.222,.917),(-.173,1),(.262,1),(.31,.894),(.343,.541),(.348,0)])
        for y in (-.136,.174):
            can(LEATHER,[(y,1.04),(y+.056,1.04)])
        can(GOLD,[(.08,1.018),(.123,1.018)])
        can(STEEL,[(.321,.51),(.389,.45)])
    f.oval('torso',LEATHER,at(.58,-.181*q),(.092*q,.251*q,.18*q))


def pads(f, q, shade, trim):
    for k,s in [(-1,'L'),(1,'R')]:
        joint='arm'+s
        a=f.p[joint]
        for c,h in [(trim,.026),(shade,.076)]:
            f.oval(joint,c,a+Vector((0,h,.024*k))*q,(.188*q,.111*q,.172*q),0,12,(-.38*k,0,.06))
        if f.lod < 2:
            f.oval(joint,trim,a+Vector((.008,.122,.092*k))*q,(.146*q,.036*q,.035*q),0,9,(-.38*k,0,.08))


def growth(f, joint, point, r, shade, tip):
    # Asymmetric clumps with an inset, bruised base.
    f.oval(joint,PLUM,point,(r*1.12,r*.84,r*1.04))
    for j in (-1,0,1):
        p=point+Vector((.52*j,.46-.17*j*j,.17*j))*r
        size=r*(.697-.106*j*j)
        f.oval(joint,shade,p,(size,size*1.21,size),sides=9)
        if f.lod<2:
            f.oval(joint,tip,p+Vector((.19,.86,.29))*size,(size*.51,size*.44,size*.56),sides=7)


def grip(f, joint, q, edge, flat=False):
    """A closed fist and the prop it carries move as one, including during recoil."""
    o=f.p[joint]+Vector((.045,-.07,0))*q
    def p(x,y,z):
        return o+Vector((x,y,z))*q
    if flat:
        f.bead(joint,LEATHER,p(-.114,0,0),p(.35,0,0),.043*q)
        f.loft(joint,edge,p(.263,0,0),[(-.185*q,.156*q,.017*q),(-.155*q,.159*q,.029*q),
            (.021*q,.135*q,.027*q),(.047*q,.125*q,.021*q)],sides=8)
        f.oval(joint,PLUM,p(.336,-.133,.018),(.056*q,.047*q,.015*q))
    else:
        f.bead(joint,'936045',p(.069,.052,-.536),p(-.059,-.042,.206),.035*q,.045*q)
        f.oval(joint,edge,p(.061,.053,-.449),(.167*q,.053*q,.103*q),rotation=(0,.19,.085))
        f.oval(joint,'ecbd8e',p(.164,.065,-.478),(.093*q,.052*q,.104*q),rotation=(0,.19,.085))
