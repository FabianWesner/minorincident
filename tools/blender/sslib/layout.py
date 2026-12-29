"""Hybrid district export: unique meshes merged by palette, prop references as empties.
Placement/assembly pattern adapted from Bruno Simon folio-2025 (MIT).
"""
import bpy
import hashlib
import json
import math
from pathlib import Path

from sslib import crmath
from sslib.palette import mat
from sslib.canonical_scale import canon

def material(token):
    m = mat(token)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .85
    return m

def box(name, token, size, pos):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(pos[0], -pos[2], pos[1]))
    o = bpy.context.object
    o.name = name
    o.scale = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(material(token))
    bevel = o.modifiers.new('toy_edges', 'BEVEL'); bevel.width = min(0.07, min(size) * 0.15); bevel.segments = 1
    bpy.ops.object.modifier_apply(modifier=bevel.name)
    return o

DOOR_LANE = 3.0   # m kept free of entrance hedges in front of a building door

def empty(name, pos, yaw=0, scale=(1,1,1)):
    o = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(o)
    o.location = (pos[0], -pos[2], pos[1]); o.rotation_euler.z = -yaw; o.scale = (scale[0], scale[2], scale[1])
    return o

class Layout:
    def __init__(self, district, title, size=None, canopy='marker'):
        self.canopy = canopy
        # size=(width, depth) selects the flat L1 v2 mode: one rectangular ground slab, one W-E road axis, no default props.
        flat = size is not None
        W, D = size or (56, 56)
        bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
        self.root = Path(__file__).resolve().parents[3]
        self.manifest = {a['id']: a for a in json.loads((self.root / 'src/assets/manifest.json').read_text())}
        # Layouts and clearance use the authored world envelope even when the render model changes.
        for model in self.manifest.values():
            footprint = model.get('world', {}).get('footprint')
            if footprint:
                model['dimensions'] = footprint
        self.layers = [[] for _ in range(6)]
        self.empties = []
        self.data = dict(version=1, district=district, title=title, bounds=[[-W/2,-D/2],[W/2,-D/2],[W/2,D/2],[-W/2,D/2],[-W/2,-D/2]], roads={'nodes': [], 'edges': []}, placements=[], anchors={}, buildings=[], colliders=[], lawns=[], walkable={'cellSize': 1, 'excluded': []}, lightGroups=[], acousticZones=[], surfaces=[], layers=[dict(tier=i, remove=[], disableLights=[]) for i in range(1,6)])
        self.box('bedrock', 'woodWarm', [W,1,D], [0,-0.65,0])
        self.box('terrain', 'grass', [W,0.25,D], [0,-0.13,0])
        self.data['surfaces'].append(dict(surface='grass', polygon=self.data['bounds']))
        if flat:
            self.flat_ground(W, D)
            return
        self.road_cross()
        for name, p in {'player-start': [0,0,4], 'arrival': [0,0,24], 'exit': [0,0,-24], 'safe-point': [5,0,11], 'cat-perch': [-18,3,-19], 'crow-roost': [20,4,-20]}.items(): self.anchor(name,p)
        for i, (x,z) in enumerate([(-23,-23),(23,-23),(-23,23),(23,23)]):
            self.data['lawns'].append(dict(min=[x-3,z-3], max=[x+3,z+3]))
            for dx,dz in [(0,0),(2,0),(0,2)]: self.place('prop.tree', [x+dx,0,z+dz])
            self.place('prop.hedge', [x-2,0,z])
            for j in range(5): self.box('flower', 'schoolBusYellow' if j%2 else 'survivorRed', [.18,.2,.18], [x-2+j*.7,.25,z-2])
        for z in range(-20,21,8):
            for x in [-5,5]: self.place('prop.street-lamp', [x,0,z]); self.place('prop.picket-fence', [x*1.6,0,z], yaw=math.pi/2)
        for x,z in [(-6,-6),(6,6),(-6,6),(6,-6)]: self.place('prop.traffic-cone', [x,0,z])
        for x,z in [(10,-6),(-10,6),(20,-6),(-20,6)]: self.place('veh.sedan-red', [x,0,z])
        for block in range(4): self.data['lightGroups'].append(dict(id=f'block-{block}', offAt=3 if block%2==0 else 5))
        self.data['acousticZones'].append(dict(id='outdoor', preset='park' if district=='D-PARK' else 'suburb-open' if district=='D-RES' else 'street', polygon=self.data['bounds']))
        for tier in range(1,6):
            self.place('veh.wreck', [(-1 if tier%2 else 1)*3,0,-22+tier*7], tier=tier, allowed=True)
            for j in range(tier): self.box(f'rubble-{tier}-{j}', 'brick' if tier<4 else 'uiDark', [0.8+j*.25,.3+j*.1,.6], [-9+j, .2, -8+tier*4], tier)
            if tier>=2: self.box(f'blood-{tier}', 'blood', [2+ tier*.3,.015,1.3], [6, .08, -20+tier*6], tier)
            if tier>=3:
                self.box(f'char-{tier}', 'uiDark', [2,.03,2], [14,.1,-8+tier], tier)
                self.box(f'board-{tier}', 'woodWarm', [3,.25,.2], [-14,1.5,9.9], tier)
        # Retain the legacy decay target as an inert marker; its unsupported
        # demo slab must never render in the delivered districts.
        # canopy (4a2063721, 2026-10-11): 'marker' (default) is that empty. 'slab' keeps the demo slab for districts shipped
        # before it and never re-baked (D-MAIN, D-EDGE, D-CIVIC, D-PARK). 'stripped' is the hand edit 4a2063721 made to the
        # D-RES/D-SCHOOL/D-SHOP base GLBs: slab mesh removed, its node kept with the slab's quantization scale 2.5.
        if canopy=='slab': self.box('collapse-canopy', 'schoolBusYellow', [5,.2,2], [14,3,-8])
        else: self.empties.append(empty('collapse-canopy', [14,3,-8], scale=(2.5,2.5,2.5) if canopy=='stripped' else (1,1,1)))
        self.data['layers'][4]['remove'].append('collapse-canopy')
        self.data['layers'][2]['disableLights'] = ['block-0','block-2']
        self.data['layers'][4]['disableLights'] = ['block-1','block-3']

    def flat_ground(self, W, D):
        """Placeholder ground: one W-E street (5 m carriageway) on z=0; lane A replaces it with the real street graph."""
        self.data['roads']['nodes'] = [dict(id='west', point=[-W/2,0]), dict(id='center', point=[0,0]), dict(id='east', point=[W/2,0])]
        for a, b in [('west','center'),('center','east')]:
            pa, pb = [n['point'] for n in self.data['roads']['nodes'] if n['id'] in (a,b)]
            self.data['roads']['edges'].append(dict(id=a+'-'+b, start=a, end=b, points=[pa,pb], laneWidth=5))
        self.box('road-main', 'asphalt', [W,.08,5], [0,.01,0])
        self.data['surfaces'].append(dict(surface='asphalt', polygon=[[-W/2,-2.5],[W/2,-2.5],[W/2,2.5],[-W/2,2.5],[-W/2,-2.5]]))
        for block in range(4): self.data['lightGroups'].append(dict(id=f'block-{block}', offAt=3 if block%2==0 else 5))
        self.data['acousticZones'].append(dict(id='outdoor', preset='suburb-open', polygon=self.data['bounds']))
        # L1 v2 has no decay tiers; one buried marker per tier keeps every w1..w5 export non-empty so packing works.
        for tier in range(1, 6): self.box(f'tier-{tier}-marker', 'grass', [.2,.02,.2], [0,-.3,0], tier)

    def zone(self, name, polygon):
        """Named gameplay polygon (no-bike zones, car-wash bay): exported as data['zones'] plus a centroid anchor of the same name."""
        ring = [list(p) for p in polygon]
        if ring[0] != ring[-1]: ring.append(ring[0])
        self.data.setdefault('zones', {})[name] = ring
        pts = ring[:-1]
        self.anchor(name, [sum(p[0] for p in pts)/len(pts), 0, sum(p[1] for p in pts)/len(pts)])

    def road_cross(self):
        nodes = [dict(id='center', point=[0,0]),dict(id='north',point=[0,-28]),dict(id='south',point=[0,28]),dict(id='west',point=[-28,0]),dict(id='east',point=[28,0])]
        self.data['roads']['nodes'] = nodes
        for n in nodes[1:]: self.data['roads']['edges'].append(dict(id=n['id'], start='center', end=n['id'], points=[[0,0],n['point']], laneWidth=7))
        for axis in [0,2]:
            s=[7,.08,56]; s[axis]=56; s[2-axis]=7
            self.box('road-'+str(axis), 'asphalt', s, [0,.01,0])
            for side in [-4.2,4.2]:
                sz=[1.4,.18,56]; sz[axis]=56; sz[2-axis]=1.4
                p=[0,.04,0]; p[2-axis]=side; self.box('curb', 'sidewalk', sz,p)
            for v in range(-24,25,4):
                if abs(v)<6: continue
                p=[0,.065,0]; p[axis]=v; sz=[.15,.018,.15]; sz[axis]=1.8
                self.box('lane-mark', 'picketWhite',sz,p)
            for v in [-6,6]:
                for k in range(-3,4):
                    p=[0,.066,0]; p[axis]=v; p[2-axis]=k; sz=[.65,.018,.65]; sz[axis]=1.1
                    self.box('crosswalk','picketWhite',sz,p)
        self.data['surfaces'] += [dict(surface='asphalt', polygon=[[-3.5,-28],[3.5,-28],[3.5,28],[-3.5,28],[-3.5,-28]]),dict(surface='asphalt', polygon=[[-28,-3.5],[28,-3.5],[28,3.5],[-28,3.5],[-28,-3.5]])]

    def box(self,name,token,size,pos,tier=0):
        o=box(name,token,size,pos); self.layers[tier].append(o)
        if tier==0 and pos[1]<.4 and size[1]<.4 and token in ['woodWarm','sidewalk','uiDark']:
            x,z=pos[0],pos[2]; hx,hz=size[0]/2,size[2]/2
            surface='wood' if token=='woodWarm' else 'metal' if name=='rail' else 'gravel' if token=='uiDark' else 'tile'
            self.data['surfaces'].append(dict(surface=surface,height=pos[1]+size[1]/2,polygon=[[x-hx,z-hz],[x+hx,z-hz],[x+hx,z+hz],[x-hx,z+hz],[x-hx,z-hz]]))
        return o
    def anchor(self,name,pos):
        self.data['anchors'][name]=dict(position=pos,yaw=0)
        self.empties.append(empty('anchor:'+name,pos))
    def place(self,asset,pos,yaw=0,tier=0,allowed=False,scale=(1,1,1),tint=None):
        scale=canon(self.data['district'],asset,scale)
        id=f'{asset}:{len(self.data["placements"])}'
        m=self.manifest[asset]
        # dressed_dims: asset dimensions a legacy district was dressed with (placeholders or older models); see building().
        source=dict(zip('xyz',self.dressed_dims[asset])) if asset in getattr(self,'dressed_dims',{}) else m['dimensions']
        dims=[source[a]*scale[i] for i,a in enumerate(['x','y','z'])]
        # exact_trig: correctly rounded sin/cos (sslib/crmath.py) for districts whose committed bake came from a host with a
        # correctly rounded libm; the others keep the host libm they were baked with (macOS), so their digits stay put.
        trig=crmath if getattr(self,'exact_trig',False) else math
        c,s=trig.cos(yaw),trig.sin(yaw)
        sx=abs(c)*dims[0]+abs(s)*dims[2]; sz=abs(s)*dims[0]+abs(c)*dims[2]
        aabb=dict(min=[pos[0]-sx/2,pos[1],pos[2]-sz/2],max=[pos[0]+sx/2,pos[1]+dims[1],pos[2]+sz/2])
        p=dict(id=id,assetId=asset,position=pos,yaw=yaw,scale=list(scale),minTier=tier,maxTier=5,allowRoad=allowed,visualAabb=aabb,lightGroup=f'block-{len(self.data["placements"])%4}')
        if tint: p['tint']=tint
        self.data['placements'].append(p)
        o=empty('inst:'+asset+':'+str(len(self.data['placements'])),pos,-yaw if getattr(self,'yaw_matches_collision',False) else yaw,scale); o['assetId']=asset; o['lightGroup']=p['lightGroup']
        if tint: o['tint']=tint
        o['minTier']=tier; o['maxTier']=5; self.empties.append(o)
        for i,crown in enumerate(m.get('foliage',{}).get('crowns',[])):
            cx,cy,cz=[crown['position'][a]*scale[a] for a in range(3)]
            cp=[pos[0]+cx*math.cos(yaw)+cz*math.sin(yaw),pos[1]+cy,pos[2]-cx*math.sin(yaw)+cz*math.cos(yaw)]
            radii=tuple(crown['radius'][a]*scale[a] for a in range(3))
            marker=empty('crown:'+id+':'+str(i),cp,scale=radii)
            marker['foliageColors']=m['foliage']['colors'];marker['minTier']=tier;marker['maxTier']=5;self.empties.append(marker)
        if m['world']['solid']: self.data['colliders'].append(dict(id=id,aabb=aabb,minTier=tier,maxTier=5))
        return id
    def building(self,asset,x,z,door,title):
        id=self.place(asset,[x,0,z]); aabb=self.data['placements'][-1]['visualAabb']
        self.data['buildings'].append(dict(id=id,assetId=asset,aabb=aabb,label=title))
        self.anchor(door,[x,0,z+ (aabb['max'][2]-z)+1])
        width=aabb['max'][0]-aabb['min'][0]; height=aabb['max'][1]
        front=aabb['max'][2]
        for side in [-1,1]:
            tx=x+side*(width*.65)
            # Fit narrow side gardens without extending the canopy into a traffic lane.
            tree_scale=min(1,(abs(tx)-max(e['laneWidth'] for e in self.data['roads']['edges'])/2-.1)/(self.manifest['prop.tree']['dimensions']['x']/2))
            self.place('prop.tree',[tx,0,z],scale=(tree_scale,1,tree_scale))
            for dz in [-2,2]: self.place('prop.garden-bush-small',[x+side*(width*.65),0,z+dz])
            # Entrance hedges keep a DOOR_LANE-wide lane clear in front of the door (the door anchor must stay on walkable nav cells).
            # Districts dressed before the door-lane rule (cfbf895be, 2026-10-08) set door_lane=False and keep width*.34.
            hedge_x=max(width*.34,DOOR_LANE/2+self.manifest['prop.hedge']['dimensions']['x']/2) if getattr(self,'door_lane',True) else width*.34
            self.place('prop.hedge',[x+side*hedge_x,0,front+.55])
            for j in range(8): self.place('prop.flower',[x+side*(width*.32)+j*.25-.9,0,front+1.2])
        self.data['lawns'].append(dict(min=[x-width*.5,front+1.5],max=[x+width*.5,front+2.7]))
        self.box('burned-facade', 'uiDark', [width*.8,height*.5,.035], [x,height*.32,aabb['max'][2]+.055],3)
        for j in range(4):
            self.box('fallen-facade', 'brick', [.7+j*.12,.25+j*.07,.5], [x-width*.35+j*width*.22,.2,aabb['max'][2]+.8],5)
        self.box('broken-roof', 'uiDark', [width*.45,.25,1.2], [x+width*.2,height*.72,z],5)
        if asset in getattr(self,'dressed_dims',{}):
            # 23fdbb7d1 (2026-10-07, delivered art registered) fitted the real model into the placeholder footprint the
            # district was dressed around, without re-dressing: uniform scale, centred, and the building's own boxes (visual,
            # collider, building, acoustic zone, floor tile) follow; the dressing, door anchor and GLB empty keep the
            # placeholder.
            real=self.manifest[asset]['dimensions']; px,py,pz=self.dressed_dims[asset]
            k=min(px/real['x'],pz/real['z'])
            next(p for p in self.data['placements'] if p['id']==id)['scale']=[k,k,k]
            aabb['min'][0],aabb['max'][0]=x-real['x']*k/2,x+real['x']*k/2
            aabb['min'][2],aabb['max'][2]=z-real['z']*k/2,z+real['z']*k/2
            aabb['max'][1]=real['y']*k
        self.data['acousticZones'].append(dict(id=id,preset='interior-large' if asset in ['bld.supermarket','bld.school','bld.gym','bld.hospital'] else 'interior-small',polygon=[[aabb['min'][0],aabb['min'][2]],[aabb['max'][0],aabb['min'][2]],[aabb['max'][0],aabb['max'][2]],[aabb['min'][0],aabb['max'][2]],[aabb['min'][0],aabb['min'][2]]]))
        self.data['surfaces'].append(dict(surface='tile',polygon=self.data['acousticZones'][-1]['polygon']))

    def export(self):
        out=self.root/'public/assets/layouts'; out.mkdir(parents=True,exist_ok=True)
        # Hash geometry in game-independent Blender coordinates before merging; exclude timestamps.
        canonical=[]
        for tier,objects in enumerate(self.layers):
            for o in objects:
                canonical.append([tier,o.name,o.data.materials[0].name,[list(v.co) for v in o.data.vertices],[list(p.vertices) for p in o.data.polygons],list(o.location)])
        self.data['geometryHash']=hashlib.sha256(json.dumps(canonical,sort_keys=True,separators=(',',':')).encode()).hexdigest()
        for tier,objects in enumerate(self.layers):
            removable=set(sum([l['remove'] for l in self.data['layers']],[]))
            groups={}
            for o in objects:
                # Authored open terrain keeps one local root per ownership chunk.
                key=o.get('terrainChunk') or (o.name if o.name in removable else o.get('layoutBatch', o.data.materials[0].name))
                groups.setdefault(key,[]).append(o)
            merged=[]
            for name,parts in groups.items():
                bpy.ops.object.select_all(action='DESELECT')
                for p in parts: p.select_set(True)
                bpy.context.view_layer.objects.active=parts[0]; bpy.ops.object.join()
                parts[0].name=name; merged.append(parts[0])
            bpy.ops.object.select_all(action='DESELECT')
            for o in merged + (self.empties if tier==0 else []): o.select_set(True)
            suffix='base' if tier==0 else f'w{tier}'
            bpy.ops.export_scene.gltf(filepath=str(out/f'{self.data["district"]}.{suffix}.glb'),export_format='GLB',use_selection=True,export_extras=True,export_yup=True)
            if tier==0:
                # Without these markers the game draws the ground and none of the placed objects.
                raw=(out/f'{self.data["district"]}.base.glb').read_bytes()
                nodes=json.loads(raw[20:20+int.from_bytes(raw[12:16],'little')])['nodes']
                marked=sum('assetId' in n.get('extras',{}) for n in nodes)
                if marked<len(self.data['placements']): raise RuntimeError(f'export kept {marked} of {len(self.data["placements"])} placement markers')
        # Districts baked before box surfaces carried a height (D-EDGE, D-SCHOOL, D-CIVIC, D-PARK) ship without the key.
        if not getattr(self,'surface_heights',True):
            for surface in self.data['surfaces']: surface.pop('height',None)
        (out/f'{self.data["district"]}.layout.json').write_text(json.dumps(self.data,sort_keys=True,indent=2)+'\n')
