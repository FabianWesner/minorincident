"""crawler · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import limb, skull, SKIN, PLUM, MOSS
from responders import finish, LEATHER


def design(f):
    f.section_limit = [15,8,6][f.lod]
    f.oval_limit = [10,6,5][f.lod]
    hip=f.p['hip']
    shoulder=(f.p['armL']+f.p['armR'])*.5
    limb(f,'torso','ebe2c6',hip,shoulder,[(-.07,.72),(.18,.857),(.58,.994),(.91,1.108),(1.135,.91),(1.25,0)],.258)
    limb(f,'torso',LEATHER,hip,shoulder,[(-.094,.826),(.095,.893)],.258)
    limb(f,'torso','a59a69',shoulder,f.p['head'],[(-.41,.844),(.3,1), (1.216,.82)],.148,SKIN)
    f.oval('hip','494059',hip,(.29,.19,.276),rotation=(0,0,.39))
    for k,s in [(-1,'L'),(1,'R')]:
        arm,elbow,hand,leg=['arm'+s,'foreArm'+s,'hand'+s,'leg'+s]
        a,b,c,d=[f.p[j] for j in (arm,elbow,hand,leg)]
        limb(f,leg,'58455e',d,f.p['shin'+s],[(-.19,.836),(.231,1),(.63,.9),(.814,.734),(.96,0)],.146)
        limb(f,arm,MOSS,a,b,[(.22,.96),(.827,.902),(1.067,.817),(1.19,0)],.108,SKIN)
        limb(f,arm,'e8dcbc',a,b,[(-.451,0),(-.273,.941),(.04,1.216),(.606,1.098)],.11)
        limb(f,arm,PLUM,a,b,[(.518,1.146),(.641,1.168)],.11)
        limb(f,elbow,MOSS,b,c,[(-.201,.617),(.041,.978),(.46,1),(.951,.698),(1.066,.539)],.096,SKIN)
        f.oval(hand,MOSS,c+Vector((.037,-.031,0)),(.101,.057,.086),SKIN)
        for i in [-1,0,1]:
            f.oval(hand,MOSS,c+Vector((.129-i*i*.021,-.064,i*.054*k)),(.084,.036,.034),SKIN,8,(0,-.179*i*k,-.072))
        f.oval(hand,MOSS,c+Vector((.037,-.047,-k*.078)),(.037,.038,.071),SKIN,8,(0,.59*k,0))
        f.oval('torso',PLUM,shoulder+Vector((-.069,.159,k*.128)),(.084,.045,.089),rotation=(k*.392,0,.53))
    skull(f,f.p['head']+Vector((.056,-.033,0)),1.126,'884130','worker')
    finish(f,skin='a4a976')


export(__file__, design)
