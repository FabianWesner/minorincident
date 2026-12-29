"""L6 local metro modules. Explicit solids at each tier; never decimation.

Uses the reviewed Fairhaven authoring/batching/AO/export conventions. Geometry
is Blender Z up, +X forward. Connection coordinates become glTF (x,z,-y).
"""
import json
import math
from mathutils import Matrix
from . import sockets, colliders, palette

STONE = 'khakiLight'
DARK = 'uiDark'
TEAL = 'backpackTeal'
METAL = 'sidewalk'
YELLOW = 'schoolBusYellow'


def anchor(s, name, pos, **metadata):
    obj = sockets.empty(name, pos, s.root)
    for key, value in metadata.items():
        obj[key] = json.dumps(value) if isinstance(value, (dict, list)) else value
    return obj


def fixture(s, name, pos, emergency=False, camp=False, strip=False):
    """Separate mounts/metadata; all lamps of a circuit share a stable batch."""
    token = 'windowGlow' if camp else 'sirenRed' if emergency else 'picketWhite'
    size = (1.7, .16, .08) if strip else (.16, .16, .28)
    s.box(name+'Housing', pos, tuple(v+.10 for v in size), DARK)
    if strip:
        for i in (-1,1):
            s.box('endCap',(pos[0]+i*.803,pos[1]-.056,pos[2]-.092),(.097,.205,.117),DARK,d=1)
            s.box('hanger',(pos[0]+i*.68,pos[1],pos[2]+.281),(.049,.109,.52),DARK,d=1)
    mesh = s.box(name+'Lens', (pos[0], pos[1]-.065, pos[2]-(.095 if strip else .025)), size, DARK, bevel=0)
    mesh.data = mesh.data.copy()
    mesh.data.materials.clear()
    mesh.data.materials.append(palette.mat(token, True))
    anchor(s, name+'Mount', pos, fixtureKind='camp' if camp else 'emergency' if emergency else 'strip')
    light = anchor(s, 'light:'+name, pos)
    light['ss_light'] = json.dumps(dict(type='point' if camp or emergency else 'spot',
        color='light_window_warm' if camp else 'light_siren_red' if emergency else 'light_fluorescent',
        intensity=2.8 if camp else 3.5, range=6 if camp else 10, angle=100, penumbra=.45,
        pool=True, beam='none' if camp or emergency else 'soft', flare=False, reflect=True,
        shadow='none', heroPriority=1, flicker='none' if camp or emergency else 'fluorescent',
        animation=None, powerGroup='shelter-camp' if camp else 'metro-emergency' if emergency else 'metro-main',
        breakable=True, emissiveNodes=['body_emi_'+token], tiers='all'))
    # Local -Z points down. No Blender lights exported.
    return light


def structure(s, name, pos, size, token=STONE, **kwargs):
    obj = s.box(name, pos, size, token, **kwargs)
    colliders.cuboid(name, size, pos, s.root)
    return obj


def port(s, name, pos, width=2.2, height=2.6, **kwargs):
    return anchor(s, name, pos, clearWidth=width, clearHeight=height, **kwargs)


def wall_with_openings(s, y, intervals, length, height, token=STONE):
    cursor = -length/2
    for n, (a, b) in enumerate(intervals):
        if a > cursor:
            structure(s, 'wallPier'+str(y)+str(n), ((cursor+a)/2,y,height/2+.2), (a-cursor,.3,height), token)
        structure(s, 'portalLintel'+str(y)+str(n), ((a+b)/2,y,(height+2.8)/2+.2), (b-a,.3,height-2.8), token)
        for x in (a-.075,b+.075):
            s.box('portalBorder',(x,y-.17,1.6),(.15,.12,2.8),DARK)
        s.box('portalHeader',((a+b)/2,y-.17,2.98),(b-a,.12,.16),DARK)
        cursor=b
    if cursor < length/2:
        structure(s, 'wallEnd'+str(y), ((cursor+length/2)/2,y,height/2+.2), (length/2-cursor,.3,height), token)


