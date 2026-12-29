"""Parked street fleet and impact variants. Sections run +X out the nose.
Static placement models keep the layout extents, axles and seat markers.
Drivable shells (DRIVABLE) carry one pivot per wheel (wheelFL ...) that the vehicle view spins and steers;
parked placements keep merged wheels. tests/shared/render/vehicle-wheel-contract.test.ts checks every drivable asset."""
from dataclasses import dataclass, replace
import math
import bpy
from . import sockets
from .street_furniture import turned, BLACK, STEEL, WHITE, SLATE
from .street_frontages import lettering

RED = 'survivorRed'
LAMP = 'windowGlow'
GLASS = 'backpackTeal'


@dataclass(frozen=True)
class Car:
    length: float
    breadth: float
    rear: float
    front: float
    axle: float
    sill: float
    eave: float
    paint: str
    style: str = 'saloon'


# Axle centres and glazing are shared with the renderer profile (metres).
CARS = {
    'veh.touring': Car(4.54,2.16,-1.36,1.34,.415,1.13,1.58,'policeBlue'),
    'veh.saloon': Car(4.4,1.8,-1.3,1.3,.42,1.24,1.775,'foliageDark'),
    'veh.coupe': Car(4.63,2.29,-1.32,1.34,.37,1.1,1.53,RED,'coupe'),
    'veh.taxi': Car(4.8,2.39,-1.413,1.386,.392,1.2,1.76,WHITE),
    'veh.expedition': Car(5.14,2.74,-1.441,1.379,.53,1.46,1.963,'denim','roofRack'),
    'veh.cross-country': Car(4.42,1.9,-1.28,1.28,.44,1.08,1.569,'tealDark','wagon'),
    'veh.ranch': Car(5.12,2.55,-1.465,1.384,.474,1.33,2.053,RED,'pickup'),
    'veh.stepside': Car(4.4,1.8,-1.334,1.305,.505,1.303,1.737,WHITE,'pickup'),
    'veh.patrol': Car(5.44,2.32,-1.59,1.32,.40,1.101,1.607,SLATE,'patrol'),
    'veh.interceptor': Car(5.29,2.5,-1.66,1.31,.46,1.32,2.045,SLATE,'patrolWagon'),
}


def coachwork(s,name,rings,colour,curve=.157):
    """Loft rolled fenders, glazing and stretched roof panels. The ring
    lengths vary at each height, so the end windows slope with the pillars."""
    steps = (5,3,1)[s.lod]
    vs,fs = [],[]
    for z,back,front,w in rings:
        r = min(curve,(front-back)*.237,w*.482)
        for corner in range(4):
            px = front-r if corner in (0,3) else back+r
            py = (w-r)*(1 if corner < 2 else -1)
            for i in range(steps+1):
                a = (corner+i/steps)*math.pi/2
                vs.append((px+r*math.cos(a),py+r*math.sin(a),z))
    n = 4*(steps+1)
    fs.extend([tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))])
    for j in range(len(rings)-1):
        for i in range(n):
            a,b = j*n+i,j*n+(i+1)%n
            fs.append((a,b,b+n,a+n))
    return s.mesh(name,vs,fs,colour)


