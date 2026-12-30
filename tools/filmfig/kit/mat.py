"""Preview materials. Names are the engine's material classes (skin, hair, cloth, ...). The colour comes from the
colour attribute 'tint' (pure colour, no light) unless a flat colour is given."""
import bpy
import numpy as np


def srgb(h):
    if isinstance(h, str): h = [int(h.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    h = np.asarray(h, float); return np.where(h <= .04045, h / 12.92, ((h + .055) / 1.055) ** 2.4)


def make(name, color=None, rough=.6, sss=0., sheen=0., metal=0., spec=.5, coat=0., aniso=0., alpha=1., bump=None, sheen_rough=.4, image=None, emit=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']
    I = p.inputs
    if image is not None:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image; nt.links.new(t.outputs[0], I['Base Color'])
    elif color is None:
        a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'tint'; nt.links.new(a.outputs[0], I['Base Color'])
    else: I['Base Color'].default_value = (*srgb(color), 1)
    I['Roughness'].default_value = rough; I['Metallic'].default_value = metal; I['Specular IOR Level'].default_value = spec
    I['Subsurface Weight'].default_value = sss
    if sss: I['Subsurface Radius'].default_value = (1, .32, .18); I['Subsurface Scale'].default_value = .012
    I['Sheen Weight'].default_value = sheen; I['Sheen Roughness'].default_value = sheen_rough
    I['Coat Weight'].default_value = coat; I['Coat Roughness'].default_value = .15
    I['Anisotropic'].default_value = aniso
    if alpha < 1:
        I['Alpha'].default_value = alpha; m.surface_render_method = 'BLENDED'
    if emit: I['Emission Color'].default_value = (1, 1, 1, 1); I['Emission Strength'].default_value = emit
    if bump:                                   # (kind, scale, strength, distance)
        kind, scale, st, dist = bump
        tc = nt.nodes.new('ShaderNodeTexCoord'); b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = st; b.inputs['Distance'].default_value = dist
        if kind == 'noise': n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 3
        else: n = nt.nodes.new('ShaderNodeTexVoronoi'); n.inputs['Scale'].default_value = scale
        nt.links.new(tc.outputs['Object'], n.inputs['Vector']); nt.links.new(n.outputs[0], b.inputs['Height']); nt.links.new(b.outputs[0], I['Normal'])
    c = color if color is not None else (.8, .6, .5); m.diffuse_color = (*(srgb(c)), 1)
    return m


def tint(o, rgb):
    """rgb: (n,3) linear per vertex"""
    me = o.data; a = me.color_attributes.get('tint') or me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.c_[np.asarray(rgb), np.ones(len(rgb))].ravel()); me.color_attributes.active_color = a


def mix(base, color, w):
    return base * (1 - w[:, None]) + srgb(color) * w[:, None]


def iris_image(size=512, iris=.5, colors=('#2b1409', '#6d3a18', '#a8642c'), white='#f3efec', pupil=.42, name='eye'):
    """Front projection of the eye; `iris` = iris radius / half size of the picture."""
    y, x = np.mgrid[0:size, 0:size]; x = (x + .5) / size * 2 - 1; y = (y + .5) / size * 2 - 1
    r = np.hypot(x, y) / iris; a = np.arctan2(y, x); rng = np.random.default_rng(3)
    st = sum(np.sin(a * k + p) * w for k, p, w in zip(rng.integers(9, 70, 14), rng.uniform(0, 6.3, 14), rng.uniform(.3, 1, 14))) / 5
    dark, mid, light = (srgb(c) for c in colors)
    u = np.clip((r - pupil) / (1 - pupil), 0, 1)[..., None]
    col = mid + (light - mid) * np.clip(1.1 * np.sin(np.pi * np.clip(u * 1.02, 0, 1)) * (.55 - .5 * y[..., None] / iris), 0, 1)
    col = col * (1 + .22 * st[..., None] * np.sin(np.pi * u))
    ss = lambda e0, e1, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - e0) / (e1 - e0), 0, 1))
    col = col + (dark * .55 - col) * ss(.80, .98, r)[..., None]                         # limbal ring
    col = col + (srgb('#0c0605') - col) * (1 - ss(pupil - .05, pupil + .05, r))[..., None]
    wh = np.ones_like(col) * srgb(white); wh = wh + (srgb('#d9b9ab') - wh) * (ss(1.75, 2.1, r) * .5)[..., None]
    col = col + (wh - col) * ss(.97, 1.05, r)[..., None]
    im = bpy.data.images.new(name, size, size); im.colorspace_settings.name = 'sRGB'
    s = np.where(col <= .0031308, col * 12.92, 1.055 * np.clip(col, 1e-9, None) ** (1 / 2.4) - .055)
    im.pixels.foreach_set(np.concatenate([np.clip(s, 0, 1), np.ones((size, size, 1))], -1).astype(np.float32).ravel()); im.pack()
    return im


