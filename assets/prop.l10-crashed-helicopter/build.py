"""Crushed landing gear and folded rotor on the military airframe."""
import bpy
from mathutils import Euler, Matrix, Vector
from sslib.relief_fleet import windhover
from sslib.street_frontages import run


def crash(s):
    windhover(s)
    bpy.context.view_layer.update()
    roll = Euler((.62, .29, 0)).to_matrix()
    # Freeze all moving parts before folding the boom and rotor blades.
    s.protected = {'body'}
    for obj in list(s.root.children_recursive):
        if obj.type != 'MESH':
            continue
        obj.data.transform(obj.matrix_world)
        obj.parent = s.body
        obj.matrix_local = Matrix.Identity(4)
        for v in obj.data.vertices:
            x, y, z = v.co
            if obj.name.startswith('rotor'):
                # Splintered stubs on the low side, bent blades on the high side.
                x = -.3 + (x+.3) * (.33 if x>0 else .19)
                y *= .28 if y<0 else .41
                z -= .47*(abs(x+.3)+abs(y))
            if x < -2.35:
                z -= (-x-2.35)*.77
                y += (-x-2.35)*.24
            if z < .5:
                z = .5+(z-.5)*.24
            v.co = roll @ Vector((x,y,z))
            if v.co.z < .31:
                v.co.z = .31 + (v.co.z-.31)*.12
    # Splinter and torn skin beside the broken hub.
    for i in range(3):
        s.box('fragment',(2.3-i*2.15,2.38+.53*i,.124),(.91+i*.29,.16,.09),'uiDark',angle=.24+i*.41)
        s.box('stripe',(2.3-i*2.15,2.38+.53*i,.18),(.096,.16,.025),'schoolBusYellow',angle=.24+i*.41)
    bpy.context.view_layer.update()
    bounds=[obj.matrix_world @ v.co for obj in s.root.children_recursive if obj.type=='MESH' for v in obj.data.vertices]
    for axis,span in enumerate((10.3563,7.5547,3.5493)):
        low=min(v[axis] for v in bounds)
        high=max(v[axis] for v in bounds)
        s.body.scale[axis]=span/(high-low)
        s.body.location[axis]=-(low if axis==2 else (low+high)/2)*s.body.scale[axis]


run('prop.l10-crashed-helicopter', __file__, recipe=crash, physics=False)
