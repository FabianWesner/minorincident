"""Mountable lamp."""
import json
import math
from . import colliders, palette
from .l6_metro import anchor


def flashlight(s):
    dark,red,metal='uiDark','survivorRed','sidewalk'
    # Lens faces +X. Ground touch at Z=0; hand socket is on the rear grip.
    for name,x,r,depth,token in [('grip',-.035,.037,.20,dark),('head',.09,.062,.08,metal),('bezel',.133,.065,.024,red),('tail',-.146,.041,.035,red),('neck',.039,.045,.026,red)]:
        s.tube(name,(x,0,.065),r,depth,token,rot=(0,math.pi/2,0),sides=(24,12,8))
    lens=s.tube('lens',(.147,0,.065),.054,.006,dark,rot=(0,math.pi/2,0),sides=(24,12,8))
    lens.data.materials.clear();lens.data.materials.append(palette.mat('picketWhite',True))
    s.box('switch',(-.02,0,.106),(.045,.025,.014),red,d=1)
    for x in (-.09,-.065,-.04,-.015,.01):
        s.tube('gripRing',(x,0,.065),.04,.007,dark,rot=(0,math.pi/2,0),sides=(20,10,6),d=0)
    anchor(s,'handMountSocket',(-.055,0,.065),attachment='weaponSocketR')
    anchor(s,'weaponMountSocket',(-.035,0,.02),clearance=[.32,.13,.13])
    light=anchor(s,'light:flashlight',(.152,0,.065))
    light.rotation_euler=(0,-math.pi/2,0)
    light['ss_light']=json.dumps(dict(type='spot',color='light_led_white',intensity=4,range=18,angle=35,pool=True,beam='strong',reflect=True,shadow='hero',heroPriority=3,flicker='none',animation=None,powerGroup='self',breakable=False,emissiveNodes=['body_emi_picketWhite']))
    colliders.cuboid('body',(.31,.13,.13),(-.005,0,.065),s.root)
    s.physics('light',.35,sound='prop.metal-light')
