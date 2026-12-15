"""Street outbreak. Sculpt each figure along its own asymmetric rest chains.
All dimensions are in campaign metres. +X is the actor's forward axis."""
from math import sin
from mathutils import Matrix, Vector

SKIN, HAIR, DENIM, SHIRT, COVER, EYE = -1, -2, -3, 1, -6, 2
MOSS = 'aaa68e'
INK = '35263b'
PLUM = '742e45'
IVORY = 'ffe2a3'


def limb(f, name, shade, a, b, rings, radius, role=0):
    """Rounded sections normal to the shoulder, elbow or knee line."""
    d = b - a
    rot = Vector((0,1,0)).rotation_difference(d.normalized()).to_euler()
    f.loft(name, shade, a, [(h*d.length, r*radius, r*radius*.94) for h,r in rings], role, 10, rot)


def skull(f, o, scale, hair, style):
    x,y,z = o
    q = scale
    heavy = style in ('beard','robe')
    sunken = style in ('runner','worker')
    narrow = style in ('cap','waves')
    def p(i,j,k=0):
        return x+i*q,y+j*q,z+k*q
    def bulb(color, center, radii, tag=0, sides=9, rot=(0,0,0)):
        f.oval('head', color, p(*center), tuple(v*q for v in radii), tag, sides, rot)
    # Tuck the jaw inside the cheek plane. The lip follows the curve of the
    # face so the mouth stays attached in profile, even without the teeth.
    rings=[(-.036,.093,.091,.069),(-.009,.143,.126,.041),(.063,.174,.159,.021),
           (.119,.169,.171,.011),(.161,.177,.179,.006),(.207,.189,.186,-.004),
           (.262,.17,.171,-.013),(.303,.123,.137,-.02),(.332,0,0,-.021)]
    f.loft('head',MOSS,o,[tuple(a*q for a in section) for section in rings],SKIN,16)
    if style=='scream':
        bulb('806b61',(.109,-.053),(.12,.099,.129),sides=12)
        bulb(PLUM,(.177,-.014),(.069,.135,.117),sides=12)
        bulb('32172d',(.207,-.009),(.054,.119,.097),sides=12)
        bulb('ae4443',(.237,-.084),(.028,.03,.072))
    else:
        gape=.042 if sunken else .029
        bulb('763940',(.178,.043),(.029,gape+.011,.094),sides=12,rot=(.16,0,0))
        bulb('281a26',(.189,.043),(.024,gape,.084),sides=12,rot=(.16,0,0))
        bulb('a79a81',(.146,-.004),(.044,.026,.076),sides=10)
        for j in (-2,-1,0,2):
            bulb('d4bd90',(.211-.002*j*j,.042+gape*.55-.004*j,.021*j),(.006,.009,.01),sides=6)
    for k in (-1,1):
        turn = (-.19*k,-.43*k,-.05)
        bulb('887868',(.004,.113,.171*k),(.037,.045,.026))
        # One lid has fallen. Keep a sliver of light under the sloping brow.
        squint = k<0 and (narrow or heavy or sunken)
        bulb('53363d',(.149,.15,.076*k),(.031,.029 if squint else .041,.059),0,10,turn)
        bulb('30232b',(.162,.151,.076*k),(.023,.017 if squint else .028,.047),0,9,turn)
        bulb('ff9139',(.188,.15,.081*k),(.014,.011 if squint else .018,.021),EYE,8,turn)
        bulb('79745f',(.149,.187,.079*k),(.037,.026,.078),0,9,(-.29*k,-.45*k,-.05))
        bulb('91836f',(.132,.103,.112*k),(.027,.016,.051),0,8,(.22*k,-.68*k,0))
    bulb('999179',(.18,.122),(.026,.05,.024),rot=(0,0,-.27))
    bulb('69504a',(.196,.094),(.023,.015,.031))
    # A torn cheek, trailing into a dried streak under the jaw.
    for j in range(3):
        bulb(PLUM,(.155-j*.006,.072-j*.029,-.107+j*.005),(.017,.021,.022-j*.005),sides=7)
    if style=='helmet':
        return
    if style=='scream':
        bulb(hair,(-.056,.256),(.227,.139,.243),sides=14)
        for k in [-2,-1,0,1,2]:
            bulb(hair,(-.187,.338-.025*abs(k),k*.092),(.253,.088,.087),0,11,(0,.18*k,-.412+.13*k))
            bulb(hair,(-.239,.193,k*.089),(.145,.195,.086),0,10,(.29*k,0,-.96))
        return
    # One fitted hairline, combed back from the temples to the nape.
    crown=[(.061,.047,.089,-.148),(.146,.117,.17,-.078),(.222,.18,.198,-.026),
           (.273,.19,.187,-.019),(.327,.146,.148,-.037),(.365,.067,.083,-.048),(.371,0,0,-.056)]
    f.loft('head',hair,o,[tuple(a*q for a in ring) for ring in crown],HAIR,16)
    if style in ('knit','headband'):
        return
    if style=='cap':
        bulb('264983',(-.02,.277),(.222,.126,.212),COVER,16)
        bulb('3865ac',(.172,.25),(.168,.021,.185),COVER,16,(0,0,-.108))
        return
    for j in (-1,0,1):
        bulb(hair,(.095,.291+.013*j,.083*j),(.112,.034,.057),HAIR,9,(.38,-j*.41,-.49+.17*j))
    if style in ('bun','runner'):
        bulb('9d3736',(-.191,.247,-.018),(.049,.061,.065),COVER,10)
        bulb(hair,(-.224,.251,-.018),(.068,.073,.079),HAIR,10)
    if style in ('runner','waves'):
        for k in (-1,1):
            bulb(hair,(-.132,.134,.116*k),(.073,.155,.069),HAIR,10,(-.32*k,0,-.39))
    if style=='runner':
        bulb('be4940',(-.009,.243),(.203,.023,.203),COVER,16,(0,0,-.136))
    if style=='beard':
        for k in (-1,1):
            bulb(hair,(.125,.03,.13*k),(.092,.114,.044),0,10,(k*.36,-.244*k,-.24))
        bulb(hair,(.113,-.035),(.119,.081,.166),sides=12)


