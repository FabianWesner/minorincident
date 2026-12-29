"""Street outbreak. Sculpt each figure along its own asymmetric rest chains.
All dimensions are in campaign metres. +X is the actor's forward axis."""
from math import sin
from mathutils import Matrix, Vector

SKIN, HAIR, DENIM, COVER, EYE = -1, -2, -3, -6, 2
MOUTH = -11  # Distance silhouette priority in skin-crowd-lod.
FLESH = 'efb8a1'
INK = '35263b'
PLUM = '9d1423'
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
    f.loft('head',FLESH,o,[tuple(a*q for a in section) for section in rings],SKIN,16)
    # Project the jaw past the cheek so the lower teeth survive foreshortening.
    scream = style == 'scream'
    gape = .123 if scream else .082 if heavy or sunken else .064
    width = .91 if heavy else .66 if style in ('waves','bun','twins','runner') else .8
    lip = .095 - gape
    bulb('b67869',(.115,lip-.047),(.105,.068,.122),sides=10)
    bulb(PLUM,(.178,lip),(.06,gape+.018,.114*width),MOUTH,sides=12)
    bulb('310e1a',(.201,lip),(.046,gape,.095*width),MOUTH,sides=12)
    bulb('ce3039',(.231,lip-.55*gape),(.017,.018,.063*width),sides=7)
    for row in (-1,1):
        for j in range(-2,3):
            if row < 0 and j == (1 if narrow else -1):
                continue
            loc = p(.24-.004*j*j,lip+row*gape*(.76-.032*j*j)+.003*j,.032*j*width)
            tooth = (.014+.005*(j%2))*q
            f.loft('head','fff3d4',loc,[(-tooth,.009*q,.011*q*width),(tooth,.012*q,.015*q*width)],sides=4)
    for k in (-1,1):
        turn = (-.19*k,-.43*k,-.05)
        bulb('d59686',(.004,.113,.171*k),(.037,.045,.026))
        squint = k<0 and (narrow or heavy or sunken)
        bulb('59202a',(.155,.155,.076*k),(.043,.061,.071),0,10,turn)
        bulb('cd1725',(.178,.151,.079*k),(.032,.045,.053),0,9,turn)
        bulb('ff321f',(.197,.151,.084*k),(.024,.029 if squint else .036,.036),EYE,9,turn)
        bulb('49202a',(.155,.202,.084*k),(.038,.021,.081),0,8,(-.39*k,-.45*k,-.05))
        bulb('cd8473',(.139,.102,.117*k),(.032,.019,.05),0,8,(.22*k,-.68*k,0))
    bulb('efb294',(.19,.12),(.031,.035,.025),rot=(0,0,-.27))
    bulb('9c5148',(.204,.099),(.021,.013,.027))
    # A torn cheek, trailing into a dried streak under the jaw.
    for j in range(3):
        bulb(PLUM,(.155-j*.006,.072-j*.029,-.107+j*.005),(.017,.021,.022-j*.005),sides=7)
    # Two runs of fresh blood extend below the jaw, visible in profile.
    for side in (-1,1):
        f.bead('head',PLUM,p(.199,lip-.021,.086*side*width),p(.18,lip-gape-.04-.016*side,.06*side*width),.016*q,.006*q)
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
        bulb('2751a2',(-.02,.289),(.24,.148,.224),COVER,16)
        bulb('3865ac',(.198,.272,0),(.175,.021,.185),COVER,16,(0,0,-.108))
        return
    # Tapered locks sweep in opposite directions at crown and fringe.
    for j in range(-2,3):
        f.bead('head',hair,p(.09,.303,.064*j),p(.213-.017*j*j,.205+.021*(j%3),.084*j+.046),.057*q,.005*q,HAIR)
        f.bead('head',hair,p(-.047,.31,.061*j),p(-.173,.393-.018*j*j+.023*(j%2),.084*j-.054),.073*q,.003*q,HAIR)
    if style in ('bun','runner','twins'):
        for k in ((-1,1) if style=='twins' else (0,)):
            bulb('d02b44',(-.159,.303,k*.156),(.064,.061,.065),COVER,9)
            bulb(hair,(-.214,.341,k*.198),(.096,.099,.098),HAIR,9)
            if style!='bun':
                for j in (-1,1):
                    f.bead('head',hair,p(-.235,.345,k*.205),p(-.377,.146+j*.088,k*.287+j*.071),.086*q,.013*q,HAIR)
    if style=='waves':
        for k in (-1,1):
            bulb(hair,(-.132,.134,.116*k),(.098,.187,.094),HAIR,10,(-.32*k,0,-.39))
    if style=='runner':
        bulb('ff408d',(-.009,.276),(.225,.05,.22),COVER,16)
        bulb('ff69ad',(.208,.261),(.163,.021,.183),COVER,14)
    if style=='beard':
        for k in (-1,1):
            bulb(hair,(.125,.03,.13*k),(.092,.114,.044),0,10,(k*.36,-.244*k,-.24))
        bulb(hair,(.113,-.035),(.119,.081,.166),sides=12)


