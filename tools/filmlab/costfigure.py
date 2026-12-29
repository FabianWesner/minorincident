# The test figure at the budget of a near figure (30 000 triangles): blender -b -P costfigure.py -- IN.glb OUT.glb
import bpy, sys
a, b = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a)
ms = [o for o in bpy.data.objects if o.type == 'MESH']
n = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
total = sum(map(n, ms))
for o in ms:
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, 30000 / total)
bpy.ops.export_scene.gltf(filepath=b, export_apply=True)
print('TRIS', total)
