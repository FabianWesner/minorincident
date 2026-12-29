"""Folding orchard stall. Serve over the +X rail. Rebuild distance meshes
with python3 tools/blender/run.py assets/prop.orchard-stall/build.py first.
"""
from pathlib import Path
import math
import sys
import bpy

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'tools/blender'))
from sslib import sockets, export
from sslib.lodbox import box, beam, lens
from sslib.palette import mat
from sslib.primitives import rounded_box

RIDGE_M = 2.56
BOLT_M = .36
BOLTS = 9
FRUIT = ('schoolBusYellow', 'survivorRed', 'foliageLight')
LINEN = 'picketWhite'
TIMBER = 'woodWarm'
RAIL = 'leatherShadow'


def canvas(root, tier):
    """One bolt of fabric per stripe, folded over the ridge and hemmed."""
    folds = [(-.84, 2.10), (0, RIDGE_M), (.84, 2.10), (.84, 1.94)]
    if not tier:
        folds = [(-.84, 1.94), (-.84, 2.10), (-.42, 2.29), (-.08, 2.52),
                 (0, RIDGE_M), (.08, 2.52), (.42, 2.29), (.84, 2.10), (.84, 1.94)]
    segments = (8, 2, 1)[tier]
    for i in range(BOLTS):
        verts, faces = [], []
        for j in range(segments+1):
            t = j/segments
            y = (i+t-BOLTS/2)*BOLT_M
            for k, (x, z) in enumerate(folds):
                hem = .104 if z == 1.94 else .013
                verts.append((x, y, z-hem*math.sin(math.pi*t)))
                if k and j:
                    v = len(verts)-1
                    prev = v-len(folds)
                    faces.append((prev-1, prev, v, v-1))
        mesh = bpy.data.meshes.new('canvas')
        mesh.from_pydata(verts, [], faces)
        roof = bpy.data.objects.new('canvas', mesh)
        bpy.context.scene.collection.objects.link(roof)
        roof.parent = root
        mesh.materials.append(mat(LINEN if i%2 else 'redDark'))
        if not tier:
            roof.modifiers.new('hem', 'SOLIDIFY').thickness = .014


def harvest(root, y, token, tier):
    if tier == 2:
        box(root, 'bin', (.15, y, .94), (.68, .84, .26), TIMBER, ('bottom',))
        lens(root, 'fruit', (.15, y, 1.074), (.33, .45, .133), token, 6, bands=())
        return
    box(root, 'bin', (.145, y, .913), (.666, .854, .234), RAIL)
    for k in range(2 if not tier else 1):
        box(root, 'slat', (.489, y, .88+.123*k), (.035,.88,.094), TIMBER)
    box(root, 'price', (.515,y,.957), (.03,.28,.159), 'tealDark')
    if tier:
        for i in range(3):
            lens(root, 'fruit', (.15,y+(i-1)*.281,1.08), (.37,.197,.16), token, 6)
        return
    for side in (-1, 1):
        box(root, 'end', (.15, y+side*.438, .959), (.72,.047,.317), TIMBER)
        box(root, 'strap', (.526, y+side*.345,.971), (.046,.059,.322), 'brass')
        box(root, 'chalk', (.535,y+side*.051,.976), (.02,.057,.083), LINEN)
    rings = [(-.69,.75),(-.28,.97),(.28,.99),(.7,.74)]
    for i in range(4):
        for j in range(5):
            x = -.108+i*.166
            v = y+(j-2)*.164+.017*math.sin(i*3+j)
            h = 1.124+.033*math.sin(j+i*1.6)+.041*(3-i)
            lens(root,'apple',(x,v,h),(.091,.09,.092),token,10,rings)
            if (i+j)%3 == 0:
                lens(root,'leaf',(x+.036,v,h+.089),(.073,.033,.019),'foliageDark',6,rotation_z=j)


def stall(root, tier):
    root.name = 'root'
    sockets.empty('front', (.52,0,.81), root)
    box(root,'counter',(0,0,.39),(.94,2.89,.78),RAIL,('bottom',))
    if not tier:
        for i in range(6):
            panel = rounded_box('board',(.052,2.92,.109),mat(TIMBER),(.484,0,.09+i*.121),.009)
            panel.parent = root
    box(root, 'shelf',(0,0,.78),(1.095,3.126,.077),TIMBER)
    for side in (-1,1):
        y = 1.461*side
        for x in (-.46,.46):
            box(root,'post',(x,y,1.109),(.086,.086,2.218),TIMBER)
            if tier != 2:
                beam(root,'brace',(x,y,1.681),(x,y-side*.406,2.09),.068,RAIL)
        for end in (-.84,.84):
            beam(root,'rafter',(end,y,2.065),(0,y,2.51),.073,RAIL)
    if tier != 2:
        for x in (-.78,.78):
            box(root, 'eave', (x,0,2.074), (.076,3.14,.074), RAIL)
    for i, token in enumerate(FRUIT):
        harvest(root, (i-1)*.922, token, tier)
    canvas(root, tier)
    export.merge_by_material(root, set())
    return root


def build(ctx):
    return stall(ctx.root, 0)


if __name__ == '__main__':
    for lod in (1, 2):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        export.glb(stall(sockets.empty('root'), lod), HERE / f'model.lod{lod}.glb')
