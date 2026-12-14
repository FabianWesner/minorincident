"""butcher · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from atelier import export
from outbreak import body
from responders import finish, CREAM, GOLD, grip


def design(f):
    q=1.435
    at,coat=body(f,q,.465,'dfb477','573740','653b32','985638','helmet',bulk=1.41,low=.028)
    coat('583741',[(-.443,.92,.075),(-.134,1.043,.064),(.359,1.154,.035),(.871,1.146,.018)])
    coat('9c5841',[(.01,1.171,.056),(.123,1.12,.054)])
    for k in (-1,1):
        f.oval('torso','873d32',at(.923,.292,k*.235),(.068,.232,.078),rotation=(k*.41,-k*.54,.131))
        f.oval('torso',GOLD,at(.731,.369,k*.181),(.041,.045,.045))
        f.oval('head','6e3831',f.p['head']+Vector((.232,-.014,k*.154)),(.117,.109,.116))
    # Folded toque with a compressed band and distinct pleats along the upper edge.
    o=f.p['head']
    f.loft('head',CREAM,o,[(.242,.326,.322),(.399,.319,.334),(.442,.398,.401),(.533,.378,.359),(.616,.166,.126)],sides=15)
    for i in [-2,-1,0,1,2]:
        f.oval('head','ffefcd',o+Vector((.206-.062*i*i,.518-.014*i*i,.141*i)),(.18,.137,.143),rotation=(0,0,-.207))
    for j in range(3):
        f.oval('torso','912637',at(.555-.103*j,.427-.011*j,-.124+.038*j),(.041,.124-.016*j,.103-.018*j))
    grip(f,'handR',q,'b5c5b9',True)
    finish(f,skin='acc69a',gloves='51323c')


export(__file__, design)