def digits(f, hand, k, q):
    # Hooked, grouped fingers with the thumb offset towards the palm.
    x,y,z = f.p[hand]
    def p(a,b,c):
        return x+a*q,y+b*q,z+c*q*k
    f.oval(hand,MOSS,p(.014,-.028,.007),(.072*q,.094*q,.061*q),SKIN)
    f.oval(hand,'98a878',p(.066,-.042,-.027),(.035*q,.065*q,.034*q),SKIN,8,(-.39*k,0,.28))
    for j in (-1,0,1):
        yy=-.104 - (j+1)*.01
        f.oval(hand,MOSS,p(.018+j*.039,yy,.019),(.031*q,.062*q,.036*q),SKIN,8,(.52*k,-.1,.18*j))
        if f.lod==0:
            f.oval(hand,'866960',p(.018+j*.039,yy-.043,.011),(.02*q,.023*q,.017*q),0,6)


def body(f, q, width, jacket, pants, shoes, hair, style, varying=False, *, bulk=1, sleeves=None, low=0, hem_tint=None, ragged=True):
    # Keep a generous budget at the brow. Slim down the cost of the
    # overlapping sleeves, calves and fingers in the middle and far bands.
    f.section_limit = [14, 7, 5][f.lod]
    f.oval_limit = [10, 6, 5][f.lod]
    hip,head=f.p['hip'],f.p['head']
    tag=SHIRT if varying else 0
    shoulders=(f.p['armL']+f.p['armR'])*.5
    h=shoulders.y-hip.y
    depth=width*.753
    def at(t, dx=0, dz=0):
        return hip.lerp(shoulders,t)+Vector((dx,0,dz))
    # A hunched back and a pinched waist, slanted to meet the shoulder line.
    def coat(col, rings, role=0):
        f.loft('torso',col,hip,[(t*h, depth*r,width*r,*(at(t,dx*q)-hip).xz) for t,r,dx in rings],role,14)
    coat(jacket,[(-.19,.86,0),(.03,.94,.013),(.24,.913,.009),(.45,.885,.004),(.71,1.05,0),(.95,1,-.019),(1.134,.76,-.029),(1.19,.41,0)],tag)
    if style not in ('bun','waves','beard','robe'):
        coat('393344',[(-.194,.879,0),(-.114,.911,0)])
    limb(f,'torso','768464',at(.82),head+Vector((.025,.084,0)),[(0,.86),(.57,1.06),(1,.81)],.129*q,SKIN)
    for k,side in [(-1,'L'),(1,'R')]:
        a,b,c=['arm'+side,'foreArm'+side,'hand'+side]
        A,B,C=[f.p[j] for j in (a,b,c)]
        rad=q*.099*bulk
        # Both sleeves cut at different heights. A dark turn-back faces the light.
        cut=.98 if sleeves else .49 if k==1 else .74
        limb(f,a,MOSS,A,B,[(.17,.82),(.51,.89),(.86,.76),(1,.78),(1.11,.6),(1.18,0)],rad,SKIN)
        limb(f,a,jacket,A,B,[(-.39,0),(-.28,.78),(-.07,1.08),(.081,1.12),(.32,1.09),(cut,.98)],rad,tag)
        edge = 'deb98b' if style in ('worker','cap','beard') else 'e1806c' if style!='robe' else 'b597b4'
        limb(f,a,sleeves or edge,A,B,[(cut-.084,1.05),(cut,1.02)],rad)
        if f.lod==0 and not sleeves:
            for j in (-1,1):
                start=A.lerp(B,cut-.085)+Vector((.056*j,0,k*.068))*q
                stop=start+(B-A)*(.26+.084*j)+Vector((-.024,-.016,.031*k))*q
                f.bead(a,jacket,start,stop,.034*q,.003,tag)
        if sleeves:
            limb(f,b,jacket,B,C,[(-.24,.57),(-.07,1),(.26,1.08),(.81,.928),(1.085,.811)],rad)
            limb(f,b,sleeves,B,C,[(.53,1.028),(.76,.972)],rad)
        else:
            limb(f,b,MOSS,B,C,[(-.19,.54),(.09,.797),(.33,.91),(.81,.623),(1.18,.58)],rad,SKIN)
            limb(f,b,PLUM,B,C,[(.43,.88),(.522,.84)],rad)
        digits(f,c,k,q*bulk)
        d,e,g=['leg'+side,'shin'+side,'foot'+side]
        D,E,G=[f.p[j] for j in (d,e,g)]
        r=.113*q*bulk**.6
        shorts=style in ('runner','beard','robe')
        limb(f,d,pants,D,E,[(-.2,.73),(.07,1.06),(.28,1.044),(.77,.872),(1,.783),(1.14,.55),(1.22,0)],r,DENIM)
        limb(f,e,MOSS if shorts else pants,E,G,[(-.142,0),(0,.759),(.31,.82),(.78,.596),(1.09,.61)],r,SKIN if shorts else DENIM)
        limb(f,e,PLUM if k<0 else INK,E,G,[(.64,.728),(.799,.708)],r)
        x,y,z=G
        # Underfoot plane exactly meets the rest floor for each source rig.
        boots = sleeves or bulk>1 or style in ('beard','worker','cap')
        sole = .035*q if boots else .049*q
        tip = .048*q if boots else .062*q
        f.loft(g,shoes,(x,0,z),[(.014,.133*q,.084*q,tip),(sole+.009,.157*q,.098*q,tip),
            (sole+.041*q,.144*q,.092*q,tip),(y*.9,.091*q,.085*q,.007*q),
            (y+.029*q,.084*q,.079*q,-.005*q)],0,12)
        f.loft(g,'573b3d' if boots else 'ffdda2',(x,0,z),[
            (0,.145*q,.089*q,tip),(.014*q,.166*q,.101*q,tip),(sole,.158*q,.098*q,tip)],0,12)
        if f.lod<2:
            f.oval(g,'edba77' if boots else 'ffefd3',(x+tip+.039*q,sole+.052*q,z),(.031*q,.014*q,.067*q),0,8,(0,0,-.26))
            if not boots:
                f.oval(g,IVORY,(x+tip+.103*q,sole+.028*q,z),(.055*q,.021*q,.071*q),0,8,(0,0,-.15))
    # Tattered coat tails follow the spine. Ensure the torn peaks start under the hem.
    for j in (() if not ragged or (hem_tint and bulk>1) else (-1,0,1)):
        tint = hem_tint or {'beard':'292839','bun':'b52736','robe':'47385a','waves':'f68478'}.get(style,jacket)
        hem = -.271 if style in ('beard','bun','robe','waves') else -.113
        f.loft('torso',tint,at(hem,-depth*.76,width*j*.41),[
            (-.125*q+j*.041,0,0,-.102*q,.04*q),(-.047*q,.039*q,.051*q,-.054*q),
            (.025*q,.046*q,.059*q)],tag if tint==jacket else 0,7)
    if style=='cap':
        coat('36406a',[(1.026,.859,-.004),(1.349,.755,.001),(1.412,.5,.005)])
    if f.lod < 2 and not (sleeves or hem_tint):
        # Frayed edge and a stain rising from one shoulder.
        for j in range(3):
            off=Vector((.031*j,.007*j,-.073-.013*j))*q
            f.oval('armL',PLUM,f.p['armL']+off,(.059*q,.03*q,.05*q),0,8,(.16,0,.4))
    f.section_limit = [16, 9, 6][f.lod]
    skull(f,head+Vector((.034,-.112 if style=='cap' else -.023-low,0))*q,q,hair,style)
    return at,coat


