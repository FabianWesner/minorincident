"""Knuckle walkers. The two species share proportions but differ at the face,
chest, muzzle and ears. All limbs follow the production contact markers."""
from atelier import linear, FEATURE
from mathutils import Vector
from outbreak import limb,INK,PLUM,IVORY


def primate(f, small, sick):
    q=.55 if small else 1
    fur=('b9662e' if sick else 'af6437') if small else ('514559' if sick else '48415a')
    crest=('602519' if sick else '753d29') if small else '292537'
    skin=('ffc783' if sick else 'f5b36c') if small else ('b98273' if sick else '988985')
    gold='ffca88' if small else 'bca08a'
    f.section_limit=[14,9,7][f.lod]
    f.oval_limit=[10 if sick or small else 9,7,5][f.lod]
    def loc(x,y,z=0):
        return Vector((x*q,y*q,z*q))
    def oval(joint,col,xyz,r,rot=(0,0,0),sides=11,role=0):
        f.oval(joint,col,loc(*xyz),loc(*r),role,sides,rot)
    back_start=len(f.owner)
    oval('hip',fur,(-.454,.806),(.421,.368,.439),sides=14)
    oval('torso',fur,(-.174,1.128),(.562,.515,.543),(0,0,.409),14)
    oval('torso',skin,(.093,.992),(.311,.369,.393),(0,0,.431),14)
    oval('torso',crest,(-.253,1.359),(.496,.31,.527),sides=14)
    if small:
        # The unused pack pivot is already on the spine. The tail curls
        # through it with a thick, tapered tip and independent sway.
        curl(f,q,fur,skin)
        mantle='903b1b' if sick else 'aa4c28'
        oval('torso',mantle,(-.409,1.458),(.376,.223,.434),(0,0,.316),14)
        for j in [-1,0,1]:
            ridge=('f8ab52' if j==0 else 'cb6e33') if sick else mantle
            oval('torso',ridge,(-.415+.077*j*j,1.603-.042*j*j,.183*j),
                 (.226,.103,.116),(.25*j,.407*j,.44),12)
    else:
        # Paint a silver saddle into the back, following the slope of the
        # rib cage. The upper coat breaks into pointed tufts at the sides.
        for i in range(back_start,len(f.owner)):
            x,y,z=f.verts[i]
            if x<-.18 and y>.87+abs(z)*.44:
                shade='b1a699' if y>1.43 else '7b7284' if y>1.21 else '4e445b'
                f.colors[3*i:3*i+3]=linear(shade)
        for k in (-1,1):
            for j in range(3):
                x=-.66+.107*j
                f.loft('torso',['645975','918797','b7a795'][j],(x,1.26+.098*j,k*.377),[
                    (-.293,0,0,-.074,.039*k),(-.046,.101,.101),(.071,.088,.085),(.172,0,0)],
                    sides=7,rotation=(.29*k,0,.27))
        for j in range(-2,3):
            ridge='604a5c' if sick and j in (-1,1) else '988d90'
            oval('torso',ridge,(-.438,1.49-.021*j*j,.147*j),
                 (.336,.157,.102),(.11*j,.108*j,.6),12)
    for k,s in [(-1,'L'),(1,'R')]:
        shoulder,elbow,hand='arm'+s,'foreArm'+s,'hand'+s
        a,b,c=f.p[shoulder],f.p[elbow],f.p[hand]
        oval(shoulder,fur,(.012,1.201,.457*k),(.387,.381,.349),sides=13)
        limb(f,shoulder,fur,a,b,[(-.33,.68),(.019,1.104),(.511,1.058),(.956,.767),(1.19,.562)],.31*q)
        limb(f,elbow,fur if small else crest,b,c,[(-.256,0),(-.086,.81),(.31,1.017),(.67,.931),(.91,.721),(1.082,.566)],.28*q)
        for t in range(3):
            off=loc(-.144+.109*t,.083-.047*t,k*.253)
            origin=a+off
            f.loft(shoulder,crest if t<2 else fur,origin,[
                (-.307*q,0,0,-.076*q,.114*q*k),(-.031*q,.103*q,.087*q),(.147*q,.083*q,.068*q),(.212*q,0,0)],sides=8)
        # Knuckles meet the same plane as the rear toes. A broad thumb
        # curls inward and leaves the four fingers readable on the windup.
        oval(hand,skin,(.537,.216,k*.647),(.208,.175,.192),sides=12)
        for j in [-1,0,1,2]:
            z=.645+.083*(j-.5)
            x=.652-.019*(j-.5)**2
            oval(hand,skin,(x,.121,k*z),(.112,.118,.068),(0,0,.122),9)
            if f.lod<2:
                oval(hand,gold,(x+.083,.091,k*z),(.034,.042,.04),sides=7)
        oval(hand,skin,(.469,.141,k*.487),(.107,.112,.091),(k*.331,0,.467))
        hip,knee,pad='leg'+s,'shin'+s,'foot'+s
        a,b,c=f.p[hip],f.p[knee],f.p[pad]
        limb(f,hip,fur,a,b,[(-.478,0),(-.28,.859),(.068,1.053),(.733,.972),(.983,.783),(1.226,0)],.258*q)
        limb(f,knee,crest,b,c,[(-.311,0),(-.086,.931),(.379,1),(.932,.713),(1.14,.563)],.198*q)
        oval(pad,skin,(-.383,.115,k*.37),(.231,.114,.176),sides=12)
        for j in (-1,0,1):
            oval(pad,skin,(-.212-j*j*.034,.069,k*(.377+j*.079)),(.102,.068,.068),sides=8)
        if sick:
            oval(shoulder,PLUM,(.129,1.407,k*.648),(.212,.108,.192),(-k*.41,.22,.331))
            for j in [-1,0,1]:
                oval(shoulder,'ba3e3a',(.122+.079*j,1.457-j*.047,k*.647),(.048,.107,.099),(-.337*k,0,.511))
    face_start=len(f.owner)
    # Head projects out of the rib cage. The upper and lower teeth sit on
    # either side of the open jaw, above the folded-in thumb silhouette.
    oval('head',crest,(.333,1.344),(.441,.406,.481),sides=15)
    oval('head',fur,(.447,1.444),(.411,.357,.439),sides=15)
    for j in [-1,0,1]:
        oval('head',fur,(.389-.031*j,1.721,.133*j),(.203,.124,.103),(.11*j,.26*j,-.569))
    for k in (-1,1):
        if not small:
            # Crest and swept cheek whiskers frame the eyes in three-quarter view.
            oval('head','6a5770',(.555,1.685,k*.202),(.235,.105,.108),(-k*.33,k*.51,-.47))
            for j in range(2):
                f.loft('head','544258' if j else '776376',(.625-.125*j,1.395,.348*k),[
                    (-.318,0,0,-.109,.115*k),(-.023,.131,.086),(.137,.101,.071),(.228,0,0)],
                    sides=7)
        radius=.206 if small else .129
        oval('head',fur,(.377,1.343,k*.437),(radius*.72,radius*1.14,radius),sides=13)
        oval('head',skin,(.444,1.343,k*(.46+.039*small)),(radius*.568,radius*.861,radius*.733),sides=11)
        oval('head',skin,(.679,1.406,k*.143),(.231,.223,.223),sides=13)
        tilt=(k*-.39 if sick else .052*k,-.541*k,0)
        oval('head',INK,(.859,1.403,k*.167),(.077,.109 if small else .088,.097),tilt,11,FEATURE if sick else 0)
        oval('head','ff4a26' if sick else '251831',(.891,1.404,k*.19),(.063,.072,.077) if small else (.079,.089,.092),tilt,11,2 if sick else 0)
        oval('head','ffcb64' if sick else 'ffffec',(.943,1.428,k*.211),(.024,.028,.026),sides=8)
        oval('head',crest,(.819,1.513 if sick else 1.558,k*.159),(.094,.053 if small else .068,.192),(-.389*k if sick else .238*k,-.512*k,-.063),12)
    oval('head',skin,(.781,1.143),(.259,.266,.302),sides=14)
    oval('head',gold if not sick else 'b58571',(.85,1.252),(.203,.113,.293),sides=13)
    oval('head',INK,(.955,1.279),(.104,.069,.151))
    for k in (-1,1):
        oval('head','110f20',(1.033,1.282,k*.061),(.03,.033,.038))
    oval('head',PLUM if sick else INK,(.928,1.086),(.14,.159 if sick else .063,.245),sides=13)
    if sick:
        oval('head',INK,(.976,1.088),(.112,.135,.211),sides=13)
        oval('head','ca4756',(1.021,1.014),(.069,.042,.132))
        for k in (-1,1):
            f.loft('head',IVORY,loc(1.026,1.178,.154*k),[(-.151*q,0,0,.017*q),(-.062*q,.033*q,.031*q),(.043*q,.047*q,.045*q)],sides=9)
            oval('head',IVORY,(1.039,1.023,.151*k),(.031,.071,.032))
        for j in (-1,0,1):
            oval('head',IVORY,(1.068,1.178,j*.051),(.031,.034,.033),sides=8)
    else:
        oval('head',skin,(.921,1.117),(.159,.06,.215),sides=13)

    if not small or sick:
        # Raise the gaze towards the high camera around the base of the
        # skull, including the teeth and ears, without moving the neck joint.
        from mathutils import Matrix
        pivot=loc(.35,1.39)
        lift=Matrix.Rotation(.31,3,'Z')
        for i in range(face_start,len(f.owner)):
            f.verts[i]=tuple(pivot+lift@(Vector(f.verts[i])-pivot)*(1.12 if small else 1))


