"""Two flamingo fits. Pale coverts protect the dark trailing feathers."""
from mathutils import Vector
from atelier import FEATURE, SUPPORT
from outbreak import INK, PLUM, limb


def bird(f,sick):
    f.section_limit=[14,9,7][f.lod]
    f.oval_limit=[10,7,5][f.lod]
    shell='ff567a' if sick else 'ff877d'
    pale='ffb5a8' if sick else 'ffc1a8'
    hot='ce1649' if sick else 'f54d56'
    leg='f18475' if sick else 'ed8068'
    f.oval('body',shell,(-.025,.953,0),(.461,.236,.249),role=SUPPORT if sick else 0,sides=14,rotation=(0,0,.117))
    f.oval('body',pale,(.144,.897,0),(.264,.162,.204),sides=12)
    f.oval('tail',hot,(-.421,.958,0),(.224,.105,.129),rotation=(0,0,.127))
    # Continuous S silhouette widens from throat into crop and breast.
    f.loft('neck',shell,(.306,.971,0),[(-.142,.159,.124,-.112),(-.084,.173,.147,-.053),
        (.013,.147,.124,.021),(.118,.107,.099,.071),(.174,.081,.082,.062),
        (.246,.068,.071,.003),(.329,.074,.071,-.011),(.392,.091,.088,.048),(.433,.084,.085,.157)],role=SUPPORT if sick else 0,sides=13)
    for k,s in [(1,'R'),(-1,'L')]:
        u,v,w='leg'+s,'shin'+s,'foot'+s
        a,b,c=f.p[u],f.p[v],f.p[w]
        support=SUPPORT if sick else 0
        limb(f,u,leg,a,b,[(-.113,.982),(.114,.94),(.431,.592),(1.047,.639)],.059 if sick else .048,support)
        f.oval(v,leg,b,(.043,.051,.041),sides=9)
        limb(f,v,leg,b,c,[(-.042,1),(.1,1),(.878,.739),(1.049,.847)],.046 if sick else .032,support)
        if sick:
            # One web and ankle on the existing foot joint. A separate toe
            # used to survive alone as the lowest silhouette point on LOW.
            ankle=c.y-.067
            x=c.x-.028
            f.loft(w,hot,(x,.067,c.z),[(-.065,.124,.083,.061),(-.035,.162,.09,.078),
                (.006,.094,.069,.043),(.041,.047,.044),(.058+ankle,.042,.041,.028)],role=SUPPORT,sides=8)
        else:
            if c.y>.13:
                f.oval(w,hot,c,(.042,.045,.037),sides=8)
                f.bead(w,leg,c,(c.x-.028,.065,c.z),.029,.025,sides=8)
            x=c.x-.028 if c.y>.13 else c.x
            f.oval(w,leg,(x+.036,.049,c.z),(.089,.043,.063),sides=8)
            for i in [-1,0,1]:
                f.oval(w,hot,(x+.117-.023*i*i,.031,c.z+.051*i),(.106,.028,.029),sides=8,rotation=(0,-.446*i,.013))
        wing,fore,tip='wing'+s,'foreArm'+s,'hand'+s
        a,b,c=f.p[wing],f.p[fore],f.p[tip]
        # Folded coverts on the living bird, open wing roots on the infected.
        if sick:
            f.oval(wing,hot,a.lerp(b,.468),(.177,.109,.254),rotation=(-.145*k,.26*k,0))
            f.oval(wing,PLUM,a.lerp(b,.614)+Vector((.037,.088,0)),(.113,.041,.09))
            f.oval(fore,shell,b.lerp(c,.576),(.239,.081,.174),rotation=(0,.212*k,.399))
        else:
            f.oval(wing,hot,a.lerp(b,.271),(.246,.125,.093),rotation=(0,.261*k,.098))
            f.oval(fore,shell,b.lerp(c,.29),(.203,.098,.074),rotation=(0,.048*k,.187))
        count=[6,5,4][f.lod]
        for j in range(count):
            t=j/(count-1)
            offset=Vector((.128*t,0,k*(.413*t if sick else .043*t)))
            d=c+offset
            f.oval(tip,INK if j!=1 else '543042',d,(.196+.04*t,.054,.047),sides=9,
                   rotation=(k*.128,k*(.226+.683*t) if sick else k*.083,.418-.391*t))
            f.oval(tip,hot if j%2 else shell,d+Vector((.079,.024,.004*k)),(.173,.061,.056),
                   sides=10 if sick else 8,rotation=(k*.161,k*(.197+.572*t) if sick else k*.074,.337-.29*t))
    f.oval('head',shell,(.508,1.406,0),(.223,.183,.182) if sick else (.188,.162,.164),role=SUPPORT if sick else 0,sides=15)
    f.oval('head',pale,(.559,1.397,0),(.167,.134,.161),sides=13)
    f.oval('head',hot,(.428,1.528,0),(.159,.066,.083),rotation=(0,0,-.283))
    f.loft('head','ffe0b3',(.717,1.386,0),[(-.106,.084,.072,.054),(-.036,.123,.093,.027),
        (.047,.112,.087,-.01),(.091,.069,.061,-.041)],role=SUPPORT if sick else 0,sides=12)
    f.loft('head',INK,(.784,1.302,0),[(-.179,0,0,-.086),(-.115,.048,.048,-.034),
        (-.057,.069,.079,.014),(.032,.086,.093,.011),(.079,.067,.079,-.027)],sides=11)
    for k in (-1,1):
        turn=(k*-.27,-k*.436,0)
        f.oval('head',PLUM if sick else INK,(.603,1.433,.129*k),(.071,.077,.042),role=FEATURE if sick else 0,sides=12,rotation=turn)
        f.oval('head','ff3c18' if sick else '251831',(.617,1.433,.151*k),(.054,.055,.032),2 if sick else 0,10,turn)
        f.oval('head','ffd074' if sick else 'fffce7',(.639,1.448,.17*k),(.015,.016,.014),sides=8)
        f.oval('head',INK if sick else 'ba4e53',(.613,1.499,.132*k),(.071,.022,.024),rotation=(0,-.319*k,-.383 if sick else .092))
