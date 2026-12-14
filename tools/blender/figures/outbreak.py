"""Street outbreak. Sculpt each figure along its own asymmetric rest chains.
All dimensions are in campaign metres. +X is the actor's forward axis."""
from mathutils import Vector

SKIN, HAIR, DENIM, SHIRT, COVER, EYE = -1, -2, -3, 1, -6, 2
MOSS = 'a7b48a'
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
    # Broad temples, a lowered angular chin and a drawn-in cheek under each socket.
    rings=[(-.034,.082,.093,.083),(-.012,.144,.142,.054),(.075,.195,.188,.021),
           (.16,.216,.213),(.23,.202,.198,-.013),(.294,.148,.154,-.02),(.318,0,0,-.021)]
    f.loft('head',MOSS,o,[tuple(a*q for a in section) for section in rings],SKIN,16)
    if style=='scream':
        bulb('829674',(.123,-.053),(.12,.099,.147),sides=12)
        bulb(PLUM,(.192,-.014),(.069,.135,.137),sides=12)
        bulb('32172d',(.219,-.009),(.054,.119,.115),sides=12)
        bulb('da4856',(.242,-.084),(.028,.03,.072))
        for k in (-1,1):
            bulb(IVORY,(.251,-.077,k*.066),(.021,.031,.017),sides=7)
    else:
        bulb(PLUM,(.203,.048),(.038,.079 if sunken else .065,.122),sides=12)
        bulb('2b1d30',(.222,.046),(.033,.071 if sunken else .055,.104),sides=12)
        bulb('be4851',(.244,.012),(.011,.015,.066),sides=8)
    for k in (-1,1):
        squint = (narrow or (k < 0 and style in ('robe','bun')))
        turn = (-.29*k if squint else .1*k,-.44*k,-.098)
        bulb('7b8473',(.004,.113,.2*k),(.048,.055,.034))
        bulb('5b3547',(.176,.154,.09*k),(.041,.056 if squint else .072,.081),0,12,turn)
        bulb(INK,(.19,.155,.091*k),(.039,.043 if squint else .065,.069),0,10,turn)
        bulb('ff4721',(.217,.151,.094*k),(.022,.02 if squint else .032,.036 if heavy else .027),EYE,9,turn)
        if f.lod < 2:
            bulb('ffce53',(.236,.157,.1*k),(.009,.015,.014),0,7,turn)
        bulb('454039',(.173,.193 if squint else .206,.091*k),(.044,.029,.099),0,9,(k*-.27,-.47*k,-.06))
        if f.lod < 2:
            bulb('967772',(.159,.09,.135*k),(.012,.009,.046),0,7,(.24*k,-.68*k,0))
    bulb('94a174',(.22,.116),(.032,.023,.032))
    # Light on the jaw catches the twist in the last frames of the recoil.
    if style!='scream':
        bulb('c5bc83',(.167,-.009),(.056,.026,.097),sides=10)
    if f.lod==0:
        bulb('633340',(.212,-.015,.042),(.009,.021,.017),sides=7)
    for j in [-2,-1,0,1,2] if f.lod<2 else [-1,0,1]:
        bulb(IVORY,(.254-.005*j*j,.084-.004*j*j,.034*j),(.012,.024 if j==-1 else .016,.017),sides=6)
    if f.lod<2:
        for j in [-1,1]:
            bulb(IVORY,(.25,.011,.061*j),(.013,.021,.014),sides=6)
        for j in range(3):
            bulb(PLUM,(.116-j*.021,.081-j*.01,-.165-j*.01),(.018,.012,.014),sides=6)
    if style=='helmet':
        return
    if style=='scream':
        bulb(hair,(-.056,.256),(.227,.139,.243),sides=14)
        for k in [-2,-1,0,1,2]:
            bulb(hair,(-.187,.338-.025*abs(k),k*.092),(.253,.088,.087),0,11,(0,.18*k,-.412+.13*k))
            bulb(hair,(-.239,.193,k*.089),(.145,.195,.086),0,10,(.29*k,0,-.96))
        return
    # Overlapping arcs retain a soft silhouette even when a shared cap replaces the coiffure.
    bulb(hair,(-.041,.235),(.228,.156,.232),HAIR,14)
    for k in (-1,1):
        bulb(hair,(-.107,.145,.131*k),(.129,.128,.09),HAIR,10,(-k*.33,0,.33))
    if style in ('knit','headband'):
        return
    if style=='cap':
        bulb('264983',(-.02,.277),(.254,.154,.248),COVER,16)
        bulb('3865ac',(.172,.25),(.194,.032,.215),COVER,16,(0,0,-.108))
        bulb('ffb840',(.212,.321),(.02,.049,.048),COVER,10)
        return
    for j in (-1,0,1):
        bulb(hair,(.109,.288+.02*j,.11*j),(.127,.072,.088),HAIR,10,(.52,-j*.41,-.53+.22*j))
    if heavy or style=='worker':
        for j in [-1,0,1]:
            bulb(hair,(.063,.339,.095*j),(.127,.055,.075),HAIR,9,(.41, -.21*j,-.39-.21*j))
    if style in ('bun','runner'):
        bulb(hair,(-.184,.309,-.041),(.134,.123,.14),HAIR,12)
        bulb('eb4538',(-.16,.313,-.04),(.159,.062,.141),COVER,10,(0,0,.81))
        bulb(hair,(-.203,.391,-.04),(.125,.109,.13),HAIR,10)
    if style in ('runner','waves'):
        for k in (-1,1):
            bulb(hair,(-.214,.172,.12*k),(.136,.212,.109),HAIR,12,(-.5*k,0,-.53))
    if style=='runner':
        bulb('fa6053',(0,.246),(.221,.04,.228),COVER,16,(0,0,-.136))
    if style=='beard':
        for k in (-1,1):
            bulb(hair,(.125,.03,.13*k),(.092,.114,.044),0,10,(k*.36,-.244*k,-.24))
        bulb(hair,(.113,-.035),(.119,.081,.166),sides=12)


