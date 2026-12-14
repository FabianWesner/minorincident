"""Little backpack, striped tee, red rosette and soft curls."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import footwear, sides, dye


def design(f, brother=False):
    # Keep the head large and the shoes broad. Narrow the sleeves and waist
    # about their own pivots so the much shorter arms can pass the trunk.
    for i,owner in enumerate(f.owner):
        joint=f.names[owner]
        if joint.startswith(('grove','head')): continue
        a=f.p[joint]
        x,y,z=f.verts[i]
        scale=.79 if joint.startswith(('leg','shin','foot')) else .82
        f.verts[i]=(a.x+(x-a.x)*scale,y,a.z+(z-a.z)*scale)
    # Keep the shorts under the shirt, with bare knees and crew socks.
    for i,owner in enumerate(f.owner):
        joint=f.names[owner]
        if f.roles[i]==-3 and joint.startswith(('leg','shin')) and f.verts[i][1]<.355:
            f.roles[i]=-1
            f.colors[i*3:i*3+3]=[1,.49,.234]
    # Protected characters have no infected expression or torn overlay.
    f.faces=[face for face in f.faces if all(f.roles[i] not in (-20,-24) for i in face)]
    dye(f,'e33738' if brother else 'f9eed1','28436d' if brother else '3c5361','592e1d' if brother else '72432c')
    h=f.p['armR'].y
    f.loft('torso','256caa' if brother else 'ce3b36',(-.115,h,0),[(-.21,.028,.057),(-.193,.084,.124),
        (-.06,.091,.139),(.013,.066,.107),(.043,0,0)])
    for side,k in sides:
        f.loft('torso','173554' if brother else 'd34637',(0,h,.08*k),[(-.163,.015,.022,.092),(-.067,.016,.024,.094),(.01,.022,.025,.077),(.041,.065,.028,.022),(.056,.026,.022)])
        f.loft('shin'+side,'fff4d8',f.p['foot'+side],[(.011,.062,.059),(.079,.063,.06),(.093,.066,.061)])
        f.oval('arm'+side,'225389',f.p['arm'+side],(.077,.071,.074))
        f.oval('foot'+side,'d64035',f.p['foot'+side],(.082,.074,.071))
        for j in range(3):
            f.oval('head','723e28',(.119-.062*j,h+.365,.085*k),(.082,.077,.102),-21)
    f.oval('torso','fff4e3' if brother else 'f0543b',(.112,h-.085,0),(.011,.042,.049))
    f.oval('torso','ffb739',(.121,h-.083,0),(.009,.027,.032))
    footwear(f,'172744' if brother else 'eb4532','fff0d6')


if __name__ != 'pattern':
    export(__file__,design)
