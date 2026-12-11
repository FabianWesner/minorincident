"""A rooted clump of pond reeds with simple authored distance tiers."""
import math
import os
import bpy
from sslib.palette import mat
from sslib.export import merge_by_material

def build(ctx):
    root=ctx.root
    root.name='root'
    lod=int(os.environ.get('MI_ZOO_REEDS_LOD','0'))
    stems=[(-.23,-.16,1.35),(.22,-.17,1.65),(-.12,.18,1.7),(.2,.15,1.4),(0,0,1.9)]
    # A compact earthen root mass makes the clump a real obstruction.
    if lod==0:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1, location=(0,0,.28))
        base=bpy.context.object; base.name='root-mass'; base.scale=(.45,.42,.28)
    elif lod==1:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1, location=(0,0,.28))
        base=bpy.context.object; base.name='root-mass'; base.scale=(.45,.42,.28)
    else:
        # A six-sided lens: same footprint and height as the earthen mass (the four-sided mound lost 25 % of the silhouette).
        bpy.ops.mesh.primitive_uv_sphere_add(segments=6, ring_count=3, radius=1, location=(0,0,.28))
        base=bpy.context.object; base.name='root-mass'; base.scale=(.5,.46,.28)
    base.data.materials.append(mat('khakiSeam')); base.parent=root
    for i,(x,y,h) in enumerate(stems):
        if lod==0:
            bpy.ops.mesh.primitive_cone_add(vertices=5, radius1=.08, radius2=.025, depth=h, location=(x,y,.25+h/2))
        else:
            # Every stalk and cattail head keeps its place and material; only faces that cannot be seen are dropped.
            bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=.09, radius2=.03, depth=h, end_fill_type='NOTHING', location=(x,y,.25+h/2))
        o=bpy.context.object; o.name='reed-stalk'; o.rotation_euler.y=(i-2)*.025; o.data.materials.append(mat('apronOlive')); o.parent=root
        if lod==0:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=6, ring_count=4, radius=1, location=(x,y,.25+h))
            o=bpy.context.object; o.name='reed-head'; o.scale=(.07,.07,.2); o.data.materials.append(mat('hairBrown')); o.parent=root
        elif lod==1:
            bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=.09, radius2=0, depth=.4, end_fill_type='NGON', location=(x,y,.25+h+.1))
            o=bpy.context.object; o.name='reed-head'; o.data.materials.append(mat('hairBrown')); o.parent=root
        else:
            bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=.09, radius2=0, depth=.4, end_fill_type='NOTHING', location=(x,y,.25+h+.1))
            o=bpy.context.object; o.name='reed-head'; o.data.materials.append(mat('hairBrown')); o.parent=root
    front=bpy.data.objects.new('front',None); bpy.context.scene.collection.objects.link(front); front.parent=root; front.location=(.4,0,.7)
    merge_by_material(root,set(),preserve_vertex_colors=True)
    return root
