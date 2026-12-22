"""blender -b -P reduce.py -- half.npz out.npz tris"""
import bpy,sys,numpy as np
a=sys.argv[sys.argv.index('--')+1:]
d=np.load(a[0]);v,f,w=d['v'],d['f'],d['w']
bpy.ops.wm.read_factory_settings(use_empty=True)
me=bpy.data.meshes.new('m');me.from_pydata(v.tolist(),[],f.tolist());me.update()
o=bpy.data.objects.new('m',me);bpy.context.scene.collection.objects.link(o);bpy.context.view_layer.objects.active=o
g=o.vertex_groups.new(name='w')
q=np.round(w,2)
for x in np.unique(q): g.add(np.flatnonzero(q==x).tolist(),float(x),'REPLACE')
m=o.modifiers.new('d','DECIMATE');m.ratio=int(a[2])/len(f);m.vertex_group='w';m.vertex_group_factor=float(a[3]) if len(a)>3 else 1;m.use_collapse_triangulate=True
bpy.ops.object.modifier_apply(modifier='d')
me=o.data;me.calc_loop_triangles()
V=np.array([p.co[:] for p in me.vertices]);F=np.array([t.vertices[:] for t in me.loop_triangles])
np.savez(a[1],v=V,f=F);print('OUT',len(V),len(F))
