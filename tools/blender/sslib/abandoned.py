"""Garden and market props fitted to existing placement dimensions."""
import math
from .street_furniture import turned, BLACK, STEEL, WHITE, HONEY, OAK
from .street_frontages import lettering
from .motor_pool import coachwork, RED
from .evacuation import SIDES

GREEN='tealLight'
BLUE='navy'


def wheel(s,x,y,r,width):
    direction = (math.pi/2,0,0)
    tyre = turned(s,(0,0,0),[(-width*.5,r*.84),(-width*.344,r),(width*.344,r),(width*.5,r*.84)],BLACK)
    tyre.location = (x,y,r)
    tyre.rotation_euler.x = math.pi/2
    s.tube('spokes',(x,y,r),r*.608,width+.016,STEEL,direction)
    if not s.lod:
        s.tube('nut',(x,y,r),r*.214,width+.036,BLACK,direction)


def fruit(s,x,y,z,paint):
    turned(s,(x,y,z),[(-.075,.041),(-.043,.08),(.024,.088),(.064,.061),(.07,.017)],paint,(8,6,5))
    if not s.lod:
        s.box('stem',(x+.017,y,z+.077),(.017,.015,.05),OAK).rotation_euler.y=.385


def trolley(s):
    """Tapered wire basket, splayed castors and groceries in the bottom."""
    for k in SIDES:
        y = k*.283
        for j in SIDES:
            wheel(s,j*.437,y,.087,.054)
            s.box('fork',(j*.437,y,.171),(.063,.071,.156),STEEL)
        s.beam('side',(-.481,y,.202),(.499,y,.202),.054,STEEL)
        s.beam('grip',(-.442,y,.212),(-.578,k*.298,1.087),.047,STEEL)
        s.beam('sling',(.389,y,.206),(-.413,y,.486),.046,STEEL)
        s.beam('top',(-.473,k*.326,.989),(.553,k*.326,.923),.04,RED)
        s.beam('rail',(-.421,y,.482),(.467,y,.482),.031,STEEL)
        for i in range(-4,5,2 if s.lod==2 else 1):
            s.beam('wire',(i*.109+.028,y,.472),(i*.127+.037,k*.326,.949-i*.009),.023,STEEL)
        if s.lod<2:
            for z in (.612,.801):
                s.box('hoop',(.046,k*(.281+(z-.447)*.093),z),(.937,.022,.023),STEEL)
        s.box('fascia',(k*.498+.039,0,.953-k*.032),(.052,.669,.055),STEEL)
        for j in range(-2,3):
            s.beam('gate',(k*.446+.024,j*.134,.481),(k*.507+.038,j*.149,.945-k*.032),.025,STEEL)
    s.tube('bar',(-.576,0,1.075),.049,.704,RED,(math.pi/2,0,0))
    s.box('tray',(.027,0,.48),(.903,.576,.051),BLACK)
    s.box('carrier',(-.16,-.043,.698),(.379,.373,.4),OAK,angle=.154)
    s.box('carton',(-.135,-.094,.908),(.196,.154,.352),WHITE,angle=-.127)
    for i,shade in enumerate((HONEY,RED,HONEY)):
        fruit(s,.189+.13*(i%2),.151*(i-1),.581,shade)


def canopy(s,h):
    """Striped fluted canopy with a scalloped edge."""
    s.tube('pole',(0,0,h*.5),.049,h,STEEL)
    s.tube('finial',(0,0,h+.029),.083,.113,HONEY)
    count=12
    for i in range(count):
        verts,faces = [],[]
        steps=(5,3,2)[s.lod]
        for j in range(steps+1):
            a=math.tau*(i+j/steps)/count
            dip=.077*math.sin(math.pi*j/steps)
            for radius,z in ((.04,h),(.612,h-.073),(1.116,h-.332-dip*.37),(1.114,h-.438-dip)):
                verts.append((radius*math.cos(a),radius*math.sin(a),z))
            if j:
                for t in range(3):
                    a=4*(j-1)+t
                    faces.append((a,a+1,a+5,a+4))
        s.mesh('awning',verts,faces,RED if i%2 else WHITE)
        if s.lod<2:
            s.beam('rib',(0,0,h-.101),verts[2],.03,STEEL)


