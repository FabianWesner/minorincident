"""Destroyed defensive line: explicit authored recipes at 1500/600/200 caps."""
import sys
import shutil
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools/blender'))
from sslib.army_core import Army, build_set

HERE=Path(__file__).resolve().parent

def sandbag(s, x, y, z, width, depth, h, pigment):
    # A pinched gusset on each end, with the belly sitting over the course below.
    ends = ((-1,-.60),(-.86,-1),(.86,-1),(1,-.58),(1,.57),(.82,1),(-.81,1),(-1,.62))
    layers = ((0,.84),(.46,1),(.88,.9),(1,.66)) if not s.lod else ((0,.93),(1,.84))
    s.loft('filled hessian', [[(x+a*width*k/2, y+b*depth*k/2, z+d*h) for a,b in ends]
                              for d,k in layers], pigment)


def boom(s):
    s.box('drive casing',(-2.575,1.1,.56),(.51,.55,1.12),'schoolBusYellow',bevel=.047)
    s.box('cap',(-2.575,1.1,1.155),(.54,.56,.09),'uiDark',bevel=.014)
    s.box('skirt',(-2.575,1.1,.081),(.59,.62,.162),'uiDark',bevel=.006)
    s.box('bent signal arm',(-1.345,.746,.564),(2.55,.137,.16),'picketWhite',rot=(0,.34,-.16),bevel=.009)
    if s.lod==2:
        return
    s.cyl('clutch',(-2.54,.851,1),.161,.23,'uiDark',axis='Y',seg=10)
    s.cyl('boss',(-2.54,.716,1),.096,.04,'silver',axis='Y',seg=8)
    for i in range(-2,3):
        s.box('reflector',(-1.345+i*.447,.746-i*.072,.564-i*.16),(.236,.15,.174),
              'survivorRed',rot=(0,.34,-.16),bevel=0)
    if not s.lod:
        for i in range(5):
            s.box('vent',(-2.574,.817,.31+.057*i),(.327,.03,.021),'uiDark',bevel=0)


def roadblock(s):
    # A concrete shoe and the sheared fragment use the same footing and section.
    profile=[(-2,0),(-2,.16),(-1.74,.44),(-1.72,.62),(-1.19,.62),(-1.16,.44),(-.9,.16),(-.9,0)]
    s.extrude_yz('cast base',profile,-2.65,-.35,'sidewalk')
    s.extrude_yz('fracture',[(y*.6-.69,z*.61) for y,z in profile],.24,.84,'sidewalk')
    s.box('warning rail',(-1.58,-1.449,.717),(2.17,.47,.2),'schoolBusYellow',rot=(0,.067,0),bevel=.015)
    if s.lod<2:
        for i in range(-2,3):
            s.box('diagonal ink',(-1.58+i*.383,-1.449,.717-i*.0257),(.167,.51,.216),
                  'uiDark',rot=(0,.067,.36),bevel=0)
    if not s.lod:
        for x in (-2.22,-.91):
            s.tube('tie',[(x-.068,-1.049,.232),(x-.067,-1.049,.381),
                          (x+.067,-1.049,.38),(x+.067,-1.049,.224)],.018,'oliveSeam')


def recipe(s):
    s.owner('body')
    s.socket('gateArm',(-2.5,1,1.0))
    s.socket('hmgPosition',(.5,1.05,.5))
    s.socket('braceSlot',(0,-1.7,.5))
    s.socket('front',(2.70,0,1))
    s.ao_floor=.22
    boom(s)
    roadblock(s)
    if s.lod==2:
        sandbag(s,1.31,1.23,.0,2.77,1.30,.411,'khakiSeam')
        sandbag(s,1.55,1.46,.4,1.98,.93,.26,'khakiLight')
    else:
        for i in range(3):
            for j in range(2):
                sandbag(s,.433+i*.88,.87+j*.602,0,.927,.625,.334,'khakiLight' if i==j else 'khakiSeam')
        for x in (.88,1.78):
            sandbag(s,x,1.546,.312,.967,.655,.285,'khakiLight')
        if not s.lod:
            s.cyl('fallen marker',(.118,-.27,.206),.207,.522,'policeBlue',axis='X',seg=12)
            for x in (-.123,.351):
                s.cyl('marker bands',(x,-.27,.206),.21,.041,'silver',axis='X',seg=12)
            for i in range(4):
                s.box('loose paver',(-.25+i*.174,-1.18+i*.105,.063),(.14,.155,.126),
                      'woodWarm',rot=(0,0,i*.8),bevel=0)
    s.physics('fixed',0,'prop.metal-heavy',False,(0,.5,0))
    s.collider('line',(2.3,1.1,.62),(-1.50,-1.45,.31))
    s.collider('gateMotor',(.55,.55,1.2),(-2.60,1.10,.60))
    s.collider('brokenEnd',(.60,.66,.38),(.54,-1.57,.19))
    s.collider('nest',(2.66,1.18,.46),(1.30,1.16,.23))

if '--distance-tier' in sys.argv:
    tier=int(sys.argv[sys.argv.index('--distance-tier')+1])
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=Army('decay.abandoned-checkpoint',tier);recipe(s)
    s.finish(Path(sys.argv[sys.argv.index('--glb')+1]))
else:
    stats=build_set('decay.abandoned-checkpoint',HERE,recipe)
    output=Path(sys.argv[sys.argv.index('--glb')+1]).resolve()
    if output!=HERE/'model.glb':shutil.copyfile(HERE/'model.glb',output)
