"""Used cloth, leather and skin: colour that varies by form and history, as pure colour (no light), so it can be baked.
worn(material, ...) puts slow tone shifts, dust and scuffs over the base colour; the vertex attribute 'dirt' (0..1) says where dirt gathers."""
import bpy
import numpy as np
from .mat import make, srgb


def _n(nt, kind, **inp):
    n = nt.nodes.new(kind)
    for k, v in inp.items(): n.inputs[k].default_value = v
    return n


def worn(name, color, tone=.12, scale=9., dust='#8d7f6c', dirt='#3a2d22', dusty=.25, scuff=.0, scuff_color=None, scuff_scale=(18, 18, 70), on=None, **kw):
    """on = a finished material (kit/fabric.py, kit/hide.py) that gets the wear instead of a plain colour"""
    m = on or make(name, color, **kw); nt = m.node_tree; L = nt.links; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); I = p.inputs['Base Color']; tc = _n(nt, 'ShaderNodeTexCoord')
    src = I.links[0].from_socket if I.is_linked else None; col = I.default_value[:]
    def noise(s, detail=3., rough=.55, stretch=None):
        n = _n(nt, 'ShaderNodeTexNoise', Scale=s, Detail=detail, Roughness=rough); v = tc.outputs['Object']
        if stretch: mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; mp.inputs['Rotation'].default_value = (.3, .5, .4); L.new(v, mp.inputs[0]); v = mp.outputs[0]
        L.new(v, n.inputs['Vector']); return n.outputs[0]
    def ramp(s, a, b, lo=0., hi=1.): r = _n(nt, 'ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs[1].default_value = a; r.inputs[2].default_value = b; r.inputs[3].default_value = lo; r.inputs[4].default_value = hi; L.new(s, r.inputs[0]); return r.outputs[0]
    def mul(a, b): q = nt.nodes.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; L.new(a, q.inputs[0]); (L.new(b, q.inputs[1]) if not isinstance(b, float) else setattr(q.inputs[1], 'default_value', b)); return q.outputs[0]
    def add(a, b): q = nt.nodes.new('ShaderNodeMath'); q.operation = 'ADD'; q.use_clamp = True; L.new(a, q.inputs[0]); L.new(b, q.inputs[1]); return q.outputs[0]
    def mix(a, c, f, mode='MIX'):
        x = nt.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = mode; L.new(f, x.inputs[0])
        L.new(a, x.inputs[6]) if not isinstance(a, tuple) else setattr(x.inputs[6], 'default_value', a); (setattr(x.inputs[7], 'default_value', (*srgb(c), 1)) if isinstance(c, str) else L.new(c, x.inputs[7])); return x.outputs[2]
    at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'dirt'; where = at.outputs['Fac']
    c = src if src else tuple(col); g = nt.nodes.new('ShaderNodeMix'); g.data_type = 'RGBA'; g.blend_type = 'MULTIPLY'; g.inputs[0].default_value = 1.
    r = ramp(noise(scale), .3, .7, 1 - tone, 1 + tone); cc = nt.nodes.new('ShaderNodeCombineColor'); [L.new(r, cc.inputs[k]) for k in range(3)]
    L.new(c, g.inputs[6]) if src else setattr(g.inputs[6], 'default_value', c); L.new(cc.outputs[0], g.inputs[7]); c = g.outputs[2]
    if dusty: c = mix(c, dust, mul(ramp(noise(scale * .8, 5.), .48, .74), float(dusty)))
    c = mix(c, dirt, mul(add(mul(ramp(noise(scale * 1.7, 6., .65), .38, .66), where), mul(where, .25)), .85))
    if scuff: c = mix(c, scuff_color or dust, mul(ramp(noise(1., 4., .6, scuff_scale), .60, .72), float(scuff)))
    L.new(c, I); return m


def dirt(o, w):
    a = o.data.attributes.get('dirt') or o.data.attributes.new('dirt', 'FLOAT', 'POINT'); a.data.foreach_set('value', np.clip(np.asarray(w, float), 0, 1))
