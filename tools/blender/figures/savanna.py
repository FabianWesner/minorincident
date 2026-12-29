"""Zoo trail. Body widths follow the old contact skeleton, in metres."""
from math import cos, sin, pi
from mathutils import Vector
from atelier import linear, FEATURE, PATTERN
from outbreak import limb

INK='322537'
IVORY='fff1cc'
WINE='873046'


def eyes(f, center, q, sick, angle):
    # The upper lid sweeps down toward the nose. Keep the eye away from
    # the stripes so the direction of the gaze survives the 1.5 camera.
    for k in (-1,1):
        turn=(0,-angle*k,0)
        x,y,z=center
        def spot(color,dx,dy,dz,radii,tag=0,roll=0):
            pos=(x+dx*q,y+dy*q,k*(z+dz*q))
            f.oval('head',color,pos,tuple(r*q for r in radii),tag,11,(roll*k,turn[1],0))
        spot('6e3c4b' if sick else '976045',0,0,0,(.046,.102,.097))
        spot(INK,.019,.004,.013,(.042,.089,.084),FEATURE if sick else 0)
        spot('f73313' if sick else '251831',.041,0,.026,(.039,.061,.061),2 if sick else 0)
        spot('ffbb3b' if sick else 'fffcec',.064,.024,.044,(.013,.018,.018))
        spot('513744' if sick else '45303c',-.001,.088,0,(.042,.027,.093),roll=-.44 if sick else .107)


def feet(f, upper, lower, nail, elephant=False):
    f.section_limit=[11,7,5][f.lod]
    for k in (-1,1):
        for front in (False,True):
            side='R' if k>0 else 'L'
            end=('F' if front else 'B')+side
            name,fore,pad='leg'+end,('foreArm' if front else 'shin')+side,'paw'+end
            a,b,c=f.p[name],f.p[fore],f.p[pad]
            r=.382 if elephant else .186
            limb(f,name,upper,a,b,[(-.417,0),(-.21,1.094),(.074,1.224),(.41,1.032),
                (.911,.821 if elephant else .604),(1.127,.661 if elephant else .495),(1.239,0)],r)
            if elephant:
                limb(f,fore,lower,b,c,[(-.372,0),(-.187,.73),(.124,.832),(.719,.813),(1.174,.912)],r)
                f.loft(pad,upper,(c.x,0,c.z),[(0,.283,.276),(.046,.366,.334),(.188,.365,.327),(.357,.314,.298),(.473,.259,.257)],sides=14)
                for i in [-1,0,1]:
                    f.oval(pad,nail,(c.x+.316-.056*i*i,.097,c.z+.186*i),(.084,.092,.102),sides=9,rotation=(0,-.469*i,0))
            else:
                for t in ([.241,.48,.722] if f.lod <2 else [.383]):
                    limb(f,name,INK,a,b,[(t,1.202-.69*(t-.109)),(t+.109,1.121-.672*(t-.123))],r)
                limb(f,fore,lower,b,c,[(-.19,0),(-.09,.591),(.153,.612),(.419,.411),(.826,.379),(.958,.439),(1.05,.507)],r)
                for t in ([0,.205,.44] if f.lod==0 else [.205]):
                    size=.633 if t<.24 else .459
                    limb(f,fore,INK,b,c,[(t,size),(t+.087,size-.016)],r)
                f.loft(pad,nail,(c.x,0,c.z),[(0,.138,.101,.027),(.032,.15,.116,.032),(.106,.123,.099,.009),(.159,.102,.087)],sides=11)

    f.section_limit=[16,10,7][f.lod]


def banded(f,joint,center,radii,angle,light,dark,number,sick):
    """Sweep irregular bands around the volume. Stripes taper above the belly.
    Changing the ring colours at two close sections leaves a crisp edge
    without a transparent decal or a second intersecting shell."""
    n=[16,10,7][f.lod]
    rings=[]
    colors=[]
    a,b,c=radii
    for i in range(number):
        for t in [0,.438,.493,.935]:
            u=(i+t)/number
            theta=(u-.5)*pi
            rings.append((a*sin(theta),b*max(.015,cos(theta)),c*max(.015,cos(theta))))
            colors.append(dark if t<.49 else light)
    rings.append((a,.011,.011))
    colors.append(light)
    start=len(f.owner)
    f.loft(joint,light,center,rings,role=PATTERN if sick else 0,sides=n,rotation=(0,0,angle))
    for j,col in enumerate(colors):
        blend=sin(pi*j/(len(colors)-1))
        for i in range(n):
            index=start+j*n+i
            arc=2*pi*i/n
            shift=blend*(.063*sin(2*arc+.413*j)+.087*cos(arc)*cos(j*.143))
            x,y,z=f.verts[index]
            f.verts[index]=(x-shift*sin(angle),y+shift*cos(angle),z)
            # Fade the end rings into the cream bib and hindquarters.
            if joint=='body' and (x>.715-.141*cos(arc) or x<-.92):
                col_here=light
            else:
                col_here=col
            f.colors[3*index:3*index+3]=linear(col_here)


