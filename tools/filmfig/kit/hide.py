"""Thick used skin: pores, mottled tone, beard shadow, scratches and dirt drawn in a direction. Pure colour, so it can be baked.
Vertex attributes read (all 0..1, missing = 0): 'stubble' where the beard shadow lies, 'streak' where scratches lie."""
import bpy
import numpy as np
from .mat import make, srgb


def attr(o, name, w):
    a = o.data.attributes.get(name) or o.data.attributes.new(name, 'FLOAT', 'POINT'); a.data.foreach_set('value', np.clip(np.asarray(w, float), 0, 1))


def hide(name, rough=.66, pore=215., pit=.0006, lumps=(34., .0011), mottle=(), stubble='#4a4a42', streak='#3f3a30', along=(0, -.55, .83), hairs=.12, **kw):
    """mottle = [(colour, noise scale, from, to, amount)]; along = direction of the scratches in metres"""
    m = make(name, None, rough, **kw); nt = m.node_tree; L = nt.links; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); col = p.inputs['Base Color'].links[0].from_socket
    def node(t, inp=(), **s):
        n = nt.nodes.new('ShaderNode' + t); [setattr(n, k, v) for k, v in s.items()]
        for k, v in dict(inp).items(): L.new(v, n.inputs[k]) if hasattr(v, 'is_linked') else setattr(n.inputs[k], 'default_value', v)
        return n
    math = lambda op, a, b=0., c=0.: node('Math', {0: a, 1: b, 2: c}, operation=op).outputs[0]
    ramp = lambda x, a, b, lo=0., hi=1.: node('MapRange', {0: x, 1: a, 2: b, 3: lo, 4: hi}, interpolation_type='SMOOTHSTEP').outputs[0]
    mix = lambda a, c, f: node('Mix', {0: f, 6: a, 7: (*srgb(c), 1)}, data_type='RGBA').outputs[2]
    P = node('TexCoord').outputs['Object']; noise = lambda s, v=P, d=3.: node('TexNoise', {'Scale': s, 'Vector': v, 'Detail': d}).outputs[0]; at = lambda n: node('Attribute', attribute_name=n).outputs['Fac']
    for c, s, a, b, k in mottle: col = mix(col, c, math('MULTIPLY', ramp(noise(s), a, b), k))
    warp = node('VectorMath', {0: P, 1: node('VectorMath', {0: node('TexNoise', {'Scale': 60., 'Vector': P}).outputs[1], 'Scale': .006}, operation='SCALE').outputs[0]}, operation='ADD').outputs[0]
    v = node('TexVoronoi', {'Scale': pore, 'Vector': warp}).outputs['Distance']; hole = ramp(v, .10, .42, 1., 0.); col = mix(col, '#4b4334', math('MULTIPLY', math('MULTIPLY', hole, ramp(noise(14.), .35, .65, .3, 1.)), .24))
    beard = at('stubble'); dots = ramp(node('TexVoronoi', {'Scale': pore * 1.25, 'Vector': warp}).outputs['Distance'], .15, .45, 1., 0.); col = mix(col, stubble, math('MULTIPLY', beard, math('ADD', .30, math('MULTIPLY', dots, .45))))
    a = np.array(along, float); a /= np.linalg.norm(a); u = np.cross(a, [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(a, u); dot = lambda k, s: math('MULTIPLY', node('VectorMath', {0: P, 1: tuple(k)}, operation='DOT_PRODUCT').outputs['Value'], s)
    q = node('CombineXYZ', {0: dot(a, 4.5), 1: dot(u, 135.), 2: dot(w, 135.)}).outputs[0]; st = noise(1., q, 2.); k = at('streak'); col = mix(col, streak, math('ADD', math('MULTIPLY', ramp(st, .47, .62), math('MULTIPLY', k, .85)), math('MULTIPLY', ramp(st, .5, .7), hairs)))
    h = math('ADD', math('MULTIPLY', hole, -pit), math('ADD', math('MULTIPLY', noise(lumps[0]), lumps[1]), math('MULTIPLY', noise(110.), .0006)))
    L.new(node('Bump', {'Strength': 1., 'Distance': 1., 'Height': h}).outputs[0], p.inputs['Normal']); L.new(col, p.inputs['Base Color']); return m
