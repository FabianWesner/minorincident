"""Poses by direction: say where a limb should point, the joint rotation follows. Axes: x = her left, y = up, z = forward.
All joints rest without rotation (kit/rig.py), so a rotation in figure axes is the joint's own rotation."""
import bpy, numpy as np
from mathutils import Matrix, Quaternion, Vector

FIG = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))                    # figure axes -> Blender
TIP = dict(arm='foreArm', foreArm='hand', hand='middle', leg='shin', shin='foot', foot='toe')


class Pose:
    def __init__(self, rig, name):
        self.rig = rig; self.b = rig.data.bones; self.R = {b.name: Quaternion() for b in self.b}; self.move = Vector((0, 0, 0)); self.name = name
    def at(self, n): return FIG.transposed() @ self.b[n].head_local
    def world(self, n):
        q = Quaternion(); b = self.b[n]
        while b: q = self.R[b.name] @ q; b = b.parent
        return q
    def turn(self, n, x=0, y=0, z=0):
        """degrees: x nods forward, y turns to her left, z leans to her right"""
        self.R[n] = Quaternion((0, 1, 0), np.radians(y)) @ Quaternion((1, 0, 0), np.radians(x)) @ Quaternion((0, 0, 1), np.radians(z)) @ self.R[n]; return self
    def aim(self, n, d, twist=0):
        s = n[-1]; rest = (self.at(TIP[n[:-1]] + s) - self.at(n)).normalized(); p = self.b[n].parent; G = self.world(p.name) if p else Quaternion(); w = G.inverted() @ Vector(d).normalized()
        self.R[n] = Quaternion(w, np.radians(twist)) @ rest.rotation_difference(w); return self
    def curl(self, s, deg, thumb=12, spread=0):
        m = 1 if s == 'L' else -1; palm = Vector((-m, -.35, .1)).normalized()
        for f, k in (('index', .8), ('middle', 1), ('little', 1.15)):
            d = (self.at(f + 'Tip' + s) - self.at(f + s)).normalized(); ax = d.cross(palm).normalized()
            for j, g in ((f + s, .9), (f + 'Tip' + s, 1.1)): self.R[j] = Quaternion(ax, np.radians(deg * k * g))
        self.R['thumb' + s] = Quaternion(Vector((0, 1, 0)), np.radians(-m * thumb)) @ Quaternion(Vector((1, 0, 0)), np.radians(-thumb * .5)); return self
    def foot(self, n):
        q = self.world(n); p = self.at('root'); chain = []; b = self.b[n]
        while b: chain.append(b); b = b.parent
        pos = self.move.copy(); G = Quaternion(); prev = Vector((0, 0, 0))
        for b in reversed(chain): h = self.at(b.name); pos = pos + G @ (h - prev); G = G @ self.R[b.name]; prev = h
        return pos
    def ground(self, *feet):
        """sets the lowest of these joints back to its rest height"""
        self.move.y -= min(self.foot(f).y - self.at(f).y for f in feet); return self
    def action(self):
        rig = self.rig; a = bpy.data.actions.new(self.name); rig.animation_data_create(); rig.animation_data.action = a; A = FIG.to_quaternion()
        for b in rig.pose.bones:
            r = b.bone.matrix_local.to_quaternion(); b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = r.inverted() @ (A @ self.R[b.name] @ A.inverted()) @ r; b.location = r.inverted() @ (FIG @ self.move) if b.name == 'root' else (0, 0, 0)
            for f in (1, 12): b.keyframe_insert('rotation_quaternion', frame=f); b.keyframe_insert('location', frame=f)
        t = rig.animation_data.nla_tracks.new(); t.name = self.name; t.strips.new(self.name, 1, a); rig.animation_data.action = None; return a
