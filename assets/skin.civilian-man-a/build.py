"""Swept quiff, orange polo crest, cargo pockets and everyday watch."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, neighbor


def design(f):
    neighbor(f,'153f60','ffc457')
    h,y=f.p['armR'].y,f.p['head'].y+.135
    for i in range(2):
        f.bead('torso','f4dbb0',(-.123,h-.112-i*.042,-.067),(-.123,h-.112-i*.042,.067),.011)
    f.oval('torso','ef8234',(.116,h-.104,-.098),(.013,.032,.031),sides=8)
    for i in range(3):
        f.oval('head','653727',(.107-.057*i,y+.177,.012),(.087,.087,.201-i*.014),-2,12,(-.257,.318,.041))
    for name,k in [('L',-1),('R',1)]:
        a,b=f.p['leg'+name],f.p['shin'+name]
        p=a.lerp(b,.482)
        f.oval('leg'+name,'bd9662',(p.x,p.y,p.z+.078*k),(.071,.077,.027),-3,8)
        f.bead('leg'+name,'69432c',(p.x-.056,p.y+.043,p.z+.103*k),(p.x+.056,p.y+.043,p.z+.103*k),.011,role=-3)
    p=f.p['foreArmL'].lerp(f.p['handL'],.838)
    f.oval('foreArmL','ffd474',(p.x,p.y,p.z-.055),(.036,.036,.012),sides=8)
    f.oval('foreArmL','203d50',(p.x,p.y,p.z-.063),(.028,.028,.011),sides=8)


if __name__ != 'pattern':
    export(__file__,design)
