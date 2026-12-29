"""Ticket halls and keeper pavilions. The zoo passage runs along X."""
import argparse
import json
import math
import sys
import bpy
from pathlib import Path
from . import export, sockets, ao
from .street_frontages import lettering
from .rescue_assets import Scene
from . import colliders
from .grounds import PINE, CEDAR, GREEN, STONE, GOLD, SIDES

LAMP='windowGlow'
RED='brick'


def plaque(s, label, y, z, size, side=1):
    if s.lod==2:
        return
    ob=lettering(s,label,(0,y,z),size,STONE)
    ob.rotation_euler.z+=side*math.pi/2


def hips(s, parent, x, y, w, d, z, h, tile):
    """Hipped roof with folded standing seams and exposed copper fascia."""
    top=(w-min(w,d)*.78)*.5
    rim=[(x+u*w*.5,y+v*d*.5,z) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))]
    peak=[(x+k*top,y,z+h) for k in SIDES]
    roof=s.mesh('slopes',rim+peak,[(3,2,1,0),(0,1,5,4),(1,2,5),(2,3,4,5),(3,0,4)],tile)
    roof.parent=parent
    s.box('ridge',(x,y,z+h),(2*top+.163,.145,.09),PINE,parent)
    s.box('fascia',(x,y,z-.063),(w,d,.145),PINE,parent)
    if s.lod<2:
        for i,p in enumerate(rim):
            s.beam('hip',p,peak[int(i in (1,2))],.086,PINE).parent=parent
    if not s.lod:
        for k in SIDES:
            for i in range(-5,6):
                a=(x+i*w*.083,y+k*d*.5,z)
                b=(x+i*top*.179,y,z+h)
                s.beam('seam',a,b,.037,PINE).parent=parent


def booth(s,roof,x):
    s.box('brickwork',(x,0,1.255),(2.162,5.23,2.51),RED)
    s.box('plinth',(x,0,.255),(2.414,5.338,.511),PINE)
    for k in SIDES:
        s.box('hatch',(x,k*2.636,1.62),(1.741,.136,1.25),PINE)
        s.box('counter',(x,k*2.706,1),(1.978,.532,.136),CEDAR)
        s.box('awning',(x,k*2.729,2.301),(2.026,.531,.136),PINE)
        for j in SIDES:
            s.box('jamb',(x+.929*j,2.583*k,1.415),(.227,.337,2.772),STONE)
            s.box('light',(x+.388*j,2.698*k,1.65),(.692,.068,1.033),LAMP)
            if s.lod<2:
                s.box('trim',(x+.928*j,2.584*k,.569),(.336,.41,.162),CEDAR)
                s.box('shutter',(x+j*.389,2.75*k,1.847),(.73,.079,.047),PINE)
        if not s.lod:
            for j in range(7):
                s.box('valance',(x+.26*(j-3),2.961*k,2.21),(.248,.062,.166),STONE if j%2 else GOLD)
            for i in range(4):
                s.box('course',(x+1.061*k,0,.739+i*.37),(.073,5.101,.065),CEDAR)
    hips(s,roof,x,0,2.575,5.868,2.757,.61,GREEN)


def zoo(s):
    roof=s.joint('roof')
    for k in SIDES:
        booth(s,roof,3.682*k)
        x=2.337*k
        s.box('gatepost',(x,0,1.713),(.704,1.505,3.426),CEDAR)
        s.box('stone',(x,0,.366),(.891,1.677,.732),STONE)
        s.box('collar',(x,0,3.316),(.938,1.622,.248),PINE)
        s.box('lantern',(x,0,3.57),(.484,.513,.413),LAMP)
        s.box('cowl',(x,0,3.845),(.634,.694,.158),PINE)
        for i in range(8):
            s.box('wrought iron',(1.97*k,.84+(i+.5)*.242,1.259),(.083,.084,2.509),PINE)
        for z in (.356,1.926,2.258):
            s.box('bar',(1.97*k,1.815,z),(.127,1.944,.093),PINE)
        if s.lod<2:
            for i in range(5):
                s.box('course',(x,0,1.035+i*.447),(.78,1.571,.305),RED)
            for j in SIDES:
                s.beam('hanger',(x,j*.48,2.218),(x*.446,j*.48,2.804),.141,CEDAR)
    s.box('enamel',(0,0,2.967),(4.044,.891,.921),PINE,roof)
    for y in SIDES:
        plaque(s,'Z O O',.482*y,2.945,.849,y)
        for z in (2.513,3.398):
            s.box('lip',(0,y*.441,z),(4.161,.168,.075),GOLD)
        for x in SIDES:
            s.tube('boss',(1.652*x,y*.452,2.961),.107,.11,GOLD,(math.pi/2,0,0))
    s.tube('medallion',(0,0,3.571),.495,.342,PINE,(math.pi/2,0,0),roof)
    s.tube('pad',(0,0,3.475),.158,.393,GOLD,(math.pi/2,0,0))
    for i in range(4):
        s.tube('toe',((i-1.5)*.155,0,3.782-.08*abs(i-1.5)),.067,.402,GOLD,(math.pi/2,0,0))
    # Turn the booths and open leaves together within the authored 10 x 6 lot.
    for group in (s.body,roof):
        group.rotation_euler.z=math.pi/2
        group.scale=(6/10,10/6,1)
    return s


