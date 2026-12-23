"""Export one rigged, vertex-painted figure for the standard asset packer."""
import bpy
import sys
import json
from math import cos, sin, tau
from mathutils import Euler, Vector
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[3]
CACHE = ROOT / '.cache/assets/figures'
# Paired with featureRole in skin-crowd-lod. Animal shaders ignore this paint tag.
FEATURE = -7
PATTERN = -8
SUPPORT = -9


def xyz(p):
    return p[0], -p[2], p[1]


def linear(color):
    def channel(i):
        c = int(color[i:i + 2], 16) / 255
        return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return tuple(channel(i) for i in [0, 2, 4])


class Figure:
    def __init__(self, path):
        data = json.loads(path.read_text())
        self.id = data['id']
        self.lod = data['lod']
        self.section_limit = [16, 10, 6][self.lod]
        self.oval_limit = [12, 8, 6][self.lod]
        self.bones = data['bones']
        self.names = [b['name'] for b in self.bones]
        self.p = {b['name']: Vector(b['point']) for b in self.bones}
        self.owner = data['indices']
        self.roles = data['roles'] or [0] * len(self.owner)
        # Joint that takes each point along in a cut, where that is not the one that weighs most.
        self.cut_owner = None
        self.colors = data['colors']
        self.faces = list(zip(*[iter(data['faces'])] * 3))
        self.verts = list(zip(*[iter(data['points'])] * 3))

    def bead(self, joint, tint, a, b, r, end=None, role=0, sides=6):
        """A tapered cord with faceted ends, in game metres."""
        a, b = Vector(a), Vector(b)
        w = (b - a).normalized()
        u = w.orthogonal().normalized()
        v = w.cross(u)
        n = min(sides, [9, 6, 4][self.lod])
        start = len(self.owner)
        color = linear(tint)
        for k, (p, radius) in enumerate([(a, r), (b, r if end is None else end)]):
            for i in range(n):
                t = i * tau / n
                self.verts.append(tuple(p + radius * (u * cos(t) + v * sin(t))))
                self.colors.extend(c * (.84 if k == 0 else 1) for c in color)
                self.roles.append(role)
                self.owner.append(self.names.index(joint))
        for i in range(n):
            x, y = start + i, start + (i + 1) % n
            self.faces.extend([(x, y, x + n), (x + n, y, y + n)])
            if 0 < i < n - 1:
                self.faces.extend([(start, y, x), (start + n, x + n, y + n)])

    def cord(self, joint, tint, points, r, role=0):
        for a,b in zip(points, points[1:]):
            self.bead(joint, tint, a, b, r, role=role, sides=5)

    def loft(self, joint, tint, origin, rings, role=0, sides=12, rotation=(0, 0, 0)):
        """Skins follow the grain from bottom to top. Each cross section
        is given by height, two radii, and optional x/z offsets."""
        basis = Euler(rotation).to_matrix()
        n = min(sides, self.section_limit)
        color = linear(tint)
        center = Vector(origin)
        previous = []
        for j, ring in enumerate(rings):
            h, rx, rz, *offset = ring
            dx, dz = (offset + [0, 0])[:2]
            row = []
            for i in range(1 if not rx and not rz else n):
                angle = tau*i/n
                local = Vector((rx*cos(angle)+dx, h, rz*sin(angle)+dz))
                row.append(len(self.owner))
                self.verts.append(tuple(center + basis @ local))
                self.colors.extend(c*(.76+.27*j/(len(rings)-1)) for c in color)
                self.roles.append(role)
                self.owner.append(self.names.index(joint))
            if j:
                for i in range(n):
                    a, b = previous[i%len(previous)], previous[(i+1)%len(previous)]
                    c, d = row[i%len(row)], row[(i+1)%len(row)]
                    if c != d:
                        self.faces.append((a,c,d))
                    if a != b:
                        self.faces.append((d,b,a))
            if j == 0 or j == len(rings)-1:
                for i in range(1,len(row)-1):
                    face = (row[0], row[i], row[i+1])
                    self.faces.append(face if j==0 else face[::-1])
            previous = row

    def oval(self, joint, tint, origin, radii, role=0, sides=10, rotation=(0,0,0)):
        x, y, z = radii
        n = max(3, min(sides, self.oval_limit)//2)
        rings = [(-y,0,0)]
        for i in range(1,n):
            a = tau*(i/n-.5)*.5
            rings.append((y*sin(a),x*cos(a),z*cos(a)))
        self.loft(joint,tint,origin,[*rings,(y,0,0)],role,sides,rotation)

    def influences(self):
        """Blend along the anatomical axis of the rest limb. Keep both
        the watch and hems rigid. Only the rings around the fold flex."""
        if 'pawFL' in self.p:
            # Quadruped paws have their own contact hierarchy.
            for i, index in enumerate(self.owner):
                yield i, index, 1
            return
        axes = {}
        for side in ('L', 'R'):
            for start, hinge, end, radius in [
                ('arm', 'foreArm', 'hand', .068), ('leg', 'shin', 'foot', .087),
                ('index', 'indexTip', None, .019), ('middle', 'middleTip', None, .02),
                ('little', 'littleTip', None, .016),
            ]:
                a, b = start+side, hinge+side
                if b not in self.p or a not in self.p:
                    continue
                axis = (self.p[end+side if end else b] - self.p[a]).normalized()
                axes[a] = axes[b] = (a, b, axis, radius)
        for i, index in enumerate(self.owner):
            name = self.names[index]
            v = Vector(self.verts[i])
            if name in axes:
                a, b, axis, radius = axes[name]
                fraction = .5 + (v - self.p[b]).dot(axis) / (radius*2)
            elif name == 'torso' and 'chest' in self.p and 'spine' in self.p:
                # The neck, shirt and webbing must move together with the
                # same spinal roll that carries the shoulder pivots.
                if v.y < .694:
                    a, b, fraction = 'hip', 'torso', (v.y-.62)/.074
                elif v.y > .76:
                    a, b, fraction = 'spine', 'chest', (v.y-.76)/.112
                else:
                    a, b, fraction = 'torso', 'spine', (v.y-.66)/.1
            elif name in ('smileL', 'smileR'):
                a, b, fraction = 'smileL', 'smileR', .5 + v.z/.046
            elif name == 'pony3':
                d = -v.x + .46*(1.34-v.y)
                if d > .34:
                    a, b, fraction = 'pony2', 'pony3', (d-.34)/.144
                else:
                    a, b, fraction = 'pony1', 'pony2', (d-.233)/.107
            else:
                yield i, index, 1
                continue
            t = min(1, max(0, fraction))
            w = round(t*t*(3-2*t), 3)
            if w < 1:
                yield i, self.names.index(a), 1-w
            if w > 0:
                yield i, self.names.index(b), w

    def cut_surfaces(self, rig):
        # Close the joint on the retained side. A shallow hexagonal plug faces
        # along each limb. The shared crowd mask reveals only the active cut.
        for part in ('head', 'armL', 'armR', 'foreArmL', 'foreArmR', 'legL', 'legR'):
            joint = next(b for b in self.bones if b['name'] == part)
            parent = joint['parent'] or 'root'
            pivot = self.p[part]
            axis = pivot - self.p[parent]
            axis = axis.normalized() if axis.length > .001 else Vector((0, 1, 0))
            radius = .072 if part == 'head' else .057 if part.startswith('leg') else .046
            # A figure in separate shells names the place and size of its raw ends.
            if isinstance(getattr(self, 'stumps', {}).get(part), list):
                self.raw_ends(rig, part, self.stumps[part])
                continue
            if part in getattr(self, 'stumps', {}):
                pivot, axis, radius, *raw = self.stumps[part]
                pivot, axis = Vector(pivot), Vector(axis).normalized()
            u = axis.orthogonal().normalized() * radius
            v = axis.cross(u)
            ring = [pivot + u*cos(i*tau/6) + v*sin(i*tau/6) for i in range(6)]
            points, faces = ring + [pivot + axis*.012], [(6, i, (i+1)%6) for i in range(6)]
            tints = [.24, .011, .018, 1]*6 + [.62, .08, .045, 1]
            if part in getattr(self, 'stumps', {}) and raw:
                # A torn rim, wet flesh and the end of the bone.
                rim = lambda k, up, torn: [pivot + (u*cos(i*tau/8) + v*sin(i*tau/8))*(k + torn*sin(i*2.6)) + axis*up for i in range(8)]
                points = rim(1, -.004, .12) + rim(.36, .012, .04) + [pivot + axis*.026]
                faces = [f for i in range(8) for j in [(i+1)%8] for f in ((i, j, 8+j), (i, 8+j, 8+i), (16, 8+i, 8+j))]
                tints = [.10, .004, .008, 1, .30, .014, .016, 1]*4 + [.36, .035, .025, 1, .27, .016, .016, 1]*4 + [.80, .66, .45, 1]
            mesh = bpy.data.meshes.new('joint_section')
            mesh.from_pydata([xyz(p) for p in points], [], faces)
            mesh.update()
            colors = mesh.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
            colors.data.foreach_set('color', tints)
            mesh.color_attributes.active_color_index = 0
            cap = bpy.data.objects.new('stump_' + part, mesh)
            bpy.context.scene.collection.objects.link(cap)
            cap['hidden'] = True
            cap.parent = rig
            cap.modifiers.new('Skin', 'ARMATURE').object = rig
            cap.vertex_groups.new(name=parent).add(list(range(len(points))), 1, 'REPLACE')

    def raw_ends(self, rig, part, ends):
        # Modelled stumps in one mesh, each with its cap code (assets/crowdParts.ts capNames), rings of one length from the
        # skin inwards or a last single point, colours for each that take turns round it, and the joints that carry it.
        points, faces, colors, codes, carried = [], [], [], [], []
        for end in ends:
            rings, first = end['rings'], len(points)
            n = len(rings[0])
            for ring, color in zip(rings, end['colors']):
                points += [xyz(p) for p in ring]
                colors += [v for i in range(len(ring)) for v in (*color[i % len(color)], 1)]
            row = lambda r, i: first + r*n + i % n
            for r in range(len(rings) - 1):
                if len(rings[r+1]) == 1:
                    faces += [(row(r, i), row(r, i+1), row(r+1, 0)) for i in range(n)]
                else:
                    faces += [t for i in range(n) for t in ((row(r, i), row(r, i+1), row(r+1, i+1)), (row(r, i), row(r+1, i+1), row(r+1, i)))]
            if len(rings[-1]) > 1:
                faces += [(row(len(rings)-1, 0), row(len(rings)-1, i), row(len(rings)-1, i+1)) for i in range(1, n-1)]
            codes += [float(end['code'])] * (len(points) - first)
            carried.append((range(first, len(points)), end['joints']))
        mesh = bpy.data.meshes.new('joint_section')
        mesh.from_pydata(points, [], faces)
        mesh.update()
        paint = mesh.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
        paint.data.foreach_set('color', colors)
        mesh.color_attributes.active_color_index = 0
        mesh.attributes.new('_CAP', 'FLOAT', 'POINT').data.foreach_set('value', codes)
        cap = bpy.data.objects.new('stump_' + part, mesh)
        bpy.context.scene.collection.objects.link(cap)
        cap['hidden'] = True
        cap.parent = rig
        cap.modifiers.new('Skin', 'ARMATURE').object = rig
        for rows, joints in carried:
            for name, weight in joints.items():
                group = cap.vertex_groups.get(name) or cap.vertex_groups.new(name=name)
                group.add(list(rows), weight, 'REPLACE')

    def export(self, filename):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        front = bpy.data.objects.new('front', None)
        front.location.x = max(point[0] for point in self.verts)
        scene.collection.objects.link(front)
        data = bpy.data.armatures.new('Armature')
        rig = bpy.data.objects.new('Armature', data)
        scene.collection.objects.link(rig)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode='EDIT')
        for b in self.bones:
            joint = data.edit_bones.new(b['name'])
            joint.head = xyz(b['point'])
            joint.tail = joint.head + Vector((0, 0, .04))
            joint.roll = 0
        for b in self.bones:
            if b['parent']:
                data.edit_bones[b['name']].parent = data.edit_bones[b['parent']]
        bpy.ops.object.mode_set(mode='OBJECT')
        mesh = bpy.data.meshes.new('skin_body')
        mesh.from_pydata([xyz(p) for p in self.verts], [], self.faces)
        mesh.update()
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
        if hasattr(self, 'corner_uv'):
            layer = mesh.uv_layers.new()
            for loop, uv in zip(layer.data, self.corner_uv):
                loop.uv = uv
        # Fur laid over a coat borrows the normal of the skin it grows from, so both light as one.
        if hasattr(self, 'normals'):
            mesh.normals_split_custom_set_from_vertices([xyz(n) for n in self.normals])
        body = bpy.data.objects.new('skin_body', mesh)
        scene.collection.objects.link(body)
        body.parent = rig
        body.modifiers.new('Skin', 'ARMATURE').object = rig
        groups = [body.vertex_groups.new(name=n) for n in self.names]
        batches = {}
        for i, owner, weight in self.influences():
            batches.setdefault((owner, weight), []).append(i)
        for (owner, weight), points in batches.items():
            groups[owner].add(points, weight, 'REPLACE')
        # Preserve surface roles for the engine's complexion and turning shader.
        mesh.attributes.new('_ROLE', 'FLOAT', 'POINT').data.foreach_set('value', self.roles)
        if self.cut_owner:
            # The file lists the joints branch by branch, each by name.
            order = []
            def branch(parent):
                for b in sorted((b for b in self.bones if (b['parent'] or None) == parent), key=lambda b: b['name']):
                    order.append(b['name'])
                    branch(b['name'])
            branch(None)
            mesh.attributes.new('_CROWD_PART', 'FLOAT', 'POINT').data.foreach_set('value', [order.index(self.names[i]) for i in self.cut_owner])
        palette = mesh.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
        colors = self.colors
        rgba = [v for i in range(0,len(colors),3) for v in (*colors[i:i+3],1)]
        palette.data.foreach_set('color', rgba)
        mesh.color_attributes.active_color_index = 0
        if self.id.startswith('inf.'):
            self.cut_surfaces(rig)
        bpy.ops.export_scene.gltf(filepath=str(filename), export_format='GLB', export_skins=True,
            export_animations=False, export_attributes=True, export_materials='NONE',
            export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True,
            export_yup=True, export_def_bones=False, export_extras=True)
        return len(mesh.polygons)