def zebra(f,sick):
    f.section_limit=[16,12,8][f.lod]
    f.oval_limit=[10,7,5][f.lod]
    milk='ffeacb' if sick else 'fff0d6'
    dark='292337' if sick else '352c38'
    banded(f,'body',(-.057,1.366,0),(1.04,.454,.402),-pi/2,milk,dark,10,sick)
    banded(f,'neck',(.726,1.738,0),(.585,.286,.275),-.537,milk,dark,6,sick)
    feet(f,milk,milk,dark)
    for i in range(7):
        dx=i*.089
        f.oval('neck',dark,(.149+dx,1.688+i*.077,0),(.106,.176-.009*i,.086),sides=9,rotation=(0,0,.743))
    # Offset cheeks, narrow bridge and broad velvet muzzle.
    f.oval('body',milk,(.734,1.35,0),(.232,.289,.223),sides=12)
    f.oval('head',milk,(1.085,2.025,0),(.327,.336,.294),sides=15,rotation=(0,0,-.411))
    f.oval('head',milk,(1.306,1.924,0),(.351,.202,.226),sides=13,rotation=(0,0,-.612))
    f.oval('jaw',dark,(1.419,1.677,0),(.189,.111,.184),sides=11,rotation=(0,0,-.287))
    f.oval('head','6c4852' if sick else '674954',(1.516,1.811,0),(.183,.141,.231),sides=12)
    for k in [-1,1]:
        turn=(k*.61,0,.53)
        f.oval('head',dark,(.948,2.321,.192*k),(.076,.196,.091),sides=10,rotation=turn)
        f.oval('head','cf8676',(1.013,2.338,.208*k),(.037,.129,.054),sides=9,rotation=turn)
        f.oval('head',INK,(1.669,1.838,.094*k),(.035,.045,.051),sides=9,rotation=(.25*k,-.71*k,0))
        for j in [0,1]:
            f.oval('head',dark,(.989+j*.095,2.016-j*.061,.274*k),(.03,.113,.029),sides=8,rotation=(0,0,.612))
        f.oval('head',milk,(1.216,2.033,k*.177),(.137,.131,.079),sides=11,rotation=(0,-.48*k,0))
    eyes(f,(1.258,2.081,.241),1.064,sick,.838)
    for i in range(3):
        f.oval('head',dark,(1.17-.067*i,2.299+.028*i,.071*i-.057),(.167,.082,.067),sides=9,rotation=(.078,.06,-.637))
    f.loft('tail',dark,(-1.013,1.493,0),[(-.817,.051,.041,-.229),(-.587,.057,.051,-.257),
        (-.348,.042,.044,-.226),(-.134,.064,.057,-.143),(.021,.054,.04,.031)],sides=9)
    f.oval('tail',dark,(-1.221,.688,0),(.094,.226,.083),rotation=(0,0,.116))
    if sick:
        for i in range(3):
            f.oval('body',WINE,(-.418+.109*i,1.462-.068*i,.327+.022*i),(.052,.198,.067),rotation=(0,0,.624))
        for k in (-1,1):
            f.loft('head',IVORY,(1.513,1.723,k*.149),[(-.114,0,0),(-.031,.029,.026),(.029,.031,.029)],sides=7)
            f.oval('head',WINE,(1.209,1.99,k*.248),(.079,.029,.026),rotation=(-.16*k,-.45*k,.22))