def cart(s):
    canopy(s,2.597)
    for k in SIDES:
        wheel(s,-.546,k*.604,.347,.147)
        s.tube('leg',(.776,k*.394,.26),.049,.517,STEEL)
        s.box('foot',(.758,k*.394,.057),(.225,.151,.113),BLACK)
        s.beam('handle',(-.799,k*.437,.729),(-1.217,k*.437,1.097),.064,STEEL)
        s.box('inlay',(0,k*.528,.779),(1.35,.049,.401),GREEN)
        if s.lod<2:
            sign=lettering(s,'JUICE',(0,k*.562,.782),.41,WHITE,resolution=3)
            sign.rotation_euler=(math.pi/2,0,math.pi if k>0 else 0)
    s.tube('push',(-1.217,0,1.086),.061,.942,RED,(math.pi/2,0,0))
    s.box('body',(0,0,.716),(1.733,1.049,.656),HONEY)
    s.box('counter',(0,0,1.073),(1.874,1.196,.107),WHITE)
    for k in SIDES:
        s.box('flat',(k*.444,0,1.149),(.687,.919,.109),OAK)
        for i in range(4 if s.lod==2 else 8):
            fruit(s,k*.444+(i%2-.5)*.198,(i//2-1.5)*.197,1.254,HONEY if k<0 else RED)


def chair(s):
    """A broken spindle and missing rung lean out beyond the unbroken frame."""
    for j in SIDES:
        for i in range(3):
            s.tube('dowel',(-.216+i*.216,.246*j,.218),.031,.422,OAK)
        s.beam('side',(-.282,j*.244,.173),(.229,j*.244,.173),.059,WHITE)
        s.beam('back',(-.217,j*.244,.368),(-.299,j*.277,.986 if j>0 else .719),.056,OAK)
    for j in range(4):
        s.box('slat',(-.203+j*.138,0,.453),(.125,.617,.061),OAK,angle=-.089 if j==3 else 0)
    s.beam('splinter',(-.276,.292,.881),(-.277,-.124,.666),.115,WHITE)
    s.beam('top',(-.279,.299,.991),(-.3,-.011,.888),.074,OAK)


def sack(s,x,y,r,h,token,yaw):
    """Knotted bin liner."""
    profile=[(0,.66),(.09,.923),(.452,1.009),(.677,.942),(.81,.683),(.943,.223),(1,.123)]
    obj=turned(s,(0,0,0),[(a*h,b*r) for a,b in profile],token,(13,10,7))
    obj.location=(x,y,0)
    for v in obj.data.vertices:
        a = math.atan2(v.co.y,v.co.x)
        v.co.x += .093*v.co.z*math.cos(yaw)
        v.co.y += .051*r*math.sin(5*a+yaw)
    s.tube('tie',(x+.088*h*math.cos(yaw),y,.951*h),.047,.042,HONEY)
    s.box('knot',(x+.099*h*math.cos(yaw),y,h),(.094,.093,.106),token,angle=yaw)


def bags(s):
    sack(s,-.203,-.104,.258,.745,BLACK,.5)
    sack(s,.241,-.158,.213,.491,BLUE,-1.092)
    sack(s,.023,.292,.217,.583,BLACK,1.229)


def barrow(s):
    wheel(s,.471,0,.215,.119)
    coachwork(s,'bin',[(.426,-.329,.219,.199),(.784,-.41,.577,.296)],GREEN,.092)
    coachwork(s,'rim',[(.767,-.424,.597,.309),(.814,-.425,.597,.309)],STEEL,.099)
    s.box('mulch',(.081,0,.808),(.826,.484,.038),OAK)
    for k in SIDES:
        s.beam('rail',(-.669,k*.265,.627),(.497,k*.102,.217),.059,STEEL)
        s.beam('grip',(-.68,k*.268,.626),(-.479,k*.243,.568),.076,BLACK)
        s.beam('leg',(-.239,k*.218,.037),(-.319,k*.199,.482),.054,STEEL)
        s.beam('brace',(-.223,k*.219,.032),(.107,k*.196,.409),.046,STEEL)
        s.box('foot',(-.257,k*.215,.027),(.116,.065,.054),BLACK)


def recliner(s):
    for k in SIDES:
        for j in SIDES:
            s.beam('tube',(j*.248,k*.291,.041),(-j*.226,k*.291,.604),.042,STEEL)
        s.tube('foot',(k*.249,0,.034),.034,.644,STEEL,(math.pi/2,0,0))
        s.box('arm',(0,k*.281,.619),(.511,.072,.054),WHITE)
        s.beam('back',(-.123,k*.271,.427),(-.301,k*.271,1.143),.044,STEEL)
    for i in range(-3,4):
        shade = WHITE if i%2 else GREEN
        s.box('seat',(.067,i*.074,.422),(.46,.072,.054),shade)
        s.beam('sling',(-.147,i*.074,.537),(-.297,i*.074,1.148),.073,shade)
    s.tube('headrest',(-.287,0,1.063),.067,.539,GREEN,(math.pi/2,0,0))


def recycling(s):
    for i,colour in enumerate((GREEN,BLUE)):
        y=(i-.5)*.899
        tub = coachwork(s,'bin',[(.12,-.296,.284,.322),(.998,-.334,.344,.409)],colour)
        tub.location.y=y
        s.box('rim',(0,y,1.029),(.719,.862,.081),BLACK)
        s.box('lid',(-.023,y,1.112),(.686,.836,.126),HONEY if i else GREEN)
        s.box('slot',(.062,y,1.174),(.141,.396,.061),BLACK)
        s.box('label',(.329,y,.707),(.044,.377,.28),WHITE)
        s.box('pull',(.324,y,1.075),(.098,.312,.062),STEEL)
        for j in SIDES:
            wheel(s,-.203,y+j*.299,.117,.086)
            s.box('foot',(.224,y+j*.269,.082),(.068,.091,.164),BLACK)
            s.box('rib',(.313,y+j*.301,.611),(.046,.052,.662),colour).rotation_euler.y=.067