def tyre(s,x,y,r,width,side,flat=False,name=None):
    """Crowned tread and a dished hub. Y is the centre of the contact patch.
    A `name` (wheelFL ...) puts the parts under their own pivot on the axle so the view can spin and steer it."""
    rings = [(-.5,.839),(-.39,.971),(-.267,1),(.267,1),(.424,.962),(.5,.85),(.53,.67)]
    if s.lod: rings=[rings[i] for i in ([0,2,3,5,6] if s.lod==1 else [0,2,5])]
    rubber = turned(s,(0,0,0),[(a*width,b*r) for a,b in rings],BLACK,(28,16,10))
    rubber.rotation_euler.x = -side*math.pi/2
    rubber.location = (x,y,r)
    if flat:
        for v in rubber.data.vertices:
            v.co.y = -side*max(-side*v.co.y*.863,-r*.781)
        rubber.location.z = r*.783
    z = rubber.location.z
    offset = width*(.55 if s.lod!=2 else .511)
    parts = [rubber, s.tube('alloy',(x,y+offset*side,z),r*.615,.038,STEEL,(math.pi/2,0,0))]
    if s.lod<2:
        parts.append(s.tube('hub',(x,y+(offset+.031)*side,z),r*.224,.079,BLACK,(math.pi/2,0,0)))
    if not s.lod:
        for i in range(6):
            a = math.tau*i/6
            angle = (math.pi/2,0,0)
            parts.append(s.tube('stud',(x+r*.145*math.cos(a),y+(offset+.072)*side,z+r*.145*math.sin(a)),.021,.031,STEEL,angle))
    if name and spins(s) and not flat:
        # Dark spokes on the bright alloy: a turned tyre alone looks the same at every angle, so the roll would not read.
        face = y+(offset+.03)*side
        for i in range(3 if s.lod==2 else 5):
            a = math.tau*i/(3 if s.lod==2 else 5)
            spoke = s.box('spoke',(x+r*.34*math.cos(a),face,z+r*.34*math.sin(a)),(r*.46,.03,r*.11),BLACK)
            spoke.rotation_euler.y = -a
            parts.append(spoke)
        spin_pivot(s,name,(x,y,z),parts)


# The intact shells of src/data/vehicles.ts (player-drivable cars and the APC); decay shells never roll.
DRIVABLE = {'veh.rescue-unit','veh.convoy-carrier','veh.ranch','veh.patrol','veh.school-coach','veh.coupe','veh.expedition'}


def spins(s):
    return s.asset in DRIVABLE and not s.decay


def wheel_name(front,side):
    """Contract name of a spinning wheel: F/R (outer axles), F2/M (inner axles of an eight-wheeler); L is -Y."""
    return 'wheel'+front+('L' if side<0 else 'R')


def spin_pivot(s,name,centre,parts):
    """Re-parent finished parts under a protected pivot on the axle, keeping their world placement."""
    pivot = s.joint(name,centre)
    bpy.context.view_layer.update()
    for part in parts:
        if part is None: continue
        world = part.matrix_world.copy()
        part.parent = pivot
        part.matrix_world = world


def chassis(s,c,half,track):
    # The underside is a primary surface in a rollover.
    bottom = c.axle*.72
    s.box('floorpan',(0,0,bottom+.077),(c.length-.752,track*1.479,.174),BLACK)
    for axle in (c.front,c.rear):
        s.tube('axle',(axle,0,c.axle),.108,track*2,BLACK,(math.pi/2,0,0))
        for k in (-1,1):
            tyre(s,axle,k*track,c.axle,c.axle*.674,k,bool(s.decay and k<0 and axle>0),
                 wheel_name('F' if axle==c.front else 'R',k))
        s.box('crossmember',(axle,0,bottom),(.293,track*1.664,.153),STEEL)
    if s.lod==2: return
    for k in (-1,1):
        s.box('rail',(0,k*track*.54,bottom),(.776*c.length,.123,.16),STEEL)
        for j in range(6):
            x = (j-2.5)*.341
            s.box('floorRib',(x,k*.315,bottom-.013),(.082,.454,.067),BLACK)
    s.tube('pipe',(-.361,.215,bottom-.091),.058,c.length*.702,STEEL,(0,math.pi/2,0))
    s.box('heatShield',(-.772,.206,bottom-.1),(.577,.311,.183),STEEL)
    s.box('sump',(.86,-.091,bottom-.076),(.623,.534,.211),BLACK)
    s.tube('tip',(-half+.316,.212,bottom-.074),.083,.622,BLACK,(0,math.pi/2,0))


