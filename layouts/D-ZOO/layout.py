"""L8 sanctuary: closed masonry perimeter, two public loops and service access.
Uses the shipped zoo buildings, E26 fences/furniture and E25 practical lights.
The outbreak/animal population and occluded outlet interiors belong to later lanes.
"""
import math
from sslib.canonical_scale import canon
import random
import runpy
from sslib.layout import Layout, empty
from sslib.palette import mat

l = Layout('D-ZOO', 'Sunset Grove Zoo', size=(300, 240))
l.yaw_matches_collision = True
# Replace the flat-mode demonstration road with the zoo's actual path graph.
for ob in list(l.layers[0]):
    if ob.name.startswith('road-main'):
        l.layers[0].remove(ob)
        import bpy
        bpy.data.objects.remove(ob, do_unlink=True)
l.data['surfaces'] = [s for s in l.data['surfaces'] if s['surface'] != 'asphalt']
l.data['roads'] = dict(nodes=[], edges=[])

def point(name, x, z):
    l.data['roads']['nodes'].append(dict(id=name, point=[x,z]))

def path(a, b, width=5):
    nodes = {n['id']: n['point'] for n in l.data['roads']['nodes']}
    x,z = nodes[a]; xx,zz = nodes[b]
    l.data['roads']['edges'].append(dict(id=a+'--'+b, start=a, end=b, points=[[x,z],[xx,zz]], laneWidth=width))
    sx,sz = abs(xx-x),abs(zz-z)
    l.box('clean-path', 'asphalt', [sx+width,.12,sz+width], [(x+xx)/2,.06,(z+zz)/2])
    # Paving supports feet (top .12 m), bordered by narrow light stone edging.
    for side in [-1,1]:
        # Set edging back at intersections: it must not overlap the adjacent
        # path's coplanar paving and flicker across a clean junction.
        if sx > width:
            l.box('path-edging','sidewalk',[sx-width,.12,.18],[(x+xx)/2,.06,z+side*(width/2+.09)])
        elif sz > width:
            l.box('path-edging','sidewalk',[.18,.12,sz-width],[x+side*(width/2+.09),.06,(z+zz)/2])
    l.data['surfaces'].append(dict(surface='tile',height=.12,polygon=[[min(x,xx)-width/2,min(z,zz)-width/2],[max(x,xx)+width/2,min(z,zz)-width/2],[max(x,xx)+width/2,max(z,zz)+width/2],[min(x,xx)-width/2,max(z,zz)+width/2],[min(x,xx)-width/2,min(z,zz)-width/2]]))

xs = [-96,-60,-24,0,24,60,96]
zs = [-64,0,64]
for z in zs:
    for x in xs: point(f'p{x}:{z}',x,z)
for z in zs:
    for a,b in zip(xs,xs[1:]): path(f'p{a}:{z}', f'p{b}:{z}')
for x in [-96,-24,24,96]:
    for a,b in zip(zs,zs[1:]): path(f'p{x}:{a}',f'p{x}:{b}')
point('arrival',0,70); path('p0:64','arrival',8)
point('vehicle',96,74); path('p96:64','vehicle',8)

# Detailed, continuous masonry: plinth, staggered courses, coping and capped piers.
# Render meshes and uninterrupted collision/sight boxes share the same dimensions.
def wall(name, x, z, length, along_x, gap=None):
    def masonry(part, token, size, pos):
        ob = l.box(part, token, size, pos)
        # Keep the existing detailed stone geometry, but let Three's ordinary
        # frustum culling skip unseen 24 m runs instead of drawing the entire
        # 800 m perimeter as one palette-wide mesh on every phone frame.
        coord = pos[0]-x if along_x else pos[2]-z
        chunk = math.floor((coord+length/2)/24)
        ob['layoutBatch'] = f'zoo-wall-{name}-{chunk}-{token}'
    dims = [length,4,.8] if along_x else [.8,4,length]
    # `gap` = (centre, width) along the wall. Leave both the masonry and its
    # collision open for the four destructible perimeter gates.
    spans = [(-length/2, length/2)] if gap is None else [(-length/2, gap[0]-gap[1]/2), (gap[0]+gap[1]/2, length/2)]
    for segment, (lo, hi) in enumerate(spans):
        if hi-lo < .1: continue
        if along_x:
            bounds = dict(min=[x+lo,0,z-dims[2]/2],max=[x+hi,4,z+dims[2]/2])
        else:
            bounds = dict(min=[x-dims[0]/2,0,z+lo],max=[x+dims[0]/2,4,z+hi])
        l.data['colliders'].append(dict(id=f'zoo-wall-{name}-{segment}',aabb=bounds,minTier=0,maxTier=5))
    for lo, hi in spans:
        span = hi - lo
        masonry('wall-plinth','sidewalk',[span,.4,dims[2]] if along_x else [dims[0],.4,span],[x+((lo+hi)/2 if along_x else 0),.2,z+(0 if along_x else (lo+hi)/2)])
        for row in range(6):
            count = math.ceil(span/4)+1
            for i in range(count):
                start = max(lo, lo+i*4-(2 if row%2 else 0))
                end = min(hi, lo+(i+1)*4-(2 if row%2 else 0))
                if end <= start: continue
                mid=(start+end)/2
                masonry('masonry-course','brick' if row%2 else 'woodWarm',[end-start-.025,.54,.8] if along_x else [.8,.54,end-start-.025],[x+(mid if along_x else 0),.69+row*.55,z+(0 if along_x else mid)])
        masonry('wall-coping','sidewalk',[(span if along_x else dims[0])+.08,.22,(dims[2] if along_x else span)+.22],[x+((lo+hi)/2 if along_x else 0),3.9,z+(0 if along_x else (lo+hi)/2)])
    for i in range(math.ceil(length/12)+1):
        t=-length/2+min(length,i*12)
        if gap is not None and abs(t-gap[0]) < gap[1]/2 + 2.0: continue
        px=x+(t if along_x else 0); pz=z+(0 if along_x else t)
        masonry('wall-pier','brick',[1.15,4,1.15],[px,2,pz])
        masonry('pier-cap','sidewalk',[1.35,.22,1.35],[px,4.05,pz])
for name,x,z,length,axis in [('north',0,-86,232,True),('south',0,86,232,True),('west',-116,0,172,False),('east',116,0,172,False)]:
    wall(name,x,z,length,axis,gap=(80.0,5.4) if name == 'east' else (0.0,5.4))

# Real shipped architecture: ticket pavilions, intact reptile hall and staff lodge.
for asset,x,z,label,door in [('bld.zoo-gate',0,78,'Zoo tickets','zoo-entrance'),('bld.reptile-house',-14,14,'Reptile House','reptile-door'),('bld.park-lodge',87,32,'Zoo staff and first aid','staff-door')]:
    ident=l.place(asset,[x,0,z])
    l.data['buildings'].append(dict(id=ident,assetId=asset,aabb=l.data['placements'][-1]['visualAabb'],label=label))
    l.anchor(door,[x,0,z-8] if door == 'zoo-entrance' else [x+7,0,z])

# Enclosures built from shipped metal fence modules. Each has two 5 m gates;
# permanent posts frame the openings while both routes remain navigable.
def fence(x,z,yaw=0,span=2.4):
    l.place('prop.crowd-fence',[x,0,z],yaw=yaw,scale=(span/2.38,2.4,1))
    # Bolt the zebra enclosure's service-road corner to its posts. These
    # panels otherwise topple together and trap actors beside the escape route.
    if x > 72 and z > 40: l.data['placements'][-1]['fixed'] = True

def enclosure(species,cx,cz,w=44,d=40,gates=('north','south')):
    l.zone('enclosure-'+species,[[cx-w/2,cz-d/2],[cx+w/2,cz-d/2],[cx+w/2,cz+d/2],[cx-w/2,cz+d/2]])
    for side in [-1,1]:
        for i in range(math.ceil(d/2.38)):
            span=min(2.38,d-i*2.38)
            along=-d/2+i*2.38+span/2
            if 'west' in gates and side == -1 and abs(along) < 3.5: continue
            if 'east' in gates and side == 1 and abs(along) < 3.5: continue
            fence(cx+side*w/2,cz+along,math.pi/2,span)
        offset = 5 if species == 'lion' and side == 1 else 0
        spans = [(-w/2,offset-3),(offset+3,w/2)] if ('north' if side < 0 else 'south') in gates else [(-w/2,w/2)]
        for a,b in spans:
            count=math.ceil((b-a)/2.38)
            for i in range(count):
                span=min(2.38,b-a-i*2.38)
                fence(cx+a+i*2.38+span/2,cz+side*d/2,0,span)
        if ('north' if side < 0 else 'south') in gates:
            gate_z=cz+side*d/2; path_z=0 if abs(gate_z)<32 else side*64
            l.anchor(f'{species}-gate-{"north" if side<0 else "south"}',[cx+offset,0,gate_z])
            point(f'{species}-gate-{side}',cx+offset,gate_z)
            path(f'p{cx}:{path_z}',f'{species}-gate-{side}',3 if species == 'lion' and side == 1 else 5)
    # Normal flamingos need a walkable shore spawn, not the excluded pond centre.
    l.anchor('animal-'+species,[cx-10 if species == 'flamingo' else cx,0,cz])
    l.place('prop.street-lamp',[cx+9,0,cz+5])
    l.place('prop.street-sign',[cx+5,0,cz+d/2+3])
    for dx,dz in [(-w/2+6,-d/2+6),(w/2-6,d/2-6)]:
        l.place('prop.tree',[cx+dx,0,cz+dz],scale=(.85,.85,.85))
        # Plant toward the enclosure interior, leaving clearance at its corners.
        l.place('prop.garden-bush',[cx+dx+(3 if dx<0 else -3),0,cz+dz+(2 if dz<0 else -2)])
        l.data['lawns'].append(dict(min=[cx+dx-2,cz+dz-2],max=[cx+dx+2,cz+dz+2]))
    l.place('prop.hose-reel',[cx+w/2-3,0,cz])
    l.place('prop.sprinkler',[cx+w/2-3 if species == 'flamingo' else cx+5,0,cz+3])
