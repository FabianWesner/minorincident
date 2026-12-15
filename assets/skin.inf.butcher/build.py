"""butcher · campaign outbreak."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from mathutils import Vector
from outbreak import export, body, lettering
from responders import finish, CREAM, GOLD, grip


def design(f):
    q=1.435
    at,coat=body(f,q,.465,'634142','573740','653b32','985638','helmet',bulk=1.41,low=.028)
    coat('ffe5ce',[(-.443,.92,.075),(-.134,1.043,.064),(.359,1.154,.035),(.871,1.146,.018)])
    coat('9c5841',[(.01,1.171,.056),(.123,1.12,.054)])
    for k in (-1,1):
        f.oval('torso','873d32',at(.923,.292,k*.235),(.068,.232,.078),rotation=(k*.41,-k*.54,.131))
        f.oval('torso',GOLD,at(.731,.369,k*.181),(.041,.045,.045))
        f.oval('head','6e3831',f.p['head']+Vector((.232,-.014,k*.154)),(.117,.109,.116))
    o=f.p['head']
    f.loft('head','574355',o,[(.235,.337,.329),(.378,.339,.321),(.486,.253,.254),(.53,0,0)],sides=15)
    f.oval('head',CREAM,o+Vector((.277,.369,0)),(.082,.131,.224),sides=14)
    f.oval('head','3b3042',o+Vector((.302,.237,0)),(.226,.034,.298),sides=14)
    lettering(f,'head','MEAT',o+Vector((.36,.355,0)),.023,'731d17')
    for j in range(3):
        f.oval('torso','912637',at(.48-.157*j,.435-.005*j,-.152+.041*j),(.041,.124-.016*j,.103-.018*j))
    grip(f,'handR',q,'b5c5b9',True)
    finish(f,skin='e6a18b',gloves='51323c')


export(__file__, design)
