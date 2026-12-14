"""L3 civic frontage recipes. Explicit complete solids at each distance tier.

The shelter retains the existing author's width-to-forward rotation and 1.23
width factor. Decay changes glazing/dressing, never the roof, feet or origin.
"""
import argparse
import json
import math
import sys
from pathlib import Path
import bpy
from mathutils import Matrix
from . import palette, sockets, colliders, export, ao
from .rescue_assets import Scene
from .precinct import station


def lettering(s, label, pos, size, token='picketWhite', parent=None, side=1, resolution=1):
    bpy.ops.object.text_add(location=pos)
    obj = bpy.context.object
    obj.name = 'sign_' + label
    obj.data.body = label
    obj.data.size = size
    obj.data.align_x = 'CENTER'
    obj.data.align_y = 'CENTER'
    obj.data.resolution_u = resolution
    # Local horizontal +Y, up +Z, outward +X.
    obj.rotation_euler = Matrix(((0,0,side),(side,0,0),(0,1,0))).to_euler()
    obj.data.materials.append(palette.mat(token))
    bpy.ops.object.convert(target='MESH')
    obj.parent = parent or s.body
    return obj


def shelter(s, decay):
    L=s.lod
    roof=s.joint('roof');sockets.empty('interior',parent=s.root)
    # Same closed roof cross-section as integrated base, sampled explicitly.
    def arch(name,x0,x1,token,thick=.12,lift=0):
        count=[24,12,8][L];vs=[]
        for x in (x0,x1):
            for lower in (False,True):
                for i in range(count+1):
                    y=-.92+1.84*i/count
                    vs.append((x,y,2.25+.4*math.sin(math.pi*i/count)+lift-(thick if lower else 0)))
        n=count+1;fs=[]
        for i in range(count):fs.extend([(i,i+1,2*n+i+1,2*n+i),(n+i,3*n+i,3*n+i+1,n+i+1),(i,n+i,n+i+1,i+1),(2*n+i,2*n+i+1,3*n+i+1,3*n+i)])
        fs.extend([(0,2*n,3*n,n),(count,n+count,3*n+count,2*n+count)])
        obj=s.mesh(name,vs,fs,token);obj.parent=roof
    arch('canopy',-1.95,1.95,'asphalt')
    for x in (-1.9,-.63,.63,1.9):arch('archBand',x-.055,x+.055,'woodWarm',.17,.025)
    for y in (-.9,.9):s.box('roofLip',(0,y,2.20),(4.04,.16,.20),'asphalt',roof)
    # Original splice plates define the exact base AABB, retained at every tier.
    for x in (-1.9,-.63,.63,1.9):
        for y in (-.985,.985):
            s.box('roofSplice',(x,y,2.20),(.19,.035,.19),'asphalt',roof)
            s.box('spliceBoss',(x,y+(.024 if y>0 else -.024),2.20),(.052,.0234,.052),'asphalt',roof)
    for x in (-1.78,1.78):
        for y in (-.76,.76):
            s.box('post',(x,y,1.12),(.19,.19,2.24),'asphalt')
            s.box('foot',(x,y,.024),(.39,.39,.048),'woodWarm')
        for z in (.4,2):s.box('posterEdge',(x,0,z),(.23,1.38,.095),'uiDark')
        s.box('posterFrame',(x,0,1.2),(.16,1.32,1.66),'woodWarm')
        if decay=='w3' and x>0:
            # Torn side pane: closed remnant volume, with a wide missing region.
            outline=[(-.57,.46),(.57,.46),(.57,1.94),(.20,1.94),(.35,1.66),(.10,1.40),(.26,1.10),(-.15,.90),(-.57,1.03)]
            vs=[(xx,y,z) for xx in (x-.09,x+.09) for y,z in outline];n=len(outline)
            fs=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
            s.mesh('tornSidePane',vs,fs,'picketWhite')
        else:s.box('posterBoard',(x,0,1.2),(.18,1.14,1.48),'asphalt' if x<0 else 'picketWhite')
    for z in (.30,1.90):s.box('rearRail',(0,.76,z),(3.58,.13,.14),'uiDark')
    for y in (-.30,-.08,.14):s.box('benchSeat',(0,y,.57),(2.62,.20,.13),'woodWarm')
    for z in (.85,1.10,1.35):
        obj=s.box('benchBack',(0,.30,z),(2.62,.14,.20),'woodWarm');obj.rotation_euler.x=math.radians(-8)
    for x in (-1,1):
        for y in (-.29,.30):
            obj=s.box('benchLeg',(x,y,.28),(.13,.15,.49),'uiDark');obj.rotation_euler.x=math.radians(18 if y<0 else -18)
            s.box('benchFoot',(x,y,.035),(.25,.23,.07),'woodWarm')
        s.box('benchCross',(x,0,.48),(.16,.76,.13),'uiDark')
        s.box('benchSupport',(x,.34,.90),(.14,.15,.98),'uiDark')
    for side in (-1,1):
        lettering(s,'STILL HERE',(-1.78+side*.104,0,1.52),.20,'schoolBusYellow',side=side)
        # Map blocks are solid proud panels; fewer blocks at distance.
        for row in range(2 if L==2 else 3):
            for col in range(2):
                if decay=='w3' and row>0:continue
                s.box('mapBlock',(1.78+side*.104,-.28+col*.56,.78+row*.30),(.012,.43,.22),'backpackTeal' if col else 'schoolBusYellow')
    if decay:
        # Jagged closed remnant profiles surround real missing-pane space.
        for index,(x0,x1) in enumerate([(-1.70,-.65),(-.57,.57),(.65,1.70)]):
            outline=[(x0,.76,.38),(x1,.76,.38),(x1,.76,1.82),(x0,.76,1.82)] if decay=='w2' and index<2 else [(x0,.76,1.82),(x1,.76,1.82),(x1,.76,1.45),(x1-.23,.76,1.60),(x1-.40,.76,1.38),(x0+.15,.76,1.62),(x0,.76,1.48)]
            vs=outline+[(x,y+.026,z) for x,y,z in outline];n=len(outline)
            fs=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
            s.mesh('smashedGlazing',vs,fs,'picketWhite')
        if decay=='w2':
            for z in (.83,1.55):
                obj=s.box('boardedPoster',(-1.895,0,z),(.055,1.38,.16),'woodWarm');obj.rotation_euler.x=.22
            s.box('abandonedBag',(.42,-.49,.24),(.48,.32,.48),'backpackTeal')
            s.box('bagPocket',(.42,-.67,.22),(.30,.04,.27),'schoolBusYellow')
            s.box('abandonedParcel',(.96,-.50,.22),(.43,.38,.44),'woodWarm')
        else:
            s.box('broadSideSoot',(-1.885,-.20,1.16),(.025,.70,1.24),'uiDark')
            s.box('charredPoster',(1.88,-.32,.68),(.024,.36,.42),'uiDark')
            s.box('benchSoot',(.76,.21,1.06),(.61,.045,.70),'uiDark')
            s.box('roofScorch',(1.28,.10,2.645),(.56,.40,.02),'asphalt',roof)
            # Damaged route sign tilts locally, not the whole shelter.
            obj=s.box('tornRouteSign',(1.90,-.10,1.62),(.025,.70,.34),'schoolBusYellow');obj.rotation_euler.x=-.35
            if L<2:
                s.box('discardedBoard',(.80,-.52,.06),(.75,.13,.10),'woodWarm',angle=.25)
    # Preserve the source rotation, exact feet and roof footprint. No AABB fitting.
    transform=Matrix.Rotation(math.pi/2,4,'Z')@Matrix.Diagonal((1.23,1,1,1))
    bpy.context.view_layer.update()
    for obj in s.root.children_recursive:
        if obj.type=='MESH':obj.matrix_world=transform@obj.matrix_world
    s.physics()
    for name,pos in [('entranceSocket',(.94,0,0)),('benchSocket',(0,0,.57)),('navSocket',(1.1,0,0))]:sockets.empty(name,pos,s.root)
    for y in (-2.1894,2.1894):colliders.cuboid('end'+str(y),(.3,.24,2.24),(0,y,1.12),s.root)
    colliders.cuboid('bench',(.8,3.23,1.35),(-.10,0,.675),s.root)
    s.root['decay']=decay or 'w0'
    return s


