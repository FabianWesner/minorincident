"""Zoo hay rack and water trough, with authored simplified distance tiers."""
import os
import bpy
from sslib.palette import mat
from sslib.export import merge_by_material
from sslib.lodbox import box as lodbox

def build(ctx):
    root = ctx.root
    water = root.name == 'prop.zoo-trough'
    root.name = 'root'
    lod = int(os.environ.get('MI_ZOO_FEED_LOD', '0'))
    def box(name, loc, size, token):
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
        o = bpy.context.object
        o.name = name
        o.dimensions = size
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        o.data.materials.append(mat(token))
        o.parent = root
    wood = 'khakiSeam' if water else 'woodWarm'
    fill = 'backpackTeal' if water else 'mustard'
    if lod == 0:
        box('base', (0,0,.36), (2.2,.85,.18), wood)
        box('contents', (0,0,.72), (2.02,.67,.16), fill)
        for y in (-.40,.40): box('side', (0,y,.68), (2.2,.10,.55), wood)
        for x in (-1.05,1.05): box('end', (x,0,.68), (.10,.75,.55), wood)
        for x in (-.90,.90):
            for y in (-.30,.30): box('leg', (x,y,.22), (.16,.16,.44), 'hairBrown')
        if not water:
            for x in (-.7,0,.7): box('hay', (x,0,.84), (.45,.5,.18), 'khakiLight')
    else:
        # Distance tiers keep every LOD0 material and the open silhouette under the trough: visible faces only.
        none = ('top', 'bottom')
        if lod == 1:
            for x in (-.90,.90):
                for y in (-.30,.30): lodbox(root, 'leg', (x,y,.22), (.16,.16,.44), 'hairBrown', skip=none)
            lodbox(root, 'base', (0,0,.36), (2.2,.85,.18), wood, skip=('bottom',))
            lodbox(root, 'shell', (0,0,.68), (2.2,.90,.55), wood, skip=none)
            lodbox(root, 'shell-in', (0,0,.68), (2.0,.70,.55), wood, skip=('top', 'bottom'), flip=True)
        else:
            for x in (-.90,.90): lodbox(root, 'leg', (x,0,.22), (.16,.76,.44), 'hairBrown', skip=none)
            lodbox(root, 'shell', (0,0,.61), (2.2,.90,.68), wood, skip=none)
        lodbox(root, 'contents', (0,0,.72 if lod == 1 else .79), (2.02,.67,.16 if lod == 1 else .02), fill, skip=('bottom','xp','xn','yp','yn'))
        if not water:
            hay = (0,0,.84), (2.0,.5,.18)
            lodbox(root, 'hay', hay[0], hay[1], 'khakiLight', skip=('bottom',))
    front = bpy.data.objects.new('front', None)
    bpy.context.scene.collection.objects.link(front)
    front.parent = root
    front.location = (1.1, 0, .5)
    merge_by_material(root, set(), preserve_vertex_colors=True)
    return root
