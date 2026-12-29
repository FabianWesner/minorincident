"""Three infected shepherds on one contact rig. All colours occupy the same
rings so a middle distance pack can share a pose and palette draw."""
from mathutils import Vector
from outbreak import INK, PLUM, IVORY, limb


def shepherd(f, coat):
    fur, mask, sock, saddle = {
        'brown': ('bf6b37','502e33','f3bf80','663037'),
        'black': ('433d55','231e32','c58862','2a233c'),
        'cream': ('e4b372','9e5639','ffe4b2','bf6c38'),
    }[coat]
    f.section_limit = [14,9,7][f.lod]
    f.oval_limit = [10,7,5][f.lod]
    oval = f.oval
    oval('body',fur,(-.052,.511,0),(.427,.162,.148),sides=14)
    oval('body',fur,(.143,.515,0),(.239,.222,.192),rotation=(0,0,.2),sides=13)
    oval('body',sock,(.234,.461,0),(.148,.169,.164),rotation=(0,0,-.331))
    oval('body',saddle,(-.071,.613,0),(.368,.105,.147),rotation=(0,0,.05),sides=14)
    oval('body',fur,(-.315,.517,0),(.184,.164,.155),sides=12)
    # The ruff breaks the top line, visible to a player behind the pack.
    oval('neck',fur,(.289,.641,0),(.237,.184,.198),rotation=(0,0,.626),sides=14)
    oval('neck',mask,(.306,.642,0),(.081,.194,.207),rotation=(0,0,.52))
    oval('neck',PLUM,(.215,.76,0),(.152,.091,.156),rotation=(0,0,.23))
    for j in [-1,0,1]:
        f.loft('neck','b63d39' if j else 'e85b3e',(.21+.025*j*j,.806,.071*j),[
          (-.052,.096,.061),(.013,.079,.053),(.052-.015*j*j,.047,.034,-.047),
          (.072-.013*j*j,0,0,-.115,.019*j)],sides=8)
    # Strong brush with one continuous sweep from the tail pivot.
    f.loft('tail',fur,(-.445,.59,0),[(-.052,.043,.051,.041),(.012,.065,.067),
        (.092,.083,.074,-.106),(.178,.069,.061,-.178),(.239,.043,.04,-.209)],sides=11)
    f.loft('tail',sock,(-.653,.824,0),[(-.027,.049,.048,.01),(.021,.041,.039),
        (.072,.026,.026,-.009),(.114,0,0,-.033)],sides=10)
    oval('head',fur,(.478,.755,0),(.208,.19,.199),sides=14)
    oval('head',mask,(.553,.798,0),(.15,.128,.176),sides=13)
    for k,s in [(-1,'L'),(1,'R')]:
        # Ear rims and a darker inset face forward at a slight splay.
        base=(.407,.871,k*.118)
        f.loft('head',mask,base,[(-.054,.084,.085),(.012,.071,.074),
          (.097,.046,.048,-.033,.032*k),(.183,0,0,-.101,.061*k)],sides=12)
        f.loft('head','a45050',base,[(-.006,.034,.051,.046),(.045,.024,.044,.036,.014*k),
          (.141,0,0,-.057,.05*k)],sides=9)
        oval('head',fur,(.52,.715,k*.137),(.123,.091,.08),rotation=(k*.18,-.22*k,.333))
        for j in range(2):
            f.loft('head',sock if not j else fur,(.453-.08*j,.722,k*.169),
              [(-.124,0,0,-.086,k*.057),(-.046,.072,.054),(.045,.063,.048),(.088,0,0)],sides=9)
        turn=(-.29*k,-.596*k,0)
        oval('head',INK,(.611,.793,k*.112),(.06,.064,.055),sides=12,rotation=turn)
        oval('head','ff3c18',(.631,.793,k*.129),(.052,.05,.043),2,11,turn)
        oval('head','ffde76',(.675,.805,k*.144),(.012,.019,.016),sides=8)
        oval('head',mask,(.599,.847,k*.108),(.064,.029,.084),sides=11,rotation=(-.44*k,-.566*k,0))
        oval('head',sock,(.681,.72,k*.057),(.112,.065,.063),sides=11)
        # Muscle mass follows the upper link. The boots and grouped toes
        # stay on the original paw chain throughout the spring.
        for front in (True,False):
            top,mid,paw=[p+s for p in (('legF','foreArm','pawF') if front else ('legB','shin','pawB'))]
            a,b,c=f.p[top],f.p[mid],f.p[paw]
            limb(f,top,fur,a,b,[(-.65,0),(-.367,.83),(.046,1.05),(.48,.97),(.971,.597),(1.19,.373)],.103 if front else .119)
            oval(mid,fur,b,(.065,.069,.058),sides=9)
            limb(f,mid,fur,b,c,[(-.11,.82),(.032,1),(.41,.78),(.724,.625),(.956,.677)],.061)
            limb(f,mid,sock,b,c,[(.57,.79),(.742,.756),(.998,.95),(1.075,.68)],.054)
            oval(paw,sock,(c.x+.021,.055,c.z),(.086,.054,.072),sides=10)
            for j in (-1,0,1):
                oval(paw,sock,(c.x+.083-.015*j*j,.035,c.z+.039*j),(.047,.034,.031),sides=8)
        f.loft('head',IVORY,(.729,.687,k*.084),[(-.083,0,0,.011),(-.031,.016,.017),(.016,.022,.021)],sides=8)
        oval('jaw',IVORY,(.716,.646,k*.069),(.014,.028,.013),sides=8)
    oval('head',INK,(.687,.68,0),(.102,.035,.099),sides=11)
    oval('head',INK,(.764,.759,0),(.057,.044,.079),sides=12)
    oval('head','776171',(.805,.775,-.012),(.011,.013,.024),sides=8)
    oval('jaw',mask,(.667,.611,0),(.133,.055,.098),sides=11)
    oval('jaw',PLUM,(.684,.644,0),(.102,.031,.087))
    oval('jaw','e8626c',(.731,.653,0),(.052,.019,.063))