for species,x,z,gates in [('lion',-60,-32,('east','south')),('gorilla',60,-32,('north','south')),('elephant',-60,32,('north','south')),('zebra',60,32,('west','north'))]: enclosure(species,x,z,gates=gates)
enclosure('flamingo',0,-32,28,40,('south','west'))
# The flamingo plaza is paved and remains walkable through its centre.
import bpy
from sslib.layout import material

for x in [-96,-24,24,96]:
    for z in [-64,-32,0,32,64]:
        l.place('prop.street-lamp',[x+(6 if z==64 and x==96 else 4),0,z+4])
for z in [-64,0,64]:
    for x in [-60,0,60]:
        l.place('prop.street-lamp',[x+(6 if z==64 and x==0 else 4),0,z+4])
        l.place('prop.bench',[x+7,0,z+5],yaw=math.pi/2)
        l.place('prop.trash-bin',[x+10,0,z+5])
for x,z in [(-108,-72),(108,-72),(-108,72),(108,72)]: l.place('kit.guard-tower',[x,0,z])
for x,z in [(-104,-32),(104,-32),(0,48)]:
    l.place('kit.maintenance-corridor',[x,0,z])
    l.anchor(f'maintenance-{x}',[x+7,0,z])
# Four occluded service-tunnel outlets (L8-D2): locked masonry bunkers whose steel doors open at the breach (the
# HouseEmergence door contract in src/data/buildingDoors.ts). Door plane 3.05 m from the footprint centre; the
# paved apron runs out to the path edge (2.5 m half width + 2.95 m). Interiors are an L-shaped dark vestibule, so
# nothing inside is visible from outside even with the doors open. >= 20 m apart, all inside the perimeter.
def outlet(n, door_x, door_z, nx, nz, yaw, lamp=True):
    l.place('kit.zoo-tunnel-mouth',[door_x-3.05*nx,0,door_z-3.05*nz],yaw=yaw)
    cx,cz = door_x+nx*1.475, door_z+nz*1.475
    size = [2.95,.12,3.6] if nx else [3.6,.12,2.95]
    l.box('tunnel-apron','sidewalk',size,[cx,.06,cz])
    hx,hz = size[0]/2,size[2]/2
    l.data['surfaces'].append(dict(surface='tile',height=.12,polygon=[[cx-hx,cz-hz],[cx+hx,cz-hz],[cx+hx,cz+hz],[cx-hx,cz+hz],[cx-hx,cz-hz]]))
    l.anchor(f'tunnel-outlet-{n}',[door_x+nx*1.5,0,door_z+nz*1.5])
    if lamp: l.place('prop.street-lamp',[door_x+nx*2.2-nz*2.4,0,door_z+nz*2.2+nx*2.4])
outlet(1,-101.45,32,1,0,0)                 # west loop, facing the x=-96 path
outlet(2,101.45,32,-1,0,math.pi)           # east loop intercepts the APC approach
outlet(3,-30,-69.45,0,1,-math.pi/2)        # north loop, facing the z=-64 path
outlet(4,32,69.45,0,-1,math.pi/2)          # emerge across the south-plaza exit, intercepting the APC escape lane
l.place('prop.light-tower',[104,0,74])
l.place('prop.vending-machine',[10,0,75])
l.place('prop.hose-reel',[90,0,37])
l.place('prop.wheelbarrow',[90,0,42])
l.place('prop.crates',[84,0,42])
# Intact service parking and staff garden reuse the ordinary instanced prop families.
for x,z in [(104,32),(104,42)]: l.place('veh.sedan-red',[x,0,z])
for x,z in [(106,54),(110,54)]: l.place('prop.picket-fence',[x,0,z])
for x,z in [(110,46),(110,50)]: l.place('prop.hedge',[x,0,z])
for x,z in [(6,70),(6,72)]: l.place('prop.traffic-cone',[x,0,z])
for name,p in {'player-start':[0,0,70],'arrival':[0,0,70],'exit':[96,0,74],'safe-point':[24,0,64],'cat-perch':[-14,4,-14],'crow-roost':[86,4,32],'objective':[96,0,74],'pair-zoo-gate':[0,0,70],'pair-zoo-lion':[-60,0,-10],'pair-zoo-gorilla':[60,0,-10],'pair-zoo-service-yard':[96,0,32],'l8-safe-paths':[24,0,0],'l8-tunnel-breach':[-45,0,68]}.items(): l.anchor(name,p)
# Preserve the old generic E10 decay probes away from public paths; L8 uses W0
# throughout and live outbreak damage, so sanctuary is never pre-dressed with wrecks.
for tier in range(1,6): l.place('veh.wreck',[-106,0,-60+tier*12],tier=tier,allowed=True)
l.empties.append(empty('collapse-canopy',[0,-2,0]))
l.data['layers'][4]['remove'].append('collapse-canopy')
l.data['layers'][2]['disableLights']=['block-0','block-2']
l.data['layers'][4]['disableLights']=['block-1','block-3']
# ------------------------------------------------------------------------------------------------ the town round the zoo (dress-l8-cellar)
# Opus visual QA #34: the zoo stood on a flat dark plane. The 4 m masonry wall is closed (collision unchanged), so everything below lies outside it
# and is unreachable; it only gives the camera, which sees past the wall whenever the player walks along it, a town: a closed service-road ring
# with kerbs and lamps, roadside rows of houses, shops, flats and a gas station, parked cars, a tree screen along the bounds, and the drive-out
# spur east from the armored vehicle's gate to a military roadblock (never a bare road end).
_FACE = {'E': 0.0, 'N': math.pi / 2, 'W': math.pi, 'S': -math.pi / 2}
_rng = random.Random(1019)
_BX, _BZ = 149.4, 119.4                         # placements stay inside the bounds
_taken = []                                      # footprints (x0, z0, x1, z1) of everything placed outside the wall

def _foot(asset, x, z, yaw, sc):
    d = l.manifest[asset]['dimensions']
    dx, dz = d['x'] * sc, d['z'] * sc
    ex = abs(math.cos(yaw)) * dx + abs(math.sin(yaw)) * dz
    ez = abs(math.sin(yaw)) * dx + abs(math.cos(yaw)) * dz
    return (x - ex / 2, z - ez / 2, x + ex / 2, z + ez / 2)

def put(asset, x, z, yaw=0.0, sc=1.0, margin=0.0, tint=None, shrink=0.0):
    """Place outside the wall unless it leaves the bounds or overlaps something placed before. `shrink` trims canopies/props to their trunk."""
    sc = canon('D-ZOO', asset, sc)
    f = _foot(asset, x, z, yaw, sc)
    f = (f[0] + shrink, f[1] + shrink, f[2] - shrink, f[3] - shrink)
    if f[0] < -_BX or f[2] > _BX or f[1] < -_BZ or f[3] > _BZ: return None
    for a in _taken:
        if min(f[2], a[2]) - max(f[0], a[0]) > -margin and min(f[3], a[3]) - max(f[1], a[1]) > -margin: return None
    _taken.append(f)
    return l.place(asset, [x, 0, z], yaw=yaw, scale=(sc, sc, sc), tint=tint)