def export(script, design):
    folder = Path(script).resolve().parent
    name = folder.name.removeprefix('skin.')
    output = Path(sys.argv[sys.argv.index('--glb') + 1]) if '--glb' in sys.argv else folder / 'model.glb'
    subprocess.run(['node', '--import', 'tsx', 'tools/assets/figure-blueprint.mjs', name], cwd=ROOT, check=True)
    body = Figure(CACHE / (name + '.lod0.json'))
    design(body)
    body.export(output)


def postal(f, edge, neck):
    """Inset shoulder badges, tailored collar and a round enamel watch."""
    for side,k in [('L',-1),('R',1)]:
        arm='arm'+side
        x,y,z=f.p[arm]
        f.oval(arm,edge,(x+.012,y-.015,z+k*.089),(.029,.032,.009),rotation=(-.35*k,0,0))
        f.loft('torso',neck,(0,.932,0),[
            (-.033,.004,.004,.117,k*.044),(-.012,.013,.024,.1,k*.043),
            (.015,.021,.036,.082,k*.041),(.036,.012,.028,.075,k*.039)])
    wrist = 'foreArmL'
    f.oval(wrist,'ffbd4c',(.102,.648,-.318),(.042,.041,.016),sides=16,rotation=(.35,0,0))
    f.oval(wrist,'10394a',(.102,.651,-.329),(.032,.032,.009),sides=16,rotation=(.35,0,0))
    f.oval(wrist,'fff2c2',(.102,.655,-.336),(.005,.011,.004),sides=8)
    f.oval(wrist,'fff2c2',(.108,.648,-.338),(.009,.004,.004),sides=8)
    f.oval('backpackSocket','054451',(-.203,.947,0),(.016,.039,.069))


