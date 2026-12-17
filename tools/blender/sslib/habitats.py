"""Solid enclosure fittings. All three profiles retain the original cover envelope."""
import math
from .lodbox import box, beam, lens
from .grounds import PINE, STONE, CEDAR, BARK, GREEN, GOLD, SIDES


def rock_cover(s):
    # A ridged outcrop with a broad foot, eroded cap and quartz ribbons.
    # Preserve the sloping strata where the distant model has just one ring.
    rings=(
        ((-.9,.846),(-.51,1.046),(.174,.94),(.58,.866),(.84,.72)),
        ((-.73,.997),(.02,1.01),(.743,.764)),
        ((-.78,1.04),(.08,1.0),(.68,.81)),
    )[s.lod]
    for i,(x,h,r) in enumerate(((-.948,.749,.851),(-.095,1.213,.92),(.89,.552,.933))):
        lens(s.body,'sandstone',(x,-.113+.062*i,h*.448),(r,.594,h*.556),('sidewalk','khakiSeam',STONE)[i],
             (15,10,8)[s.lod],rings,.51*i)
    for k in SIDES:
        lens(s.body,'vein',(-.861*k,0,.316),(.774,.566,.141),'sidewalk',12 if not s.lod else 5,
             ((-.49,.87),(.58,1.0)) if not s.lod else ((.17,1),))
        lens(s.body,'ledge',(.191*k,-.078,.825),(.731,.574,.153),STONE,11 if not s.lod else 5,
             ((-.89,.74),(.27,.97),(.8,.81)) if not s.lod else ((-.27,1),))
    if s.lod<2:
        for i in range(16 if not s.lod else 6):
            x=-1.372+i*(.181 if not s.lod else .51)
            y=.43*(1 if i%2 else -1)
            lens(s.body,'scree',(x,y,.11),(.26,.19,.176+.078*(i%3)),STONE if i%3 else 'khakiSeam',6 if s.lod else 11)
        for k in SIDES:
            lens(s.body,'cap',(.09*k,0,1.049),(.564,.417,.093),'sidewalk',11)


def reeds(s):
    lens(s.body,'bank',(0,0,.224),(.475,.43,.224) if not s.lod else (.447,.466,.224),'foliageDark',(9,6,6)[s.lod],
         ((-.55,1),) if s.lod else ((-.5,.95),(.5,.95)))
    for i in range(7):
        a=i*2.39
        x,y=.312*math.cos(a),.281*math.sin(a)
        h=2.06-.178*(i%6)
        if s.lod:
            # Crossed blades bend out at the shoulder before the seed head.
            for dx,dy in ((1,0),(0,1)):
                points=[]
                for lean,z,w in ((.38,.195,.14),(.87,.52*h,.112),(1,h+.219,.088)):
                    points.extend((x*lean+k*dx*w,y*lean+k*dy*w*.61,z) for k in SIDES)
                s.mesh('stem',points,[(0,1,3,2),(2,3,5,4)],'foliage')
            for k in SIDES:
                tip=(x+k*.095, y*.95, h*.74)
                s.mesh('blade',[(x*.4,y*.4,.26),(x+k*.112,y*.79-.034,h*.4),tip,(x,y*.79+.034,h*.42)],[(0,1,2,3),(3,2,1,0)],'foliage')
            if s.lod==1 or i<4:
                lens(s.body,'cattail',(x,y,h),(.084,.083,.231),CEDAR,4,())
        else:
            beam(s.body,'stem',(.33*x,.33*y,.21),(x,y,h),.067,'foliage',caps=())
            lens(s.body,'cattail',(x,y,h),(.084,.083,.231),CEDAR,7,((-.771,.97),(.722,.968)))
            for k in SIDES:
                p=(x*.44,y*.44,.286)
                q=(x*.98+k*.097,y*.967,h*.427)
                r=(x*1.193,y*.99,h*.791)
                beam(s.body,'blade',p,q,.096,'foliageDark')
                beam(s.body,'blade',q,r,.069,'foliage')


def rack(s, water):
    box(s.body,'bin',(0,0,.595),(2.073,.723,.508),BARK,('top','bottom') if s.lod==2 else ())
    for k in SIDES:
        box(s.body,'foot',(.841*k,0,.475),(.277,.85,.951),CEDAR,('bottom',) if s.lod==2 else ())
    if s.lod==2:
        box(s.body,'fill',(0,0,.85),(1.72,.591,.07),GREEN if water else GOLD,('bottom','xp','xn','yp','yn'))
        for k in SIDES:
            box(s.body,'rim',(0,k*.359,.817),(2.195,.089,.171),STONE,('bottom','xp','xn','yn' if k>0 else 'yp'))
    if s.lod<2:
        box(s.body,'fill',(0,0,.85),(1.72,.591,.07),GREEN if water else GOLD)
        for k in SIDES:
            box(s.body,'rim',(0,k*.359,.817),(2.195,.089,.171),STONE)
            box(s.body,'strut',(0,k*.324,.334),(2.151,.074,.122),CEDAR)
    count=(7,6,5)[s.lod]
    for i in range(count):
        x=-.732+i*1.464/(count-1)
        if water:
            box(s.body,'ripple',(x,.131*math.cos(3*i),.89),(.191,.034,.02),STONE)
        else:
            lens(s.body,'hay',(x,0,.844),(.257,.316,.149),GOLD,(6,4,3)[s.lod])
        for k in SIDES:
            box(s.body,'slat',(x,k*.372,.552),(1.55/count,.039,.398),CEDAR)
    if s.lod<2:
        for k in SIDES:
            for j in SIDES:
                box(s.body,'tie',(.83*k,j*.396,.656),(.129,.097,.402),BARK)


