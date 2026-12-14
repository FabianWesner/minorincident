"""High street fittings. Metres, facing the pavement along Blender +X."""
import math
from . import sockets
from .abandoned import fruit, wheel, GREEN
from .motor_pool import coachwork, RED
from .street_furniture import BLACK, OAK, HONEY, WHITE, STEEL, turned
from .street_frontages import lettering
from .evacuation import SIDES


def rack(s):
    """Three rolled hoops on common runners. A locked front wheel remains."""
    for k in SIDES:
        s.box('rail',(k*.499,0,.043),(.19,2.4,.086),STEEL)
    for y in (-.939,0,.939):
        for k in SIDES:
            x=k*.499
            s.tube('mount',(x,y,.11),.127,.084,BLACK)
            s.tube('hoop',(x,y,.424),.044,.654,GREEN)
            s.tube('tape',(x,y,.639),.048,.108,HONEY)
            steps=(6,4,3)[s.lod]
            def bend(i):
                t=math.pi*i/(2*steps)
                return (k*(.254+.245*math.cos(t)),y,.749+.245*math.sin(t))
            for i in range(steps):
                s.beam('bend',bend(i),bend(i+1),.077,GREEN)
        s.tube('top',(0,y,.994),.044,.537,GREEN,(0,math.pi/2,0))
    n=(24,16,12)[s.lod]
    def pt(i):
        a=math.tau*i/n
        return (.126+.368*math.cos(a),.106,.421+.368*math.sin(a))
    for j in range(n):
        s.beam('rim',pt(j),pt(j+1),.052,BLACK)
        if not j%2:
            s.beam('spoke',pt(j),(.126,.106,.421),.013,STEEL)
    s.tube('hub',(.126,.106,.421),.059,.234,STEEL,(math.pi/2,0,0))
    s.box('lock',(.466,.078,.558),(.169,.281,.07),HONEY)


def returns(s):
    """Small wheelie bin with moulded ribs and a bottle flap."""
    coachwork(s,'tub',[(.106,-.231,.214,.267),(.247,-.276,.264,.307),
                      (.944,-.302,.302,.348),(.994,-.312,.308,.36)],GREEN,.077)
    for k in SIDES:
        wheel(s,-.174,k*.311,.113,.104)
        s.box('stand',(.157,k*.201,.083),(.079,.067,.166),BLACK)
        s.box('rib',(.276,k*.238,.537),(.038,.041,.777),GREEN).rotation_euler.y=.091
        s.box('hinge',(-.284,k*.263,1.047),(.076,.097,.128),STEEL)
    s.box('lip',(0,0,.971),(.644,.75,.054),BLACK)
    coachwork(s,'lid',[(.992,-.322,.32,.37),(1.044,-.311,.312,.369),
                       (1.116,-.223,.208,.269)],HONEY,.066)
    s.box('flap',(.014,0,1.114),(.141,.359,.027),BLACK)
    s.box('label',(.301,0,.696),(.045,.382,.282),WHITE)
    for k in SIDES:
        s.box('bottle',(.329,k*.071,.676),(.011,.082,.141),GREEN)
        s.box('neck',(.329,k*.071,.77),(.011,.037,.052),GREEN)


