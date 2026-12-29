"""Fitted street evidence and stylised lookout. Animation markers are
identical to those in the existing scene."""
import math
from . import sockets
from .evacuation import SIDES
from .street_furniture import sack, turned, BLACK, STEEL, WHITE, IVORY, HONEY


def dropped(s):
    sockets.empty('grip',(-.117,.082,.041),s.root)
    sockets.empty('tip',(.417,.082,.041),s.root)
    shaft = turned(s,(0,0,0),[(-.416,.029),(-.401,.041),(-.338,.041),(-.308,.034),
                  (.383,.034),(.406,.032),(.416,.019)],BLACK)
    shaft.location=(0,.082,.041)
    shaft.rotation_euler.y=math.pi/2
    for x in (-.362,-.156,-.137):
        s.tube('binding',(x,.082,.041),.041,.014,HONEY,(0,math.pi/2,0))
    s.tube('cross',(-.224,-.028,.04),.032,.23,BLACK,(math.pi/2,0,0))
    s.tube('cap',(-.224,-.123,.04),.039,.042,STEEL,(math.pi/2,0,0))


def tin(s):
    turned(s,(0,0,0),[(0,.079),(.054,.096),(.47,.096),(.511,.083),(.56,.049)],STEEL)
    s.tube('label',(0,0,.266),.099,.266,BLACK)
    for z in (.176,.357):
        s.tube('stripe',(0,0,z),.101,.022,HONEY)
    s.tube('lid',(0,0,.598),.076,.105,BLACK)
    s.box('tag',(.158,0,.068),(.257,.143,.021),IVORY,angle=.154)
    s.box('print',(.176,.003,.084),(.084,.102,.016),HONEY,angle=.154)


def sentry(s):
    """Stitched bags, crate plinth and swivel silhouette."""
    pivot=s.joint('gun',(0,0,1.06))
    sockets.empty('muzzle',(1.63,0,.15),pivot)
    sockets.empty('gunnerSocket',(-.45,0,.04),s.root)
    for k in SIDES:
        for i in range(3):
            for row in range(2 if i==0 else 3):
                x=-.893+i*.719+.079*(row%2)
                sack(s,(x,k*.923,.142+row*.264),.124*k*(i-1),IVORY if (i+row)%2==0 else 'khaki')
        for row in range(3):
            sack(s,(.907,k*.323,.142+row*.26),k*1.317,'khaki')
    turned(s,(0,0,0),[(0,.4),(.132,.398),(.163,.19),(.897,.117),(1.016,.226)],BLACK)
    s.tube('ring',(0,0,1.006),.243,.076,STEEL)
    s.box('housing',(.027,0,.176),(.803,.32,.271),BLACK,pivot)
    s.box('crest',(.103,0,.364),(.547,.278,.154),'khaki',pivot)
    s.box('guard',(0,0,.451),(.153,.089,.155),STEEL,pivot)
    s.tube('silhouette',(.949,0,.15),.067,1.337,BLACK,(0,math.pi/2,0),pivot)
    for x in (.47,.566,1.536):
        s.tube('trim',(x,0,.15),.089,.091,STEEL,(0,math.pi/2,0),pivot)
    for k in SIDES:
        s.box('back',(-.42,k*.153,.118),(.116,.081,.217),BLACK,pivot)