def facade(s):
    from .burned_ruins import generic
    return generic(s)


def finish(s,path):
    export.merge_by_material(s.root,s.protected)
    bpy.context.view_layer.update()
    meshes=[o for o in s.root.children_recursive if o.type=='MESH']
    if hasattr(s,'finish_normals'):
        s.finish_normals(meshes)
    points=[o.matrix_world@v.co for o in meshes for v in o.data.vertices]
    low=[min(v[k] for v in points) for k in range(3)];high=[max(v[k] for v in points) for k in range(3)]
    # Forward is measured from the centre of the bounds. A long crossarm
    # can put that centre outside the base of its pole.
    front_y = (low[1]+high[1])/2 if getattr(s,'asymmetric_front',False) else 0
    sockets.empty('front',(high[0],front_y,0),s.root)
    if 'ss_physics' in s.root:
        physics=json.loads(s.root['ss_physics'])
        physics['centerOfMass']=[(low[0]+high[0])/2,(low[2]+high[2])/2,-(low[1]+high[1])/2]
        s.root['ss_physics']=json.dumps(physics)
    ao.bake_all(meshes,16)
    for obj in meshes:
        # Palette-driven brick, glass and roof detail need a stable token. AO
        # on the raised frames and mouldings still grounds them on these panels.
        if obj.active_material.name in getattr(s, 'surface_keys', ()):
            obj.data.color_attributes.remove(obj.data.color_attributes['ao'])
            continue
        for color in obj.data.color_attributes['ao'].data:color.color=tuple(.55+.45*c for c in color.color[:3])+(1,)
    export.glb(s.root,path)
    for obj in meshes:obj.data.calc_loop_triangles()
    triangles=sum(len(o.data.loop_triangles) for o in meshes)
    manifest = Path(__file__).resolve().parents[3] / 'src/assets/manifest.json'
    spec = next(d for d in json.loads(manifest.read_text()) if d['id']==s.asset)
    budget = spec['budget']
    lod = 'lod'+str(s.lod)
    cap = spec.get('authoredLodTriangles',{}).get(lod,budget['triangles'])
    assert triangles<=cap,(s.asset,s.lod,triangles,cap)
    # Each independently powered assembly has to keep its own light node.
    assert len(meshes)<=budget['drawCalls'],(s.asset,s.lod,len(meshes),budget['drawCalls'])
    return {'triangles':triangles,'draws':len(meshes),'materials':len({m.name for o in meshes for m in o.data.materials}),'bytes':Path(path).stat().st_size,'dimensions':{'x':high[0]-low[0],'y':high[2]-low[2],'z':high[1]-low[1],'tolerance':.015}}