def sleepers(s):
    """Continuous steel channels on separate polished chairs. Both kits meet at the same bed height."""
    s.box('drain',(0,0,.233),(12,3.535,.066),DARK,bevel=0)
    for k in (-1,1):
        for z,w,h,token in ((.414,.223,.061,DARK),(.501,.081,.109,METAL),(.579,.142,.044,METAL)):
            s.box('flangedTrack',(0,k*.72,z),(12,w,h),token,bevel=.012)
        s.box('runoff',(0,k*1.548,.297),(11.98,.098,.089),METAL,bevel=0)
    # The rail count and tie spacing hold across the three distance tiers.
    for i in range(18):
        x=(i-8.5)*2/3
        s.box('tie',(x,0,.331),(.273,2.447,.134),TEAL,bevel=.012)
        for k in (-1,1):
            s.box('insulator',(x,k*.72,.408),(.302,.392,.055),DARK,d=1)
            s.box('catch',(x,k*.869,.448),(.162,.099,.063),YELLOW,d=0)
            s.box('grip',(x,k*1.647,.305),(.338,.174,.046),DARK,d=1)


def liner(s,roof):
    """Full elliptical brick bore with collar ribs. Keep the two service walks open."""
    n=(24,18,12)[s.lod]
    def arc(radius,height,i):
        t=i*math.pi/n
        return radius*math.cos(t),3.207+height*math.sin(t)
    for i in range(n):
        def span(r,h):
            return [arc(r,h,i),arc(r,h,i+1),arc(r+.165,h+.172,i+1),arc(r+.165,h+.172,i)]
        s.extrude('soffit',span(3.622,1.66),'x',-6,6,DARK,parent=roof)
        for x in (-4.976,-1.973,1.973,4.976):
            s.extrude('collar',span(3.461,1.49),'x',x-.116,x+.116,METAL,parent=roof)
    for k in (-1,1):
        for x in (-4.976,-1.973,1.973,4.976):
            s.box('seat',(x,k*3.49,3.23),(.383,.39,.272),METAL,roof)
            s.box('holdDown',(x,k*3.391,3.492),(.214,.517,.077),DARK,roof,d=1)
        s.box('rack',(0,k*2.206,4.191),(12,.532,.114),DARK,roof)
        for y in (1.951,2.396):
            s.tube('feed',(0,k*y,4.102),.077,12,METAL,rot=(0,math.pi/2,0),parent=roof,sides=(10,8,6),d=1)


def passages(s):
    wall_with_openings(s,3.65,[(-4.9,-2.7),(-1.1,1.1),(2.7,4.9)],12,3.15,METAL)
    for a,b in [(-6,-4.8),(-2.6,2.6),(4.8,6)]:
        structure(s,'cutawayCurb',((a+b)/2,-3.65,.48),(b-a,.3,.56),DARK)
    for k in (-1,1):
        s.box('cornice',(0,k*3.54,3.093),(12,.312,.382),TEAL)
        s.box('stripe',(0,k*3.36,3.057),(12,.075,.093),YELLOW)
        for x in (-1.9,1.9):
            s.box('pier',(x,k*3.564,1.781),(1.389,.349,2.564),TEAL)
            s.box('foot',(x,k*3.521,.745),(1.415,.354,.472),DARK)
            for h in (1.141,2.547):
                s.box('border',(x,k*3.364,h),(1.383,.084,.085),METAL,d=1)
            for side in (-1,1):
                s.box('post',(x+side*.65,k*3.351,1.938),(.093,.155,1.944),DARK,d=1)
        for j in range(10):
            x=(j-4.5)*1.2
            s.box('slab',(x,k*2.648,.522),(1.175,1.687,.036),METAL,bevel=0)
            s.box('stripe',(x,k*1.969,.55),(1.183,.154,.024),YELLOW,bevel=0)
            for dx in (-.36,0,.36):
                s.box('tread',(x+dx,k*1.962,.566),(.067,.141,.015),DARK,d=1)
        s.tube('duct',(0,k*3.216,3.469),.136,12,TEAL,rot=(0,math.pi/2,0))
        for x in (-4.976,-1.973,1.973,4.976):
            s.tube('band',(x,k*3.216,3.469),.174,.096,YELLOW,rot=(0,math.pi/2,0),d=1)


