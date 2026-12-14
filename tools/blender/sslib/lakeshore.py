"""Lakeshore at eye height. The ticket hall opens into a cross vault above
the platform. All spans hang from the crown, clear of the playable floor."""
import json
import math
from . import colliders
from .l6_metro import anchor, fixture, port, structure, finish_exit

INK, JADE, IVORY, GOLD = 'uiDark', 'backpackTeal', 'khakiLight', 'schoolBusYellow'
COLUMNS = (-24, -12, 0, 12, 24)
SERVICE = ((-10, 'maintenanceDoorA'), (10, 'maintenanceDoorB'))
NWALL = ((-15, -11.2), (-8.8, 8.8), (11.2, 15))
SIDES = (-1, 1)


def survey(s):
    """Retain the original shell's exported volumes and connection points."""
    anchor(s, 'interior', (0, 0, .6), cutaway=True)
    for name, pos, size in [
        ('concourseFloor', (0, 0, .3), (30, 20, .6)),
        ('platformFloor', (0, -15, .3), (60, 10, .6)),
        ('trackBed', (0, -23, .09), (60, 6, .18)),
        ('kioskBase', (-11, 3, 1.35), (4, 3, 1.5)),
    ]:
        colliders.cuboid(name, size, pos, s.root)
    for i, (left, right) in enumerate(NWALL):
        colliders.cuboid('wallPier9.85'+str(i), (right-left, .3, 4.6), ((right+left)/2, 9.85, 2.5), s.root)
    for x, name in SERVICE:
        colliders.cuboid('portalLintel9.85'+str(int(x>0)), (2.4,.3,1.8), (x,9.85,3.9), s.root)
        port(s, name+'Socket', (x, 10, .6), 2.2, asset='prop.service-gate', route='maintenance')
        anchor(s, name+'BraceSocket', (x, 9.2, 1.4))
        anchor(s, 'emergencyLamp'+str(x)+'Socket', (x,9.4,3.2), asset='prop.emergency-light', powerGroup='metro-emergency')
    for k in SIDES:
        colliders.cuboid('hallReturn', (.4,8.6,3.8), (14.8*k,5.5,2.5), s.root)
    for x in COLUMNS:
        for y in (-17, -11):
            colliders.cuboid('platformColumn', (.7,.7,4.4), (x,y,2.8), s.root)
    port(s,'sealedStreetStairSocket',(6,8.5,4.4),3.4,sealed=True)
    port(s,'stairsArrivalSocket',(6,2,.6),3.4,route='L5-arrival')
    port(s,'concoursePlatformSocket',(0,-10,.6),12)
    port(s,'tunnelStartSocket',(-30,-23,.6),8,route='north-tunnel')
    port(s,'tunnelEndSocket',(30,-23,.6),8)
    anchor(s,'shelterCampSocket',(0,1,.6),asset='kit.shelter-camp',reservedArea=[9,7])
    s.physics()


def walls(s):
    s.box('hall', (0, 0, .3), (30, 20, .6), JADE, bevel=0)
    s.box('platform', (0, -15, .3), (60, 9.994, .6), INK, bevel=0)
    s.box('bed', (0, -23, .09), (60, 6, .18), INK, bevel=0)
    for a,b in NWALL:
        x = (a+b)/2
        s.box('glaze',(x,9.85,2.79),(b-a,.3,4.39),IVORY)
        for z,h,m in ((.805,.398,INK),(1.37,.732,JADE),(1.79,.084,GOLD),(3.83,.354,JADE)):
            s.box('course',(x,9.66,z),(b-a-.007,.124,h),m)
    for side in SIDES:
        # The east portal carries on into the first 12 m tunnel bay.
        end = -19.2 if side == 1 else -26
        for ay,by,x in ((-10,9.95,14.85),(end,-10,29.845)):
            mid = (ay+by)/2
            s.box('cream',(x*side,mid,2.787),(.3,by-ay,4.403),IVORY)
            for z,h,m in ((1.046,.874,JADE),(1.572,.143,GOLD),(3.669,.621,JADE)):
                s.box('frieze',((x-.187)*side,mid,z),(.177,by-ay-.01,h),m)
        s.box('return',(22.5*side,-9.855,2.783),(14.99,.29,4.386),IVORY)
        s.box('returnBase',(22.5*side,-10.07,1.101),(14.974,.15,1.001),JADE)
        s.box('returnFillet',(22.5*side,-10.062,1.679),(14.91,.121,.137),GOLD,d=1)
    for i in range(-5,5):
        x=i*6+3
        s.box('warning',(x,-19.533,.628),(5.986,.748,.064),GOLD)
        if s.lod<2:
            for j in range(10):
                for v in (-.14,.14):
                    s.box('tactile',(x+j*.6-2.7,-19.535+v,.668),(.196,.119,.021),INK,d=int(v<0))