def body(s,c,x,w):
    high = c.sill
    damage = .122 if s.decay else 0
    skin = coachwork(s,'shoulder',[
        (c.axle*.926,-x+.288,x-.317,w-.116),
        (c.axle*1.201,-x+.129,x-.157,w-.029),
        (high*.778,-x+.103,x-.112,w),
        (high*.915,-x+.111,x-.129-damage,w-.016),
        (high,-x+.226,x-.235-damage,w-.107)],c.paint,.216)
    if s.decay:
        for v in skin.data.vertices:
            if v.co.x < x-.612: continue
            crush = max(0, .45-v.co.y/w)
            v.co.x -= .333*crush
            v.co.z -= .127*crush
            v.co.y += .093*crush
    for sign in (-1,1):
        s.box('rocker',(0,w*sign,c.axle*1.15),((c.front-c.rear)-2.07*c.axle,.063,.102),BLACK)
        if s.lod<2:
            s.box('moulding',(0,(w+.002)*sign,high*.796),(c.length-.746,.033,.044),STEEL)
            for axle in (c.rear,c.front):
                steps = (13,7)[s.lod]
                def lip(t):
                    a = t*math.pi/steps
                    return (axle+.99*c.axle*math.cos(a),sign*w,c.axle*(1+1.052*math.sin(a)))
                for i in range(steps):
                    s.beam('flaredArch',lip(i),lip(i+1),.061,BLACK)
    for sign in (-1,1):
        at = sign*(x-.107)
        z = c.axle*1.431
        s.box('bumper',(at,0,z),(.214,1.744*w,.175),STEEL)
        s.box('rubber',(at+sign*.044,0,z-.068),(.135,1.799*w,.09),BLACK)
        s.box('plate',(at+sign*.111,0,z),(.047,.422,.142),LAMP if sign<0 else WHITE)
        for k in (-1,1):
            dist = w*.671
            lens = RED if sign<0 else LAMP
            if s.decay and sign>0 and k<0: lens=BLACK
            s.box('seal',(at,k*dist,high*.795),(.112,.48*w,.227),BLACK)
            s.box('lens',(at+.056*sign,k*dist,high*.8),(.069,.436*w,.169),lens)
    s.box('radiator',(x-.089,0,high*.778),(.124,w*.742,.269),BLACK)
    if s.lod<2:
        for i in range(3):
            s.box('grille',(x-.024,0,high*.778+(i-1)*.067),(.042,w*.677,.029),STEEL)
    if s.decay:
        # Raised bonnet ridge and torn guard on the nearside of the wreck.
        for k in (-1,1):
            hood = s.box('buckledHood',(x-.69,k*w*.417,high+.035),(.906,.852*w,.072),c.paint)
            hood.rotation_euler.y = -.237+k*.134
            hood.rotation_euler.x = -k*.133
        s.box('impact',(x-.471,-w,high*.74),(.901,.063,.212),BLACK,angle=.141)