def tunnel(s):
    roof=s.joint('roof')
    roof['cutaway']=True
    anchor(s,'interior',(0,0,.2),cutaway=True)
    structure(s,'trackBed',(0,0,.1),(12,7.6,.2),DARK)
    for y in (-2.65,2.65):
        structure(s,'walkway'+str(y),(0,y,.36),(12,1.7,.32),DARK)
    sleepers(s)
    passages(s)
    liner(s,roof)
    for x in (-3.8,0,3.8):
        port(s,'sidePassage'+str(x)+'Socket',(x,3.8,.52),height=2.35,route='maintenance')
        port(s,'gate'+str(x)+'Socket',(x,3.8,.52),height=2.35,asset='prop.service-gate')
        anchor(s,'brace'+str(x)+'Socket',(x,3.8,.52),coverage=[2.2,2.35])
    for x in (-3.7,3.7):port(s,'crossPassage'+str(x)+'Socket',(x,-3.8,.52),route='cross-passage')
    for x in (-6,6):port(s,'tunnel'+('Start' if x<0 else 'End')+'Socket',(x,0,.25),6.9,moduleLength=12)
    for x in (-4,4):fixture(s,'main'+str(x),(x,2.65,3.0),strip=True)
    fixture(s,'emergency',(0,3.0,3.15),emergency=True)
    s.physics()


def track(s):
    structure(s,'trackBed',(0,0,-.075),(12,7.6,.55),TEAL)
    sleepers(s)
    for k in (-1,1):
        s.box('trim',(0,1.77*k,.212),(11.957,.113,.039),YELLOW)
        for i in range(12):
            x=i-5.5
            s.box('capping',(x,2.783*k,.21),(.973,1.855,.029),METAL)
            s.box('slot',(x,3.581*k,.232),(.579,.096,.014),DARK,d=1)
    for x in (-6, 6):
        port(s, 'track' + ('Start' if x < 0 else 'End') + 'Socket', (x, 0, .25), 6.9, moduleLength=12)
    s.physics()