def digits(f, hand, k, q):
    # Hooked, grouped fingers with the thumb offset towards the palm.
    x,y,z = f.p[hand]
    def p(a,b,c):
        return x+a*q,y+b*q,z+c*q*k
    f.oval(hand,MOSS,p(.033,-.038,.018),(.081*q,.09*q,.063*q),SKIN)
    f.oval(hand,'98a878',p(.088,-.042,-.027),(.035*q,.065*q,.034*q),SKIN,8,(-.39*k,0,.28))
    for j in (-1,0,1):
        yy=-.104 - (j+1)*.01
        f.oval(hand,MOSS,p(.029+j*.046,yy,.028),(.031*q,.062*q,.036*q),SKIN,8,(.52*k,-.1,.18*j))
        if f.lod==0:
            f.oval(hand,'866960',p(.029+j*.046,yy-.043,.011),(.02*q,.023*q,.017*q),0,6)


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
    coat(jacket,[(-.19,.86,0),(.03,.94,.013),(.33,.9,.011),(.71,1.05,0),(.95,1,-.019),(1.134,.76,-.029),(1.19,.41,0)],tag)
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
        limb(f,a,jacket,A,B,[(-.33,0),(-.22,.81),(.016,1.14),(.32,1.09),(cut,.98)],rad,tag)
        edge = 'deb98b' if style in ('worker','cap','beard') else 'e1806c' if style!='robe' else 'b597b4'
        limb(f,a,sleeves or edge,A,B,[(cut-.084,1.05),(cut,1.02)],rad)
        if f.lod==0 and not sleeves:
            for j in (-1,1):
                start=A.lerp(B,cut-.085)+Vector((.056*j,0,k*.068))*q
                stop=start+(B-A)*(.26+.084*j)+Vector((-.024,-.016,.031*k))*q
                f.bead(a,jacket,start,stop,.034*q,.003,tag)
        if sleeves:
            limb(f,b,jacket,B,C,[(-.24,.57),(-.07,1),(.26,1.08),(.81,.928),(1,.871)],rad)
            limb(f,b,sleeves,B,C,[(.53,1.028),(.76,.972)],rad)
        else:
            limb(f,b,MOSS,B,C,[(-.19,.54),(.09,.797),(.33,.91),(.81,.623),(1.12,.628)],rad,SKIN)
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