def elephant(f,sick):
    f.section_limit=[16,10,7][f.lod]
    f.oval_limit=[12,7,5][f.lod]
    skin='948295' if sick else '8584a0'
    light='c29da0' if sick else 'b3a5b4'
    dark='554861' if sick else '716c8d'
    pink='b76062' if sick else 'd98e94'
    f.oval('hip',skin,(-.919,1.94,0),(.892,.969,.874),sides=16)
    f.oval('body',skin,(-.186,1.976,0),(1.431,1.046,.939),sides=16)
    f.oval('body',light,(.14,1.503,0),(.878,.647,.778),sides=14)
    feet(f,skin,skin,'dbbd9d',True)
    f.oval('neck',dark,(.979,2.173,0),(.672,.747,.719),sides=14)
    f.oval('head',skin,(1.452,2.356,0),(.729,.778,.728),sides=16)
    f.oval('head',skin,(1.74,2.626,0),(.447,.438,.502),sides=14)
    f.oval('jaw',INK,(1.658,1.909,0),(.372,.258,.392),sides=12)
    f.oval('jaw',pink,(1.791,1.808,0),(.263,.126,.315))
    f.oval('jaw',skin,(1.718,1.727,0),(.323,.156,.372))
    for k in (-1,1):
        ear='earR' if k>0 else 'earL'
        earTurn=(k*.229,-k*.84,.242)
        # The forward edge rolls over the inner fan. A peaked top tapers
        # through two lobes into a narrow, folded attachment below the jaw.
        shape=[(-.861,.058,.132,-.023,-.163),(-.755,.161,.284,.054,-.138),
            (-.477,.213,.438,.046,-.057),(-.197,.242,.597,.034,.054),
            (.073,.27,.711,-.014,.089),(.427,.256,.748,-.044,.047),
            (.677,.234,.656,-.041,-.027),(.838,.169,.469,-.04,-.041),
            (.894,.089,.222,-.023,-.095),(.891,0,0,-.038,-.108)]
        rim=len(f.owner)
        f.loft(ear,skin,(.916,2.313,.969*k),[(h,x,z,dx,dz*k) for h,x,z,dx,dz in shape],sides=14,rotation=earTurn)
        f.loft(ear,pink,(1.017,2.364,1.082*k),
            [(h*.747,x*.528,z*.718,dx*1.143,dz*k) for h,x,z,dx,dz in shape],sides=12,rotation=earTurn)
        if sick:
            # Stain the existing pleat vertices. Both ears must remain
            # continuous when the animation folds them against the neck.
            for index in range(rim,len(f.owner)):
                x,y,z=f.verts[index]
                if y>.938*abs(z)+1.431 and abs(z)>1.103 and x<1.084:
                    f.colors[index*3:index*3+3]=linear(WINE)
        f.oval(ear,skin,(1.121,2.012,.913*k),(.197,.466,.274),sides=11,rotation=(.514*k,-.821*k,-.163))
        if f.lod<2:
            f.oval(ear,light,(1.115,2.304,.888*k),(.189,.221,.112),rotation=earTurn)
        f.oval('head',skin,(1.794,2.209,k*.454),(.336,.349,.242),sides=13,rotation=(0,-.674*k,0))
        f.oval('head',pink,(1.962,2.192,k*.552),(.099,.051,.131),sides=11,rotation=(0,-.82*k,.076))
        # Ivory curls taper away from the heavy base and curve out from the trunk.
        f.loft('head',IVORY,(1.912,2.073,k*.346),[
            (-.083,.141,.129,.031),(.047,.212,.123,.123,k*.015),
            (.129,.181,.113,.291,k*.061),(.233,.117,.087,.377,k*.094),
            (.373,.074,.063,.389,k*.131),(.476,.043,.039,.334,k*.164),
            (.564,0,0,.195,k*.179)],sides=12,rotation=(0,0,-pi/2))
        if sick:
            f.oval('head',WINE,(1.956,2.173,.57*k),(.091,.135,.098),rotation=(0,.317,.457))
    eyes(f,(1.962,2.413,.466),1.864,sick,.673)
    f.loft('trunk',skin,(1.771,2.329,0),[(-1.578,.133,.169,.155),(-1.475,.202,.191,.14),
        (-1.213,.21,.206,.15),(-.843,.207,.212,.194),(-.427,.253,.269,.229),
        (-.196,.294,.307,.183),(.064,.296,.294,.127),(.254,.207,.212,.096),(.351,0,0)],sides=15)
    for i in range(3 if f.lod<2 else 1):
        f.oval('trunk',dark,(2.225-.034*i,1.825-.147*i,0),(.032,.023,.161),sides=10,rotation=(0,0,.211))
    f.loft('trunkTip',WINE if sick else skin,(1.926,.813,0),[(-.104,.126,.133),(-.082,.181,.166),(.067,.183,.156,-.105),(.324,.153,.143,-.198),(.439,.182,.153,-.211)],sides=12)
    for k in [-1,1]:
        f.oval('trunkTip',dark,(1.715,1.249,.063*k),(.067,.031,.047))
    f.loft('tail',dark,(-1.62,2.064,0),[(-1.382,.056,.049,-.341),(-.937,.077,.071,-.328),
        (-.476,.086,.084,-.307),(-.089,.108,.103,-.126),(.061,.108,.098)],sides=9)
    f.oval('tail',INK,(-1.951,.676,0),(.117,.271,.124),rotation=(0,0,.188))
    if sick:
        for i in range(4):
            f.oval('body',WINE,(-.407+.134*i,2.741-i*.074,.586),(.099,.274,.14),rotation=(.73,0,.636))
        for k in (-1,1):
            f.oval('head',WINE,(1.731,2.934,.261*k),(.268,.14,.153),rotation=(0,0,-.401))