def service(s):
    """Raised signal room with twin induction drums and an exposed water manifold."""
    s.box('vault',(0,0,3.814),(9.984,4.57,.14),DARK)
    s.box('tiles',(0,-2.16,2.184),(10,.272,3.043),TEAL)
    # A blind end opposite the tunnel junction. Both handed placements use +X.
    s.box('endWall',(4.937,0,1.951),(.107,4.355,3.62),TEAL)
    for h in (.641,2.882,3.149):
        s.box('sill',(4.853,0,h),(.147,4.136,.122),YELLOW)
    for i in range(-4,5):
        s.box('ribs',(4.846,i*.44,1.729),(.094,.153,1.817),METAL,d=1)
    for x in (0,3.3):
        # The shallow recess continues into a shutter rather than an opening to the outside.
        s.box('seal',(x,2.214,1.601),(2.227,.092,2.761),TEAL)
        for i in range(10):
            s.box('shutter',(x,2.151,.374+i*.262),(2.147,.123,.208),DARK if i==6 else METAL,d=1)
        s.box('crashBar',(x,2.029,1.317),(1.528,.121,.092),YELLOW)
    for x in (-4.84,4.84):
        s.box('rib',(x,-2,2.113),(.225,.278,3.255),STONE)
    for y in (-1.83,-1.2):
        s.tube('trunk',(0,y,3.313),.158,10,METAL,rot=(0,math.pi/2,0),sides=(16,12,8))
        for x in (-4.08,0,4.08):
            s.tube('clamp',(x,y,3.313),.201,.082,YELLOW,rot=(0,math.pi/2,0),d=1)
    for x in (-4,-2,0,2,4):
        s.box('cover',(x,0,.202),(1.971,3.976,.021),METAL)
        s.box('tramline',(x,-1.479,.223),(1.984,.117,.012),YELLOW)
        for i in range(7):
            s.box('grate',(x-.538+.18*i,-1.74,.224),(.103,.273,.018),DARK,d=1)
            s.box('flute',(x-.538+.18*i,-2.011,1.311),(.105,.077,1.018),METAL,d=1)
        s.box('rail',(x,-1.951,2.009),(1.973,.201,.116),YELLOW)
    for y in (-1.914,1.95):
        s.box('top',(0,y,3.496),(9.99,.18,.194),METAL)
    structure(s,'pumpPlinth',(-3.0,1.3,.32),(1.65,1.25,.24),DARK)
    for x in (-3.453,-2.651):
        for z,r,h,t in [(.523,.39,.158,METAL),(1.031,.368,.846,TEAL),(1.474,.39,.075,YELLOW),
                        (1.61,.305,.217,METAL),(2.191,.191,1.012,TEAL),(2.617,.237,.105,DARK)]:
            s.tube('booster',(x,1.285,z),r,h,t,sides=(20,12,8))
        s.tube('valveStem',(x,1.036,1.179),.108,.663,DARK,rot=(math.pi/2,0,0))
        wheel_ring(s,(x,.708,1.179),.275,YELLOW)
    s.tube('header',(-3.051,1.285,2.767),.212,1.31,TEAL,rot=(0,math.pi/2,0))
    for x,width in [(-1.7,.7),(1.75,.65)]:
        structure(s,'signalCabinet'+str(x),(x,1.68,1.22),(width,.66,2.0),TEAL)
        s.box('fascia',(x,1.325,1.218),(width-.09,.102,1.889),METAL)
        s.box('screen',(x,1.25,1.639),(.441,.088,.582),DARK)
        for k in (-1,1):
            s.tube('gauge',(x+k*.105,1.19,1.774),.083,.062,STONE,rot=(math.pi/2,0,0),d=1)
            s.box('needle',(x+k*.105,1.151,1.77),(.016,.022,.119),DARK,rot=(0,k*.73,0),d=0)
        s.box('pull',(x,1.171,1.486),(.333,.099,.062),YELLOW)
        for i in range(5):
            s.box('vanes',(x,1.241,.673+.073*i),(.322,.11,.033),DARK,d=1)


def corridor(s):
    """10 m service bay. A 2.2 m aisle links two actual room portals."""
    anchor(s,'interior',(0,0,.2),cutaway=True)
    structure(s,'floor',(0,0,.1),(10,4.6,.2))
    wall_with_openings(s,2.15,[(-1.1,1.1),(2.2,4.4)],10,3.7)
    structure(s,'nearCurb',(0,-2.15,.38),(10,.3,.36))
    for x in (-4.85,4.85):
        colliders.cuboid('endPier',(.3,.5,3.7),(x,1.9,2.05),s.root)
        s.box('endCap',(x,1.859,2.039),(.269,.464,3.684),DARK)
    service(s)
    for name,x in [('pumpRoom',0),('signalRoom',3.3)]:
        port(s,name+'Socket',(x,2.3,.2),room=name)
        port(s,name+'GateSocket',(x,2.3,.2),asset='prop.service-gate')
        anchor(s,name+'BraceSocket',(x,2.3,.2),coverage=[2.2,2.6])
    for x in (-5,5):port(s,('start' if x<0 else 'end')+'Socket',(x,-.65,.2),2.2,moduleLength=10)
    for x in (-3,3):fixture(s,'main'+str(x),(x,.9,3.25),strip=True)
    fixture(s,'emergency',(0,1.97,3.2),emergency=True)
    for x in (-3,3):anchor(s,'roomEquipment'+str(x)+'Socket',(x,1.1,.2))
    s.physics()