def steel(s):
    roof = s.joint('roof')
    roof['cutaway'] = True
    s.box('crown',(0,-18,5.519),(60,16,.432),INK,roof,bevel=0)
    s.box('crown',(0,0,5.521),(30,19.998,.43),INK,roof,bevel=0)
    for y,width in ((-10.14,59.86),(-18.91,59.87),(-24.4,59.83),(1.35,29.94),(9.704,29.92)):
        s.box('girder',(0,y,4.987),(width,.491,.721),JADE)
        s.box('fillet',(0,y,4.62),(width-.016,.522,.117),IVORY,d=1)
    for x in range(-30,31,6):
        x=max(-29.741,min(29.741,x))
        span=34.55 if abs(x)<=12 else 15.72
        s.box('stringer',(x,span/2-25.93,5.159),(.34,span,.32),IVORY)
        for side in SIDES:
            path=[(x,-14.5+side*y,z) for y,z in ((0,5.062),(2.394,4.873),(3.637,4.337),(4.442,3.597))]
            for a,b in zip(path,path[1:]):
                s.beam('bow',a,b,.277,JADE)
                if s.lod<2:
                    s.beam('brass',(a[0],a[1],a[2]-.145),(b[0],b[1],b[2]-.145),.052,GOLD)
            s.box('corbel',(x,-14.5+side*4.409,4.15),(.371,.329,1.262),JADE)
            s.box('key',(x,-14.5+side*4.409,3.608),(.415,.408,.171),IVORY,d=1)
    for y,label,row,h in ((6,'mainHall',(-12,0,12),4.4),(-14,'mainPlatform',COLUMNS,4.5)):
        for x in row:
            fixture(s,label+str(x),(x,y,h),strip=True)
            s.box('reflector',(x,y,h+.121),(2.237,.477,.134),IVORY)
            for k in SIDES:
                s.box('drop',(x+.817*k,y,(h+5.25)/2),(.052,.074,5.25-h),INK,d=1)
                s.box('end',(x+1.013*k,y,h),(.202,.37,.242),JADE,d=1)


