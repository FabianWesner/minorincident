"""A structured uniform, gold shield and sewn sleeve badges."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, neighbor


def design(f):
    neighbor(f,'173759','f8bb48',True)
    h,y=f.p["armR"].y,f.p['head'].y+.135
    w=f.p['hip'].y
    f.cord('torso','975336',[(-.029,h+.039,.122),(-.11,h-.021,.078),(-.136,h-.127,0),(-.104,h-.217,-.113)],.024)
    f.loft('head','efb846',(.233,y+.182,0),[(-.057,0,0),(-.02,.011,.048),(.046,.012,.048),(.052,0,0)],-21,8)
    f.oval('head','a46939',(.245,y+.189,0),(.008,.022,.021),-21,8)
    f.oval('head','866c60',(.069,y-.146,0),(.108,.058,.149),-5,10)
    for name,k in [('L',-1),('R',1)]:
        f.oval('head','765c51',(.107,y-.106,.12*k),(.063,.068,.071),-5,8,(k*.44,k*.29,0))
        f.oval('head','765c51',(.084,y-.049,k*.167),(.052,.098,.031),-5,8)
        f.oval('head','775244',(.191,y-.068,k*.048),(.017,.014,.049),-5,8,(k*.155,k*.281,0))
        arm='arm'+name
        p=f.p[arm].lerp(f.p['foreArm'+name],.33)
        f.oval(arm,'e9b847',(p.x,p.y,p.z+.078*k),(.047,.054,.013),sides=10)
        f.oval(arm,'21435b',(p.x,p.y,p.z+.087*k),(.036,.043,.012),sides=10)
        f.bead('torso','131e34',(.064,w+.027,.194*k),(.031,w+.14,.197*k),.054,.058)
        f.bead('torso','896135',(.069,w+.11,.214*k),(.014,w+.11,.248*k),.014)
        f.bead('torso','fbdb7e',(-.093,h-.089,k*.178),(-.126,h-.103,k*.109),.013)


export(__file__,design)