def hair(name='hair', rough=.46):
    """stretched highlight across the lock (tangent from the UVs) and fine strands along it"""
    m = make(name, rough=rough, spec=.45, aniso=.75); nt = m.node_tree; p = nt.nodes['Principled BSDF']; L = nt.links
    t = nt.nodes.new('ShaderNodeTangent'); t.direction_type = 'UV_MAP'; t.uv_map = 'UVMap'; L.new(t.outputs[0], p.inputs['Tangent'])
    uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'; mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.9, .022, 1); L.new(uv.outputs[0], mp.inputs[0])
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1; n.inputs['Detail'].default_value = 2; L.new(mp.outputs[0], n.inputs['Vector'])
    b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = .5; b.inputs['Distance'].default_value = .0006; L.new(n.outputs[0], b.inputs['Height']); L.new(b.outputs[0], p.inputs['Normal'])
    a = nt.nodes['Color Attribute'] if 'Color Attribute' in nt.nodes else [k for k in nt.nodes if k.type == 'VERTEX_COLOR'][0]
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1.; r = nt.nodes.new('ShaderNodeMapRange'); r.inputs[3].default_value = .72; r.inputs[4].default_value = 1.3
    L.new(n.outputs[0], r.inputs[0]); L.new(a.outputs[0], mx.inputs[6]); L.new(r.outputs[0], mx.inputs[7]); L.new(mx.outputs[2], p.inputs['Base Color'])
    return m