def feeder(s):
    rack(s,False)


def trough(s):
    rack(s,True)


def log_barrier(s):
    for k in SIDES:
        box(s.body,'buttress',(1.351*k,0,.603),(.367,.694,1.206),BARK)
    for z in (.63,1.125):
        s.tube('bole',(0,0,z),.241,3.669,CEDAR,(0,math.pi/2,0))
        for k in SIDES:
            s.tube('heart',(1.838*k,0,z),.192,.02,STONE,(0,math.pi/2,0))
            if s.lod<2:
                box(s.body,'wrap',(1.346*k,0,z),(.078,.521,.489),BARK)
    for k in SIDES:
        box(s.body,'cap',(1.351*k,0,1.258),(.389,.711,.191),BARK)


def shelter(s):
    for x in SIDES:
        for y in SIDES:
            box(s.body,'post',(x*1.92,y*1.17,1.211),(.218,.209,2.427),CEDAR,('top','bottom') if s.lod else ())
    for k in SIDES:
        # Lapped cedar shakes with a staggered bond and weathered ridge.
        box(s.body,'tie',(0,k*1.179,2.211),(4.43,.252,.248),BARK)
        for j in SIDES:
            beam(s.body,'brace',(j*1.93,k*1.17,1.62),(j*1.219,k*1.17,2.192),.151,CEDAR)
            box(s.body,'shoe',(j*1.92,k*1.17,.23),(.314,.321,.46),BARK)
        s.box('deck',(0,.726*k,2.425),(4.578,1.534,.135),BARK).rotation_euler.x=-.224*k
        for row in range(4):
            pieces=(10,5,3)[s.lod]
            pitch=4.55/pieces
            edges=[-2.275]+[-2.275+(i+.36*(row%2))*pitch for i in range(1,pieces)]+[2.275]
            for i,(left,right) in enumerate(zip(edges,edges[1:])):
                y=.194+row*.36
                colour=CEDAR if (i+row*2)%5 else 'khakiSeam'
                tile=box(s.body,'shake',(0,0,0),
                      (right-left-.025,.392,.052),colour,('bottom',))
                tile.location=((left+right)/2,k*y,2.697-y*.232)
                tile.rotation_euler.x=-.287*k
    s.tube('ridge',(0,0,2.684),.089,4.569,BARK,(0,math.pi/2,0))


def climbing_frame(s):
    for i in SIDES:
        for j in SIDES:
            box(s.body,'pole',(1.72*i,.96*j,1.745),(.237,.235,3.49),BARK,('bottom','top') if s.lod==2 else ())
    for k in SIDES:
        box(s.body,'deck',(1.216*k,0,2.873+.534*k),(1.76,2.47,.182),CEDAR)
        box(s.body,'brace',(0,.957*k,2.082),(3.737,.142,.155),CEDAR)
    for k in SIDES:
        beam(s.body,'climb',(-1.711,k*.96,.229),(1.69,k*.96,3.498),.19,CEDAR)
        beam(s.body,'rope',(-.556,k*.61,2.38),(.642,k*.61,3.484),.095,STONE)
    for i in range(6):
        box(s.body,'rung',(-.52+.198*i,0,2.394+.181*i),(.133,1.372,.076),CEDAR)
    for i in range(7):
        box(s.body,'ladder',(-1.72,0,.32+i*.305),(.122,1.86,.112),CEDAR)
    if s.lod:
        s.tube('tyre',(-.885,0,1.133),.536,.296,PINE,(math.pi/2,0,0))
        beam(s.body,'chain',(-.885,0,1.622),(-.821,0,2.372),.059,BARK)
    if not s.lod:
        s.tube('tyre',(-.885,0,1.133),.536,.296,PINE,(math.pi/2,0,0))
        for k in SIDES:
            s.tube('hub',(-.885,.16*k,1.133),.277,.037,BARK,(math.pi/2,0,0))
            for j in SIDES:
                for z in (.218,1.82,3.327):
                    s.tube('band',(1.72*k,.96*j,z),.197,.124,STONE)
                s.beam('chain',(-.885,.09*k,1.622),(-.821,.448*k,2.372),.059,BARK)
        for k in SIDES:
            for i in range(9):
                box(s.body,'boards',(k*1.216,-1.092+.274*i,2.974+.534*k),(1.782,.251,.089),CEDAR)