def export(script, design):
    """Fit the entire costume, including variant-specific headgear, before skinning."""
    from atelier import export as write_figure

    def sculpt(f):
        design(f)
        fit_silhouette(f, 'alpha' in f.id)

    write_figure(script, sculpt)


def fit_silhouette(f, alpha):
    """Lift the chin into the light, hollow the ribs and taper along the rest chains."""
    hip = f.p['hip']
    shoulders = (f.p['armL'] + f.p['armR']) * .5
    scale = 1.55 if alpha else 1
    pivot = f.p['head'] + Vector((.03, .12, 0)) * scale
    chin = Matrix.Rotation(.36 if alpha else .32, 3, 'Z')
    reach = Vector((.105, .034, 0) if alpha else (.015, .014, 0))
    chains = {}
    for side in ('L', 'R'):
        for joint, child in [('arm','foreArm'), ('foreArm','hand')]:
            a = f.p[joint + side]
            chains[joint + side] = a, f.p[child + side] - a

    for i, owner in enumerate(f.owner):
        joint = f.names[owner]
        p = Vector(f.verts[i])
        if joint == 'head':
            p = pivot + reach + chin @ (p - pivot) * (1.24 if alpha else 1.11)
        elif joint in chains:
            a, axis = chains[joint]
            t = (p - a).dot(axis) / axis.length_squared
            center = a + axis * t
            elbow = t if joint.startswith('arm') else 1 - t
            taper = max(0, min(1, elbow))
            radius = (.82 - .13*taper) if alpha else (.97 - .1*taper)
            p = center + (p - center) * radius
        elif alpha and joint.startswith('hand'):
            p = f.p[joint].lerp(p, .85)
        elif joint == 'torso':
            t = (p.y - hip.y) / (shoulders.y - hip.y)
            center = hip.lerp(shoulders, t)
            waist = 0 if f.id == 'inf.bloated' else max(0, 1 - ((t - .36) / .48)**2)
            p.x -= .21 * waist * (p.x - center.x) + .043 * scale * waist
            p.z *= (.93 if alpha else 1) - .16 * waist
        f.verts[i] = tuple(p)
        weather_cloth(f, i, joint, (p - shoulders) / scale)


def weather_cloth(f, i, joint, offset):
    """Soak one shoulder and break the stain into narrow trails over the ribs."""
    if f.roles[i] not in (0, SHIRT, COVER):
        return
    x, y, z = offset
    if joint.startswith('hand'):
        return
    edge = -.12 + .085*sin(39*x + 17*z) + .065*sin(67*z)
    sleeve = joint == 'torso' or joint.startswith('arm')
    if sleeve and -.36 < z < -.055 and edge < y < .18:
        f.roles[i] = 0
        f.colors[3*i:3*i+3] = [.32 if y > -.025 else .15, .013, .018]
    elif f.roles[i] != SHIRT:
        r, g, b = f.colors[3*i:3*i+3]
        if joint == 'head' and max(r, g, b) - min(r, g, b) < .31:
            return  # Keep the face and its shadows.
        if r > 3 * max(g, b) and g < .035 and r < .48:
            return  # Keep the authored wounds.
        ash = .54 * (.26*r + .65*g + .09*b)
        f.colors[3*i:3*i+3] = [.17*r + ash, .17*g + ash, .17*b + .84*ash]
