"""Remains of a defended street. Pieces use the original attachment locations."""
import math
from . import sockets
from .street_furniture import sack, turned

SOOT, TAR, LIME, RED = 'uiDark', 'asphalt', 'khakiLight', 'brick'
STEEL, GOLD, OAK = 'silver', 'brass', 'leather'
SIDES = (-1, 1)


def breach(s):
    sockets.empty('breachSocket',(0,0,0),s.root)
    for k in SIDES:
        sockets.empty('lineEndLSocket' if k<0 else 'lineEndRSocket',(k*1.8,0,0),s.root)
        for tier in range(3):
            for i in range(2 if tier<2 else 1):
                x=k*(1.655-.69*i-.134*tier)
                y=.248*k-.12*i
                sack(s,(x,y,.148+.267*tier),.114*k+.23*i,'khakiSeam' if i else 'khaki')
        sack(s,(k*.664,-k*.539,.151),k*.835,LIME)
        if s.lod<2:
            for j in range(6):
                d=.069+.036*math.sin(1+j)
                turned(s,(k*math.cos(j)*.57,.076*j-.19,0),[(0,d*2),(.065,d),(.092,.04)],LIME,(8,6,5))
    # Sunken board with a single rail left in the sand.
    s.beam('paling',(-.34,.116,.071),(1.226,-.34,.686),.133,OAK)
    s.box('board',(.104,.12,.046),(1.34,.243,.092),OAK,angle=.137)


def gable(s):
    sockets.empty('wallAttachSocket',(-.4,0,0),s.root)
    sockets.empty('rubbleSocket',(1.2,1.2,0),s.root)
    s.surface_keys={'pal_brick'}
    s.box('plinth',(-.297,0,.245),(.61,6,.49),TAR)
    # Punched through the centre. The window sill and the left lintel
    # survive at different heights, with a slice of the old floor visible.
    for i,h in enumerate((4.52,4.23,3.8,1.38,.63,.24,.15,.57,.73,1.31,2.1,3.13)):
        y=i*.499-2.743
        if i not in (1,2):
            s.box('riser',(-.295,y,.454+h/2),(.447+.019*(i%3),.495,h),RED)
        else:
            s.box('under',(-.291,y,.747),(.448,.496,.599),RED)
            s.box('over',(-.293,y,3.19+(h-2.784)/2),(.462,.492,h-2.784),RED)
        if s.lod<2 and i%3:
            s.box('slip',(-.264,y+.028,h+.491),(.42,.301,.104),LIME,angle=.227*i)
    for z in (1.041,3.172):
        s.box('sill',(-.21,-1.986,z),(.727,1.338,.18),LIME)
    s.beam('hinge',(-.069,-.186,.524),(.205,-1.417,3.379),.147,OAK)
    for i in range(4):
        y=-2.671+i*.534
        s.beam('joist',(-.376,y,3.777),(1.64-i*.293,y-.042,3.282-.63*i),.171,OAK)
    s.box('ledge',(-.223,-1.844,3.664),(.67,2.258,.157),LIME)
    for j in range((19,10,5)[s.lod]):
        s.box('rubble',(.385+.287*(j%5),2.16*math.cos(j*2.39),.112+j%3*.052),
              (.495,.262,.245),RED if j%2 else LIME,angle=.316*j)
    s.beam('post',(-.248,2.519,2.832),(1.962,1.184,.062),.192,TAR)


def brickfall(s):
    sockets.empty('debrisCenterSocket',(0,0,.45),s.root)
    for i in range((29,17,9)[s.lod]):
        r=.812-i*.024
        s.box('stone',(r*math.cos(2.4*i),r*math.sin(2.4*i),.191+i*.022),
              (.548,.319,.347),[RED,LIME,TAR][i%3],angle=i*.851).rotation_euler.y=.281*math.sin(i)
    for k in SIDES:
        s.beam('lintel',(-1.074,k*.57,.092),(.647,-k*.326,.847+k*.104),.229,LIME if k>0 else OAK)
    s.box('plaster',(-.027,.158,.881),(1.317,.684,.206),LIME,angle=.429).rotation_euler.y=-.453
    s.beam('tie',(-.227,.079,.185),(.436,.278,1.257),.086,OAK)


def waymark(s):
    turned(s,(0,0,0),[(0,.273),(.092,.256),(.151,.128),(.735,.092)],TAR)
    s.beam('bent',(0,0,.651),(.266,.121,1.938),.137,STEEL)
    def plate(name,x,y,z,w,d,h,colour):
        obj=s.box(name,(x,y,z),(w,d,h),colour,angle=-.307)
        obj.rotation_euler.y=.179
    plate('frame',0,.028,1.552,1.478,.135,.65,STEEL)
    plate('face',-.029,-.05,1.552,1.386,.067,.568,'backpackTeal')
    plate('stripe',-.076,-.086,1.578,.922,.049,.112,LIME)
    for k in SIDES:
        s.beam('arrow',(.437,-.273,1.493),(.217,-.203,1.525+k*.178),.072,LIME)
    s.box('buckle',(-.429,-.279,.068),(.538,.178,.134),GOLD,angle=.29)