def entry(s):
    for x,name in SERVICE:
        door=s.joint(name,(x-1.1,9.67,.6))
        door['ss_door']=json.dumps(dict(kind='swing',axis='Y',closedAngle=0,openAngle=100,initialState='closed',clearWidth=2.2))
        col=colliders.cuboid(name,(2.2,.14,2.6),(1.1,0,1.3),door)
        col['enabledWhen']='closed'
        s.box('enamel',(1.1,0,1.3),(2.2,.14,2.6),JADE,door)
        for k in SIDES:
            s.box('inset',(1.1+.746*k,-.078,1.3),(.113,.062,2.31),JADE,door,d=1)
            s.box('casing',(x+k*1.152,9.644,1.879),(.132,.292,2.642),INK)
        s.box('push',(1.1,-.101,1.263),(1.872,.152,.142),JADE,door)
        s.box('lintel',(x,9.817,4.06),(2.395,.321,1.725),IVORY)
        # The animated gate looks into a recessed, sealed passage behind it.
        s.box('depot',(x,9.902,1.802),(2.4,.109,2.6),INK)
        for z in (.777,1.145,1.513,1.881,2.249,2.617,2.985):
            s.box('fold',(x,9.802,z),(2.25,.069,.3),JADE,d=1)
        s.box('header',(x,9.583,3.662),(2.761,.24,.68),INK)
    for i in range(16):
        h=3.8*(i+1)/16
        pos,size=(6,2+i*.375,.6+h/2),(3.4,.375,h)
        colliders.cuboid('streetStep'+str(i),size,pos,s.root)
        s.box('riser',pos,(3.4,.374,h),JADE)
        s.box('noser',(6,pos[1]-.136,.606+h),(3.39,.12,.034),GOLD,d=1)
    for x in (4.219,7.781):
        s.beam('railing',(x,1.996,1.593),(x,8,5.387),.115,IVORY)
        for y in (2,5,8):
            s.box('post',(x,y,1.091+(y-2)*3.8/6),(.114,.129,1.007),JADE)
    s.box('seal',(6,8.311,4.95),(3.8,.188,1.599),INK)
    for j in range(6):
        s.box('rolled',(6,8.192,4.238+j*.272),(3.731,.101,.095),IVORY,d=1)


def booth(s):
    s.box('booth',(-11,3,1.328),(4,3,1.484),JADE)
    s.box('sheet',(-11,3,2.688),(3.847,2.74,1.262),INK)
    s.box('counter',(-11,1.34,2.051),(4.139,.671,.157),IVORY)
    s.box('upper',(-11,3,3.48),(4.225,3.29,.369),JADE)
    s.box('edge',(-11,3,3.711),(4.297,3.419,.11),GOLD)
    for k in (-1,0,1):
        s.box('mullion',(-11+1.863*k,1.517,2.686),(.128,.276,1.366),IVORY)
        if s.lod<2:
            for z in (2.221,3.146):
                s.box('rail',(-11+1.921*k,3,z),(.078,2.74,.083),GOLD)
    for x in (-5.8,-3.5):
        s.box('fares',(x,8.704,1.671),(1.428,1.087,2.138),GOLD)
        s.box('safe',(x,8.12,1.259),(1.197,.253,.509),JADE)
        s.box('slot',(x,7.981,1.336),(.721,.047,.145),INK)
        s.box('display',(x,8.112,2.074),(1.198,.161,.855),INK)
        for j in range(5):
            s.box('key',(x-.372+j*.191,7.981,1.618),(.136,.17,.086),IVORY,d=1)


def station(s):
    survey(s)
    walls(s)
    steel(s)
    entry(s)
    booth(s)

def stairs(s,centre,width,kind):
    moving=kind=='escalator'
    count=(24,20,16)[s.lod]
    run,rise=6,3.3
    for i in range(count):
        x=-2.6+(i+.5)*run/count
        h=rise*(i+1)/count
        size=(run/count,width,h)
        colliders.cuboid(kind+'Tread'+str(i),size,(x,centre,.2+h/2),s.root)
        s.box('step',(x,centre,.2+h/2),size,INK if moving else IVORY,bevel=.012)
        s.box('tread',(x-.5*run/count+.053,centre,.204+h),(.079,width-.018,.023),GOLD if moving else JADE)
        if moving and s.lod<2:
            for j in range(7):
                s.box('flute',(x+.036,centre+(j-3)*.163,.208+h),(run/count-.112,.036,.017),IVORY)
    for k in (-1,1):
        y=centre+(width*.5+.066)*k
        mat=INK if moving else GOLD
        a=(-2.712,y,1.103)
        b=(3.484,y,4.511)
        s.beam('handrail',a,b,.108,mat)
        if moving:
            s.extrude('belt',[(-2.797,.2),(-2.797,.997),(3.523,4.459),(3.523,.2)],'y',y-.076,y+.076,JADE)
            s.beam('strip',(-2.721,y,.755),(3.488,y,4.17),.047,GOLD,depth=.172)
            for x,_,z in (a,b):
                for r,t,d in ((.296,INK,.18),(.216,JADE,.213),(.085,GOLD,.247)):
                    s.tube('spool',(x,y,z-.256),r,d,t,rot=(math.pi/2,0,0))
        else:
            for x in (-2.655,-1.418,-.187,1.045,2.284,3.488):
                z=1.103+(x+2.712)*rise/run
                s.tube('upright',(x,y,z-.535),.046,1.082,JADE,sides=(10,8,6))
                s.tube('cuff',(x,y,z-.157),.07,.154,GOLD,d=1)
    if moving:
        anchor(s,'escalator',(0,centre,1.85),stationary=True,animation='none')