def pavilion(s, staff):
    roof=s.joint('roof')
    w,d=(8,7) if staff else (10,8)
    y=d*.5
    s.box('foundation',(0,0,.174),(w-.26,d-.281,.348),PINE)
    s.box('hall',(0,0,1.425),(w-.84,d-1.011,2.85),CEDAR if staff else RED)
    s.box('lintel',(0,0,2.486),(w-.618,d-.841,.245),STONE)
    for k in SIDES:
        for i in (-2,-1,0,1,2):
            x=i*(w-1.925)/5
            z=1.3 if i==0 else 1.57
            s.box('frame',(x,k*(y-.494),z),(1.187,.201,1.329 if i else 2.301),PINE)
            s.box('pane',(x,k*(y-.396),1.558),(.99,.112,1.113),LAMP if i or staff else GREEN)
            if s.lod<2:
                s.box('mullion',(x,k*(y-.326),1.55),(.072,.062,1.24),PINE)
                s.box('transom',(x,k*(y-.327),1.792),(1.1,.059,.068),PINE)
                s.box('sill',(x,k*(y-.371),.927),(1.151,.389,.132),CEDAR)
        for j in SIDES:
            s.box('corner',(k*(w*.5-.51),j*(y-.466),1.47),(.394,.536,2.827),STONE)
            if not s.lod:
                for i in range(6):
                    s.box('band',(k*(w*.5-.481),j*(y-.46),.661+.328*i),(.421,.589,.112),CEDAR)
        s.box('porch',(0,k*(y-.42),2.212),(2.633,.818,.18),GREEN)
        s.box('name',(0,k*(y-.346),2.644),(3.689,.224,.709),PINE)
        plaque(s,'KEEPERS' if staff else 'PRIMATES',k*(y-.207),2.658,.53,k)
        if s.lod<2:
            for j in (-1,0,1):
                s.box('side',(k*(w*.5-.42),j*1.654,1.399),(.19,1.187,1.45),PINE)
                s.box('bay',(k*(w*.5-.321),j*1.654,1.456),(.069,.995,1.197),GREEN)
    hips(s,roof,0,0,w,d,2.964,.914,GREEN if staff else PINE)
    if not s.lod:
        for i in range(8):
            x=(i-3.5)*.668
            s.box('skylight',(x,.923,3.673),(.591,1.461,.074),GREEN).rotation_euler.x=-.224
    return s


def lodge(s):
    return pavilion(s,True)


def reptile(s):
    return pavilion(s,False)


def run(asset, source):
    parser=argparse.ArgumentParser();parser.add_argument('--glb',required=True);parser.add_argument('--quality',default='high')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    directory=Path(source).resolve().parent
    stats={}
    for lod in (0,1,2):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        s={'bld.park-lodge':lodge,'bld.reptile-house':reptile,'bld.zoo-gate':zoo}[asset](Scene(asset,lod))
        # Keep the placeholder's solid lot footprint: these exteriors change art,
        # while existing mission/navigation routes retain their authored bounds.
        width,depth={'bld.park-lodge':(8,7),'bld.reptile-house':(10,8),'bld.zoo-gate':(10,6)}[asset]
        colliders.cuboid('buildingBounds',(width,depth,4),(0,0,2),s.root)
        sockets.empty('front',(5 if asset!='bld.park-lodge' else 4,0,0),s.root)
        export.merge_by_material(s.root,s.protected)
        meshes=[o for o in s.root.children_recursive if o.type=='MESH']
        ao.bake_all(meshes,16)
        # Match street_frontages.finish: AO adds contact depth while the bright
        # game palette remains legible on closed wall/roof assemblies.
        for ob in meshes:
            for color in ob.data.color_attributes['ao'].data:
                color.color=tuple(.55+.45*c for c in color.color[:3])+(1,)
        for ob in meshes: ob.data.calc_loop_triangles()
        triangles=sum(len(ob.data.loop_triangles) for ob in meshes)
        assert triangles <= (10000 if lod==0 else 3000), (asset,lod,triangles)
        assert len({m.name for ob in meshes for m in ob.data.materials})<=8
        path=directory/('model'+('' if lod==0 else '.lod'+str(lod))+'.glb')
        export.glb(s.root,path)
        stats['lod'+str(lod)]={'triangles':triangles,'bytes':path.stat().st_size}
        if lod==0 and Path(args.glb).resolve()!=path:
            import shutil
            shutil.copyfile(path,args.glb)
    (directory/'lod-stats.json').write_text(json.dumps(stats,indent=2)+'\n')
