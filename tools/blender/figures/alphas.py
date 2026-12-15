"""Shared hulking anatomy over the two distinct Alpha rest skeletons."""
from mathutils import Vector
from outbreak import INK, body, limb
from responders import finish


def build(f, skin, cloth, hair, clot, horn, *, helmet=False, mega=False, sleeves=None):
    q,width,bulk,low=(1.68,.584,1.47,.028) if mega else (1.51,.467,1.28,.009)
    # Bruised hands retain a warm palm against the cold uniform.
    skin='ac9282' if mega else skin
    at,coat=body(f,q,width,cloth,'3d3240','533c3c',hair,'helmet' if helmet else 'worker',
                 bulk=bulk,sleeves=sleeves,low=low,hem_tint=cloth)
    coat('30273a',[(-.159,.939,.01),(.091,1.042,.016)])
    coat(cloth,[(.325,1.033,.013),(.81,1.159,.019),(1.171,1.047,-.044),(1.442,.57,-.056)])
    # Forward head and a climbing trapezius with no break at the collar.
    f.oval('torso',cloth,at(1.11,-.144*q),(.257*q,.209*q,.325*q),sides=14,rotation=(0,0,-.339))
    # A ribbed upper back follows the shoulder line and overlaps the torn hem.
    for k in (-1,1):
        f.oval('torso',cloth,at(.865,-.201*q,k*.101*q),(.127*q,.196*q,.153*q),sides=11,rotation=(-k*.267,0,.187))
    for k,s in [(-1,'L'),(1,'R')]:
        shoulder='arm'+s
        joint='foreArm'+s
        a,b,c=f.p[shoulder],f.p[joint],f.p['hand'+s]
        r=bulk*.113*q
        limb(f,shoulder,cloth,a,b,[(-.49,.31),(-.26,.98),(.054,1.19),(.32,1.08),(.57,.881)],r)
        limb(f,shoulder,INK,a,b,[(.423,1.031),(.51,.993)],r)
        limb(f,joint,skin,b,c,[(-.13,.436),(.097,.941),(.384,.994),(.83,.677),(1.039,.567)],r)
        limb(f,joint,INK,b,c,[(.606,.894),(.783,.812)],r)
        # Tendons and one fractured shoulder break up the sleeve silhouette.
        for j in (-1,1):
            start=b.lerp(c,.167)+Vector((.37*j,.74,.34*k))*r
            end=b.lerp(c,.81)+Vector((.13*j,.48,.21*k))*r
            f.bead(joint,clot,start,end,.187*r,.062*r)
        if k<0:
            f.loft(shoulder,clot,a,[(.066,.163,.193),(.212,.146,.146),(.334,.071,.084)],rotation=(-.46,0,.27))
            f.loft(shoulder,horn,a,[(.244,.113,.123),(.38,.063,.071),(.481,0,0,-.11)],rotation=(-.46,0,.27))
        # Follow the curled fingers to the hooked nail, in hand space.
        for j in (-1,0,1):
            tip=c+Vector((.018+j*.039,-.149-.01*j,.012*k))*q*bulk
            f.loft('hand'+s,'d1b083',tip,[(-.095,0,0,.019,-.034*k),
                (-.024,.039,.037,.008),(.038,.044,.043)],sides=7)
        # Thicker heel, sole and rolled cuffs on the oversize boots.
        x,y,z=f.p['foot'+s]
        f.loft('foot'+s,INK,(x,0,z),[(0,.161*q,.122*q,.061*q),(.044*q,.188*q,.134*q,.061*q),
            (.116*q,.179*q,.126*q,.052*q),(y+.056*q,.116*q,.109*q)],sides=14)
    finish(f,skin)
    return at,coat


def spines(f,at,clot,horn,tall=1):
    """Swept dorsal plates rise out of the trapezius, staggered across the back."""
    for j in range(-2,3):
        base=at(1.295-abs(j)*.063,-.383,.189*j)
        height=tall*(.497-.046*abs(j)+.026*j)
        turn=(.23*j,0,.37)
        f.loft('torso',clot,base,[(-.12,.176,.124),(.039,.178,.105),(.155,.126,.069)],sides=9,rotation=turn)
        f.loft('torso',horn,base,[(.09,.144,.082),(.21,.105,.052,-.026),
            (height*.78,.054,.03,-.084),(height,0,0,-.17)],sides=8,rotation=turn)


def mandible(f, bone, scar):
    """Expose the infected face under a broken ridge and a split lower jaw."""
    o=f.p['head']
    f.loft('head',scar,o,[(-.204,.12,.166,.197),(-.143,.164,.203,.212),
        (-.047,.139,.194,.201),(.089,.121,.159,.119)],sides=13)
    f.oval('head','311c27',o+Vector((.323,-.013,0)),(.079,.141,.161),sides=13)
    for k in (-1,1):
        turn=(-.31*k,-.48*k,0)
        f.oval('head',scar,o+Vector((.237,.084,k*.201)),(.073,.113,.057),sides=10,rotation=turn)
        f.loft('head',bone,o+Vector((.329,-.13,k*.139)),[(-.052,.052,.049),
            (.013,.043,.039,.023),(.123+.026*k,0,0,.052)],sides=7)
        f.oval('head',bone,o+Vector((.262,.293,k*.128)),(.071,.032,.136),sides=10,rotation=turn)
        for j in range(3):
            loc=o+Vector((.381-.012*j,.075-.008*j,k*(.023+.042*j)))
            f.loft('head',bone,loc,[(-.066-.02*(j%2),0,0,.017),(.016,.023,.023)],sides=6)
    # A single open seam follows the crown down to the damaged temple.
    f.cord('head','722c35',[o+Vector(p) for p in [
        (-.146,.421,-.135),(-.052,.459,-.144),(.022,.467,-.158),
        (.118,.424,-.171),(.196,.367,-.159),(.245,.321,-.149)]],.018)
