"""Twill for the atlas scale: fine diagonal ribs that wrap round the body, thread by thread a little different in height and colour.
kit/fabric.py swirls its fibres, which reads as felt or short fur on a big smooth shirt; this stays a woven cloth."""
import bpy
from .mat import srgb


def twill(name, color, size=.0085, height=.0007, melange=.2, slant=.8, rough=.88, sheen=.3, rib=.65, **_):
    """size = distance of two ribs in metres (at least 2.5 texels); rib = 0..1, low where the cloth bends over a shoulder: there the ribs would close to rings"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']; L = nt.links
    def node(t, inp=(), **s):
        n = nt.nodes.new('ShaderNode' + t); [setattr(n, k, v) for k, v in s.items()]
        for k, v in dict(inp).items(): L.new(v, n.inputs[k]) if hasattr(v, 'is_linked') else setattr(n.inputs[k], 'default_value', v)
        return n
    math = lambda op, a, b=0., c=0.: node('Math', {0: a, 1: b, 2: c}, operation=op).outputs[0]
    P = node('TexCoord').outputs['Object']; X = node('SeparateXYZ', {0: P}).outputs; noise = lambda s, d=2.: node('TexNoise', {'Scale': s, 'Vector': P, 'Detail': d}).outputs[0]
    side = math('ADD', math('MULTIPLY', X[0], 1.), math('MULTIPLY', X[1], .75)); run = math('ADD', math('MULTIPLY', side, slant), math('ADD', X[2], math('MULTIPLY', noise(9.), .02))); ribs = math('ADD', math('MULTIPLY', math('SINE', math('MULTIPLY', run, 6.2832 / size)), .5), .5)
    knot = noise(.55 / size, 1.); h = math('ADD', math('MULTIPLY', ribs, rib), math('MULTIPLY', knot, 1.35 - rib)); L.new(node('Bump', {'Strength': 1., 'Distance': height, 'Height': h}).outputs[0], p.inputs['Normal'])
    base = srgb(color); f = node('MapRange', {0: h, 1: .3, 2: .85, 3: 0., 4: 1.}).outputs[0]; col = node('Mix', {0: f, 6: (*(base * (1 - melange)), 1), 7: (*(base * (1 + 1.2 * melange)), 1)}, data_type='RGBA').outputs[2]; L.new(col, p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = rough; p.inputs['Sheen Weight'].default_value = sheen; p.inputs['Specular IOR Level'].default_value = .25; m.diffuse_color = (*base, 1); return m