def neighbor(f, shoulder, trim, broad=False):
    """Double seam on the shoulder and a second set of shredded cuffs on turning.
    The crest sits high enough to be legible above the waist in isometric view.
    """
    for side,k in [('L',-1),('R',1)]:
        arm='arm'+side
        x,y,z=f.p[arm]
        # Sew the badge into the sloped sleeve instead of placing
        # cylinders above the shoulder.
        f.oval(arm,shoulder,(x,y+.016,z+k*.072),
               (.048 if broad else .04,.031,.013),rotation=(-.54*k,0,0))
        if f.lod < 2:
            f.oval(arm,trim,(x,y+.022,z+k*.082),(.022,.012,.007),rotation=(-.54*k,0,0))
        # One shoulder has lost its cuff. Overlapping scraps start inside
        # the sleeve, peel back and taper, with a much shorter opposite edge.
        for j in range(3 if k < 0 else 2):
            offset = -.041 + j*.039
            depth = (.173 if k < 0 else .094) - .025 * (j % 2)
            f.loft(arm,'683b48' if j != 1 else '402f40',(x,y,z),[
                (-depth,0,0,offset-.049,k*(.145+.013*j)),
                (-depth*.69,.019,.012,offset-.028,k*.123),
                (-.046,.03,.021,offset,k*.092),
                (.009,.018,.016,offset,k*.065)],-20,6)
    h=f.p['armR'].y
    # Ragged collar draped over the uniform, leaving its ID visible.
    f.loft('torso','513444',(0,h,0),[
        (-.151,0,0,.117,.074),(-.088,.014,.042,.118,.053),
        (-.05,.019,.064,.112,.026),(.018,.014,.047,.079,.014)],-20,8)
    f.loft('torso','875056',(0,h,0),[
        (-.104,0,0,.128,.018),(-.043,.013,.028,.12,.02),(.02,.012,.029,.084,.013)],-20,6)
    # A torn coat tail breaks the back outline when they chase the courier.
    for j in range(3):
        w=f.p['hip'].y
        f.loft('torso','534252' if j != 1 else '784858',(-.117,w,(j-1)*.063),[
            (-.163+j*.031,0,0,-.093),(-.064,.014,.028,-.051),
            (.013,.024,.044,-.012),(.073,.021,.033,.014)],-20,6)


