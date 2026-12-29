"""Walking stick, a thing for the hand (not part of a figure):
    sh tools/filmfig/blender.sh -P tools/filmfig/kit/cane.py -- OUT.glb LENGTH        writes OUT.glb OUT.lod1.glb OUT.lod2.glb
Metres, axes of the file: origin in the middle of the grip, +x down the shaft to the tip on the ground, the handle lies along y (+y ahead), z to the right. LENGTH = grip to tip, about .49 of his height. Nodes `grip` and `tip`, one mesh, colours at the corners."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); sys.dont_write_bytecode = True
import bpy, numpy as np
from kit import base, wear as W
from kit.mat import srgb
from kit.shape import catmull

A = sys.argv[sys.argv.index('--') + 1:]; OUT, L = A[0], float(A[1])


def build(level):
    bpy.ops.wm.read_factory_settings(use_empty=True); W.LOW = False; n, m = ((20, 12), (9, 7), (5, 4))[level]; row = lambda k: max(int(k * n / 20), 2)
    grip = catmull(np.array([(.010, -.052, 0), (.001, -.043, 0), (-.001, -.018, 0), (0, .012, 0), (.004, .040, 0), (.014, .058, 0), (.026, .064, 0)]), n); thick = np.interp(np.linspace(0, 1, n), [0, .1, .3, .6, .85, 1], [.008, .013, .0142, .0142, .0125, .008])
    shaft = lambda a, b, k: np.stack([np.linspace(a, b, k), np.zeros(k), np.zeros(k)], 1); tube = lambda a, b, r: W.tube(shaft(a, b, len(r)), r, m, up=(0, 0, 1))
    parts = [(W.tube(grip, thick, m, up=(0, 0, 1)), '#4a2f20'), (tube(.004, .030, [.0105, .0112]), '#4a2f20'), (tube(.028, .046, [.0122, .0128, .0118]), '#b08a4e'), (tube(.044, L - .022, np.linspace(.0100, .0082, row(12))), '#6a4227'), (tube(L - .034, L, [.0100, .0114, .0126, .0118]), '#2a2624')]
    if level == 2: parts = [parts[0], parts[3], parts[4]]
    V, F, C = [], [], []; at = 0
    for (v, f), c in parts: V.append(v); F += [tuple(i + at for i in q) for q in f]; C.append(np.tile(srgb(c), (len(v), 1))); at += len(v)
    V, C = np.vstack(V), np.vstack(C); o = base.make_object('cane', np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1), F); me = o.data          # the file turns z up into y up
    a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); me.color_attributes.active_color = a; me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    mat = bpy.data.materials.new('leather_cane'); mat.use_nodes = True; k = mat.node_tree.nodes.new('ShaderNodeVertexColor'); k.layer_name = 'Color'; p = mat.node_tree.nodes['Principled BSDF']; mat.node_tree.links.new(k.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .5; me.materials.append(mat)
    for name, x in (('grip', 0.), ('tip', L)): e = bpy.data.objects.new(name, None); e.location = (x, 0, 0); bpy.context.scene.collection.objects.link(e); e.parent = o
    f = OUT if not level else OUT.replace('.glb', f'.lod{level}.glb'); bpy.ops.export_scene.gltf(filepath=f, export_format='GLB', export_yup=True); print('CANE', f, sum(len(q) - 2 for q in F), 'triangles', 'x', V[:, 0].min().round(3), V[:, 0].max().round(3), 'y', V[:, 1].min().round(3), V[:, 1].max().round(3))


for level in range(3): build(level)