def run(asset,source,default_decay=None,*,recipe=None,physics=True):
    parser=argparse.ArgumentParser();parser.add_argument('--glb',required=True);parser.add_argument('--quality',default='high');parser.add_argument('--decay',default=default_decay);parser.add_argument('--distance-tier',type=int,choices=(0,1,2))
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    directory=Path(source).resolve().parent
    if asset=='bld.bus-stop' and directory.name!=asset:directory=directory.parent/asset
    suffix='.'+args.decay if args.decay else ''
    stats={}
    for lod in ((args.distance_tier,) if args.distance_tier is not None else (0,1,2)):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene=Scene(asset,lod)
        if recipe:
            scene.decay = args.decay
            recipe(scene)
            if physics:
                scene.physics()
        elif asset == 'bld.police-station':
            station(scene)
        elif asset == 'bld.bus-stop':
            shelter(scene,args.decay)
        else:
            facade(scene)
        path=directory/('model'+suffix+('' if lod==0 else '.lod'+str(lod))+'.glb')
        stats['lod'+str(lod)]=finish(scene,path)
        if lod==(args.distance_tier or 0):
            import shutil
            output=Path(args.glb).resolve();output.parent.mkdir(parents=True,exist_ok=True)
            if output!=path:shutil.copyfile(path,output)
    (directory/('lod-stats'+suffix+'.json')).write_text(json.dumps(stats,indent=2)+'\n')