def wheel_ring(s, pos, radius, token):
    n=(16,12,8)[s.lod]; verts=[]
    for y in (-.035,.035):
        for r in (radius,radius-.07):
            verts.extend((pos[0]+r*math.cos(i*math.tau/n),pos[1]+y,pos[2]+r*math.sin(i*math.tau/n)) for i in range(n))
    faces=[]
    for i in range(n):
        j=(i+1)%n
        faces.extend([(i,j,n+j,n+i),(2*n+i,3*n+i,3*n+j,2*n+j),(i,2*n+i,2*n+j,j),(n+i,n+j,3*n+j,3*n+i)])
    s.solid('valveWheel',verts,faces,token)
    s.beam('valveSpoke',(pos[0]-radius,pos[1],pos[2]),(pos[0]+radius,pos[1],pos[2]),.05,token)
    s.beam('valveSpoke',(pos[0],pos[1],pos[2]-radius),(pos[0],pos[1],pos[2]+radius),.05,token)


def exit_station(s):
    anchor(s,'interior',(0,0,.2),cutaway=True)
    structure(s,'platform',(0,0,.1),(12,7.6,.2))
    # Platform edge is obvious independently of the rising routes.
    s.box('tactilePlatformEdge',(-4.4,-3.4,.24),(3.2,.45,.08),YELLOW)
    for x in (-5.6,-5.2,-4.8,-4.4,-4,-3.6,-3.2):
        s.box('tactileRidge',(x,-3.4,.289),(.07,.40,.016),DARK,d=0)
    # Raised street landing and stone cheek walls around two climbable routes.
    structure(s,'streetLanding',(4.7,0,1.85),(2.6,5.6,3.3))
    profile=[(-2.6,.2),(3.4,.2),(3.4,4.0),(-2.6,1.0)]
    for y in (-2.7,2.7):
        s.extrude('stairCheek',profile,'y',y-.17,y+.17,STONE)
        s.extrude('tileBand',[(-2.6,.55),(3.4,.55),(3.4,3.5),(-2.6,.55+.42)],'y',y-.18,y+.18,TEAL)
        s.beam('cheekCoping',(-2.6,y,1.02),(3.4,y,4.02),.22,STONE)
    # Two different stairs: broad stone flight and dead escalator with skirt,
    # dark continuous handrails, bulky newel ends, comb plates and ribbed treads.
    run=6; rise=3.3
    n=(24,20,16)[s.lod]
    for y,width,kind in [(-1.4,1.5,'stairs'),(.9,1.35,'escalator')]:
        for i in range(n):
            top=.2+rise*(i+1)/n; x=-2.6+run*(i+.5)/n
            s.box(kind+'Tread',(x,y,(top+.2)/2),(run/n,width,top-.2),METAL,bevel=0)
            colliders.cuboid(kind+'Tread'+str(i),(run/n,width,top-.2),(x,y,(top+.2)/2),s.root)
            if s.lod<2:s.box(kind+'Nose',(x-run/n/2+.035,y,top+.007),(.07,width,.014),DARK,bevel=0)
            if kind=='escalator' and s.lod==0:
                for dy in (-.45,-.25,0,.25,.45):s.box('treadGroove',(x,y+dy,top+.009),(run/n-.025,.022,.018),DARK,bevel=0)
        if kind=='escalator':
            for dy in (-.79,.79):
                s.extrude('escalatorSkirt',[(-2.85,.2),(-2.85,.76),(3.65,4.03),(3.65,.2)],'y',y+dy-.11,y+dy+.11,TEAL)
                s.beam('deadHandrail',(-2.65,y+dy,1.05),(3.6,y+dy,4.28),.13,DARK)
                for x,z in [(-2.65,.67),(3.6,3.90)]:
                    s.tube('newelReturn',(x,y+dy,z),.37,.24,DARK,rot=(math.pi/2,0,0),sides=(20,12,8))
            for x,z in [(-2.85,.23),(3.65,3.53)]:s.box('combPlate',(x,y,z),(.5,1.45,.06),YELLOW)
            anchor(s,'escalator',(0,y,1.85),stationary=True,animation='none')
        else:
            for dy in (-.81,.81):
                s.beam('stairHandrail',(-2.65,y+dy,1.05),(3.45,y+dy,4.1),.08,DARK)
                for x in (-2.3,.3,3.1):
                    z=.2+(x+2.6)*rise/run
                    s.box('railPost',(x,y+dy,z+.45),(.07,.07,.9),DARK)
    # Gate pivot is one material / one draw, separate from the static batch.
    for y in (-2.45,2.45):
        structure(s,'gatePillar',(4.1,y,4.55),(.55,.55,2.1))
        s.box('pillarCap',(4.1,y,5.66),(.67,.67,.12),STONE)
    s.box('exitSignHeader',(4.1,0,5.64),(.26,4.4,.34),STONE)
    gate=s.joint('exitGate',(4.1,-2.15,3.5))
    gate['ss_door']=json.dumps(dict(kind='swing',axis='Y',closedAngle=0,openAngle=100,initialState='closed',clearWidth=4.3))
    for y in (0,4.3):s.box('gateStile',(0,y,1.0),(.14,.14,2.0),DARK,parent=gate)
    for z in (.12,1.95):s.box('gateCrossbar',(0,2.15,z),(.14,4.3,.14),DARK,parent=gate)
    for i in range((22,18,12)[s.lod]):
        y=.18+i*3.94/((22,18,12)[s.lod]-1)
        s.box('gateBar',(0,y,1.03),(.07,.07,1.78),DARK,parent=gate,bevel=0)
    s.box('gatePlaque',(.10,2.15,1.60),(.12,2.1,.38),DARK,parent=gate)
    s.text('NORTHGATE',(4.238,0,5.64),.22,DARK,d=1,extrude=.003)
    s.text('NORTHGATE',(3.962,0,5.64),.22,DARK,side=-1,d=1,extrude=.003)
    # Closed collider is child of the hinge, so transforms follow gate state.
    colliders.cuboid('exitGate',(.18,4.3,2.0),(0,2.15,1.0),gate)
    finish_exit(s)