def bun(f, back, height, size, ribbon, net=False):
    """Gather the crown into overlapping chignons. Hide it with the hair
    when this resident is given separate headwear by the simulation."""
    x = f.p['head'].x - back
    y = f.p['head'].y + height + .135
    role = -21 if net else -2
    f.oval('head','23545c' if net else '583027',(x,y,0),(size,size*.95,size*1.14),role,12)
    f.oval('head',ribbon,(x+.031,y-size*.66,0),(size*.92,.038,size*1.07),-21)
    for k in (-1,1):
        f.oval('head','784130',(x+.086,y-.083,k*.081),(.127,.072,.089),-2,8,(.39*k,0,.24))
    if f.lod == 2:
        return
    if net:
        for i in range(-2,3):
            curve=[]
            for j in range(7):
                lat=tau*i/15
                lng=tau*(j-1)/8
                curve.append((x+size*cos(lng)*cos(lat),y+size*sin(lng)*cos(lat),size*1.153*sin(lat)))
            f.cord('head','87c9b9',curve,.006,-21)
    else:
        for i in range(-1,2):
            f.oval('head','7c4838',(x-size*.15,y+.018,i*size*.636),(.968*size,.84*size,size*.485),-2,8,(i*.128,i*.518,-.22))


def tote(f, tint, trim):
    h, waist = f.p['armL'].y, f.p['hip'].y
    # Keep the bag on the body side of the left elbow through a stride.
    for sign in (-1,1):
        f.cord('torso',trim,[(0,h+.062,-.14),(.108*sign,h-.017,-.136),
                            (.085*sign,waist+.124,-.205),(.066*sign,waist+.036,-.236)],.012)
    f.loft('torso',tint,(0,waist,-.221),[(-.154,.1,.041),(-.132,.134,.061),(.062,.12,.064),(.076,.104,.045)],sides=10)
    f.loft('torso',trim,(0,waist,-.221),[(.04,.126,.069),(.068,.123,.067)],sides=10)
    for k in (-1,1):
        f.bead('torso','ffc352',(.066*k,waist+.016,-.277),(.066*k,waist+.069,-.277),.014)


def scarf(f, color, edge):
    for k in (-1,1):
        f.bead('neck',color,(.36,.637,k*.12),(.45,.517,0),.052,.014)
        f.bead('neck',edge,(.367,.62,k*.152),(.458,.494,0),.008)
