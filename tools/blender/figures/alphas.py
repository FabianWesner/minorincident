"""Shared hulking anatomy over the two distinct Alpha rest skeletons."""
from mathutils import Vector
from outbreak import INK, body, limb
from responders import finish, growth


def build(f, skin, cloth, hair, clot, horn, *, helmet=False, mega=False, sleeves=None):
    q,width,bulk,low=(1.68,.584,1.77,.028) if mega else (1.51,.467,1.42,.009)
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
        f.oval(shoulder,cloth,a+Vector((.056,.042,k*.024))*q,(r*1.126,r*1.032,r*1.124),sides=14)
        limb(f,joint,skin,b,c,[(-.13,.436),(.097,.941),(.384,.994),(.83,.677),(1.039,.567)],r)
        limb(f,joint,INK,b,c,[(.606,.894),(.783,.812)],r)
        if mega or k==-1:
            growth(f,shoulder,a+Vector((0,.112,k*.079))*q, .083*q,clot,horn)
        if mega or k==1:
            growth(f,joint,b.lerp(c,.367)+Vector((.053,.052,k*.084))*q,.062*q,clot,horn)
        # Thicker heel, sole and rolled cuffs on the oversize boots.
        x,y,z=f.p['foot'+s]
        f.loft('foot'+s,INK,(x,0,z),[(0,.161*q,.122*q,.061*q),(.044*q,.188*q,.134*q,.061*q),
            (.116*q,.179*q,.126*q,.052*q),(y+.056*q,.116*q,.109*q)],sides=14)
    finish(f,skin)
    return at,coat


def spines(f,at,clot,horn,tall=1):
    for j in [-2,-1,0,1,2]:
        base=at(1.439-abs(j)*.058,-.453,.216*j)
        r=.19-.017*abs(j)
        f.oval('torso',clot,base,(r*1.41,r*1.083,r*1.041))
        f.loft('torso',horn,base,[(h*r*tall,x*r,z*r,dx*r) for h,x,z,dx in [
            (.25,.942,.921,0),(.807,.691,.594,-.213),(1.413,.51,.41,-.49),
            (2.064-.211*abs(j),0,0,-.549)]],sides=9,rotation=(.29*j,0,.127))
    for i in [0,1]:
        growth(f,'torso',at(1.066-i*.315,-.593+.08*i,.038*(i-1)),.169-i*.025,clot,horn)


def mask(f, ivory, dark):
    o=f.p['head']
    f.oval('head',dark,o+Vector((.008,.192,0)),(.424,.393,.407),sides=14)
    f.oval('head',ivory,o+Vector((.194,.392,0)),(.263,.243,.353),sides=15)
    for k in (-1,1):
        turn=(k*-.39,-k*.43,0)
        f.oval('head',ivory,o+Vector((.319,.301,k*.169)),(.076,.064,.198),sides=11,rotation=turn)
        f.oval('head',ivory,o+Vector((.239,.041,k*.249)),(.108,.131,.091),sides=10,rotation=turn)
        f.loft('head',ivory,o+Vector((.329,.031,k*.183)),[(-.186,0,0,.082),(-.109,.033,.036,.052),
            (.021,.061,.052),(.077,.071,.061)],sides=8)
        f.loft('head',ivory,o+Vector((.178,.481,k*.203)),[(0,.098,.091),(.122,.075,.069,-.041),(.226,0,0,-.103)],sides=9,rotation=(.51*k,0,.29))
        f.oval('head',dark,o+Vector((.186,.477,k*.216)),(.092,.123,.114))
    f.oval('head',dark,o+Vector((.407,.419,0)),(.037,.129,.054),rotation=(0,0,.296))