def slab(name, token, x0, x1, z0, z1, top):
    l.box(name, token, [x1 - x0, top, z1 - z0], [(x0 + x1) / 2, top / 2, (z0 + z1) / 2])
    # Asphalt slabs are walkable ground too: carry their top as a tile slab so sim feet stand on the drawn surface.
    if token == 'asphalt':
        l.data['surfaces'].append(dict(surface='tile', height=top, polygon=[[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]))

# --- the service-road ring: inner kerb walk, 8 m carriageway, outer kerb walk (distances from the wall face, 116.4 / 86.4)
for sx in (-1, 1):
    a, b, c, d = 117.0, 118.4, 125.0, 127.0
    for (x0, x1, token, top) in ((a, b, 'sidewalk', .12), (b, c, 'asphalt', .1), (c, d, 'sidewalk', .12)):
        slab('ring-ns', token, min(sx * x0, sx * x1), max(sx * x0, sx * x1), -97.0, 97.0, top)
for sz in (-1, 1):
    a, b, c, d = 87.0, 88.4, 95.0, 97.0
    for (z0, z1, token, top) in ((a, b, 'sidewalk', .12), (b, c, 'asphalt', .1), (c, d, 'sidewalk', .12)):
        slab('ring-ew', token, -127.0, 127.0, min(sz * z0, sz * z1), max(sz * z0, sz * z1), top)
for t in range(-96, 97, 8):                     # dashed centre lines
    for sx in (-1, 1): l.box('ring-line', 'picketWhite', [.2, .01, 3.6], [sx * 121.7, .105, t])
for t in range(-124, 125, 8):
    for sz in (-1, 1): l.box('ring-line', 'picketWhite', [3.6, .01, .2], [t, .105, sz * 91.7])
# --- the drive-out: apron from the vehicle pad to the east wall (inside), a steel service gate in the wall, the spur outside to the roadblock
slab('apron-road', 'asphalt', 96.0, 118.4, 77.0, 83.0, .1)
slab('apron-link', 'asphalt', 96.0, 100.0, 74.0, 77.2, .1)
slab('apron-kerb-n', 'sidewalk', 100.0, 116.4, 76.0, 77.0, .12); slab('apron-kerb-s', 'sidewalk', 96.0, 116.4, 83.0, 84.0, .12)
slab('spur-road', 'asphalt', 125.0, 147.0, 77.0, 83.0, .1)
slab('spur-kerb-n', 'sidewalk', 127.0, 147.0, 75.2, 77.0, .12); slab('spur-kerb-s', 'sidewalk', 127.0, 147.0, 83.0, 84.8, .12)
slab('gate-apron', 'asphalt', 116.4, 118.4, 77.0, 83.0, .1)
for t in range(104, 147, 8): l.box('spur-line', 'picketWhite', [3.6, .01, .2], [t, .105, 80.0])
# the gate: two steel leaves in the wall gap (visual only, the wall collider stays whole), brick piers and a lintel with a sign
GZ, GW = 80.0, 5.4
for side in (-1, 1):
    pz = GZ + side * (GW / 2 + .6)
    l.box('gate-pier', 'brick', [1.2, 4.4, 1.2], [116.0, 2.2, pz]); l.box('gate-pier-cap', 'sidewalk', [1.45, .22, 1.45], [116.0, 4.5, pz])
for leaf in (-1, 1):
    z0, z1 = (GZ - GW / 2, GZ) if leaf < 0 else (GZ, GZ + GW / 2)
    for y in (.3, 1.5, 2.85): l.box('gate-rail', 'silver', [.12, .12, z1 - z0], [116.0, y, (z0 + z1) / 2])
    for k in range(0, int((z1 - z0) / .22) + 1): l.box('gate-bar', 'silver', [.05, 2.6, .05], [116.0, 1.6, z0 + .11 + k * .22 if z0 + .11 + k * .22 < z1 else z1 - .05])
    l.box('gate-post', 'silver', [.2, 3.0, .2], [116.0, 1.5, z0 + .1 if leaf < 0 else z1 - .1])
l.box('gate-lintel', 'silver', [.35, .3, GW + 1.2], [116.0, 4.15, GZ]); l.box('gate-sign', 'woodWarm', [.12, .7, 3.2], [115.55, 3.55, GZ])
l.anchor('l8-drive-out-gate', [116.0, 0, GZ])
# --- buildings and fillers
POOL = {'W': [('bld.apartment-block-b', 1.0), ('bld.apartment-block-a', 1.0), ('bld.storefront-row', .9), ('bld.house-d', .9), ('bld.supermarket', 1.0), ('bld.house-c', .85), ('bld.apartment-block-a', 1.0), ('bld.house-e', .9)],
        'N': [('bld.apartment-block-a', 1.0), ('bld.storefront-row', .9), ('bld.apartment-block-b', 1.0), ('bld.house-e', .9), ('bld.gas-station', 1.0), ('bld.house-a', 1.0), ('bld.supermarket', 1.0), ('bld.apartment-block-a', 1.0)],
        'E': [('bld.house-c', .85), ('bld.garage-detached', .9), ('bld.house-e', .9), ('bld.storefront-row', .8), ('bld.house-a', 1.0), ('bld.house-d', .9), ('bld.supermarket', .9), ('bld.house-e', .9)],
        'S': [('bld.house-a', 1.0), ('bld.storefront-row', .8), ('bld.house-d', .9), ('bld.supermarket', .9), ('bld.house-c', .85), ('bld.garage-detached', .9), ('bld.gas-station', 1.0), ('bld.house-e', .9)]}
TINTS = ['#ffe58f', '#bfe8c8', '#b3d7f5', '#ffb8a3', '#d3dfae', '#fff6e6', '#d9c8f2']
# Only vehicles narrower than 2.4 m: T-E17-lanes fits every vehicle placed in a district to that district's narrowest lane (D-ZOO paths: 5 m).
CARS = ['veh.sedan-red', 'veh.sedan-blue', 'veh.suv-green', 'veh.pickup-white', 'veh.sedan-white', 'veh.suv-green', 'veh.pickup-white', 'veh.sedan-green', 'veh.sedan-green', 'veh.sedan-blue']
def side_row(side, lo, hi, skip=None):
    """Buildings facing the ring road from beyond the outer kerb walk. E/W rows run along z, N/S along x."""
    face = {'E': 'W', 'W': 'E', 'N': 'S', 'S': 'N'}[side]
    along_z = side in ('E', 'W')
    front = {'E': 128.4, 'W': -128.4, 'N': -98.4, 'S': 98.4}[side]
    maxd = (149.0 - 128.4) if along_z else (119.0 - 98.4)
    pool, cursor, i = POOL[side], lo, _rng.randrange(8)
    while cursor < hi - 6:
        if skip and skip[0] <= cursor + 5 < skip[1]:
            cursor = skip[1]; continue
        asset, sc = pool[i % len(pool)]; i += 1
        d = l.manifest[asset]['dimensions']; depth, width = d['x'] * sc, d['z'] * sc
        if depth > maxd or (skip and cursor < skip[0] < cursor + width): cursor += 4; continue
        sgn = 1 if side in ('E', 'S') else -1             # direction from the front wall into the plot
        mid = cursor + width / 2
        cx, cz = (front + sgn * depth / 2, mid) if along_z else (mid, front + sgn * depth / 2)
        if put(asset, cx, cz, _FACE[face], sc, margin=.3, tint=_rng.choice(TINTS) if 'house' in asset else None) is not None:
            cursor += width + _rng.choice((2.0, 3.0, 4.5))
        else: cursor += 5.0
for side, lo, hi, skip in (('N', -146, 146, None), ('S', -146, 146, None), ('W', -100, 100, None), ('E', -100, 100, (72, 88))):
    side_row(side, lo, hi, skip)
for t in range(-92, 93, 24):
    for sx in (-1, 1):
        if sx > 0 and 72 < t < 88: continue
        put('prop.street-lamp', sx * 126.0, t + 6, 0, 1.0, margin=.2); put('prop.street-lamp', sx * 117.8, t + 18, 0, 1.0, margin=.2)
for t in range(-116, 117, 24):
    for sz in (-1, 1): put('prop.street-lamp', t + 6, sz * 96.0, 0, 1.0, margin=.2); put('prop.street-lamp', t + 18, sz * 87.8, 0, 1.0, margin=.2)
# trees and lamps along the outer kerb walk, parked cars on the carriageway edge, a tree screen along the bounds
for t in range(-100, 101, 12):
    for sx in (-1, 1):
        if sx > 0 and 70 < t < 90: continue
        put('prop.street-tree' if (t // 12) % 2 else 'prop.tree', sx * 126.6, t + 3 * sx, 0, .8, margin=.2, shrink=2.2)
for t in range(-120, 121, 12):
    for sz in (-1, 1): put('prop.street-tree' if (t // 12) % 2 else 'prop.tree', t, sz * 96.6, 0, .8, margin=.2, shrink=2.2)
for k in range(34):
    side = _rng.choice(('N', 'S', 'E', 'W')); t = _rng.uniform(-92, 92)
    if abs(t) < 8: continue          # the four outer probe points of the wall test stay open
    asset = _rng.choice(CARS); yaw = _rng.choice((-1, 1)) * math.pi / 2 + _rng.uniform(-.06, .06)
    if side in ('E', 'W'):
        x = (120.0 if _rng.random() < .5 else 123.4) * (1 if side == 'E' else -1)
        if side == 'E' and 72 < t < 88: continue
        put(asset, x, t, yaw, 1.0, margin=.4)
    else:
        z = (89.9 if _rng.random() < .5 else 93.5) * (1 if side == 'S' else -1)
        put(asset, t * 1.25, z, yaw + math.pi / 2, 1.0, margin=.4)
for t in range(-116, 117, 5):
    for z in (-117.6, 117.6): put('prop.tree' if (t // 5) % 2 else 'prop.street-tree', t + _rng.uniform(-1, 1), z, 0, .75, margin=0, shrink=2.4)
for t in range(-92, 93, 5):
    for x in (-147.6, 147.6):
        if x > 0 and 62 < t < 86: continue
        put('prop.tree' if (t // 5) % 2 else 'prop.street-tree', x, t + _rng.uniform(-1, 1), 0, .75, margin=0, shrink=2.4)
# spur flanks, roadblock and lamps
for x in (131.0, 138.0, 144.0):
    put('prop.street-lamp', x, 75.6, 0, 1.0, margin=.2); put('prop.street-lamp', x, 84.4, 0, 1.0, margin=.2)
for k, z in enumerate((77.6, 80.0, 82.4)):
    put('prop.jersey-barrier', 142.6, z, math.pi / 2, 1.0)
for z in (77.4, 80.6):
    put('prop.jersey-barrier', 144.2, z + .8, math.pi / 2, 1.0)
put('veh.pickup-white', 145.6, 78.2, math.pi / 2 + .12); put('veh.suv-green', 144.8, 82.4, 1.2); put('veh.sedan-white', 139.4, 77.8, -math.pi / 2 + .1)
for z in (76.2, 83.8): put('prop.sandbag-pallet', 143.4, z, 0.0)
put('prop.light-tower-trailer', 141.6, 75.4, math.pi / 2); put('prop.emergency-light', 140.6, 78.4, 0.0)
put('prop.emergency-light', 143.0, 83.8, 0.0); put('prop.street-sign', 138.4, 84.6, math.pi)
for z in (75.8, 84.0, 72.6, 87.4): put('prop.street-tree', 147.6, z, 0, .75, margin=0, shrink=2.4)

# the first thing the camera meets beyond the wall: a canopy of street trees and tall utility poles on the inner kerb walk (they rise above the 4 m wall)
for t in range(-84, 85, 10):
    for sx in (-1, 1):
        if sx > 0 and 68 < t < 92: continue
        put('prop.street-tree' if (t // 10) % 2 else 'prop.tree', sx * 118.0, t, 0, .9, margin=.1, shrink=2.4)
for t in range(-112, 113, 10):
    for sz in (-1, 1): put('prop.street-tree' if (t // 10) % 2 else 'prop.tree', t + 5, sz * 87.8, 0, .9, margin=.1, shrink=2.4)
for t in range(-80, 81, 40):
    for sx in (-1, 1):
        if sx > 0 and 68 < t < 92: continue
        put('prop.utility-pole', sx * 117.6, t + 5, 0, 1.0, margin=.1)
for t in range(-100, 101, 40): put('prop.utility-pole', t + 7, 87.6, math.pi / 2, 1.0, margin=.1); put('prop.utility-pole', t + 7, -87.6, math.pi / 2, 1.0, margin=.1)

# --- the sanctuary lawn (dress-l8-cellar): mown stripes between the paths, verge strips and a few extra lamps. Visual boxes only (no colliders, no surfaces);
# they stand 2 cm proud of the ground. Stripes stay 3.2 m off the path centre lines and out of the enclosure interiors' fences by construction.
def _stripe(x0, x1, z0, z1, token):
    if x1 - x0 < .5 or z1 - z0 < .5: return
    l.box('lawn-stripe', token, [x1 - x0, .02, z1 - z0], [(x0 + x1) / 2, .011, (z0 + z1) / 2])
_xs = [-96, -60, -24, 0, 24, 60, 96]; _zs = [-64, 0, 64]
for zi in range(len(_zs) - 1):
    for xi in range(len(_xs) - 1):
        x0, x1, z0, z1 = _xs[xi] + 3.2, _xs[xi + 1] - 3.2, _zs[zi] + 3.2, _zs[zi + 1] - 3.2
        n = max(1, int((x1 - x0) / 4.0))
        for k in range(n):
            if k % 2 == 0: _stripe(x0 + k * (x1 - x0) / n, x0 + (k + 1) * (x1 - x0) / n, z0, z1, 'foliage')
for _x in (-114.2, 114.2): _stripe(_x - 1.2, _x + 1.2, -83.0, 83.0, 'foliageDark')
for _z in (-84.2, 84.2): _stripe(-113.0, 113.0, _z - 1.2, _z + 1.2, 'foliageDark')
for _x, _z in [(-78, -64), (-42, -64), (42, -64), (78, -64), (-78, 0), (-42, 0), (42, 0), (78, 0), (-78, 64), (-42, 64), (78, 64)]:
    l.place('prop.street-lamp', [_x, 0, _z + 4])

# ---- look-l10-l8-2: the sanctuary lawns and enclosures (QA batch 26: "L8 is mostly APC and dark lawn") ------------------------
# Inside the wall the camera saw flat mown stripes between the paths. Now: grass verges along every path edge (real blades that
# catch the lamp pools), blossom/park trees, flower beds and shrub clusters on the public lawns, and enclosures that read as
# habitats (sand, mud, savanna, jungle floor) with the reviewed river-kit rocks, a water hole and hay feeders. Paths, gates, gate
# paths, doors, outlets and anchors keep a clear margin; trees and flower beds are non-solid (asset `world.solid` false), only the
# rocks and the few shrubs collide, and none stands on a public path or within 4 m of an anchor.
from mathutils import Vector
_zr = random.Random(1029)
def _seg_d(a, b, p):
    dx, dz = b[0]-a[0], b[1]-a[1]; d2 = dx*dx+dz*dz
    t = 0 if d2 == 0 else max(0, min(1, ((p[0]-a[0])*dx+(p[1]-a[1])*dz)/d2))
    return math.hypot(a[0]+t*dx-p[0], a[1]+t*dz-p[1])
def _path_clear(x, z):
    """Distance from (x, z) to the nearest paved path edge."""
    return min(_seg_d(e['points'][0], e['points'][1], (x, z)) - e['laneWidth'] / 2 for e in l.data['roads']['edges'])
_encl = {'lion': (-60, -32, 44, 40), 'gorilla': (60, -32, 44, 40), 'elephant': (-60, 32, 44, 40), 'zebra': (60, 32, 44, 40), 'flamingo': (0, -32, 28, 40)}
def _in_encl(x, z, pad):
    return next((k for k, (cx, cz, w, d) in _encl.items() if abs(x-cx) < w/2+pad and abs(z-cz) < d/2+pad), None)
_keep = [(b['aabb']['min'], b['aabb']['max']) for b in l.data['buildings']] + [(p['visualAabb']['min'], p['visualAabb']['max']) for p in l.data['placements'] if p['assetId'].startswith('kit.')]
_anchors = [(a['position'][0], a['position'][2]) for a in l.data['anchors'].values()]
_zoo_taken = [(p['visualAabb']['min'][0], p['visualAabb']['min'][2], p['visualAabb']['max'][0], p['visualAabb']['max'][2], p['assetId']) for p in l.data['placements'] if abs(p['position'][0]) < 116 and abs(p['position'][2]) < 86]
def zoo_put(asset, x, z, yaw=0.0, sc=1.0, path=3.0, solid_pad=.4):
    d = l.manifest[asset]['dimensions']; tree = 'tree' in asset
    ex = (abs(math.cos(yaw))*d['x'] + abs(math.sin(yaw))*d['z'])*sc/2; ez = (abs(math.sin(yaw))*d['x'] + abs(math.cos(yaw))*d['z'])*sc/2
    rx, rz = (.6, .6) if tree else (ex, ez)   # trees: trunk footprint; the crown only has to stay inside the wall and off buildings
    if abs(x) + ex > 114.5 or abs(z) + ez > 84.5: return None
    if _path_clear(x, z) - max(rx, rz) < path: return None
    if _path_clear(x, z) - max(ex, ez) < .3: return None   # validate.ts: no visual box (tree crowns included) over a path lane
    if any(math.hypot(x-ax, z-az) < 4.0 for ax, az in _anchors): return None
    if any(x+ex > mn[0]-1.5 and x-ex < mx[0]+1.5 and z+ez > mn[2]-1.5 and z-ez < mx[2]+1.5 for mn, mx in _keep): return None
    if any(x+rx > t[0]-solid_pad and x-rx < t[2]+solid_pad and z+rz > t[1]-solid_pad and z-rz < t[3]+solid_pad for t in _zoo_taken): return None
    pid = l.place(asset, [x, 0, z], yaw=yaw, scale=(sc, sc, sc))
    _zoo_taken.append((x-rx, z-rz, x+rx, z+rz, asset))
    return pid
# 1) Grass verges: blade strips 0.3-1.7 m beyond every path edge (Grass skips paving, footprints and the tile surfaces itself).
for e in list(l.data['roads']['edges']):
    (x0, z0), (x1, z1) = e['points']; h = e['laneWidth'] / 2 + .3
    if abs(x1 - x0) > abs(z1 - z0):
        for zz in (z0 - h - 1.4, z0 + h): l.data['lawns'].append(dict(min=[min(x0, x1), zz], max=[max(x0, x1), zz + 1.4]))
    else:
        for xx in (x0 - h - 1.4, x0 + h): l.data['lawns'].append(dict(min=[xx, min(z0, z1)], max=[xx + 1.4, max(z0, z1)]))
# 2) Habitat floors: one slab per enclosure, 3 cm proud (above the 2 cm mown stripes, below the 12 cm gate paving), visual only.
HABITAT = {name: 'sidewalk' for name in _encl}
for k, (cx, cz, w, d) in _encl.items():
    l.box('habitat-floor', HABITAT[k], [w - 1.2, .03, d - 1.2], [cx, .015, cz])
# Story traces remain on the ground after the outbreak. Keep the main gate
# lanes clear: splintered fence and blood at the paddock edge, and the vet's
# dropped tranquiliser rifle beside the gorilla house.
l.box('zebra-broken-rail', 'silver', [3.2, .12, .12], [79, .21, 41.8])
l.box('zebra-fallen-fence-top', 'silver', [.12, .12, 2.7], [79.7, .23, 42.4])
for _z in (41.4, 42.0, 42.6):
    l.box('zebra-fallen-fence-bar', 'silver', [2.2, .08, .06], [79.5, .3, _z])
l.box('zebra-blood-trace', 'blood', [1.8, .025, .7], [72, .16, 40])
l.box('gorilla-vet-rifle-stock', 'woodWarm', [.55, .1, .18], [72, .20, -39])
l.box('gorilla-vet-rifle-barrel', 'silver', [.85, .07, .07], [72.65, .20, -39])
l.box('gorilla-vet-blood', 'blood', [1.2, .025, .6], [72, .16, -40])
# The gorilla's night house reads as a keeper-built shelter from the public
# side: masonry, a barred viewing slit, a forced service door and a bed of hay.
# Solid walls match the visible house. The open east side leaves the hay bed
# accessible without obstructing either arena gate.
l.box('gorilla-night-house-back', 'trouserSeam', [9.2, 3.4, .35], [57, 1.7, -49.6])
l.box('gorilla-night-house-side', 'trouserSeam', [.35, 3.4, 8.2], [52.6, 1.7, -45.6])
l.box('gorilla-night-house-front-left', 'trouserSeam', [6.8, 3.4, .35], [55.8, 1.7, -41.6])
l.box('gorilla-night-house-front-right', 'trouserSeam', [.6, 3.4, .35], [61.3, 1.7, -41.6])
l.box('gorilla-night-house-front-header', 'trouserSeam', [1.8, .7, .35], [60.1, 3.05, -41.6])
l.box('gorilla-night-house-roof', 'woodWarm', [9.2, .32, 8.2], [57, 3.42, -45.6])
for _id, _min, _max in [
    ('back', [52.4, 0, -49.775], [61.6, 3.4, -49.425]),
    ('side', [52.425, 0, -49.7], [52.775, 3.4, -41.5]),
    ('front-left', [52.4, 0, -41.775], [59.2, 3.4, -41.425]),
    ('front-right', [61.0, 0, -41.775], [61.6, 3.4, -41.425]),
    ('front-header', [59.2, 2.7, -41.775], [61.0, 3.4, -41.425]),
]:
    l.data['colliders'].append(dict(id='gorilla-night-house-' + _id, aabb=dict(min=_min, max=_max), minTier=0, maxTier=5))
for _x in (59.25, 60.95):
    l.box('gorilla-night-house-door-frame', 'sidewalk', [.16, 2.7, .16], [_x, 1.35, -41.18])
l.box('gorilla-night-house-door-lintel', 'sidewalk', [1.85, .16, .16], [60.1, 2.65, -41.18])
# The door was ripped out: boards and splinters lie outside the clear opening.
l.box('gorilla-forced-door-leaf', 'woodWarm', [1.6, .12, 2.3], [61.8, .23, -39.7])
l.box('gorilla-forced-door-splinter', 'mustardLight', [1.4, .08, .14], [60.4, .24, -40.3])
l.box('gorilla-viewing-window', 'backpackTealDark', [3.2, 1.1, .12], [55.6, 2.45, -41.35])
for _x in (54.4, 55.2, 56.0, 56.8):
    l.box('gorilla-window-bars', 'silver', [.07, 1.2, .08], [_x, 2.45, -41.2])
_straw_rng = random.Random(222)
for _i in range(180):
    _x = _straw_rng.uniform(53.8, 58.3)
    _z = _straw_rng.uniform(-40.6, -38.5)
    _straw = l.box('gorilla-straw-scatter', 'mustardLight' if _i % 2 else 'khakiLight',
                   [_straw_rng.uniform(.25, .55), .025, .035], [_x, .19 + (_i % 3) * .025, _z])
    _straw.rotation_euler.z = _straw_rng.uniform(0, math.tau)
# The barrage perch at (69, -25) sits on a rock shelf. Keep the base solid
# and the approach to the arena gates clear; the boss traverses onto its top.
l.box('gorilla-throw-rock-base', 'sidewalk', [3.8, 2.65, 3.2], [69, 1.325, -25])
l.box('gorilla-throw-rock-ledge', 'khakiSeam', [4.3, .35, 3.7], [69, 2.825, -25])
l.data['colliders'].append(dict(id='gorilla-throw-rock', aabb=dict(min=[67.1, 0, -26.6], max=[70.9, 2.65, -23.4]), minTier=0, maxTier=5))
# A tyre on a short chain beneath the house beam. The torus is a non-solid visual.
bpy.ops.mesh.primitive_torus_add(major_radius=.72, minor_radius=.18, major_segments=20, minor_segments=8, location=(64, 44.8, 1.5), rotation=(math.pi / 2, 0, 0))
_tyre = bpy.context.object; _tyre.name = 'gorilla-tyre-swing'; _tyre.data.materials.append(material('hairShadow')); l.layers[0].append(_tyre)
l.box('gorilla-swing-chain-left', 'silver', [.045, 2.3, .045], [63.45, 1.4, -44.8])
l.box('gorilla-swing-chain-right', 'silver', [.045, 2.3, .045], [64.55, 1.4, -44.8])
# Bloodied keeper uniforms and zebra bite traces make the broken paddock event legible.
l.box('zebra-blood-trace-2', 'blood', [2.0, .025, .65], [68.8, .17, 36.5])
l.box('zebra-uniform-shirt', 'picketWhite', [.65, .12, .55], [73.1, .2, 39.1])
l.box('zebra-uniform-blood', 'blood', [.38, .03, .42], [73.1, .28, 39.1])
l.box('gorilla-uniform-shirt', 'picketWhite', [.65, .12, .55], [70.1, .2, -42.2])
l.box('gorilla-uniform-blood', 'blood', [.38, .03, .42], [70.1, .28, -42.2])
# The primate keeper office is the reptile-house building at (-14, 14).
# A broken window on its yard-facing wall and bloodied clothing below it
# connect the abandoned office to the monkeys in the adjoining yard.
l.box('primate-office-broken-window', 'uiDark', [2.8, 1.4, .08], [-14, 2.4, 18.06])
for _x in (-15.3, -12.7):
    l.box('primate-office-window-frame', 'picketWhite', [.12, 1.55, .12], [_x, 2.4, 18.12])
l.box('primate-office-window-sill', 'picketWhite', [2.8, .12, .2], [-14, 1.65, 18.12])
for _x, _z in [(-14.8, 18.6), (-13.7, 19.0), (-13.1, 18.4)]:
    l.box('primate-office-glass-shard', 'backpackTeal', [.35, .03, .18], [_x, .17, _z])
l.box('primate-office-uniform', 'picketWhite', [.9, .1, .65], [-12.5, .2, 19.2])
l.box('primate-office-uniform-blood', 'blood', [.55, .03, .45], [-12.5, .27, 19.2])
# Spilled feed container beside the keeper at the lion rocks. The small
# collider keeps it a physical obstacle without closing the approach lane.
l.box('lion-feed-bucket', 'silver', [.55, .48, .55], [-67, .39, -26])
l.box('lion-spilled-feed', 'khakiLight', [1.1, .03, .7], [-66.3, .16, -26])
# Army burn site behind the gorilla-house approach, visible from the tour.
# The sealed metal incinerator is solid and clear of the public path.
l.box('sanctuary-incinerator', 'uiDark', [1.8, 1.4, 1.2], [29, .7, 4])
l.box('sanctuary-incinerator-rim', 'silver', [1.9, .12, 1.3], [29, 1.42, 4])
l.box('sanctuary-incinerator-ash', 'hairShadow', [3.2, .025, 2.3], [29, .035, 4])
# Savanna tufts in the zebra paddock (grass blades, non-solid); the gate line (enclosure centre x) stays open.
for k in range(9):
    tx, tz = 60 + _zr.uniform(-18, 18), 32 + _zr.uniform(-16, 16)
    if abs(tx - 60) < 4: continue
    l.data['lawns'].append(dict(min=[tx - 2.2, tz - 1.6], max=[tx + 2.2, tz + 1.6]))
# 3) Rocks from the reviewed river kit (as L9's dry rocks): lion, gorilla and elephant outcrops, solid; gate lines and anchors stay clear.
_before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(l.root / 'assets/kit.river-terrain/model.glb'))
_imported = set(bpy.data.objects) - _before
_rocks = sorted([o for o in _imported if o.name.startswith('rocks_pal_') and o.type == 'MESH'], key=lambda o: o.name)
assert _rocks
bpy.context.view_layer.update()
_verts = [o.matrix_world @ v.co for o in _rocks for v in o.data.vertices]
_lo = Vector(tuple(min(v[i] for v in _verts) for i in range(3))); _hi = Vector(tuple(max(v[i] for v in _verts) for i in range(3)))
_center = (_lo + _hi) / 2
print('look-l10-l8-2 river-kit rocks extent', tuple(round(v, 2) for v in (_hi - _lo)))
for (x, z, sc, yaw) in [(-47, -43, .55, .4), (-73, -21, .5, 2.1), (73, -43, .5, 1.2), (-48, 21.5, .4, 2.8)]:
    for rock in _rocks:
        ob = bpy.data.objects.new('zoo-rocks', rock.data.copy()); bpy.context.collection.objects.link(ob)
        for i, m in enumerate(ob.data.materials): ob.data.materials[i] = material(m.name.removeprefix('pal_').split('.')[0])
        c, s_ = math.cos(yaw), math.sin(yaw)
        for v in ob.data.vertices:
            p = rock.matrix_world @ v.co; px, py = (p.x - _center.x) * sc, (p.y - _center.y) * sc
            v.co = (px * c - py * s_, px * s_ + py * c, (p.z - _lo.z) * sc)
        ob.location = (x, -z, 0); l.layers[0].append(ob)
    r = max(_hi.x - _lo.x, _hi.y - _lo.y) * sc / 2 * .8
    l.data['colliders'].append(dict(id=f'zoo-rocks-{x}-{z}', aabb=dict(min=[x - r, 0, z - r], max=[x + r, (_hi.z - _lo.z) * sc, z + r]), minTier=0, maxTier=5))
for obj in _imported: bpy.data.objects.remove(obj, do_unlink=True)
# 4) Elephant water hole and hay feeders (zebra, elephant): visual boxes/ellipsoid, the animals' ground is unchanged.
bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=6, location=(-70, 42, -.1))
_hole = bpy.context.object; _hole.name = 'elephant-water'; _hole.scale = (5.5, 3.6, .15)
_hole.data.materials.append(material('backpackTealDark')); l.layers[0].append(_hole)
for (fx, fz) in [(-48, 44), (72, 44), (49, 20)]:
    l.box('feeder-trough', 'woodWarm', [2.6, .55, .9], [fx, .275, fz])
    l.box('feeder-hay', 'mustard', [2.3, .18, .7], [fx, .62, fz])
    for k in range(3):
        l.box('hay-bale', 'mustardLight' if k % 2 else 'mustard', [1.2, .5, .6], [fx + 3 + (k % 2) * .05, .25 + (k // 2) * .5, fz - .9 + (k % 2) * .7])
# 5) Public lawns: park-tree groves, shrub clusters and flower drifts on a jittered 7 m grid (no blossom trees: the pink crowns read
#    purple under the zoo's teal grade, the 10-19 "purple blobs" finding), and planters only where a planter belongs, along the paths.
_placed = 0
for gx in range(-112, 113, 7):
    for gz in range(-82, 83, 7):
        x, z = gx + _zr.uniform(-2.5, 2.5), gz + _zr.uniform(-2.5, 2.5)
        roll = _zr.random(); pid = None
        if _in_encl(x, z, 2.5): continue
        if roll < .26: pid = zoo_put(_zr.choice(['prop.tree', 'prop.street-tree']), x, z, _zr.uniform(0, math.tau), _zr.uniform(.65, .9), path=1.6)
        elif roll < .40:
            for k in range(3):
                a = _zr.uniform(0, math.tau); pid = zoo_put('prop.tree', x + math.cos(a) * 2.6 * (k > 0), z + math.sin(a) * 2.6 * (k > 0), _zr.uniform(0, math.tau), _zr.uniform(.55, .8), path=1.6) or pid
        elif roll < .58:
            for k in range(_zr.randint(2, 3)): pid = zoo_put(_zr.choice(['prop.garden-bush', 'prop.garden-bush-small']), x + _zr.uniform(-1.8, 1.8), z + _zr.uniform(-1.8, 1.8), _zr.uniform(0, math.tau), 1.0, path=3.0, solid_pad=.1) or pid
        elif roll < .80:
            for k in range(6): pid = zoo_put('prop.flower', x + _zr.uniform(-1.8, 1.8), z + _zr.uniform(-1.8, 1.8), _zr.uniform(0, math.tau), 1.0, path=.5, solid_pad=.05) or pid
        if pid: _placed += 1
for e in list(l.data['roads']['edges']):
    (x0, z0), (x1, z1) = e['points']; length = math.dist((x0, z0), (x1, z1))
    if e['laneWidth'] != 5 or length < 20: continue
    ux, uz = (x1 - x0) / length, (z1 - z0) / length; yaw = math.atan2(-uz, ux) + math.pi / 2   # long side (z) along the path
    for t in range(9, int(length) - 8, 17):
        for side in (-1, 1):
            px, pz = x0 + ux * t - uz * side * 4.3, z0 + uz * t + ux * side * 4.3
            if zoo_put('prop.flower-bed.large', px, pz, yaw, 1.0, path=.6, solid_pad=.3): _placed += 1
# Enclosure planting: jungle trees and shrubs for the gorillas, a shade tree each for lion, elephant and zebra (corners, off the gate line).
for asset, x, z, sc in [('prop.tree', 47, -22, .9), ('prop.tree', 76, -46, .85), ('prop.street-tree', 52, -46, .8), ('prop.garden-bush', 70, -20, 1), ('prop.garden-bush', 46, -36, 1), ('prop.garden-bush-small', 75, -33, 1),
                        ('prop.street-tree', -46, -24, .8), ('prop.tree', -75, 46, .8), ('prop.street-tree', 74, 20, .75)]:
    if zoo_put(asset, x, z, _zr.uniform(0, math.tau), sc, path=1.5): _placed += 1
print('look-l10-l8-2 zoo dressing placements', _placed, 'lawns', len(l.data['lawns']))

# ------------------------------------------------------------------------------------------------ r33-l8route: a linear route through the zoo
# Added AFTER all procedural dressing so every earlier placement id and position stays identical (lessons 11-10). Hedge lines on lawn and fixed
# army checkpoints where a line crosses a paved path split the zoo into six cells; each enclosure is the only door between two cells.
# Dressing that a new line would sit on is removed by id (other ids unchanged); everything is removed LAST because ids are placement indices.
_route_start = len(l.data['placements'])
_route_boxes = []                               # (x0, z0, x1, z1) footprints of the new pieces, used to clear dressing under them
# The lion's shifted outer opening has a diagonal public approach; clear its lane.
_route_boxes.append((-62.5, -14.5, -52.5, 2.5))

def _route_piece(asset, x, z, yaw, span, fence_piece=False):
    dim = l.manifest[asset]['dimensions']['x']
    sc = (span / dim, 2.4 if fence_piece else 1, 1)
    pid = l.place(asset, [x, 0, z], yaw=yaw, scale=sc, allowed=(asset == 'prop.jersey-barrier'))
    if fence_piece: l.data['placements'][-1]['fixed'] = True
    a = l.data['placements'][-1]['visualAabb']
    _route_boxes.append((a['min'][0], a['min'][2], a['max'][0], a['max'][2]))
    return pid

def _route_line(asset, x0, z0, x1, z1, fence_piece=False):
    """Pieces along an axis-aligned segment, each scaled so the line ends exactly at (x1, z1)."""
    along_x = abs(x1 - x0) >= abs(z1 - z0)
    # The layout validator expands every footprint by the lane half width, so a line that ends exactly on a lane edge counts as on the road: stop 3 cm short
    # (hedges and fences only; the jersey barriers that close the lane itself are the allowed road exception).
    trim = 0 if asset == 'prop.jersey-barrier' else .03
    length = abs(x1 - x0) - 2 * trim if along_x else abs(z1 - z0) - 2 * trim
    dim = l.manifest[asset]['dimensions']['x']
    n = max(1, math.ceil(length / dim - 1e-6)); span = length / n
    lo = (min(x0, x1) if along_x else min(z0, z1)) + trim
    for i in range(n):
        c = lo + span * (i + .5)
        if along_x: _route_piece(asset, c, z0, 0.0, span, fence_piece)
        else: _route_piece(asset, x0, c, math.pi / 2, span, fence_piece)

def _hedge(x0, z0, x1, z1): _route_line('prop.hedge', x0, z0, x1, z1)
def _fence(x0, z0, x1, z1): _route_line('prop.crowd-fence', x0, z0, x1, z1, True)
def _barricade(x0, z0, x1, z1):
    """Army checkpoint across a 5 m path: concrete barriers, solid, never pushable."""
    _route_line('prop.jersey-barrier', x0, z0, x1, z1)

# H1 north loop split, H2/H3/H4 north gaps, H5 west-outer, H6/H7 south gaps, H8/H9 plaza flanks, H10 east split, H11 yard slot
_hedge(14, -85.6, 14, -66.5); _barricade(14, -66.5, 14, -61.5); _hedge(14, -61.5, 14, -52)
_hedge(-38, -52, -26.5, -52); _barricade(-26.5, -52, -21.5, -52); _hedge(-21.5, -52, -14, -52)
_hedge(14, -52, 21.5, -52); _barricade(21.5, -52, 26.5, -52); _hedge(26.5, -52, 38, -52)
_hedge(-115.6, -52, -98.5, -52); _barricade(-98.5, -52, -93.5, -52); _hedge(-93.5, -52, -82, -52)
_hedge(-115.6, 12, -98.5, 12); _barricade(-98.5, 12, -93.5, 12); _hedge(-93.5, 12, -82, 12)
_hedge(-38, 12, -28, 12)
_hedge(14, 12, 21.5, 12); _hedge(26.5, 12, 38, 12)
_hedge(-14, -12, -14, -3); _hedge(-14, 3, -14, 8)
_hedge(14, -12, 14, -3); _hedge(14, 3, 14, 12)
_hedge(82, -12, 82, -2.5); _barricade(82, -2.5, 82, 2.5); _hedge(82, 2.5, 82, 12)
_hedge(82.4, 46, 83.7, 46)
# Primate yard: a fixed crowd-fence compound round the reptile house, 5 m gates on the x=-24 path (north and south).
_fence(-28, 8, -26.5, 8); _fence(-21.5, 8, 14, 8)
_fence(-28, 32, -26.5, 32); _fence(-21.5, 32, 14, 32)
_fence(-28, 8, -28, 32); _fence(14, 8, 14, 32)
# Locked keeper gates, built as fixed fence: the empty elephant paddock (north and south) and the gorilla north gate.
_fence(-63, 12, -57, 12); _fence(-63, 52, -57, 52); _fence(57, -52, 63, -52)
# The gorilla's new east exit: a 7 m opening in the east fence (x=82) and a paved stub out to the x=96 service lane.
_gorilla_exit_ids = [p['id'] for p in l.data['placements'][:_route_start]
                     if p['assetId'] == 'prop.crowd-fence' and abs(p['position'][0] - 82) < .01 and -35.5 < p['position'][2] < -28]
# Paving only (no road-graph edge: the x=96 lane already owns that graph node pair).
l.box('clean-path', 'asphalt', [14, .12, 5], [89, .06, -32])
for _side in (-1, 1): l.box('path-edging', 'sidewalk', [14, .12, .18], [89, .06, -32 + _side * 2.59])
l.data['surfaces'].append(dict(surface='tile', height=.12, polygon=[[82, -34.5], [96, -34.5], [96, -29.5], [82, -29.5], [82, -34.5]]))
_route_boxes.append((82, -34.5, 96, -29.5))

# The three locked gates no longer lead anywhere: drop their dead-end road edges/nodes (the paving stays as the path up to the gate).
_dead = {'elephant-gate--1', 'elephant-gate-1', 'gorilla-gate--1'}
l.data['roads']['edges'] = [e for e in l.data['roads']['edges'] if e['start'] not in _dead and e['end'] not in _dead]
l.data['roads']['nodes'] = [n for n in l.data['roads']['nodes'] if n['id'] not in _dead]

# Two service hatches INSIDE the sealed plaza cell (story: infected pour out of the maintenance hatches next to the group): bunkers against the pond
# fence line, doors facing the plaza ring, so the opening breach starts a real fight in the first seconds and a courier camping here is attacked.
# No lamp: the plaza ring lamps light them, and the outlet lamp landed on a road lane (prop.street-lamp:1820, browser lane validator).
outlet(5, -10.4, -5, 0, 1, -math.pi / 2, lamp=False)
outlet(6, 10.4, -5, 0, 1, -math.pi / 2, lamp=False)
for _ox in (-10.4, 10.4): _route_boxes.append((_ox - 3.2, -11.6, _ox + 3.2, -1.9))

# Nothing may stand on a new line: drop only the dressing underneath (and the gorilla exit fence panels).
_DRESS = {'prop.tree', 'prop.street-tree', 'prop.garden-bush', 'prop.garden-bush-small', 'prop.flower', 'prop.flower-bed.large', 'prop.street-lamp', 'prop.trash-bin', 'prop.bench', 'prop.sprinkler', 'prop.hose-reel', 'prop.street-sign'}
_drop = set(_gorilla_exit_ids)
# H9's last two pieces (z 7.5..12) lie inside the primate-yard east fence (x=14, z 8..32): drop them by id so no other id moves (r37-nightly).
_drop |= {p['id'] for p in l.data['placements'][:_route_start + 200] if p['assetId'] == 'prop.hedge' and abs(p['position'][0] - 14) < .01 and 8 < p['position'][2] < 12}
for p in l.data['placements'][:_route_start]:
    if p['assetId'] not in _DRESS: continue
    a = p['visualAabb']
    for (x0, z0, x1, z1) in _route_boxes:
        if a['max'][0] > x0 - .35 and a['min'][0] < x1 + .35 and a['max'][2] > z0 - .35 and a['min'][2] < z1 + .35: _drop.add(p['id']); break
for pid in sorted(_drop):
    p = next(q for q in l.data['placements'] if q['id'] == pid); idx = int(pid.rsplit(':', 1)[1])
    l.data['placements'].remove(p)
    l.data['colliders'] = [c for c in l.data['colliders'] if c['id'] != pid]
    _nm = f"inst:{p['assetId']}:{idx + 1}"
    for o in [o for o in l.empties if o.name == _nm or o.name.startswith(_nm + '.') or o.name.startswith(f'crown:{pid}:')]:
        l.empties.remove(o); bpy.data.objects.remove(o, do_unlink=True)
print('r33-l8route added', len(l.data['placements']) - _route_start, 'pieces, dropped', len(_drop))
# ...and the same two hedge pieces are re-placed 0.9 m east of the fence (appended, so no existing id moves): the plaza flank stays closed
# exactly as before without cutting into the fence panels (r37-nightly; dropping them opened a route and broke the L8 flamingo gate test).
for _hz in (8.6175, 10.8525): l.place('prop.hedge', [14.9, 0, _hz], yaw=math.pi / 2, scale=(0.8840819684716045, 1, 1))
# Every enclosure panel is a cell wall: bolt them all (a pushable 22 kg panel is a door the herd or the player can open).
for p in l.data['placements']:
    if p['assetId'] == 'prop.crowd-fence': p['fixed'] = True

# Reserve filtered placement slots while appending: Layout.place uses list length
# for IDs, so additions must start above every surviving original ID.
_append_padding = [None] * (max(int(p['id'].rsplit(':', 1)[1]) for p in l.data['placements']) + 1 - len(l.data['placements']))
l.data['placements'].extend(_append_padding)
_arena_first_id = len(l.data['placements'])

# Compact inner fighting pens are appended after the existing placement set,
# preserving every generated placement ID. Dynamic L8 gate panels occupy gaps.
def _arena_wall(cx, cz, half, entry_side, exit_side, gate_half=3):
    def across_x(z, side):
        if side in (entry_side, exit_side):
            _fence(cx-half, z, cx-gate_half, z); _fence(cx+gate_half, z, cx+half, z)
        else: _fence(cx-half, z, cx+half, z)
    def across_z(x, side):
        if side in (entry_side, exit_side):
            _fence(x, cz-half, x, cz-3); _fence(x, cz+3, x, cz+half)
        else: _fence(x, cz-half, x, cz+half)
    across_x(cz-half, 'north'); across_x(cz+half, 'south')
    # Flamingo sides already use the continuous outer enclosure fences.
    if cx != 0:
        if cx == 96: _fence(cx-half, 52.3, cx-half, cz+half)
        else: across_z(cx-half, 'west')
        across_z(cx+half, 'east')
for _cx, _cz, _in, _out in [(0, -32, 'south', 'west'), (-60, -32, 'east', 'south'),
                            (60, 32, 'west', 'north'), (60, -32, 'south', 'east'),
                            (-6, 20, 'west', 'east'), (96, 53, 'south', 'north')]:
    _arena_wall(_cx, _cz, 14, _in, _out, 5 if _cx == 96 else 3)
    # Continuous low ground strip makes the bounded combat floor readable at
    # night. It is visual only and lies inside the fence, including gate gaps.
    for _side in (-1, 1):
        for _size, _at in [([27.4, .025, .14], [_cx, .14, _cz + _side * 13.7]),
                           ([.14, .025, 27.4], [_cx + _side * 13.7, .14, _cz])]:
            _strip = l.box('arena-edge-light', 'picketWhite', _size, _at)
            _strip.data.materials.clear(); _strip.data.materials.append(mat('picketWhite', emissive=True))
for _cx, _cz, _sx, _sz in [(-6, 20, 28, 28), (96, 53, 28, 28)]:
    l.box('arena-floor', 'sidewalk', [_sx, .035, _sz], [_cx, .0175, _cz])

# The western service spur now ends at the sealed elephant pen wall.
# Keep its paving but remove the obsolete through-road connection.
l.data['roads']['edges'] = [e for e in l.data['roads']['edges'] if e['id'] != 'p60:64--p96:64']

# Paved visitor spurs connect the existing public loop to the appended pen gates.
def _spur(x0, z0, x1, z1, width=4):
    if abs(x1-x0) > abs(z1-z0):
        xlo, xhi = min(x0,x1), max(x0,x1); zlo, zhi = z0-width/2, z0+width/2
    else:
        xlo, xhi = x0-width/2, x0+width/2; zlo, zhi = min(z0,z1), max(z0,z1)
    l.box('clean-path', 'asphalt', [xhi-xlo,.12,zhi-zlo], [(xlo+xhi)/2,.06,(zlo+zhi)/2])
    l.data['surfaces'].append(dict(surface='tile',height=.12,polygon=[[xlo,zlo],[xhi,zlo],[xhi,zhi],[xlo,zhi],[xlo,zlo]]))
_spur(0,-12,0,-18)
_spur(-60,-18,-60,-12)
_spur(-60,-12,-55,-12)
_spur(60,18,60,12)
_spur(60,-12,60,-18); _spur(74,-32,82,-32)
_spur(-24,8,-24,20); _spur(-24,20,-20,20)

# Fence the arrival boulevard's lawn edges; leave its public junctions open.
# The boundary sits outside the 5 m road lane and preserves the existing IDs.
for _edge_x in (20.9, 27.1):
    if _edge_x == 20.9:
        _fence(_edge_x, 3.2, _edge_x, 16.8); _fence(_edge_x, 23.2, _edge_x, 60.8)
    else:
        _fence(_edge_x, 3.2, _edge_x, 28.8); _fence(_edge_x, 35.2, _edge_x, 60.8)
_spur(8,20,24,20)
# Visitor-route verges: append after the existing placement sequence. Public
# road junctions and enclosure door approaches retain their clear openings.
for _z in (-67.1, -60.9):
    _fence(-56.8 if _z == -60.9 else -60, _z, -27.2, _z); _fence(-20.8, _z, -3.2, _z)
for _z in (60.9, 67.1): _fence(27.2, _z, 56.8 if _z == 60.9 else 60, _z)
_fence(-56.8, 3.1, -27.2, 3.1)
_fence(-63.1, -17, -63.1, -3.2)
for _x in (-27.1, -20.9):
    _fence(_x, 3.2, _x, 16.8)
for _z in (16.9, 23.1): _fence(8.3, _z, 20.8, _z)
for _x in (56.9, 63.1):
    _fence(_x, -17, _x, -3.2); _fence(_x, 3.2, _x, 17)
for _x in (92.9, 99.1):
    _fence(_x, -28.8, _x, -3.2); _fence(_x, 3.2, _x, 28.8)
    _fence(_x, 35.2, _x, 38)

# Cap unused branches: these junctions turn toward the next animal gate.
_fence(-27.2, -67.1, -20.8, -67.1)
# The flamingo approach cap is a runtime connector gate, open during the breach.
_barricade(-27.2, -60.9, -20.8, -60.9)
_barricade(-63.1, -67.2, -63.1, -60.8)
_barricade(3.1, -67.2, 3.1, -60.8)
for _x in (-63.1, -56.9, -3.1, 3.1): _fence(_x, -60.8, _x, -46.8)

_fence(-62.6, -67.1, -60, -67.1)
# Southern turn verges and the closed lawn beyond the arrival junction.
_fence(20.8, 67.1, 27.2, 67.1)
for _x in (56.9, 63.1): _fence(_x, 46.8, _x, 60.8)

# The gorilla's east gate turns south into the service lane, never onto lawn.
for _z in (-35.1, -28.9): _fence(74.8, _z, 92.8, _z)
_barricade(92.8, -35.1, 99.2, -35.1)

# The opening tour uses the same bounded paving as the later arena route.
_barricade(-4.2, 60.9, 4.2, 60.9)
_fence(4.2, 60.9, 20.8, 60.9)
_fence(4.2, 67.1, 20.8, 67.1)
for _z in (-3.1, 3.1):
    _fence(27.2, _z, 56.8, _z)
    _fence(-20.8, _z, -14.8, _z)
for _x in (-3.1, 3.1): _fence(_x, -17.2, _x, -12.2)

# The plaza hold is a paved bounded gathering space, including its objective
# centre and hatch approaches; no objective circle sits over dark lawn.
l.box('plaza-floor', 'sidewalk', [28, .003, 24], [0, .0015, 0])

l.data['placements'] = [p for p in l.data['placements'] if p is not None]
# Clear dressing and obsolete panels under the new arena perimeter, after ID
# allocation so every remaining placement retains its authored identifier.
_new_fences = [p for p in l.data['placements'] if p['assetId'] == 'prop.crowd-fence' and int(p['id'].rsplit(':', 1)[1]) >= _arena_first_id]
_arena_drop = {p['id'] for p in l.data['placements'] if p['assetId'] == 'prop.crowd-fence' and int(p['id'].rsplit(':', 1)[1]) < _arena_first_id and abs(p['position'][0] - 14) < .01 and abs(p['position'][2] - 20) < 4}
# The outbreak broke one panel of the outer zebra fence. The compact inner
# arena fence remains intact, keeping the solo encounter and route sealed.
_arena_drop |= {p['id'] for p in l.data['placements'] if p['assetId'] == 'prop.crowd-fence'
                and int(p['id'].rsplit(':', 1)[1]) < _arena_first_id
                and abs(p['position'][0] - 82) < .01 and abs(p['position'][2] - 41.75) < .1}
# Remove old dressing from the newly fenced gorilla exit paving, after IDs are allocated.
_arena_drop |= {p['id'] for p in l.data['placements'] if p['assetId'] in _DRESS
                and p['visualAabb']['max'][0] > 74 and p['visualAabb']['min'][0] < 96
                and p['visualAabb']['max'][2] > -34.5 and p['visualAabb']['min'][2] < -29.5}
for p in l.data['placements']:
    if p in _new_fences: continue
    if p['assetId'] not in _DRESS | {'prop.picket-fence', 'prop.hedge', 'prop.crowd-fence'}: continue
    a = p['visualAabb']
    for fence in _new_fences:
        b = fence['visualAabb']
        if a['max'][0] > b['min'][0] - .15 and a['min'][0] < b['max'][0] + .15 and a['max'][2] > b['min'][2] - .15 and a['min'][2] < b['max'][2] + .15:
            _arena_drop.add(p['id']); break
for pid in _arena_drop:
    p = next(p for p in l.data['placements'] if p['id'] == pid)
    l.data['placements'].remove(p)
    l.data['colliders'] = [c for c in l.data['colliders'] if c['id'] != pid]
    idx = int(pid.rsplit(':', 1)[1]); name = f"inst:{p['assetId']}:{idx + 1}"
    for obj in [obj for obj in l.empties if obj.name == name or obj.name.startswith(name + '.') or obj.name.startswith(f'crown:{pid}:')]:
        l.empties.remove(obj); bpy.data.objects.remove(obj, do_unlink=True)

# Habitat floors sit just above the public paving. They are visual ground,
# with no collision walls, so the arena routes and combat movement stay open.
# Author them after the placement allocator to preserve every stable prop ID.
for _name, _token, _x, _z, _w, _d in [
    ('lion-sand', 'khaki', -60, -32, 27, 27),
    ('flamingo-mud', 'khakiSeam', 0, -32, 27, 27),
    ('zebra-savanna', 'khaki', 60, 32, 27, 27),
    ('gorilla-earth', 'woodWarm', 60, -32, 27, 27),
    ('primate-earth', 'khakiSeam', -6, 20, 27, 27),
    ('elephant-earth', 'khakiSeam', 96, 53, 27, 27),
]:
    l.box('habitat-' + _name, _token, [_w, .025, _d], [_x, .135, _z])

# The sanctuary view clears the baked layout and draws its own ground. Carry those exact rendered tops as walkable
# surfaces so actors stand on the drawn floors instead of sinking into them (D-ZOO/L8).
def _floor(cx, cz, w, d, height):
    x0, x1, z0, z1 = cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2
    l.data['surfaces'].append(dict(surface='tile', height=height, polygon=[[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]))
for _cx, _cz, _h in [(-60, -32, .148), (0, -32, .148), (60, 32, .148), (60, -32, .157), (-6, 20, .148), (96, 53, .148)]:
    _floor(_cx, _cz, 28, 28, _h)       # enclosure basins, 28 m square
_floor(0, 68.12, 8, 8, .154)           # ZOO tickets
_floor(0, 0, 23.98, 23.98, .159)       # compass mosaic
_floor(96, 72, 8, 12, .163)            # service yard
# Organic, shallow pond edges and a low mud island are visual surfaces. The
# existing excluded pond and the landing-bank navigation stay authoritative.
def habitat_oval(name, token, x, z, rx, rz, height):
    vertices = [(x, -z, height)]
    for i in range(32):
        a = math.tau * i / 32
        # A slight, deterministic variation breaks the perfect ellipse.
        r = 1 + .055 * math.sin(3 * a) + .025 * math.cos(5 * a)
        vertices.append((x + rx * r * math.cos(a), -z + rz * r * math.sin(a), height))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], [(0, i + 1, (i + 1) % 32 + 1) for i in range(32)])
    mesh.materials.append(material(token))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    l.layers[0].append(obj)
habitat_oval('flamingo-mud-bank', 'khaki', 0, -32, 8.0, 5.9, .151)
habitat_oval('flamingo-water', 'blood', 0, -32, 7.2, 5.1, .158)
habitat_oval('flamingo-island', 'khakiLight', 1.0, -32, 1.55, 1.05, .165)
l.box('habitat-elephant-water', 'backpackTealDark', [4, .015, 3], [87, .157, 61])

# art-nightly (nightly placement-vs-solids): the fence run ends at the gorilla night-house wall (x 52.425) instead of cutting into it.
for _p in l.data['placements']:
    if _p['id'] == 'prop.crowd-fence:1932':
        _lo, _hi = _p['visualAabb']['min'][0], _p['visualAabb']['max'][0]
        _k = 0.72 / _p['scale'][0]
        _c0, _c1 = (_lo + _hi) / 2, 51.543
        _p['scale'][0] = 0.72
        _p['position'][0] = _c1
        _p['visualAabb']['min'][0] = _c1 - (_c0 - _lo) * _k
        _p['visualAabb']['max'][0] = _c1 + (_hi - _c0) * _k
        break
else: raise SystemExit('crowd-fence:1932 missing')
# Static layout pieces with identical material/attribute layouts share a program.
# PreRenderer still draws every piece, including its shadows, during warm-up.
for _piece in l.layers[0]: _piece['preRenderShared'] = True
l.export()
# Keep exact marker order/TRS in the compact delivery reference table.
runpy.run_path(str(l.root/'tools/assets/compact-zoo-delivery.py'), run_name='__main__')