def digits(f, hand, k, q):
    # Hooked, grouped fingers with the thumb offset towards the palm.
    x,y,z = f.p[hand]
    def p(a,b,c):
        return x+a*q,y+b*q,z+c*q*k
    f.oval(hand,FLESH,p(.014,-.028,.007),(.072*q,.094*q,.061*q),SKIN)
    f.oval(hand,'98a878',p(.066,-.042,-.027),(.035*q,.065*q,.034*q),SKIN,8,(-.39*k,0,.28))
    for j in (-1,0,1):
        yy=-.104 - (j+1)*.01
        f.oval(hand,FLESH,p(.018+j*.052,yy,.019),(.026*q,.074*q,.03*q),SKIN,8,(.52*k,-.1,.18*j))
        if f.lod==0:
            f.bead(hand,PLUM,p(.018+j*.052,yy-.045,-.003),p(.032+j*.06,yy-.079,-.054),.022*q,.005*q)


def body(f, q, width, jacket, pants, shoes, hair, style, *, bulk=1, sleeves=None, low=0, hem_tint=None, ragged=True):
    # Keep a generous budget at the brow. Slim down the cost of the
    # overlapping sleeves, calves and fingers in the middle and far bands.
    f.section_limit = [14, 7, 5][f.lod]
    f.oval_limit = [10, 6, 5][f.lod]
    hip,head=f.p['hip'],f.p['head']
    shoulders=(f.p['armL']+f.p['armR'])*.5
    h=shoulders.y-hip.y
    depth=width*.753
    def at(t, dx=0, dz=0):
        return hip.lerp(shoulders,t)+Vector((dx,0,dz))
    # A hunched back and a pinched waist, slanted to meet the shoulder line.
    def coat(col, rings, role=0):
        f.loft('torso',col,hip,[(t*h, depth*r,width*r,*(at(t,dx*q)-hip).xz) for t,r,dx in rings],role,14)
    coat(jacket,[(-.19,.86,0),(.03,.94,.013),(.24,.913,.009),(.45,.885,.004),(.71,1.05,0),(.95,1,-.019),(1.134,.76,-.029),(1.19,.41,0)])
    if style not in ('bun','waves','beard','robe'):
        coat('393344',[(-.194,.879,0),(-.114,.911,0)])
    limb(f,'torso','768464',at(.82),head+Vector((.025,.084,0)),[(0,.86),(.57,1.06),(1,.81)],.129*q,SKIN)
    for k,side in [(-1,'L'),(1,'R')]:
        a,b,c=['arm'+side,'foreArm'+side,'hand'+side]
        A,B,C=[f.p[j] for j in (a,b,c)]
        rad=q*.099*bulk
        # Both sleeves cut at different heights. A dark turn-back faces the light.
        cut=.98 if sleeves else .49 if k==1 else .74
        limb(f,a,FLESH,A,B,[(.17,.82),(.51,.89),(.86,.76),(1,.78),(1.11,.6),(1.18,0)],rad,SKIN)
        limb(f,a,jacket,A,B,[(-.39,0),(-.28,.78),(-.07,1.08),(.081,1.12),(.32,1.09),(cut,.98)],rad)
        edge = 'deb98b' if style in ('worker','cap','beard') else 'e1806c' if style!='robe' else 'b597b4'
        limb(f,a,sleeves or edge,A,B,[(cut-.084,1.05),(cut,1.02)],rad)
        if f.lod==0 and not sleeves:
            for j in (-1,1):
                start=A.lerp(B,cut-.085)+Vector((.056*j,0,k*.068))*q
                stop=start+(B-A)*(.26+.084*j)+Vector((-.024,-.016,.031*k))*q
                f.bead(a,jacket,start,stop,.034*q,.003)
        if sleeves:
            limb(f,b,jacket,B,C,[(-.24,.57),(-.07,1),(.26,1.08),(.81,.928),(1.085,.811)],rad)
            limb(f,b,sleeves,B,C,[(.53,1.028),(.76,.972)],rad)
        else:
            limb(f,b,FLESH,B,C,[(-.19,.54),(.09,.797),(.33,.91),(.81,.623),(1.18,.58)],rad,SKIN)
            limb(f,b,PLUM,B,C,[(.43,.88),(.522,.84)],rad)
        digits(f,c,k,q*bulk)
        d,e,g=['leg'+side,'shin'+side,'foot'+side]
        D,E,G=[f.p[j] for j in (d,e,g)]
        r=.113*q*bulk**.6
        shorts=style in ('runner','beard','robe','twins')
        limb(f,d,pants,D,E,[(-.2,.73),(.07,1.06),(.28,1.044),(.77,.872),(1,.783),(1.14,.55),(1.22,0)],r,DENIM)
        limb(f,e,FLESH if shorts else pants,E,G,[(-.142,0),(0,.759),(.31,.82),(.78,.596),(1.09,.61)],r,SKIN if shorts else DENIM)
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
            (.025*q,.046*q,.059*q)],sides=7)
    if style=='cap':
        coat('36406a',[(1.026,.859,-.004),(1.349,.755,.001),(1.412,.5,.005)])
    if f.lod < 2 and not (sleeves or hem_tint):
        # Frayed edge and a stain rising from one shoulder.
        for j in range(3):
            off=Vector((.031*j,.007*j,-.073-.013*j))*q
            f.oval('armL',PLUM,f.p['armL']+off,(.059*q,.03*q,.05*q),0,8,(.16,0,.4))
    f.section_limit = [16, 9, 6][f.lod]
    skull(f,head+Vector((.034,-.055 if style=='cap' else -.023-low,0))*q,q,hair,style)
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
    reach = Vector((.105, .034, 0) if alpha else (.047, .017, 0))
    chains = {}
    for side in ('L', 'R'):
        for joint, child in [('arm','foreArm'), ('foreArm','hand')]:
            a = f.p[joint + side]
            chains[joint + side] = a, f.p[child + side] - a

    for i, owner in enumerate(f.owner):
        joint = f.names[owner]
        p = Vector(f.verts[i])
        if joint == 'head':
            p = pivot + reach + chin @ (p - pivot) * (1.32 if alpha else 1.23)
            if f.id == 'inf.common-worker':
                # A shallow profile keeps the chin inside the fallen coat's depth.
                p.x = pivot.x + .68*(p.x - pivot.x)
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
    if f.roles[i] not in (0, COVER):
        return
    x, y, z = offset
    if joint.startswith('hand'):
        return
    edge = -.12 + .085*sin(39*x + 17*z) + .065*sin(67*z)
    sleeve = joint == 'torso' or joint.startswith('arm')
    if sleeve and -.36 < z < -.055 and edge < y < .18:
        f.roles[i] = 0
        f.colors[3*i:3*i+3] = [.32 if y > -.025 else .15, .013, .018]
    elif sleeve and -.39 < y < .09 and sin(87*x+73*y)*sin(56*z-27*y) > .84:
        f.roles[i] = 0
        f.colors[3*i:3*i+3] = [.49,.006,.014]