def cabin(s,c,w):
    wagon = c.style in ('roofRack','wagon','patrolWagon')
    pickup = c.style=='pickup'
    z,h = c.sill,c.eave
    front = .956 if pickup else 1.194
    back = -.552 if pickup else c.rear-.536 if wagon else c.rear-.084
    rake = .145 if wagon or pickup else .678 if c.style=='coupe' else .467
    a,b = back+rake,front-(.377 if wagon else .557)
    inner = w-.11
    top = w-.236
    burned = s.decay == 'burned'
    if burned:
        # Windows have blown out. Leave a dark sill and charred seat frames.
        coachwork(s,'sill',[(z-.022,back,front,inner),(z+.026,back,front,inner-.02)],BLACK)
        for k in (-1,1):
            s.box('seat',(-.083,k*inner*.48,z+.111),(.136,.522,.247),BLACK).rotation_euler.y=-.28
            s.beam('scrap',(a+.093,k*top,h),(b-.22,k*inner,z),.045,STEEL)
            for i in range(3):
                s.box('cinders',(front+.17+i*.15,k*.241,z+.114),(.061,.296,.023),RED,angle=.043*i)
    else:
        coachwork(s,'glass',[(z,back,front,inner),(h,a,b,top)],GLASS,.124)
    coachwork(s,'roof',[(h-.007,a-.036,b+.039,top+.051),(h+.059,a-.059,b+.062,top+.053),
                         (h+.109,a+.043,b-.048,top-.026)],WHITE if c.style.startswith('patrol') and not burned else c.paint,.142)
    for sign in (-1,1):
        for low,high in [(back+.085,a+.083),(front-.092,b-.091),((back+front)*.5,(a+b)*.5)]:
            s.beam('pillar',(low,sign*inner,z-.019),(high,sign*top,h+.039),.091,c.paint)
        s.box('mirror',(.837,sign*(c.breadth/2-.138),z+.056),(.168,.271,.131),BLACK)
        if s.lod<2:
            for door in ([.364] if pickup else [-.649,.356]):
                s.box('handle',(door,sign*(w-.019),z-.147),(.243,.063,.064),STEEL)
            s.box('filler',(-.071,sign*(w+.006),z*.741),(.021,.031,z*.351),BLACK)
        if s.decay and not burned:
            joint = (.21,sign*(inner-.072),(z+h)*.5)
            for j in range(4 if s.lod<2 else 2):
                at = (.21+.271*math.cos(1.48*j),sign*(top if j%2 else inner),h if j%2 else z)
                s.beam('craze',joint,at,.023,WHITE)
    if s.lod<2:
        for sign in (-1,1):
            s.box('seal',(a+.49*(b-a),sign*(top+.036),h+.032),(b-a-.145,.024,.044),STEEL)
            if not s.decay:
                s.box('fold',((front+c.length/2-.276)/2,sign*w*.584,z+.009),
                      (c.length/2-front-.333,.061,.019),c.paint)
    if s.decay:
        if not burned:
            shattered(s,(front,z),(b,h),top)
        # One corner of the roof is folded into the damaged pillar.
        s.box('dent',(a+.334,-top*.76,h+.112),(.384,.157,.025),BLACK,angle=.141)
    elif c.style in ('coupe','wagon','saloon'):
        sunroof = (a*.42+b*.58,-.003,h+.117)
        s.box('seal',sunroof,((b-a)*.514,top*1.418,.043),BLACK)
        s.box('panel',(sunroof[0],0,h+.131),((b-a)*.45,top*1.316,.033),GLASS)
    if pickup:
        for k in (-1,1):
            s.box('rail',(c.rear,k*w*.879,z+.064),(1.389,.144,.146),STEEL)
        s.box('bed',(c.rear,0,z), (1.328,w*1.618,.056),BLACK)
        if s.lod<2:
            for j in range(-3,4):
                s.box('rib',(c.rear,j*w*.21,z+.035),(1.304,.058,.043),STEEL)
    if c.style in ('wagon','roofRack','pickup'):
        for k in (-1,1):
            s.box('rack',((a+b)/2,k*top*.763,h+.133),(b-a+.13,.091,.092),STEEL)
    if c.style=='roofRack':
        for y in (-.661,-.22,.22,.661):
            s.tube('rallyLamp',(.536,y,2.372),.152,.167,BLACK,(0,math.pi/2,0))
            s.tube('rallyLens',(.632,y,2.372),.122,.034,LAMP,(0,math.pi/2,0))
        s.box('rack',(.532,0,2.192),(.181,top*1.859,.135),STEEL)