def soda(s):
    """Enamel soda cooler with raised header and recessed dispenser."""
    for k in SIDES:
        s.box('runner',(0,k*.376,.061),(.616,.166,.122),BLACK)
    coachwork(s,'case',[(.101,-.392,.334,.495),(.188,-.392,.339,.513),
                         (2.052,-.392,.339,.513),(2.17,-.321,.28,.447)],RED,.123)
    s.box('trim',(.327,0,1.343),(.044,.873,1.466),WHITE)
    s.box('window',(.352,-.071,1.178),(.037,.651,.972),BLACK)
    s.box('slot',(.339,0,.382),(.037,.742,.263),BLACK)
    s.box('tray',(.369,0,.242),(.06,.738,.048),STEEL)
    s.box('coin',(.35,.338,1.293),(.061,.144,.423),BLACK)
    s.box('lever',(.381,.338,1.262),(.034,.091,.115),HONEY)
    if s.lod<2:
        lettering(s,'SODA',(.361,0,1.856),.248,RED)
        for i in range(4):
            s.box('button',(.359,.337,.759+i*.079),(.041,.107,.041),GREEN)
    for row in range(4):
        z=.836+row*.226
        for i in range(4):
            y=(i-2)*.145
            s.tube('can',(.341,y,z),.054,.151,(GREEN,RED,HONEY)[(row+i//3)%3])
            if not s.lod:
                s.tube('seal',(.341,y,z+.03),.055,.019,WHITE)
        s.box('bar',(.346,-.071,z-.093),(.042,.624,.032),STEEL)


def orchard(s):
    """Gable stand with canvas gores and stacked, individually turned apples."""
    for k in SIDES:
        for j in SIDES:
            s.box('post',(j*.47,k*1.471,1.073),(.103,.111,2.146),OAK)
            s.beam('roofStay',(0,k*1.466,2.493),(j*.792,k*1.466,2.037),.07,OAK)
            s.beam('brace',(j*.47,k*1.46,1.691),(j*.47,k*1.079,2.076),.063,OAK)
        s.box('rail',(k*.474,0,2.109),(.071,3.126,.076),OAK)
    for i in range(10):
        vs,fs=[],[]
        steps=(6,4,3)[s.lod]
        for j in range(steps+1):
            t=j/steps
            y=(i+t-5)*.324
            dip=.113*math.sin(math.pi*t)
            for x,z in [(-.832,1.901-dip),(-.841,2.053),(-.52,2.177),
                        (0,2.556),(.52,2.177),(.841,2.053),(.832,1.901-dip)]:
                vs.append((x,y,z))
            if j:
                for u in range(6):
                    a=(j-1)*7+u
                    f=(a,a+1,a+8,a+7)
                    fs.extend([f,f[::-1]])
        s.mesh('linen',vs,fs,WHITE if i%2 else RED)
    s.box('counter',(0,0,.417),(1.037,2.931,.72),BLACK)
    for n in range(5):
        s.box('board',(.527,0,.143+n*.14),(.049,2.92,.133),OAK)
    s.box('cap',(0,0,.793),(1.17,3.09,.088),OAK)
    for k,paint in enumerate((HONEY,RED,'foliage')):
        y=.943*(k-1)
        s.box('flat',(.12,y,.93),(.782,.913,.211),OAK)
        s.box('label',(.521,y,.941),(.051,.349,.177),GREEN)
        if not s.lod: lettering(s,str(k+2),(.552,y,.941),.156,WHITE)
        for i in range(4):
            for j in range(3 if s.lod==2 else 4):
                fruit(s,.392-j*.179,y+(i-1.5)*.198,1.079+j*.042,paint)
        if s.lod<2:
            for i in range(3):
                fruit(s,.168,y+(i-1)*.201,1.278,paint)


def rubble(s):
    """Ragged slab edges, vent sections, brick courses and protruding rebar."""
    sockets.empty('debrisCenterSocket',(0,0,.45),s.root)
    for j in range(3):
        size=1-.29*j
        for k in range(7):
            t=k*math.tau/7+j*1.71
            x,y=.909*size*math.cos(t),.738*size*math.sin(t)
            paint=('sidewalk','brick','khakiLight','asphalt')[k%4]
            block=coachwork(s,'shale',[(0,-.331,.261,.254),(.16,-.358,.289,.294),
                           (.33,-.184,.239,.242),(.388,-.16,.183,.193)],paint,.069)
            block.location=(x,y,.028+j*.285)
            block.rotation_euler=(.082*math.sin(t),.117*math.cos(t),t)
    s.beam('lintel',(-.981,.29,.321),(.534,-.389,1.173),.223,'asphalt')
    for k in SIDES:
        s.beam('rod',(-.263,k*.105,.643),(.693,k*.103,1.272),.053,BLACK)
        s.beam('hook',(.693,k*.103,1.272),(.893,k*.114,1.13),.053,BLACK)