def cornea(name='cornea'):
    """clear cover: only a reflection, no haze"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); m.surface_render_method = 'BLENDED'
    out = nt.nodes.new('ShaderNodeOutputMaterial'); mx = nt.nodes.new('ShaderNodeMixShader'); fr = nt.nodes.new('ShaderNodeFresnel'); fr.inputs[0].default_value = 1.45
    t = nt.nodes.new('ShaderNodeBsdfTransparent'); g = nt.nodes.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = .04
    nt.links.new(fr.outputs[0], mx.inputs[0]); nt.links.new(t.outputs[0], mx.inputs[1]); nt.links.new(g.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs[0])
    m.diffuse_color = (1, 1, 1, .1); return m


def drain(m, grey, dust, k):
    """a finished material loses its colour and none of its darkness: `grey` 0 to 1 of the way towards a grey of the same brightness (less saturation alone turns red into pink), then `k` towards the colour `dust`"""
    nt = m.node_tree; L = nt.links; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); I = p.inputs['Base Color']; bw = nt.nodes.new('ShaderNodeRGBToBW'); src = I.links[0].from_socket if I.is_linked else None; put = lambda q: L.new(src, q) if src else setattr(q, 'default_value', I.default_value[:]); put(bw.inputs[0])
    g = nt.nodes.new('ShaderNodeMix'); g.data_type = 'RGBA'; g.inputs[0].default_value = grey; put(g.inputs[6]); L.new(bw.outputs[0], g.inputs[7])
    x = nt.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.inputs[0].default_value = k; L.new(g.outputs[2], x.inputs[6]); x.inputs[7].default_value = (*srgb(dust), 1); L.new(x.outputs[2], I)


def check(m, color, **_):
    """a finished cloth gets the second colour of a check: half of it in one band, all of it where two cross. The bands lie on the points as `check_a` and `check_b` (wardrobe/usage.py)"""
    nt = m.node_tree; L = nt.links; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); I = p.inputs['Base Color']; a, b = (nt.nodes.new('ShaderNodeAttribute') for _ in 'ab'); a.attribute_name, b.attribute_name = 'check_a', 'check_b'
    f = nt.nodes.new('ShaderNodeMath'); f.operation = 'MULTIPLY_ADD'; f.inputs[1].default_value = .5; h = nt.nodes.new('ShaderNodeMath'); h.operation = 'MULTIPLY'; h.inputs[1].default_value = .5; L.new(b.outputs['Fac'], h.inputs[0]); L.new(a.outputs['Fac'], f.inputs[0]); L.new(h.outputs[0], f.inputs[2])
    k = srgb(color) / np.maximum(np.array(m.diffuse_color[:3]), 1e-3); d = nt.nodes.new('ShaderNodeMix'); d.data_type = 'RGBA'; d.blend_type = 'MULTIPLY'; d.inputs[0].default_value = 1.; d.inputs[7].default_value = (*k, 1); x = nt.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; L.new(f.outputs[0], x.inputs[0])          # the threads of the cloth stay visible in both colours
    if I.is_linked: s = I.links[0].from_socket; L.new(s, d.inputs[6]); L.new(s, x.inputs[6])
    else: d.inputs[6].default_value = x.inputs[6].default_value = I.default_value[:]
    L.new(d.outputs[2], x.inputs[7]); L.new(x.outputs[2], I)


def cover(m, name, rim, middle):
    """a layer over a finished material, as thick as the vertex value `name` says: thin it has the colour `rim`, thick the colour `middle`. Between the two it crumbles: rubbed into the cloth and dried off in flecks, without an outline"""
    nt = m.node_tree; L = nt.links; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); I = p.inputs['Base Color']; a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = name; a = a.outputs['Fac']
    def sums(op, x, y):
        n = nt.nodes.new('ShaderNodeMath'); n.operation = op; [L.new(v, q) if hasattr(v, 'links') else setattr(q, 'default_value', v) for q, v in zip(n.inputs, (x, y))]; return n.outputs[0]
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 42.; n.inputs['Detail'].default_value = 5.; n.inputs['Roughness'].default_value = .68; L.new(nt.nodes.new('ShaderNodeNewGeometry').outputs['Position'], n.inputs['Vector'])
    def ramp(x, lo, hi):
        r = nt.nodes.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs[1].default_value = lo; r.inputs[2].default_value = hi; L.new(x, r.inputs[0]); return r.outputs[0]
    if name == 'mud':
        from . import stuff
        # The bake separates garments horizontally, preserving world height.
        # Fade out the wet imprint between the lower legs and upper back.
        if stuff.WEAR.get('mud_gap') and stuff.WEAR.get('tall'):
            lo, start, end, hi = np.array(stuff.WEAR['mud_gap']) * stuff.WEAR['tall']
            xyz = nt.nodes.new('ShaderNodeSeparateXYZ')
            L.new(nt.nodes.new('ShaderNodeNewGeometry').outputs['Position'], xyz.inputs[0])
            z = xyz.outputs['Z']
            keep = sums('ADD', sums('SUBTRACT', 1., ramp(z, lo, start)), ramp(z, end, hi))
            a = sums('MULTIPLY', a, keep)
    thick = sums('ADD', a, sums('MULTIPLY', sums('MULTIPLY', sums('SUBTRACT', n.outputs[0], .5), 1.8), sums('MINIMUM', sums('MULTIPLY', a, 4.), 1.)))
    c = nt.nodes.new('ShaderNodeMix'); c.data_type = 'RGBA'; L.new(ramp(thick, .55, 1.1), c.inputs[0]); c.inputs[6].default_value = (*srgb(rim), 1); c.inputs[7].default_value = (*srgb(middle), 1)
    x = nt.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; L.new(sums('MULTIPLY', ramp(thick, .12, .85), .95), x.inputs[0]); L.new(I.links[0].from_socket, x.inputs[6]) if I.is_linked else setattr(x.inputs[6], 'default_value', I.default_value[:]); L.new(c.outputs[2], x.inputs[7]); L.new(x.outputs[2], I)