def lettering(f, joint, text, center, size, tint, facing=1):
    """Stencil on the bib or crest. Join adjacent pixels into flat strips."""
    from atelier import linear
    glyphs = {
        'G':(7,4,5,5,7),'R':(6,5,6,5,5),'I':(7,2,2,2,7),'L':(4,4,4,4,7),
        'M':(5,7,7,5,5),'E':(7,4,6,4,7),'A':(2,5,7,5,5),'T':(7,2,2,2,2),
        '2':(7,1,7,4,7),'3':(7,1,7,1,7),'8':(7,5,7,5,7),'6':(7,4,7,5,7),
    }
    for j,ch in enumerate(text):
        for row,bits in enumerate(glyphs[ch]):
            for left,right in ([(0,1),(2,3)] if bits==5 else [(3-bits.bit_length(),4-(bits & -bits).bit_length())]):
                start=len(f.owner)
                for col,h in [(left,0),(left,1),(right,1),(right,0)]:
                    z = 2*len(text)-.5-4*j-col
                    f.verts.append(tuple(center+Vector((0,(2.5-row-h)*size,facing*z*size))))
                    f.owner.append(f.names.index(joint))
                    f.roles.append(0)
                    f.colors.extend(linear(tint))
                f.faces.extend([(start,start+1,start+2),(start,start+2,start+3)])