def turnstile(s):
    for k in SIDES:
        y=k*2.45
        colliders.cuboid('gatePillar',(.55,.55,2.1),(4.1,y,4.55),s.root)
        s.box('column',(4.1,y,4.522),(.551,.554,2.074),JADE)
        for z,w,h,t in [(3.671,.703,.316,INK),(3.879,.682,.098,GOLD),
                        (5.323,.641,.084,GOLD),(5.547,.755,.338,IVORY)]:
            s.box('base',(4.1,y,z),(w,w,h),t)
    s.box('bridge',(4.1,0,5.586),(.415,4.433,.403),INK)
    s.box('rainCap',(4.1,0,5.764),(.536,5.203,.091),GOLD)
    gate=s.joint('exitGate',(4.1,-2.15,3.5))
    gate['ss_door']=json.dumps(dict(kind='swing',axis='Y',closedAngle=0,openAngle=100,
                                    initialState='closed',clearWidth=4.3))
    colliders.cuboid('exitGate',(.18,4.3,2.0),(0,2.15,1.0),gate)
    for y in (.075,4.225):
        s.box('stile',(0,y,.947),(.151,.128,1.887),INK,gate)
    for z in (.108,.411,1.352,1.794):
        s.box('strap',(0,2.15,z),(.124,4.24,.088),INK,gate)
    for i in range(13):
        y=.322+i*.304
        s.box('baluster',(0,y,.947),(.063,.063,1.699),INK,gate)
        s.box('diamond',(0,y,1.571),(.069,.258,.258),INK,gate,rot=(math.pi/4,0,0),d=1)


def concourse(s):
    """Continue the tunnel soffit into a tiled stair well, open to the sky at the top."""
    anchor(s,'interior',(0,0,.2),cutaway=True)
    structure(s,'platform',(0,0,.1),(12,7.6,.2),JADE)
    structure(s,'streetLanding',(4.7,0,1.85),(2.6,5.6,3.3),IVORY)
    for k in SIDES:
        y=k*3.189
        s.box('rampWall',(0,y,1.859),(11.997,1.139,3.377),IVORY)
        for z,h,m in ((.678,.704,JADE),(1.091,.097,GOLD),(2.83,.493,JADE),(3.38,.21,INK)):
            s.box('course',(0,k*2.61,z),(11.992,.092,h),m)
        for i in range(8):
            x=i*1.472-5.337
            s.box('deck',(x,k*3.184,3.616),(1.453,1.153,.171),INK)
            s.box('railPost',(x,k*2.826,4.053),(.114,.129,.905),JADE)
        for z in (3.858,4.491):
            s.box('guard',(0,k*2.826,z),(11.993,.1,.131),JADE)
    s.box('canopy',(-4.419,0,4.97),(3.146,7.45,.321),INK)
    for x in (-5.77,-4.26,-3.024):
        s.box('rib',(x,0,4.769),(.256,7.4,.155),IVORY)
        for k in SIDES:
            s.beam('knee',(x,k*3.356,3.064),(x,k*2.164,4.721),.156,INK)
    stairs(s,-1.4,1.5,'stairs')
    stairs(s,.9,1.35,'escalator')
    turnstile(s)
    finish_exit(s)
