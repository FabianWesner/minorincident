"""Cloth for the film model at toy scale (a stitch is some millimetres wide, so it still reads after baking): coloured fibres and their
relief, no light in the colour."""
import bpy
from .mat import srgb


def weave(name, color, size=.0042, height=.0009, melange=.22, rough=.88, vary=.08, long=.32, sheen=.35, light=None, edge=None):
    """short fat fibres in two directions that swirl slowly. melange = colour spread from fibre to fibre; light = colour of the pale fibres"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']; L = nt.links
    def node(t, **kw):
        n = nt.nodes.new('ShaderNode' + t)
        for k, v in kw.items(): setattr(n, k, v)
        return n
    def rng(x, a, b, c, d): n = node('MapRange', interpolation_type='SMOOTHSTEP'); L.new(x, n.inputs[0]); [setattr(n.inputs[i + 1], 'default_value', v) for i, v in enumerate((a, b, c, d))]; return n.outputs[0]
    def mix(a, b, f, mode='MIX'):
        x = node('Mix', data_type='RGBA', blend_type=mode); [L.new(v, x.inputs[i]) if hasattr(v, 'links') or hasattr(v, 'is_linked') else setattr(x.inputs[i], 'default_value', v) for i, v in ((0, f), (6, a), (7, b))]; return x.outputs[2]
    tc = node('TexCoord').outputs['Object']; w = node('TexNoise'); w.inputs['Scale'].default_value = .10 / size; w.inputs['Detail'].default_value = 1; L.new(tc, w.inputs['Vector']); s = node('VectorMath', operation='SCALE'); s.inputs['Scale'].default_value = size * 7; L.new(w.outputs[1], s.inputs[0]); a = node('VectorMath', operation='ADD'); L.new(tc, a.inputs[0]); L.new(s.outputs[0], a.inputs[1]); V = []
    for r in ((.55, .75, .2), (-.6, -.7, -.3)):
        st = node('Mapping', vector_type='TEXTURE'); st.inputs['Rotation'].default_value = r; st.inputs['Scale'].default_value = (1, 1, 1 / long); L.new(a.outputs[0], st.inputs[0]); v = node('TexVoronoi', feature='SMOOTH_F1'); v.inputs['Scale'].default_value = 1 / size; v.inputs['Smoothness'].default_value = .2; L.new(st.outputs[0], v.inputs['Vector']); V.append((rng(v.outputs['Distance'], .15, .75, 1, 0), v.outputs['Color']))
    pick = node('TexNoise'); pick.inputs['Scale'].default_value = .28 / size; pick.inputs['Detail'].default_value = 0; L.new(tc, pick.inputs['Vector']); k = rng(pick.outputs[0], .47, .53, 0, 1); h = mix(V[0][0], V[1][0], k); c = mix(V[0][1], V[1][1], k); sep = node('SeparateColor'); L.new(c, sep.inputs[0])
    b = node('Bump'); b.inputs['Strength'].default_value = 1; b.inputs['Distance'].default_value = height; L.new(h, b.inputs['Height']); L.new(b.outputs[0], p.inputs['Normal']); base = srgb(color); hi = srgb(light) if light else base * (1 + 2.2 * melange); lo = base * (1 - melange); q = lambda x: (*[min(float(i), 1.) for i in x], 1)
    col = mix(q(lo), q(hi), rng(sep.outputs[0], .1, .95, 0, 1)); col = mix(q(base * (1 - .8 * melange) ), col, rng(h, 0, .5, 0, 1)); big = node('TexNoise'); big.inputs['Scale'].default_value = 6; L.new(tc, big.inputs['Vector']); t = rng(big.outputs[0], .3, .7, 1 - vary, 1 + vary); g = node('CombineColor'); [L.new(t, g.inputs[i]) for i in range(3)]; col = mix(col, g.outputs[0], 1., 'MULTIPLY'); L.new(col, p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = rough; p.inputs['Sheen Weight'].default_value = sheen; p.inputs['Sheen Roughness'].default_value = .5; p.inputs['Specular IOR Level'].default_value = .25; m.diffuse_color = (*base, 1); return m