def finish_exit(s):
    for y in (-2.4,2.4):fixture(s,'exitLamp'+str(y),(1.3,y,2.45))
    structure(s,'emergencyPost',(-3.4,2.6,1.05),(.24,.24,1.7),DARK)
    fixture(s,'emergency',(-3.4,2.47,1.85),emergency=True)
    for name,pos,width in [('platformSocket',(-6,0,.2),5.2),('stairsBottomSocket',(-2.9,-1.4,.2),1.5),('stairsTopSocket',(3.5,-1.4,3.5),1.5),('escalatorBottomSocket',(-3.1,.9,.2),1.35),('escalatorTopSocket',(3.8,.9,3.5),1.35),('nightStreetSocket',(6,0,3.5),4.3),('gateSocket',(4.1,0,3.5),4.3)]:port(s,name,pos,width)
    anchor(s,'braceSocket',(4.1,0,3.5),coverage=[4.3,2.0])
    s.physics()
    # The placed shell is turned by pi. Rotate hinge and collider parents with it.
    rotation=Matrix.Rotation(math.pi,4,'Z')
    for child in s.root.children:
        child.matrix_basis=rotation @ child.matrix_basis


def bedding(s,x,y,tone):
    # The low folding beds leave the shared aisle and both endpoints free.
    for k in (-1,1):
        s.box('canvasTape',(x+k*.494,y,.269),(.064,2.139,.094),DARK)
        for end in (-1,1):
            s.beam('leg',(x+k*.49,y+end*.738,.146),(x+k*.49,y+end*.946,.271),.052,DARK,d=1)
    s.box('tick',(x,y,.298),(1.00,2.088,.169),STONE,bevel=.049)
    s.box('duvet',(x,y-.269,.399),(.976,1.56,.156),tone,bevel=.046)
    for i in range(5):
        u=y-.878+.293*i
        s.box('baffle',(x,u,.46),(.958,.288,.128),tone,bevel=.038,d=1)
        if i in (0,1,4):
            s.box('braid',(x,u,.527),(.906,.056,.017),YELLOW,d=1)
    s.box('cuff',(x,y+.433,.526),(.99,.181,.092),STONE)
    s.box('pillow',(x,y+.78,.472),(.782,.452,.249),STONE,bevel=.074,rot=(-.127,0,.068))
    for k in (-1,1):
        s.box('piping',(x+k*.349,y+.773,.595),(.033,.377,.018),tone,rot=(-.127,0,.068),d=0)
    anchor(s,'rest'+str(x)+str(y)+'Socket',(x,y,.35),adult=True,routine='rest')


