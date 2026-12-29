"""Lion enclosure. The forwarded +X axis runs from the hips to the nose."""
from math import cos,sin,pi
from atelier import linear, FEATURE
from mathutils import Matrix, Vector


def cat(f, male, sick):
    coat=('d07739' if male else 'ea994c') if sick else 'e59741' if male else 'f0af58'
    high='ffbc68' if sick else 'ffc36c'
    light='ffedc8' if sick else 'fff0bf'
    mane='8b321c' if sick else '9f4528'
    shade='9b4026' if sick else 'c77430'
    ink='2c1f2c'
    n=[14,11,8][f.lod]
    f.oval('hip',coat,(-.408,.612,0),(.357,.321,.306),sides=n)
    f.oval('body',coat,(-.031,.649,0),(.617,.344,.32),sides=n)
    f.oval('body',light,(.115,.476,0),(.394,.181,.235),sides=n)
    f.oval('neck',high,(.377,.744,0),(.281,.325,.294),sides=n)
    for k,s in [(1,'R'),(-1,'L')]:
        for front in (False,True):
            arm='leg'+('F' if front else 'B')+s
            fore=('foreArm' if front else 'shin')+s
            pad='paw'+('F' if front else 'B')+s
            a,b,c=f.p[arm],f.p[fore],f.p[pad]
            delta=b-a
            # Broad at the outer shoulder or haunch, then undercut to
            # leave a visible elbow behind the leading foot.
            f.loft(arm,coat,a,[
                (delta.y-.077,.066,.059,delta.x,delta.z),
                (delta.y-.021,.125,.11,delta.x,delta.z),
                (delta.y*.5,.16 if front else .186,.142,delta.x*.59,delta.z*.68),
                (.004,.187 if front else .225,.158),
                (.129,.148,.139,-.043),(.225,0,0,-.074)],sides=n)
            d=c-b
            f.loft(fore,high,b,[(d.y-.046,.08,.08,d.x,d.z),
                (d.y-.007,.104,.096,d.x,d.z),(d.y*.53,.103,.101,d.x*.48,d.z*.48),
                (-.04,.119,.114),(.029,.121,.113),(.086,0,0)],sides=n)
            f.oval(pad,coat,(c.x+.028,.123,c.z),(.151,.128,.132),sides=n)
            for i in (-1,0,1):
                f.oval(pad,light,(c.x+.12-.017*abs(i),.068,c.z+i*.077),(.088,.067,.061),sides=8)
    # The tail bends in the mesh and swings about its root in the pose atlas.
    points=[(-.61,.672,0),(-.811,.642,-.023),(-1.025,.522,-.052),(-1.18,.509,-.101),(-1.295,.621,-.153),(-1.31,.751,-.178)]
    if sick:
        # A continuous sweep keeps the tail attached when islands are pruned.
        from math import tau
        start=len(f.verts)
        for i,point in enumerate(points):
            tangent=Vector(points[min(i+1,len(points)-1)])-Vector(points[max(i-1,0)])
            normal=Vector((-tangent.y,tangent.x,0)).normalized()
            for j in range(8):
                angle=tau*j/8
                radius=.054-.004*i
                pos=Vector(point)+radius*(cos(angle)*normal+sin(angle)*Vector((0,0,1)))
                f.verts.append(tuple(pos))
                f.owner.append(f.names.index('tail'))
                f.roles.append(FEATURE)
                f.colors.extend(linear(coat))
                if i:
                    a=start+(i-1)*8+j
                    b=start+(i-1)*8+(j+1)%8
                    f.faces.extend([(a,b,a+8),(b,b+8,a+8)])
    else:
        for i,(a,b) in enumerate(zip(points,points[1:])):
            f.bead('tail',coat,a,b,.052-i*.005,.048-i*.005,sides=8)
            f.oval('tail',coat,b,(.05-i*.005,)*3,sides=7)
    f.oval('tail',mane,(-1.298,.757,-.18),(.072,.124,.084),sides=9,rotation=(.073,0,-.308))
    if male:
        f.oval('neck',mane,(.355,.847,0),(.351,.494,.47) if sick else (.319,.427,.431),sides=n)
        # One uneven ring of swept locks. Keep the muzzle and eye plane clear.
        for i in range(13):
            a=2*pi*i/13
            color=([mane,'c75021','632419'] if sick else [mane,'ba5626','803829'])[i%3]
            r=(.403 if sick else .343)+.022*cos(3*a)-.04*max(0,cos(a))
            f.loft('neck',color,(.419,.839,0),[
                (.116,.117,.088),(.223,.201,.184,-.011),(.319,.17,.13,-.028),
                (r+.062,.124,.113,-.121),(r+.084,.052,.064,-.208),(r+.081,0,0,-.29)],sides=9,rotation=(a,0,0))
    f.oval('head',coat,(.586,.902,0),(.296,.289,.325),sides=16)
    f.oval('head',high,(.717,.855,0),(.177,.199,.197),sides=12)
    f.oval('jaw',ink,(.761,.715,0),(.153,.06,.153),sides=10)
    f.oval('jaw',light,(.764,.675,0),(.144,.064,.148),sides=10)
    for k in (-1,1):
        f.oval('head',shade,(.524,1.103,k*.248),(.094,.13,.118),sides=10,rotation=(k*.4,0,0))
        f.oval('head',mane,(.601,1.115,k*.253),(.036,.073,.079),sides=10,rotation=(k*.42,0,0))
        f.oval('head',light,(.785,.775,k*.082),(.149,.102,.127),sides=12)
        dark='312130' if sick else '652e25'
        f.oval('head',dark,(.811,.942,k*.161) if sick else (.804,.927,k*.158),(.077,.107,.094) if sick else (.058,.071,.071),role=FEATURE if sick else 0,sides=12,rotation=(0,-k*.562,0))
        f.oval('head','fe481c' if sick else ink,(.846,.949,k*.18) if sick else (.834,.922,k*.175),(.061,.063,.058) if sick else (.044,.06,.049),2 if sick else 0,10,(0,-k*.546,0))
        if sick or not male:
            f.oval('head','b78762' if sick else light,(.76,.856,k*.19),(.072,.037,.067),sides=10,rotation=(-.22*k,-.73*k,-.071))
            f.loft('head',high,(.605,.846,k*.217),[
                (-.124,0,0,-.093,k*.127),(-.053,.097,.049,-.015,k*.081),
                (.021,.124,.067,.017,k*.043),(.074,.096,.041,.039)],sides=8)
        if not sick:
            f.oval('head','fff9e2',(.87,.944,k*.195),(.014,.019,.016),sides=7)
        f.oval('head',mane,(.8,.986,k*.156),(.044,.026,.097),sides=9,rotation=(.394*k if sick else -.075*k,-.421*k,0))
        if sick or f.lod < 2:
            f.loft('head',light,(.858,.733,.114*k),[(-.174 if sick else -.062,0,0,-.012),(-.035,.021,.022),(.028,.04 if sick else .036,.038 if sick else .034)],role=FEATURE if sick else 0,sides=7)
        if f.lod==0:
            for i in range(3):
                f.oval('head',shade,(.883+.011*i,.772+.014*(i%2),k*(.167-.028*i)),(.009,.009,.009),sides=6)
    f.loft('head',ink,(.905,.823,0),[(-.062,.019,.023),(-.011,.052,.082),(.026,.05,.083),(.04,.023,.042)],sides=12)
    if sick:
        # Split the muzzle from the jaw and pitch the face toward the light.
        pivot=Vector((.56,.9,0))
        lift=Matrix.Rotation(.31,3,'Z')
        for i,owner in enumerate(f.owner):
            bone=f.names[owner]
            if bone in ('head','jaw'):
                point=Vector(f.verts[i])
                if bone=='jaw':
                    point.y-=.064
                f.verts[i]=tuple(pivot+lift @ (point-pivot)*1.12)
            if bone in ('hip','body','legFR','legBL'):
                x,y,z=f.verts[i]
                rake=x+.47*z-.33*y
                if y>.61 and (abs(rake+.49)<.05 or abs(rake+.68)<.036):
                    f.colors[i*3:i*3+3]=linear('881b23')
        for k in (-1,1):
            f.oval('arm'+('R' if k>0 else 'L'),'99363a',(.279,.703,k*.34),(.123,.077,.034),sides=8,rotation=(0,0,.4))
            f.oval('head','83313b',(.721,.82,k*.25),(.061,.026,.026),sides=8,rotation=(.33*k,-.619*k,.37))