def pavement(s,rx,ry,depth,lip,parts):
    """Fracture the asphalt into offset triangular plates. Sink the inner
    ends and expose staggered bands of burnt aggregate along the break."""
    for name,pos in [('blastCenterSocket',(0,0,-depth)),('terrainCutoutSocket',(0,0,0)),
                     ('rimGroundSocket',(rx*1.2,0,0))]:
        sockets.empty(name,pos,s.root)
    # The dark centre sits just above the paving. A cellar or a street
    # crossing can still pass under this visual without a new terrain cut.
    turned(s,(0,0,0),[(-depth,rx*.079),(.081,rx*.664),(.093,rx*.661)],SOOT,(28,20,16))
    def point(a,r,z):
        wave=1+.088*math.sin(3*a+.28)+.057*math.cos(5*a)
        return (rx*r*wave*math.cos(a),ry*r*wave*math.sin(a),z)
    fs=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    for i in range(parts):
        a,b=[math.tau*j/parts for j in (i,i+1)]
        h=lip*(.631+.293*math.cos(3*a+.27)+.072*math.sin(i*4))
        cut=.66+.12*math.sin(7*a+.45)
        far=1.074+.092*math.cos(4*a)
        high=[point(a,cut,h),point(a+.023,far,.077),
              point(b+.09,far+.043,.035),point(b-.046,cut-.112,.103+.292*h)]
        low=[(x,y,z-.184) for x,y,z in high]
        s.mesh('seam',low+high,fs,TAR if i%5 else OAK)
        if i%3!=0:
            s.beam('course',high[0],high[3],.083,SOOT)
        if s.lod<2:
            for j in range(3 if not s.lod else 1):
                scatter=point(a+.109*j,1.08-.42*j,.092)
                size=.128+.089*math.cos(i*2.7+j*.32)
                chip=s.box('chip',scatter,(size*1.51,size,size*.71),LIME if i%4==0 else TAR,angle=2.53*i)
                chip.rotation_euler.y=math.sin(i*3+.4*j)*.68


def fissure(s):
    pavement(s,2.1,1.85,.66,.409,17)
    s.beam('rail',(-1.32,-1.23,.122),(.261,-.986,.343),.091,OAK)


def tanker(s):
    pavement(s,3.9,2.8,.82,.526,21)
    sockets.empty('fuelTruckRemnantSocket',(-2.1,.65,.16),s.root)
    # Split, curled jacket caught on two hoops. Red livery follows the fold.
    for i in range(9):
        x=-2.46+i*.273
        a=(-1.42+i*.28)
        z=.245+.702*math.cos(a)
        panel=s.box('sheet',(x,.65,z),(.318,1.825-.114*(i%3),.067),STEEL)
        panel.rotation_euler.y=a*.727
        stripe=s.box('lacquer',(x,.873,z+.064),(.307,.342,.071),RED)
        stripe.rotation_euler.y=a*.727
        if not i: continue
        for y in (-.189,1.373):
            s.beam('hoop',(x-.273,y,.319+.702*math.cos(a-.28)),(x,y,z+.08),.058,TAR)
    for x in (2.43,3.18):
        turned(s,(x,-.821,.109),[(0,.39),(.098,.456),(.32,.43),(.338,.29)],SOOT)
        turned(s,(x,-.821,.437),[(0,.27),(.082,.191)],TAR)


def torch(s):
    for name,pos in [('handMountSocket',(-.055,0,.065)),('weaponMountSocket',(-.035,0,.02))]:
        sockets.empty(name,pos,s.root)
    for rings,paint in [([(-.157,.041),(-.143,.047),(.069,.046)],SOOT),
                        ([(.055,.046),(.091,.065),(.148,.065)],GOLD),
                        ([(.142,.059),(.157,.049)],'picketWhite')]:
        obj=turned(s,(0,0,0),rings,paint)
        obj.rotation_euler.y=math.pi/2
        obj.location.z=.065
    if s.lod<2:
        for i in range(5):
            s.tube('grip',(-.113+i*.028,0,.065),.049,.011,TAR,(0,math.pi/2,0))
    s.box('press',(.032,.009,.112),(.041,.045,.023),RED)


def radio(s):
    sockets.empty('audioSocket',(.12,0,.16),s.root)
    s.box('boot',(0,0,.132),(.256,.318,.254),SOOT)
    s.box('case',(0,0,.276),(.239,.298,.243),'tealDark')
    s.box('glass',(.119,.003,.302),(.012,.221,.102),SOOT)
    s.box('signal',(.127,.003,.316),(.009,.17,.039),'windowGlow')
    for i in range(6):
        s.box('grille',(.127,0,.066+i*.024),(.011,.202,.009),TAR)
    for k in SIDES:
        turned(s,(0,k*.072,.381),[(0,.054),(.077,.048)],TAR)
    s.tube('aerial',(0,-.071,.605),.012,.358,STEEL)
    s.tube('cap',(0,-.071,.771),.021,.038,SOOT)