def supplies(s):
    # Stamped steel thermoses in an open carrier. Relief on the labels faces the player.
    s.box('tray',(0,2.208,.171),(1.321,.899,.1),DARK)
    for i in range(4):
        s.box('rail',((i-1.5)*.406,2.216,.359),(.044,.841,.298),STONE)
    for y in (1.818,2.616):
        s.box('handle',(0,y,.392),(1.311,.062,.141),YELLOW)
    for x in (-.406,0,.406):
        for y in (2.008,2.405):
            for h,r,length,mat,tier in [
                (.504,.148,.561,TEAL,2),(.611,.154,.181,STONE,2),(.792,.126,.069,TEAL,1),
                (.846,.087,.07,DARK,2),(.901,.093,.069,YELLOW,2),(.268,.153,.042,DARK,1)
            ]:
                s.tube('flask',(x,y,h),r,length,mat,sides=(16,10,8),d=tier)
            s.box('drop',(x,y-.155,.611),(.061,.019,.066),TEAL,rot=(0,.7854,0),d=0)
    for i in range(3):
        s.box('towels',(-2.154,1.994,.23+.181*i),(.866,.717,.18),TEAL if i==1 else STONE,bevel=.053)
    for x in (-2.332,-1.972):
        s.box('band',(x,1.992,.414),(.063,.749,.578),YELLOW,d=1)


def shelter(s):
    structure(s,'campBase',(0,0,.06),(5.6,5.6,.12),DARK)
    for x in (-1.25,1.25):
        for y in (-1.35,1.10):
            bedding(s,x,y,TEAL if x<0 else 'corgiOrange')
    supplies(s)
    for n,(x,y) in enumerate([(2.15,2.1),(-2.15,-2.1)]):
        for z,r,h,m in ((.196,.235,.149,DARK),(.288,.201,.039,YELLOW),(.674,.23,.098,DARK),(.768,.128,.097,YELLOW)):
            s.tube('stormLamp',(x,y,z),r,h,m)
        fixture(s,'campLamp'+str(n),(x,y,.48),camp=True)
        for k in (-1,1):
            s.box('stay',(x+.164*k,y,.476),(.029,.052,.372),DARK)
            s.beam('bail',(x+.204*k,y,.665),(x+.124*k,y,1.018),.035,DARK)
        s.box('grip',(x,y,1.017),(.265,.066,.059),DARK)
    anchor(s,'waterShareSocket',(0,1.55,.13),routine='share')
    anchor(s,'aisleStartSocket',(0,-2.8,.12),clearWidth=1.4)
    anchor(s,'aisleEndSocket',(0,1.6,.12),clearWidth=1.4)
    s.physics()