def curl(f,q,base,tip):
    # Sweep one continuous surface along a planar Catmull-Rom curve.
    knots=[Vector((x*q,y*q,0)) for x,y in [
        (-.47,.874),(-.894,.937),(-1.368,1.252),(-1.618,1.681),
        (-1.632,2.067),(-1.397,2.362),(-1.021,2.399),(-.831,2.217),
        (-.908,2.006),(-.96,1.97)]]
    samples=[]
    steps=[4,3,2][f.lod]
    for a,b,c,d in zip([knots[0],*knots],knots,knots[1:],[*knots[2:],knots[-1]]):
        for i in range(steps):
            t=i/steps
            samples.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*(b-c)+d-a)*t*t*t))
    samples.append(knots[-1])
    n=[10,8,6][f.lod]
    start=len(f.verts)
    rings=[]
    for i in range(len(samples)):
        t=i/(len(samples)-1)
        radius=q*(.109-.046*t)*min(1,((1-t)*15)**.5)
        rings.append((t,radius,radius))
    f.loft('backpackSocket',base,(0,0,0),rings,sides=n)
    for j in range(start,len(f.verts)):
        i=(j-start)//n
        center=samples[i]
        x,t,z=f.verts[j]
        tangent=(samples[min(len(samples)-1,i+1)]-samples[max(0,i-1)]).normalized()
        f.verts[j]=tuple(center+Vector((x*tangent.y,-x*tangent.x,z)))
        blend=max(0,min(1,(t-.66)*14))
        color=[a+(b-a)*blend for a,b in zip(linear(base),linear(tip))]
        f.colors[3*j:3*j+3]=[v*(.83+.17*t) for v in color]
