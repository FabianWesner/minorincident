"""Officer with high-crowned cap, gold shield and utility vest."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import crop_hair, footwear, dye, cap, utility, neighbor


def design(f):
    neighbor(f,'df9f31','fff3bb',True)
    crop_hair(f)
    dye(f,'273e68','233356','3e2926','282438')
    utility(f,'263655','151e35','c5a15b')
    cap(f,'213a71','161b37',True)
    y=f.p['armR'].y
    f.oval('torso','ebb642',(.157,y-.125,.078),(.014,.047,.034))
    f.oval('torso','ffefc7',(.17,y-.123,.078),(.006,.021,.017))
    f.loft('torso','334f73',(-.147,y-.138,0),[(-.042,.016,.108),(.042,.014,.115)])
    footwear(f,'222238','131b29')


export(__file__,design)
