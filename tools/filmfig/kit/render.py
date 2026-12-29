"""Fast fixed-camera previews. Everything is orthographic and pixel-true to the design sheet, so overlays line up."""
import bpy, math
import numpy as np
from mathutils import Vector


def camera():
    c = bpy.data.objects.get('KitCam')
    if not c:
        c = bpy.data.objects.new('KitCam', bpy.data.cameras.new('KitCam')); bpy.context.scene.collection.objects.link(c)
    bpy.context.scene.camera = c
    return c


def ortho(path, center, direction, height, res, transparent=True):
    """res = (w, h); height = metres shown vertically"""
    sc = bpy.context.scene; c = camera(); d = Vector(direction).normalized()
    c.data.type = 'ORTHO'; c.data.clip_start = .01; c.data.clip_end = 20
    c.data.ortho_scale = height * max(1, res[0] / res[1]); c.data.sensor_fit = 'AUTO'
    c.location = Vector(center) + d * 5; c.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    _render(path, res, transparent)


def persp(path, center, direction, dist, res, lens=70, transparent=False):
    c = camera(); d = Vector(direction).normalized(); c.data.type = 'PERSP'; c.data.lens = lens; c.data.clip_start = .01
    c.location = Vector(center) + d * dist; c.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    _render(path, res, transparent)


def _render(path, res, transparent):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent; sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)


def clay():
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; s = sc.display.shading
    s.light = 'STUDIO'; s.color_type = 'MATERIAL'; s.show_cavity = True; s.cavity_type = 'BOTH'
    sc.view_settings.view_transform = 'Standard'


def studio(samples=32, engine='BLENDER_EEVEE'):
    """Soft key, fill, two rims on neutral grey, like the target sheet."""
    sc = bpy.context.scene; sc.render.engine = engine
    if engine == 'CYCLES':
        sc.cycles.samples = samples; sc.cycles.use_denoising = True
        try:
            p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
            for d in p.devices: d.use = d.type == 'METAL'
            sc.cycles.device = 'GPU'
        except Exception as e: print('cycles on CPU', e)
    else:
        sc.eevee.taa_render_samples = samples; sc.eevee.use_raytracing = True; sc.eevee.use_shadows = True
    sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = .2
    w = sc.world or bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs[0].default_value = (.42, .43, .47, 1); bg.inputs[1].default_value = .75
    for n, loc, size, power, col in (('Key', (-1.3, -2.6, 2.6), 1.6, 60, (1, .95, .89)), ('Fill', (2.4, -2, 1.2), 2.2, 16, (.86, .92, 1)),
                                     ('RimL', (1.7, 1.7, 1.9), .9, 55, (1, .86, .74)), ('RimR', (-1.8, 1.6, 1.7), .9, 45, (.9, .93, 1))):
        if bpy.data.objects.get(n): continue
        l = bpy.data.lights.new(n, 'AREA'); l.size = size; l.energy = power; l.color = col
        o = bpy.data.objects.new(n, l); sc.collection.objects.link(o); o.location = loc
        o.rotation_euler = (Vector(loc) - Vector((0, 0, .8))).to_track_quat('Z', 'Y').to_euler()