def shattered(s,start,end,half_width):
    """Jagged hole and radiating glints on the actual inclined glass plane."""
    x0,z0 = start
    x1,z1 = end
    def at(angle,radius):
        t = .533+math.cos(angle)*radius
        return (x0+(x1-x0)*t+.023, -half_width*.254+math.sin(angle)*radius, z0+(z1-z0)*t)
    n = 12 if s.lod<2 else 7
    pts = [at(math.tau*j/n,.224+.072*math.sin(5.4*j)) for j in range(n)]
    s.mesh('puncture',pts,[tuple(reversed(range(n)))],BLACK)
    if s.lod<2:
        for j in range(0,n,2):
            angle = math.tau*j/n
            s.beam('fleck',pts[j],at(angle+.123,.432),.023,STEEL)


def patrol(s,c,w):
    # Keep the pulsing lens centres aligned with the two live instance groups.
    h = c.eave
    if s.decay == 'burned':
        # The lenses and vinyl are gone. Only twisted mounts and the
        # scorched outlines of the door panels remain.
        s.box('bent mount',(.2,0,h+.133),(.163,1.594,.115),BLACK,angle=.154).rotation_euler.x=.172
        for k in (-1,1):
            s.box('socket',(.2,k*.532,h+.178),(.238,.181,.14),BLACK)
            for i in range(6):
                s.box('soot',(-.73+i*.285,k*w,.768),(.289,.044,.363+.12*math.cos(i)),BLACK).rotation_euler.y=.19
            s.box('burnt sill',(-.04,k*(w+.021),.582),(1.786,.037,.092),'hairChestnut')
        return
    s.box('shoe',(.2,0,h+.089),(.372,1.569,.066),BLACK)
    aerial = .409 if c.style=='patrolWagon' else .322
    s.tube('socket',(-.593,-.381,h+.124),.076,.105,BLACK)
    s.tube('aerial',(-.593,-.381,h+aerial/2+.065),.018,aerial-.064,BLACK)
    for k in (-1,1):
        s.box('optic',(.2,k*.443,h+.151),(.268,.621,.101),RED if k>0 else 'policeBlue')
        s.box('end',(.2,k*.791,h+.156),(.321,.055,.102),STEEL)
        s.box('shield',(-.012,k*w,c.sill*.758),(1.641,.052,.507),WHITE)
        s.box('flash',(-.015,k*(w+.028),c.sill*.596),(1.636,.03,.067),LAMP)
        if s.lod<2:
            for j in range(-3,4):
                s.box('chequer',(j*.22,k*(w+.039),c.sill*.673),(.102,.039,.081),SLATE)
            # Blender text faces +X. Yaw the two legends around their own centres.
            label = lettering(s,'POLICE',(-.012,k*(w+.033),c.sill*.833),.248,SLATE)
            label.rotation_euler.z += k*math.pi/2
    if s.lod<2:
        # Flat fleet numerals and pinstripes read on the roof at play zoom.
        number = lettering(s,'61' if c.style=='patrol' else '82',(-.195,0,h+.123),.483,SLATE)
        number.rotation_euler = (0,0,-math.pi/2)
        for k in (-1,1):
            s.box('border',(-.164,k*(w-.384),h+.119),(.399,.049,.024),SLATE)
            if not s.decay:
                s.box('trim',(1.641,k*.628,c.sill+.012),(.803,.044,.032),WHITE)
        for y in (-.394,.394):
            s.box('guard',(c.length/2-.03,y,c.sill*.778),(.102,.113,.568),BLACK)
        s.box('hoop',(c.length/2-.026,0,c.sill*.901),(.116,1.231,.105),BLACK)


def parked(s,mounts):
    c = CARS[s.asset]
    if s.decay == 'burned':
        c = replace(c, paint='asphalt')
    w,x = c.breadth/2-.156,c.length/2
    s.surface_keys = {'pal_'+GLASS}
    chassis(s,c,x,w-.074)
    body(s,c,x,w)
    cabin(s,c,w)
    if c.style.startswith('patrol'): patrol(s,c,w)
    for key,(a,b,d) in mounts.items():
        sockets.empty(key,(a,-d,b),s.root)
