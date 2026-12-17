"""L10-D1/D2/D3/D4: R1–R7 on the shared 100 m streamer. R2's blocked street has an open northern detour."""
import json
import math
import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon
from sslib.layout import Layout, material
from sslib.crossing_crash import GULLY_HOLE, gully as crash_gully

l = Layout('D-CURE', 'The Cure — crash through research and destroyed corridor', size=(3700,600))
l.yaw_matches_collision = True
# The shipped bake's rotated visualAabb digits are the correctly rounded ones (4 trees differ by 1 ulp with macOS libm).
l.exact_trig = True
source = json.loads((l.root / 'layouts/D-CURE/routes.json').read_text())
# The shipped district (PROD) was dressed from routes.json as of fd14f73f (2026-11-08). Two later gameplay commits edited
# routes.json and patched only the anchor in D-CURE.layout.json by hand: 6c7fdb37 (2026-11-19) moved the machete pickup from
# barn-machete (940,-12) to crash-machete (552,0.5), and b6acacd8 (2026-11-21, sinkhole beat) added six R6 route points between
# (3317,95) and (3577,95). Re-dressing around either reshuffles every later random draw (lamps, houses, ids). The layout keeps the
# route roads it shipped with and clears dressing around the old machete spot; the anchor itself takes the live position.
# Re-dressing for a moved route or anchor is its own reviewed layout change: drop the entry here then.
UNDRESSED_ROUTE_POINTS = {(3370, 95), (3374, 95), (3370, 74), (3382, 74), (3406, 74), (3406, 95)}
DRESSED_ANCHOR_AT = {'crash-machete': (940, -12)}
for _r in source['regions']: _r['route'] = [p for p in _r['route'] if tuple(p) not in UNDRESSED_ROUTE_POINTS]
# l10-narrow-roads (PO 2026-10-29 "Narrow roads + verges"): a two-lane 6 m carriageway (was 8 m: 2 x 2.5 m lanes plus kerbed
# sidewalks to 4 m) and the verge dressing pulled in by INSET metres per region, so fields, camps, wrecks and power lines reach
# the zoom-1/1.5 frame. Rural R1/R3/R4 lose the sidewalk (gravel shoulder from the asphalt edge); R2/R5 keep a .8 m kerbed
# sidewalk. R6/R7 (calibrated finale) only get the narrower asphalt; their solids stay put (INSET 0).
ROAD_HALF = 3.0
REGION_X = [747, 1237, 1837, 2467, 2917, 3697]   # region ends along the route (routes.json)
INSETS = [2.0, 1.5, 2.0, 2.0, 1.5, 0.0, 0.0]
SIDEWALK = {1: (3.0, 3.8), 4: (3.0, 3.8), 5: (3.0, 3.8)}   # lateral sidewalk band per region; others have none
def region_at(x): return next((i for i, e in enumerate(REGION_X) if x < e), 6)
# The Mega enters 80 m west of the cure-corridor checkpoint (x 2857) and the finale calibration (tools/qa/l10-arrival-check.ts)
# reacts to R5's last stretch: insetting it moved the high-tier arrival to 142.2 s with the cure not released. It keeps its setbacks.
FINALE_APPROACH_X = 2800
def inset_at(x): return 0.0 if x >= FINALE_APPROACH_X else INSETS[region_at(x)]
def on_detour(a, ux, uz):
    # Detours (service road, motor pool) keep their 6 m lanes and their dressing setbacks.
    return any(list(p) == list(a) and abs((q[0]-p[0])/math.dist(p, q)-ux) < 1e-6 and abs((q[1]-p[1])/math.dist(p, q)-uz) < 1e-6 for d_ in source['detours'] for p, q in zip(d_['route'], d_['route'][1:]))
def lane_inset(a, ux, uz, s): return 0.0 if on_detour(a, ux, uz) else inset_at(a[0] + ux*s)
def inset_seg(a, b):
    d = math.dist(a, b); return lane_inset(a, (b[0]-a[0])/d, (b[1]-a[1])/d, d/2)
for obj in l.layers[0]: bpy.data.objects.remove(obj, do_unlink=True)
l.layers[0] = []
l.data['bounds'] = source['bounds']
l.data['roads'] = dict(nodes=[],edges=[])
l.data['surfaces'] = []
l.data['lightGroups'] = [dict(id=f'block-{i}',offAt=6) for i in range(4)]
l.data['lawns'] = []
l.data['acousticZones'] = [dict(id='outdoor',preset='suburb-open',polygon=source['bounds'])]
def clip(poly, axis, value, greater):
    out = []
    for a,b in zip(poly,poly[1:]+poly[:1]):
        ai = a[axis] >= value if greater else a[axis] <= value
        bi = b[axis] >= value if greater else b[axis] <= value
        if ai: out.append(a)
        if ai != bi:
            t = (value-a[axis])/(b[axis]-a[axis])
            out.append([a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1])])
    return out

chunks = []
for z in range(-1,5):
    for x in range(37):
        chunks.append(dict(id=f'cure-{x}-{z}', origin=[500+x*100,-200+z*100], size=100))
l.data['terrainChunks'] = chunks

patches=[]
def surface(name, poly, token, height=0, cut=True):
    # Q-245: opaque oil pools read as unsupported pothole/shadow blobs on the empty lane.
    # Keep evaluating their authored shapes below so later seeded road dressing stays exactly in place.
    if name == 'oil-stain': return
    # cut=False (look-l9b): a thin overlay that sits above its owner instead of cutting it (cracks, skids): cutting the road
    # quads with hundreds of strips fragmented the asphalt past the 10k streamed-horizon budget.
    # Arrow silhouettes are concave; partition them into convex triangles.
    if any((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]) < -1e-8 for a,b,c in zip(poly,poly[1:]+poly[:1],poly[2:]+poly[:2])):
        for tri in tessellate_polygon([[Vector((x,z,0)) for x,z in poly]]):
            patches.append((name,[poly[v] if isinstance(v,int) else [v.x,v.y] for v in tri],token,height,cut))
    else: patches.append((name,poly,token,height,cut))

def halfplane(poly,a,b,inside):
    out=[]
    cross=lambda p:(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
    for p,q in zip(poly,poly[1:]+poly[:1]):
        cp,cq=cross(p),cross(q)
        pi=cp>=-1e-9 if inside else cp<=1e-9
        qi=cq>=-1e-9 if inside else cq<=1e-9
        if pi: out.append(p)
        if pi != qi:
            t=cp/(cp-cq);out.append([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])])
    return out

def area(poly):
    return abs(sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(poly,poly[1:]+poly[:1])))

def subtract(poly,cutter):
    if max(p[0] for p in poly)<=min(p[0] for p in cutter) or min(p[0] for p in poly)>=max(p[0] for p in cutter) or max(p[1] for p in poly)<=min(p[1] for p in cutter) or min(p[1] for p in poly)>=max(p[1] for p in cutter): return [poly]
    # Convex difference: emit disjoint outside pieces, carry only the inside to the next edge.
    outside=[]; remaining=poly
    for a,b in zip(cutter,cutter[1:]+cutter[:1]):
        if len(remaining)<3 or area(remaining)<1e-7: break
        piece=halfplane(remaining,a,b,False)
        if len(piece)>=3 and area(piece)>1e-7: outside.append(piece)
        remaining=halfplane(remaining,a,b,True)
    return outside

def emit_surfaces():
    for index,(name,poly,token,height,_) in enumerate(patches):
        pieces=[poly]
        # Flat surface ownership, rather than stacked coplanar slabs. This avoids depth flicker
        # even at the 200 m review camera; paint and intersecting fork lanes have one owner.
        for _,cutter,_,_,cuts in patches[index+1:]:
            if not cuts: continue
            pieces=[piece for p in pieces for piece in subtract(p,cutter)]
        # l9-l10-river (PO 2026-12-17): L10 opens on L9's crash site, so the shared gully replaces the flat ground here too.
        pieces=[piece for p in pieces for piece in subtract(p,GULLY_HOLE)]
        for c in chunks:
            ox,oz=c['origin']
            for poly in pieces:
                p=poly
                for axis,value,greater in [(0,ox,True),(0,ox+100,False),(1,oz,True),(1,oz+100,False)]:
                    if not p: break
                    p=clip(p,axis,value,greater)
                if len(p)<3: continue
                polygon_area=sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(p,p[1:]+p[:1]))
                if abs(polygon_area)<.0001: continue
                # Explicit convex fans keep Blender's n-gon triangulator out of tiny clipped paint slivers.
                clean=[]
                for point in p:
                    if not clean or math.dist(point,clean[-1])>1e-7: clean.append(point)
                if len(clean)>1 and math.dist(clean[0],clean[-1])<1e-7: clean.pop()
                # A 1 mm edge apron closes float32 reconstruction cracks between material
                # primitives. It affects only shared edges, never stacks whole terrain slabs.
                expanded=[]
                for i,point in enumerate(clean):
                    prev=clean[i-1]; nxt=clean[(i+1)%len(clean)]
                    ax,az=point[0]-prev[0],point[1]-prev[1]; bx,bz=nxt[0]-point[0],nxt[1]-point[1]
                    al,bl=math.hypot(ax,az),math.hypot(bx,bz)
                    n1=(az/al,-ax/al); n2=(bz/bl,-bx/bl)
                    nx,nz=n1[0]+n2[0],n1[1]+n2[1]
                    factor=.001/max(1e-6,nx*n1[0]+nz*n1[1])
                    factor=min(factor,.01/max(1e-6,math.hypot(nx,nz)))
                    expanded.append([point[0]+nx*factor,point[1]+nz*factor])
                clean=expanded
                faces=[(0,i+1,i) for i in range(1,len(clean)-1) if area([clean[0],clean[i],clean[i+1]])>1e-8]
                if not faces: continue
                mesh=bpy.data.meshes.new(name);mesh.from_pydata([(px-ox,-(pz-oz),height) for px,pz in clean],[],faces);mesh.update()
                obj=bpy.data.objects.new(c['id'],mesh);bpy.context.collection.objects.link(obj)
                obj.location=(ox,-oz,0);mesh.materials.append(material(token))
                obj['terrainChunk']=c['id'];obj['chunkOrigin']=c['origin'];l.layers[0].append(obj)


surface('soil',source['bounds'][:-1],'grass',-.006)
surface('crash-dry',[[500,-125],[740,-125],[740,125],[500,125]],'gloveKhaki',-.004)  # look-l10: dimmer than khaki so the moonlit scar keeps the route read
# Keep the farm route's streamed ground in the dry harvested-field palette,
# including the PO's observed `(858,-93)` walking line south of the crop rows.
surface('farm-dry',[[740,-165],[1837,-165],[1837,165],[740,165]],'gloveKhaki',-.004)
# look-l9b: the destroyed corridor (R6) is scorched ground, not a lawn: an ash sheet (pantsDark) under its burned fronts. The moonlit
# grass there read at .03 luminance (no building shadows from the collapsed w3 fronts) and broke the E31-AC16 verge gate.
surface('corridor-ash',[[2917,-140],[3697,-140],[3697,140],[2917,140]],'pantsDark',-.005)
l.data['surfaces'].append(dict(surface='grass',height=0,polygon=source['bounds']))
# Graph shares the exact boundary vertex; no duplicate slab or invisible region gate.
route = [p for i,r in enumerate(source['regions']) for p in (r['route'] if i == 0 else r['route'][1:])]
# Vehicle-width road ends at the apron; the remaining critical route is pedestrian nav.
route = route[:route.index([3978,-25])+1]
for i,p in enumerate(route): l.data['roads']['nodes'].append(dict(id=f'route-{i}',point=p))
for i,(a,b) in enumerate(zip(route,route[1:])):
    width=2*ROAD_HALF; d=math.dist(a,b); nx=-(b[1]-a[1])/d*width/2; nz=(b[0]-a[0])/d*width/2
    poly=[[a[0]+nx,a[1]+nz],[a[0]-nx,a[1]-nz],[b[0]-nx,b[1]-nz],[b[0]+nx,b[1]+nz]]
    l.data['roads']['edges'].append(dict(id=f'route-{i}',start=f'route-{i}',end=f'route-{i+1}',points=[a,b],laneWidth=width))
    surface('road',poly,'asphalt',.002)
    l.data['surfaces'].append(dict(surface='asphalt',height=.002,polygon=poly+[poly[0]]))
    for s in range(6,int(d)-3,14):
        cx=a[0]+(b[0]-a[0])*s/d; cz=a[1]+(b[1]-a[1])*s/d
        tx=(b[0]-a[0])/d*1.5; tz=(b[1]-a[1])/d*1.5
        surface('mark',[[cx-tx+nx*.025,cz-tz+nz*.025],[cx-tx-nx*.025,cz-tz-nz*.025],[cx+tx-nx*.025,cz+tz-nz*.025],[cx+tx+nx*.025,cz+tz+nz*.025]],'silver',.008)   # look-l9b recipe: worn grey paint, not self-lit white
# Both optional routes rejoin the same nav/road graph, with no invisible gates.
for detour in source['detours']:
    points=detour['route']; ids=[]
    for j,p in enumerate(points):
        existing=next((n['id'] for n in l.data['roads']['nodes'] if n['point']==p),None)
        node=existing or f"{detour['id']}-{j}"
        if not existing: l.data['roads']['nodes'].append(dict(id=node,point=p))
        ids.append(node)
    for j,(a,b) in enumerate(zip(points,points[1:])):
        width=6; d=math.dist(a,b); nx=-(b[1]-a[1])/d*width/2; nz=(b[0]-a[0])/d*width/2
        poly=[[a[0]+nx,a[1]+nz],[a[0]-nx,a[1]-nz],[b[0]-nx,b[1]-nz],[b[0]+nx,b[1]+nz]]
        l.data['roads']['edges'].append(dict(id=f"{detour['id']}-{j}",start=ids[j],end=ids[j+1],points=[a,b],laneWidth=width))
        surface('service-road',poly,'asphalt',.002)
        l.data['surfaces'].append(dict(surface='asphalt',height=.002,polygon=poly+[poly[0]]))
# The old through street ends at a visible rubble barrier. The route goes north around it.
a,b=[807,25],[1057,25]
surface('blocked-road',[[807,22],[1057,22],[1057,28],[807,28]],'asphalt',.002)
for name,p in source['anchors'].items(): l.anchor(name,[p[0],0,p[1]])
l.anchor('player-start',[547,0,0]); l.anchor('exit',[4002,0,-27])
# Crash continuity: same safe position as L9 crawl-end, spent wreck behind the courier.
l.place('veh.military-apc',[540,0,-5],yaw=1.5); l.data['placements'][-1]['decay']='wrecked'
for x,z in [(557,30),(600,-35),(697,-35)]: l.place('prop.tree',[x,0,z])
for x,z in [(578,-20),(718,43)]: l.place('decay.makeshift-barricade',[x,0,z])
for x,z in [(767,16)] + [(x,89.5) for x in range(833,1014,20)] + [(1080,10),(1120,10),(1160,10),(1200,10),(847,10),(887,10),(997,10)]:
    asset='bld.cure-security-post' if x==767 else 'bld.cure-duplex'
    pid=l.place(asset,[x,0,z],yaw=math.pi/2 if z==89.5 else 0)
    p=l.data['placements'][-1]; l.data['buildings'].append(dict(id=pid,assetId=asset,aabb=p['visualAabb'],label='Security' if x==767 else 'Residential fringe'))
# Post forecourt: police pickup lies on the open route, before the denser neighbourhood.
l.place('veh.police-sedan',[779,0,33]);l.data['placements'][-1]['decay']='wrecked'
for x,z in [(758,19),(943,86)]: l.place('prop.street-lamp',[x,0,z])
for x,z in [(759,19),(773,19)]: l.place('prop.traffic-cone',[x,0,z])
for x in [843,883,923,963,1003]:
    l.place('prop.cure-garden-wall',[x,0,87])
    l.place('prop.hedge',[x,0,88])
# A line of rubble spans the blocked street and its verge; the northern lane at z=80 stays open.
for z in [i*1.5-10 for i in range(48)]: l.place('decay.makeshift-barricade',[937,0,z])
for x,z in [(930,25),(944,32)]: l.place('veh.wreck',[x,0,z])
# R3 survivor depot forecourt: the shotgun checkpoint precedes both yard alternatives.
l.place('bld.cure-service-building',[1257,0,10])
for x,z in [(1249,19),(1265,19)]: l.place('decay.makeshift-barricade',[x,0,z])
for x,z in [(1397,78),(1597,78),(1787,-20)]:
    pid=l.place('bld.cure-warehouse',[x,0,z])
    l.data['buildings'].append(dict(id=pid,assetId='bld.cure-warehouse',aabb=l.data['placements'][-1]['visualAabb'],label='Depot warehouse'))
for x in [1367,1457,1547,1637,1727]:
    l.place('prop.cure-container-stack',[x,0,45])
    l.place('prop.cure-drum-stack',[x,0,-65])
# Block the direct yard; northern loading yard and southern service lane stay open.
surface('yard-road',[[1297,22],[1747,22],[1747,28],[1297,28]],'asphalt',.002)
for z in range(-25,66,3): l.place('decay.makeshift-barricade',[1517,0,z])
# R4 destroyed entrance post, breached defensive line and low motor-pool shelters.
l.place('bld.cure-guard-post',[1857,0,10])
l.place('veh.military-truck',[1877,0,42]); l.data['placements'][-1]['decay']='wrecked'
for x,z in [(1997,-95),(2197,-95),(2327,130)]:
    pid=l.place('bld.cure-motor-shelter',[x,0,z])
    l.data['buildings'].append(dict(id=pid,assetId='bld.cure-motor-shelter',aabb=l.data['placements'][-1]['visualAabb'],label='Motor pool'))
# The shelter slab is 16 cm high; 1 mm clearance prevents quantized mesh contact.
for x in [1997,2197,2327]: l.place('veh.military-truck',[x,.161,130 if x==2327 else -95])
surface('checkpoint-road',[[1897,22],[2397,22],[2397,28],[1897,28]],'asphalt',.002)
for z in range(-45,87,3): l.place('prop.cure-mil-fence',[2137,0,z],yaw=math.pi/2)
for x,z in [(2137,-87),(2137,-63)]: l.place('prop.jersey-barrier',[x,0,z])
for x,z in [(1850,19),(1864,19),(2127,-68),(2147,-68)]: l.place('prop.traffic-cone',[x,0,z])
# R5: low laboratories and quarantine forecourt, all story anchors on a clear lane.
for asset,x,z in [('bld.cure-lab-main',2707,23),('bld.cure-lab-annex',2607,23),('bld.cure-lab-annex',2777,23)]:
    pid=l.place(asset,[x,0,z])
    l.data['buildings'].append(dict(id=pid,assetId=asset,aabb=l.data['placements'][-1]['visualAabb'],label='Research laboratory'))
for x,z in [(2547,65),(2657,65),(2847,20)]: l.place('prop.cure-iso-tent',[x,0,z])
for x,z in [(2557,65),(2697,65),(2857,20)]: l.place('prop.cure-generator',[x,0,z])
for x,z in [(2567,65),(2757,65)]: l.place('veh.ambulance',[x,0,z])
# Reuse the device console as the recorded-message terminal; pickup sockets face the route.
l.place('kit.dispersal-console',[2707,0,39.5],yaw=-math.pi/2)
l.place('prop.cure-canister-pedestal',[2713,0,39.5])
for x in range(2577,2798,6): l.place('prop.cure-quarantine-fence',[x,0,76])
for z in range(-35,36,6):
    if abs(z+5)>9: l.place('prop.cure-quarantine-fence',[2837,0,z],yaw=math.pi/2)
# R6: rocket supply before the rubble defensive line; the northern breach stays open.
l.place('veh.military-truck',[2937,0,10]);l.data['placements'][-1]['decay']='wrecked'
for x,z in [(2929,3),(2945,3)]: l.place('prop.cure-drum-stack',[x,0,z])
for x,z in [(3067,115),(3217,115),(3467,115),(3617,-45)]:
    l.place('veh.wreck',[x,0,z])
    l.place('decay.makeshift-barricade',[x+8,0,z])
surface('corridor-blocked-road',[[2977,-8],[3577,-8],[3577,-2],[2977,-2]],'asphalt',.002)
for i in range(110): l.place('decay.makeshift-barricade',[3317,0,-89+i*1.5])
for x,z in [(3317,83),(3317,107)]: l.place('prop.jersey-barrier',[x,0,z])
# R7 uses the TS finale anchors, serialized by tools/layouts/build.ts before Blender.
finale = json.loads((l.root / '.cache/layouts/D-CURE-finale.json').read_text())
ox,oz = source['anchors']['dispersal-origin']
surface('dispersal-apron',[[ox-48,oz-42],[ox+44,oz-42],[ox+44,oz+40],[ox-48,oz+40]],'asphalt',.002)
for prop in finale['props']:
    x,z = prop['at']
    l.place(prop['asset'],[ox+x,0,oz+z],yaw=math.radians(prop['yaw']))
# Named paths document the clear rocket dodge corridors; all use the same nav surface.
for lane in finale['lanes']:
    for i,(x,z) in enumerate(lane['points']): l.anchor(lane['id']+'-'+str(i),[ox+x,0,oz+z])
l.anchor('dispersal-gun',[ox-10,3,oz-6])
l.anchor('dispersal-stair-top',[ox-4,3.08,oz-6])
l.anchor('epilogue-camera',[ox+45,50,oz+45])
# Low refuge beyond the arena: a future survivor emergence point, clear of every dodge lane.
l.place('bld.cure-service-building',[ox+32,0,oz+47])

# ---- look-l10 set dressing (E32 art direction addendum) -------------------------------------------------------------
# Render/collision dressing beside the route only. Every solid stays clear of the walkable route, detours, Mega pursuit
# shortcuts, anchors, encounter/medkit spots and the R7 assault ring, so routes, nav, triggers and timing are unchanged.
import random, re
rng = random.Random(1019)
FLAT_PATCHES = False
full_route = [p for i,r in enumerate(source['regions']) for p in (r['route'] if i == 0 else r['route'][1:])]
route_segments = list(zip(full_route, full_route[1:]))
detour_segments = [s for d in source['detours'] for s in zip(d['route'], d['route'][1:])]
reg = source['regions']; anc = source['anchors']
shortcut_segments = [(reg[5]['route'][1], anc['corridor-breach']), (anc['corridor-breach'], anc['r6-r7-seam']), (anc['r6-r7-seam'], reg[6]['route'][5])]
# Run-out past every route corner: a walker overshoots a turn by a few metres (the L10-D1 seam scene runs 10 m past the R2 corner at x=807), so no solid stands
# on the straight continuation of the incoming leg.
def _overshoot():
    out = []
    for p0, p1, p2 in zip(full_route, full_route[1:], full_route[2:]):
        d1, d2 = math.dist(p0, p1), math.dist(p1, p2)
        if d1 < 1 or d2 < 1: continue
        ux, uz, vx, vz = (p1[0]-p0[0])/d1, (p1[1]-p0[1])/d1, (p2[0]-p1[0])/d2, (p2[1]-p1[1])/d2
        if ux*vx + uz*vz < .94: out.append((tuple(p1), (p1[0]+ux*12, p1[1]+uz*12)))
    return out
overshoot_segments = _overshoot()
# Encounter and medkit spots the shipped dressing keeps clear: src/levels/L10/encounters.ts as of fd14f73f (2026-11-08). Later
# encounter retunes (14 groups moved or added up to 0fe6e96c) did not re-dress the district; reading the live file would.
DRESSED_SPOTS = [(592, -8), (652, 33), (622, -12.5), (712, 33), (982, 80), (1517, 100), (2012, -75), (2327, -75), (2857, -5),
                 (3180, 95), (3510, 95), (3820, -41), (830, 80), (1125, 25), (1305, 100), (1400, 100), (1690, 100), (1855, 25),
                 (2170, -75), (2450, -5), (2600, 25), (2730, 25), (2995, 95), (3090, 95), (3330, 95), (3410, 95), (3650, 25),
                 (3740, -41), (732, 29), (937, 76), (1517, -55), (2137, 110)]
spots = [(float(x), float(z)) for x, z in DRESSED_SPOTS]
spots += [tuple(DRESSED_ANCHOR_AT.get(name, p)) for name, p in anc.items()]
console = anc['cure-console']
def seg_point(a, b, p):
    dx, dz = b[0]-a[0], b[1]-a[1]; d2 = dx*dx+dz*dz
    t = 0 if d2 == 0 else max(0, min(1, ((p[0]-a[0])*dx+(p[1]-a[1])*dz)/d2))
    return math.hypot(a[0]+t*dx-p[0], a[1]+t*dz-p[1])
def rect_point(mn, mx, p):
    return math.hypot(max(mn[0]-p[0], 0, p[0]-mx[0]), max(mn[1]-p[1], 0, p[1]-mx[1]))
def seg_rect(a, b, mn, mx):
    # Axis-aligned rectangle versus segment: zero when the segment crosses it, else the closest feature distance.
    steps = max(1, int(math.dist(a, b) / 1.0))
    if any(mn[0] <= a[0]+(b[0]-a[0])*k/steps <= mx[0] and mn[1] <= a[1]+(b[1]-a[1])*k/steps <= mx[1] for k in range(steps+1)): return 0
    corners = [(mn[0], mn[1]), (mx[0], mn[1]), (mx[0], mx[1]), (mn[0], mx[1])]
    return min([seg_point(a, b, c) for c in corners] + [rect_point(mn, mx, a), rect_point(mn, mx, b)])
taken = []   # 2D footprints already used (existing placements plus dressing)
# Entries: (box min, box max, height, trunk min, trunk max). A tree's box is its crown, its trunk box the 1.2 m base square.
FINALE_X = 2900   # world-fill leaves R6/R7 (the calibrated finale run) as look-l10/look-l10b built them
LOW = 1.6   # world-fill (PO #34): crowns (bottom above ~2 m) may overhang anything lower than this (hedges, fences, bins, cars)
for p in l.data['placements']:
    v = p['visualAabb']; b0, b1 = (v['min'][0], v['min'][2]), (v['max'][0], v['max'][2])
    if p['assetId'] in ('prop.tree', 'prop.street-tree'):
        x_, z_ = p['position'][0], p['position'][2]; taken.append((b0, b1, v['max'][1], (x_-.6, z_-.6), (x_+.6, z_+.6), p['assetId']))
    else: taken.append((b0, b1, v['max'][1], b0, b1, p['assetId']))
def footprint(asset, x, z, yaw, scale):
    m = l.manifest['prop.tree' if asset == 'crown:tree' else asset]['dimensions']; dx, dz = m['x']*scale, m['z']*scale
    # Trees collide only at the trunk; the crown may overhang the verge like any street tree.
    if asset in ('prop.tree', 'prop.street-tree'): dx = dz = 1.2
    sx = abs(math.cos(yaw))*dx+abs(math.sin(yaw))*dz; sz = abs(math.sin(yaw))*dx+abs(math.cos(yaw))*dz
    return (x-sx/2, z-sz/2), (x+sx/2, z+sz/2)
def ccw(poly):
    # emit_surfaces' convex clipping expects the road polygons' winding (positive shoelace area in x/z).
    return poly if sum(p[0]*q[1]-q[0]*p[1] for p, q in zip(poly, poly[1:]+poly[:1])) > 0 else poly[::-1]
THIN = ('prop.street-lamp', 'prop.utility-pole', 'prop.emergency-light', 'prop.fire-hydrant', 'prop.mailbox-blue', 'prop.street-sign')
def dress(asset, x, z, yaw=0.0, scale=1.0, decay=None, route_clear=None, run=False):
    """Place one dressing piece if it keeps every gameplay clearance; returns the placement id or None."""
    mn, mx = footprint(asset, x, z, yaw, scale)
    if route_clear is not None: clear = route_clear
    elif asset in THIN: clear = 5.4
    elif asset.startswith(('bld.', 'kit.')): clear = 8.5
    elif asset.startswith('veh.'): clear = 7.0
    elif asset in ('prop.tree', 'prop.street-tree'): clear = 7.5
    else: clear = 6.0   # low verge props: fences, hedges, sandbags, barriers, drums
    b = source['bounds']
    if mn[0] < 500.2 or mx[0] > 4196 or mn[1] < -296 or mx[1] > 296: return None
    # l10-narrow-roads: the route verge starts INSET m closer (2 m narrower carriageway); detours keep their 6 m lanes.
    inset = inset_at(x)
    if any(seg_rect(a, c, mn, mx) < max(0, clear - inset) for a, c in route_segments): return None
    if any(seg_rect(a, c, mn, mx) < clear - .5 for a, c in detour_segments): return None
    if asset in ('prop.tree', 'prop.street-tree'):
        # The validator tests the crown's visual box against every road lane (half widths 3 m route and detour); crowns may
        # overhang a sidewalk or shoulder but keep .4 m off the asphalt.
        cmn, cmx = footprint('crown:tree', x, z, yaw, scale)
        if any(seg_rect(a, c, cmn, cmx) < max(ROAD_HALF + .4, 4.4 - inset) for a, c in route_segments): return None
        if any(seg_rect(a, c, cmn, cmx) < 4.4 for a, c in detour_segments): return None
    if any(seg_rect(a, c, mn, mx) < 6 for a, c in shortcut_segments): return None
    if any(seg_rect(a, c, mn, mx) < 2.5 for a, c in overshoot_segments): return None
    if any(rect_point(mn, mx, s) < (9 if asset.startswith(('bld.', 'kit.', 'veh.')) else 6.5) for s in spots): return None
    if rect_point(mn, mx, console) < 60: return None
    # R7: the approach band (route z -41..-21 plus the walk to the console) stays open ground, so nobody cuts a corner into a box.
    if mx[0] > 3690 and mn[1] < 5 and mx[1] > -57 and asset != 'prop.emergency-light': return None
    gap = -.1 if run else 1.0   # run pieces butt against each other; manifest boxes can be a little smaller than the mesh
    # Crowns must not grow into roofs, fences or poles (Scene Lab static clipping), so trees reserve their whole crown.
    omn, omx = footprint('crown:tree', x, z, yaw, scale) if asset in ('prop.tree', 'prop.street-tree') else (mn, mx)
    # world-fill: a pole/hydrant/mailbox/sign only needs a 0.3 m gap to its neighbours (1 m kept the near-road houses out); lamps
    # keep 1 m (their arm overhangs the manifest box) and buildings get 0.6 m more (eaves and steps outgrow their visual boxes).
    # Meshes that outgrow their manifest box (Scene Lab static clipping): the warehouse dock (~1.9 m), the iso-tent's guy lines (~0.9 m).
    MESH_PAD = {'bld.cure-warehouse': 1.6, 'prop.cure-iso-tent': 1.0}
    SLIM = ('prop.utility-pole', 'prop.fire-hydrant', 'prop.mailbox-blue', 'prop.street-sign')
    thin_ = asset in SLIM
    tree_ = asset in ('prop.tree', 'prop.street-tree'); h_ = l.manifest[asset]['dimensions']['y'] * (1 if asset.startswith(('bld.', 'veh.')) else scale)
    bld_ = asset.startswith(('bld.', 'kit.'))
    def hit(a0, a1, b0, b1, other):
        g = .3 if not run and (thin_ or other in SLIM) else gap
        if bld_ or other.startswith(('bld.', 'kit.')): g += .6
        g += max(MESH_PAD.get(asset, 0), MESH_PAD.get(other, 0))
        return a0[0] < b1[0]+g and a1[0] > b0[0]-g and a0[1] < b1[1]+g and a1[1] > b0[1]-g
    if x >= FINALE_X:
        # R6/R7 feed the calibrated finale (tests/sim/levels/l10-arrival.test.ts pins the ~143 s arrival): keep the look-l10 rule there.
        if any(omn[0] < t[1][0]+gap and omx[0] > t[0][0]-gap and omn[1] < t[1][1]+gap and omx[1] > t[0][1]-gap for t in taken): return None
    else:
      for t in taken:
          if tree_:
              if hit(mn, mx, t[3], t[4], t[5]) or (t[2] >= LOW and hit(omn, omx, t[0], t[1], t[5])): return None
          elif hit(mn, mx, t[3], t[4], t[5]) if h_ < LOW else hit(mn, mx, t[0], t[1], t[5]): return None
    pid = l.place(asset, [x, 0, z], yaw=yaw, scale=(scale, 1 if asset.startswith(('bld.', 'veh.')) else scale, scale) if scale != 1 else (1, 1, 1))
    if decay: l.data['placements'][-1]['decay'] = decay
    # Dressing collides as one box (trees: trunk only, fence runs: one box per run) instead of the asset's detailed
    # compound boxes: a garage alone bakes ~100 boxes, and every resident box is a nav wall and a cover wall in the sim.
    placement = l.data['placements'][-1]; placement['collisionId'] = 'look-l10-box'; placement['decorLights'] = True
    l.data['colliders'] = [c for c in l.data['colliders'] if c['id'] != pid]
    v = placement['visualAabb']
    if asset in ('prop.tree', 'prop.street-tree'): box = dict(min=[x-.3, 0, z-.3], max=[x+.3, 2.2, z+.3])
    else: box = dict(min=list(v['min']), max=list(v['max']))
    if asset == 'prop.cure-iso-tent':
        # Delivered mesh X bounds are [-2.25, 4.05], centred 0.9 m ahead of
        # the origin. Match the guy-line footprint without enlarging the box.
        dx, dz = .9 * scale * math.cos(yaw), -.9 * scale * math.sin(yaw)
        for axis, offset in ((0, dx), (2, dz)):
            box['min'][axis] += offset
            box['max'][axis] += offset
    # look-l9b (PO: "soldiers and peds are just walking through the barrier"): R6/R7 dressing is solid for everyone; the
    # finale calibration (tests/sim/levels/l10-arrival.test.ts) is re-run after every dressing change instead.
    if not run and asset not in ('prop.emergency-light', 'prop.lab-signs'): l.data['colliders'].append(dict(id=pid, aabb=box, minTier=0, maxTier=6))
    taken.append((omn, omx, h_, mn, mx, asset)); return pid
def face(side_normal):
    # Asset front is +X; rotation.y = yaw maps +X to (cos, -sin). Face back towards the road.
    nx, nz = -side_normal[0], -side_normal[1]
    return math.atan2(-nz, nx)
def frontage(segments, palette, spacing, offset, sides=(1, -1), jitter=2.0, chance=1.0, align=True, clear=None, base=None):
    """Walk both verges of axis-aligned route segments, placing palette pieces at a setback, facing the road."""
    names = [a for a, _ in palette]; weights = [w for _, w in palette]
    for a, b in segments:
        d = math.dist(a, b)
        if d < 4: continue
        ux, uz = (b[0]-a[0])/d, (b[1]-a[1])/d
        for side in sides:
            n = (-uz*side, ux*side)
            s = rng.uniform(0, spacing)
            while s < d:
                if rng.random() <= chance:
                    entry = rng.choices(names, weights)[0]
                    asset, decay = (entry.split('@') + [None])[:2]
                    if isinstance(offset, tuple):
                        u = rng.random(); off = offset[0] + (offset[1]-offset[0])*u   # == rng.uniform(*offset)
                        # world-fill: `base` is the look-l10 setback, kept from FINALE_X on (same draw), so R6/R7 stay as calibrated.
                        if base and a[0]+ux*s+n[0]*(base[0] + (base[1]-base[0])*u) >= FINALE_X: off = base[0] + (base[1]-base[0])*u; clear_ = None
                        else: clear_ = clear
                    else: off = offset; clear_ = clear
                    off -= inset_seg(a, b)   # l10-narrow-roads
                    x = a[0]+ux*s+n[0]*off; z = a[1]+uz*s+n[1]*off
                    yaw = face(n) if align else rng.uniform(0, math.tau)
                    if asset.startswith('veh.'): yaw = math.atan2(-uz, ux) + (math.pi if rng.random() < .5 else 0) + rng.uniform(-.25, .25)
                    if asset.startswith(('prop.tree', 'prop.street-tree')): yaw = rng.uniform(0, math.tau)
                    dress(asset, x, z, yaw, decay=decay, route_clear=clear_)
                s += spacing + rng.uniform(-jitter, jitter)
def region_segments(i):
    r = source['regions'][i]['route']; return list(zip(r, r[1:]))
def fence_run(asset, a, b, step=2.6, clear=None):
    d = math.dist(a, b); ux, uz = (b[0]-a[0])/d, (b[1]-a[1])/d
    m = l.manifest[asset]['dimensions']
    yaw = math.atan2(-uz, ux) + (math.pi/2 if m['z'] > m['x'] else 0)   # align the asset's long side with the run
    boxes = []
    for k in range(int(d // step)):
        if dress(asset, a[0]+ux*(k+.5)*step, a[1]+uz*(k+.5)*step, yaw, run=True, route_clear=clear):
            v = l.data['placements'][-1]['visualAabb']; boxes.append(v)
    # Consecutive pieces merge into one collider per unbroken stretch (gaps from skipped pieces stay open).
    group = []
    for v in boxes + [None]:
        if group and (v is None or v['min'][0] > group[-1]['max'][0] + .3 or v['min'][2] > group[-1]['max'][2] + .3):
            l.data['colliders'].append(dict(id=f'look-l10-run:{len(l.data["colliders"])}', aabb=dict(min=[min(g['min'][i] for g in group) for i in range(3)], max=[max(g['max'][i] for g in group) for i in range(3)], ), minTier=0, maxTier=6))
            group = []
        if v is not None: group.append(v)

# Roads do not end in the void: the L9 road continues west past the crash, a service road meets the console apron.
surface('road-west', [[500, -ROAD_HALF], [547, -ROAD_HALF], [547, ROAD_HALF], [500, ROAD_HALF]], 'asphalt', .002)
# Gravel/dirt shoulders break the flat verge; flat surfaces only, no collision.
# look-l9b: a continuous dark shoulder band (4..9.5 m from the centreline, as L9's leather shoulders) under the strips: the
# E31-AC16 verge samples (5.5/7/8.5 m) read a dark verge against the silver road instead of bright strips and lawn blades.
for i, (a, b) in enumerate(route_segments):
    d = math.dist(a, b)
    if d < 20 or a[0] > 3940: continue
    ux, uz = (b[0]-a[0])/d, (b[1]-a[1])/d
    for side in (1, -1):
        n = (-uz*side, ux*side)
        # l10-narrow-roads: the band starts at the 3 m asphalt edge and ends INSET m nearer (fields follow); R6 keeps its 9.5 m edge.
        h0 = ROAD_HALF
        p0 = (a[0]+ux*2+n[0]*h0, a[1]+uz*2+n[1]*h0); p1 = (a[0]+ux*(d-2)+n[0]*h0, a[1]+uz*(d-2)+n[1]*h0)
        bw = 6.6 - inset_seg(a, b) - h0 if a[0] < FINALE_X else 9.5 - h0   # look-l10-l8-2: R1-R5 keep the dark band only to 6.6 m (AC16 samples 5.5 m); the fields start there
        surface('shoulder-band', ccw([list(p0), list(p1), [p1[0]+n[0]*bw, p1[1]+n[1]*bw], [p0[0]+n[0]*bw, p0[1]+n[1]*bw]]), 'leather' if a[0] < 800 else 'leatherEdge', -.0015)
        s = 6
        while s < d - 8:
            ln = rng.uniform(6, 18); w = rng.uniform(1.2, 2.6)
            p0 = (a[0]+ux*s+n[0]*h0, a[1]+uz*s+n[1]*h0); p1 = (a[0]+ux*(s+ln)+n[0]*h0, a[1]+uz*(s+ln)+n[1]*h0)
            q1 = (p1[0]+n[0]*w, p1[1]+n[1]*w); q0 = (p0[0]+n[0]*w, p0[1]+n[1]*w)
            token = 'khakiSeam' if a[0] < 800 else 'oliveSeam'
            surface('shoulder', ccw([list(p0), list(p1), list(q1), list(q0)]), token, -.001)
            s += ln + rng.uniform(8, 26)

# R1 crash outskirts: dead farmland, a toppled pole line, convoy leftovers and one warm work light.
crash = region_segments(0)
# L9's collapsed bridge kit behind the crawl-end: the crash the courier just crawled out of (visual kit, boxed so nobody walks through it).
pid = dress('kit.crossing-crash', 518.5, 0, 0, route_clear=0)
if pid: l.data['colliders'].append(dict(id=pid, aabb=dict(min=[500.4, 0, -7.5], max=[536.6, 2.5, 7.5]), minTier=0, maxTier=6))
for x, z, asset, yaw, decay in [(528, -12, 'veh.military-truck', .5, 'wrecked'), (531, 13, 'veh.sedan-red', -.9, 'burned'), (556, -14, 'veh.wreck', 1.1, None), (566, 13, 'veh.pickup-red', 2.4, 'wrecked'), (590, -16, 'veh.school-bus', .2, 'wrecked'), (612, 15, 'veh.police-sedan', -.3, 'burned')]:
    dress(asset, x, z, yaw, decay=decay, route_clear=6.5)
for x, z, asset, yaw in [(585, 40, 'bld.shed', math.pi/2), (598, 46, 'bld.garage-detached', math.pi/2), (612, 42, 'prop.street-lamp', 0), (690, -28, 'kit.army-checkpoint', math.pi/2), (720, -26, 'prop.emergency-light', 0), (560, -32, 'veh.military-truck', .4), (676, 50, 'prop.tree', 0), (705, 56, 'prop.tree', 1)]:
    dress(asset, x, z, yaw, decay='wrecked' if asset == 'veh.military-truck' else None)
for x0 in (575, 640): fence_run('prop.picket-fence', (x0, 34), (x0 + 30, 34))
# Red road flares around the wrecks: the first light points the courier sees after the crawl (render-only, no collider).
for x, z in [(538, -11), (546, 9), (560, -9), (572, 8), (588, -7.5), (604, 7.5), (632, -6), (655, 12), (690, 32), (725, 17)]:
    dress('prop.emergency-light', x, z, rng.uniform(0, 6), route_clear=4.6)
frontage(crash, [('prop.utility-pole', 1)], 28, 6.5, sides=(-1,), jitter=1)
frontage(crash, [('prop.tree', 3), ('veh.sedan-white@burned', 1), ('veh.suv-dark@wrecked', 1), ('veh.pickup-red@burned', 1), ('prop.sandbag-pallet', 1), ('decay.blown-sandbags', 2), ('prop.jersey-barrier', 1)], 9, (6.5, 13))

# R2 residential fringe: front yards with lit windows, fences, street trees, sodium lamps and parked cars.
houses = [('bld.house-a', 3), ('bld.house-b', 2), ('bld.house-c', 3), ('bld.house-d', 2), ('bld.house-e', 3), ('bld.garage-detached', 1), ('bld.house-c@w2', 1), ('bld.house-a@w3', 1)]
fringe = region_segments(1)
# The old blocked street keeps its rubble line; its yards behind face the detour.
# Their fronts (lit windows, porches) face the detour the player walks; sheds and trees fill the back yards.
for x in range(820, 1050, 16):
    if abs(x - 937) < 14: continue
    dress(rng.choice(['bld.house-a', 'bld.house-c', 'bld.house-e', 'bld.house-d']), x, 52, -math.pi/2)
    dress(rng.choice(['bld.shed', 'prop.street-tree', 'prop.tree']), x + 5, 37, rng.uniform(0, 6))
for x in range(822, 1050, 32):
    if abs(x - 937) > 18: fence_run('prop.picket-fence', (x, 70), (x + 26, 70))
dress('bld.gas-station', 1150, 50, math.pi/2)
for x, z in [(1146, 40), (1158, 40)]: dress('prop.vending-machine', x, z, -math.pi/2)
for x0, z0 in [(840, 120), (940, 125), (1100, 120), (1180, 95)]:
    for k in range(3): dress(rng.choice(['bld.house-b', 'bld.house-d', 'bld.house-e']), x0 + k*16, z0, math.pi/2)
for x0 in (860, 980, 1100, 1180): dress('bld.house-c', x0, -16, -math.pi/2)
l.data['lawns'] += [dict(min=[x, 30], max=[x + 10, 33]) for x in range(1065, 1230, 18)] + [dict(min=[x, 15], max=[x + 10, 18]) for x in range(1065, 1230, 18)]
frontage(fringe, [('prop.street-lamp', 1)], 26, 5.8, jitter=1)
frontage(fringe, houses, 13, (9.8, 10.6), clear=5.6)   # world-fill (PO #34): fronts ~5.5 m from the centre line, in the zoom-1 frame
frontage(fringe, [('prop.street-tree', 2), ('prop.hedge', 3), ('prop.garden-bush', 2), ('prop.mailbox-blue', 1)], 6, (6.6, 9))
frontage(fringe, [('veh.sedan-blue', 2), ('veh.sedan-green', 1), ('veh.suv-green', 1), ('veh.pickup-white', 1), ('veh.sedan-red@burned', 1), ('veh.suv-dark@wrecked', 1)], 19, 8.4, chance=.8)

# R3 industrial area: depot rows, trucks, poles and sodium yard lamps.
industrial = region_segments(2) + [s for s in detour_segments if s[0][0] >= 1297 and s[1][0] <= 1747 and min(s[0][1], s[1][1]) < 0]
for x, z in [(1430, 160), (1640, 160), (1700, -120), (1420, -110), (1560, -120)]:
    dress('bld.cure-warehouse', x, z, rng.choice([0, math.pi]))
for x0, z0, x1, z1 in [(1310, 128, 1500, 128), (1530, 128, 1735, 128), (1310, -72, 1500, -72), (1530, -72, 1735, -72)]:
    fence_run('prop.cure-mil-fence', (x0, z0), (x1, z1), 3.3)
frontage(industrial, [('prop.street-lamp', 1)], 24, 5.8, jitter=1)
frontage(industrial, [('prop.utility-pole', 1)], 30, 6.5, sides=(1,), jitter=1)
frontage(industrial, [('bld.cure-service-building', 2), ('bld.substation', 2), ('prop.cure-container-stack', 3), ('veh.box-truck', 2), ('veh.fuel-truck', 1), ('veh.military-truck@wrecked', 1)], 14, (9.5, 12), clear=5.6)
frontage(industrial, [('prop.cure-drum-stack', 2), ('prop.jersey-barrier', 2), ('prop.sandbag-pallet', 1), ('prop.emergency-light', 1)], 8, (6.5, 8.5), chance=.8)

# R4 military zone: checkpoints with white floods, guard towers, sandbags, armour wrecks.
military = region_segments(3) + [s for s in detour_segments if s[0][0] >= 1897 and s[1][0] <= 2397 and max(s[0][1], s[1][1]) > 100]
for x, z, yaw in [(1960, -40, 0), (2070, -110, math.pi), (2280, -40, 0), (2360, -110, math.pi), (2000, 150, math.pi), (2260, 150, math.pi)]:
    dress('kit.army-checkpoint', x, z, yaw)
for x0, z0, x1, z1 in [(1910, -96, 2120, -96), (2160, -96, 2380, -96), (1910, 128, 2120, 128), (2160, 128, 2380, 128)]:
    fence_run('prop.cure-mil-fence', (x0, z0), (x1, z1), 3.3)
frontage(military, [('prop.street-lamp', 1)], 32, 5.8, jitter=1, sides=(1,))
frontage(military, [('veh.tank@wrecked', 2), ('veh.military-truck@wrecked', 2), ('kit.guard-tower', 2), ('bld.cure-motor-shelter', 1), ('prop.sandbag-pallet', 2), ('decay.blown-sandbags', 2), ('veh.evac-bus@burned', 1)], 13, (8.5, 11), clear=5.6)
frontage(military, [('prop.jersey-barrier', 3), ('prop.emergency-light', 1), ('decay.blown-sandbags', 2), ('prop.sandbag-pallet', 2), ('prop.cure-mil-fence', 2)], 6, (6.4, 7.5), chance=1)

# R5 research campus: cold floods, ambulances, tents and generators along the lab lanes.
campus = region_segments(4)
for x, z in [(2560, -40), (2650, -40), (2750, -45), (2560, 110), (2650, 110), (2760, 110), (2880, 50)]:
    dress(rng.choice(['bld.cure-lab-annex', 'bld.clinic-annex', 'bld.cure-service-building']), x, z, rng.choice([0, math.pi]))
for x0, z0, x1, z1 in [(2540, 92, 2800, 92), (2540, -26, 2790, -26)]:
    fence_run('prop.cure-quarantine-fence', (x0, z0), (x1, z1), 3.2)
frontage(campus, [('prop.street-lamp', 1)], 22, 5.8, jitter=1)
frontage(campus, [('prop.cure-iso-tent', 3), ('prop.cure-generator', 2), ('veh.ambulance', 2), ('veh.ambulance@wrecked', 1), ('bld.cure-lab-annex', 2), ('veh.police-suv', 1), ('prop.tent', 1)], 12, (8.5, 11), clear=5.6, base=(9, 13))
frontage(campus, [('prop.street-tree', 1), ('prop.hedge', 3), ('prop.lab-signs', 1), ('prop.cure-quarantine-fence', 2)], 7, (6.4, 8.5), chance=.8)

# R6 destroyed corridor: burned streetscape, collapsed fronts, wrecks and red emergency lights.
corridor = region_segments(5)
frontage(corridor, [('prop.utility-pole', 1)], 28, 6.5, sides=(-1,), jitter=1)
# look-l9b: the burned fronts stand 19-23 m back (off-frame at the game camera, +-7.5 m at zoom 1). world-fill (PO #34) leaves R6
# as it is: 10.5-12.5 m fronts read well at zoom 1.5 but moved the calibrated finale arrival (l10-arrival low 141.97 -> 143.48 s).
frontage(corridor, [('bld.house-a@w3', 2), ('bld.house-c@w3', 2), ('bld.mainstreet-brick@w3', 2), ('bld.storefront-row@w6', 1), ('bld.house-e@w3', 1), ('bld.clinic-annex@burned', 1)], 13, (19, 23))
frontage(corridor, [('veh.school-bus@burned', 1), ('veh.sedan-white@burned', 2), ('veh.suv-dark@burned', 2), ('veh.police-sedan@burned', 1), ('veh.tank@wrecked', 1), ('veh.wreck', 2)], 15, (8, 10), chance=.85)
frontage(corridor, [('decay.blown-sandbags', 2), ('prop.emergency-light', 1), ('decay.makeshift-barricade', 1), ('prop.jersey-barrier', 1)], 8, (6.4, 8), chance=.75)

# R7 approach: plant pipework, tanks, towers and substations beyond the assault ring, lamps on the service road.
complex_route = region_segments(6)
for x, z, asset in [(3820, -110, 'kit.dispersal-filtration-tower'), (3880, 70, 'kit.dispersal-filtration-tower'), (4100, -110, 'kit.dispersal-fan-housing'), (4110, 60, 'kit.dispersal-turbine-hall'), (3920, -120, 'kit.dispersal-tank-sphere'), (4080, 90, 'kit.dispersal-tank-bullet'), (4130, -40, 'kit.dispersal-filtration-tower')]:
    dress(asset, x, z, 0)
for x0, z0, x1, z1 in [(3710, -70, 3930, -70), (3710, 25, 3930, 25)]:
    fence_run('prop.cure-mil-fence', (x0, z0), (x1, z1), 3.3)
frontage(complex_route, [('prop.street-lamp', 1)], 20, 5.8, jitter=1)
frontage(complex_route, [('kit.dispersal-pipe-straight', 3), ('kit.dispersal-tank-bullet', 1), ('kit.dispersal-tank-sphere', 1), ('bld.substation', 2), ('bld.cure-service-building', 1)], 12, (10, 14))
# R7 verge props sit in the bot's and player's natural line to the console: lights only, nothing to bump into.
frontage(complex_route, [('prop.emergency-light', 1)], 7, (5, 7), chance=.9)
# look-l10 road life: the edge lines are replaced by kerbed sidewalks (see the road-life block at the end).
# Verge grass: blade strips beside the road through the residential fringe and the campus lawns (high 28 / low 5 blades per m2).
for i in (1, 4):
    for a_, b_ in region_segments(i):
        xs, zs = sorted([a_[0], b_[0]]), sorted([a_[1], b_[1]]); ins = inset_seg(a_, b_)
        if xs[1] - xs[0] > zs[1] - zs[0]:
            for z0 in (zs[0] + 9.8 - ins, zs[0] - 11.2 + ins): l.data['lawns'].append(dict(min=[xs[0] + 5, z0], max=[xs[1] - 5, z0 + 1.4]))   # look-l9b: beyond the dark shoulder band
        else:
            for x0 in (xs[0] + 9.8 - ins, xs[0] - 11.2 + ins): l.data['lawns'].append(dict(min=[x0, zs[0] + 5], max=[x0 + 1.4, zs[1] - 5]))
# Ground variety in the visible verge band: worn dirt, moss and gravel patches (flat surfaces, no collision).
for a_, b_ in route_segments:
    d = math.dist(a_, b_)
    if d < 10 or a_[0] > 3930: continue
    ux, uz = (b_[0]-a_[0])/d, (b_[1]-a_[1])/d
    for side in (1, -1):
        n = (-uz*side, ux*side); t = rng.uniform(0, 8)
        while t < d:
            off = rng.uniform(7, 26); w = rng.uniform(3, 9); h = rng.uniform(2.5, 7)
            cx, cz = a_[0]+ux*t+n[0]*off, a_[1]+uz*t+n[1]*off
            ang = rng.uniform(0, math.pi); ca, sa = math.cos(ang), math.sin(ang)
            quad = [[cx+ca*w/2*i-sa*h/2*j, cz+sa*w/2*i+ca*h/2*j] for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
            if all(seg_rect(p0, p1, (min(q[0] for q in quad), min(q[1] for q in quad)), (max(q[0] for q in quad), max(q[1] for q in quad))) > 5 for p0, p1 in route_segments + detour_segments):
                dry = a_[0] < 800
                token = rng.choice(['gloveKhaki', 'oliveSeam'] if dry else ['oliveSeam', 'apronOlive', 'olive', 'khakiSeam'])
                # look-l9b: flat patch quads read as placeholder polygons at the game camera (orchestrator 10-20); the rng
                # draws stay so the dressing stream is unchanged, the shader ground breakup carries the variety.
                if FLAT_PATCHES: surface('verge-patch', ccw(quad), token, -.003)
            t += rng.uniform(11, 22)
# R7 apron: painted bays, hazard edges and service lines so the console floor reads as a working plant (paint only).
for x0 in range(3958, 4040, 9):
    surface('apron-line', [[x0, -66], [x0 + .25, -66], [x0 + .25, -56], [x0, -56]], 'silver', .004)
    surface('apron-line', [[x0, 1], [x0 + .25, 1], [x0 + .25, 11], [x0, 11]], 'silver', .004)
for z0 in (-68.5, 11.5):
    for x0 in range(3954, 4042, 6):
        surface('apron-hazard', [[x0, z0], [x0 + 1.5, z0], [x0 + 1.5, z0 + .6], [x0, z0 + .6]], 'schoolBusYellow', .004)
for x0 in (3955.5, 4040.5):
    for z0 in range(-66, 10, 6):
        surface('apron-hazard', [[x0, z0], [x0 + .6, z0], [x0 + .6, z0 + 1.5], [x0, z0 + 1.5]], 'schoolBusYellow', .004)
# Back rows: distant roofs and trees so the verge beyond the frontage is never empty ground.
for i in range(6):
    frontage(region_segments(i), [('prop.tree', 3), ('prop.street-tree', 1)], 13, (20, 32), chance=.8)
# look-l9b: the destroyed corridor has no power. Its burned fronts join a light group that is off at every tier, so only the
# red emergency lights (their own anchors) and the render-only fires light R6; the warm window pools no longer wash the verge.
l.data['lightGroups'].append(dict(id='corridor-dark', offAt=0))
for p in l.data['placements']:
    if p['assetId'].startswith('bld.') and 2917 <= p['position'][0] <= 3700 and p.get('decorLights'): p['lightGroup'] = 'corridor-dark'
# ---- look-l10 road life (road-life lane): kerbed sidewalks, lane-following skids and walkable ground decals ------------------
# Everything here is a flat, collider-free overlay (cut=False) on the 6 m carriageway or on the verge, so navigation, the
# finale and the route polylines are unchanged. Own random stream: the dressing placements keep their ids.
life = random.Random(1021)
RH = ROAD_HALF   # l10-narrow-roads: decal laterals scale to the 3 m lanes (the life draws are unchanged)
def frame(a_, b_):
    d = math.dist(a_, b_); ux, uz = (b_[0]-a_[0])/d, (b_[1]-a_[1])/d
    return d, ux, uz, -uz, ux
def at(a_, ux, uz, nx, nz, s, lat): return [a_[0]+ux*s+nx*lat, a_[1]+uz*s+nz*lat]
def strip(a_, F, s0, s1, l0, l1):
    _, ux, uz, nx, nz = F
    return ccw([at(a_, ux, uz, nx, nz, s0, l0), at(a_, ux, uz, nx, nz, s1, l0), at(a_, ux, uz, nx, nz, s1, l1), at(a_, ux, uz, nx, nz, s0, l1)])
def blob(cx, cz, r, n=9, jit=.25):
    ang0 = life.uniform(0, 6.28)
    return ccw([[cx+math.cos(ang0+k*math.tau/n)*r*life.uniform(1-jit, 1+jit), cz+math.sin(ang0+k*math.tau/n)*r*life.uniform(1-jit, 1+jit)] for k in range(n)])
def rquad(cx, cz, w, h, ang):
    c, s_ = math.cos(ang), math.sin(ang)
    return ccw([[cx+c*w/2*i-s_*h/2*j, cz+s_*w/2*i+c*h/2*j] for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]])
H_SW, H_KERB, H_JOINT, H_DECAL, H_DECAL2 = .0095, .011, .0105, .0066, .0072
for a_, b_ in route_segments:
    if a_[0] > 3940 or b_[0] > 3940: continue
    F = frame(a_, b_); d, ux, uz, nx, nz = F
    if d < 20: continue
    s0, s1 = 4.5, d - 4.5
    walk = SIDEWALK.get(region_at((a_[0] + b_[0]) / 2))
    for side in (1, -1):
        if walk:
            # kerbed sidewalk (R2/R5/R6): the pale kerb line on the road side, the slab behind it, (the terrain cells are capped at 800 triangles, so no expansion joints)
            SW0, SW1 = walk
            surface('sidewalk', strip(a_, F, s0, s1, side*SW0, side*SW1), 'khakiLight', H_SW, cut=False)
            surface('kerb', strip(a_, F, s0, s1, side*(SW0-.14), side*SW0), 'silver', H_KERB, cut=False)
            surface('kerb-shadow', strip(a_, F, s0, s1, side*(SW0-.2), side*(SW0-.14)), 'uiDark', H_JOINT, cut=False)
        else:
            # rural two-lane road: a worn edge line, then the gravel shoulder
            surface('edge-line', strip(a_, F, s0, s1, side*(RH-.32), side*(RH-.2)), 'silver', H_KERB, cut=False)
    # crosswalk-style stripes in the gaps at each end, so the sidewalk break reads as a crossing
    for end_s, sgn in ((0, 1), (d, -1)) if walk else ():
        for k in range(5):
            t = end_s + sgn*(.8 + k*.8)
            surface('crosswalk', strip(a_, F, min(t, t+sgn*.4), max(t, t+sgn*.4), -(RH-.2), RH-.2), 'silver', H_DECAL2, cut=False)
    # --- lane-following skid marks: a swerving pair of tracks that stays in one lane and fades out ---
    t = life.uniform(10, 40)
    while t < d - 24:
        lane_lat = life.choice((-1.5, 1.5)); L = life.uniform(9, 17); sway = life.uniform(-.7, .7)
        n = 7
        for track in (-.55, .55):
            for k in range(n):
                sa, sb = t+L*k/n, t+L*(k+1)/n
                la = lane_lat+track+sway*(k/n)**2; lb = lane_lat+track+sway*((k+1)/n)**2
                la, lb = max(-(RH-.6), min(RH-.6, la)), max(-(RH-.6), min(RH-.6, lb))
                wa, wb = .13*(1-.7*k/n)/2, .13*(1-.7*(k+1)/n)/2
                surface('skid', ccw([at(a_, ux, uz, nx, nz, sa, la-wa), at(a_, ux, uz, nx, nz, sb, lb-wb), at(a_, ux, uz, nx, nz, sb, lb+wb), at(a_, ux, uz, nx, nz, sa, la+wa)]), 'pantsDark', H_DECAL, cut=False)
        t += life.uniform(45, 110)
    # --- tar cracks along the lane (short, mostly parallel) ---
    t = life.uniform(3, 10)
    while t < d - 6:
        lat = life.uniform(-(RH-.6), RH-.6); L = life.uniform(1.5, 4.5); ca = life.choice((life.uniform(-.3, .3), life.uniform(1.2, 1.9)))
        cx, cz = a_[0]+ux*t+nx*lat, a_[1]+uz*t+nz*lat; ang = math.atan2(uz, ux)+ca
        surface('road-crack', rquad(cx, cz, L, .07, ang), 'pantsDark', H_DECAL, cut=False)
        t += life.uniform(9, 20)
    # --- ground life: oil stains, manholes, drain grates, lane arrows, litter and glass ---
    t = life.uniform(6, 20)
    while t < d - 8:
        lat = life.uniform(-(RH-.8), RH-.8); surface('oil-stain', blob(a_[0]+ux*t+nx*lat, a_[1]+uz*t+nz*lat, life.uniform(.4, .8)), 'pantsDark', H_DECAL, cut=False)
        if life.random() < .55:   # a smaller second pool beside it
            surface('oil-stain', blob(a_[0]+ux*(t+life.uniform(.5, 1.3))+nx*(lat+life.uniform(-.5, .5)), a_[1]+uz*(t+.9)+nz*lat, life.uniform(.2, .4)), 'leather', H_DECAL2, cut=False)
        t += life.uniform(22, 48)
    t = life.uniform(14, 40)
    while t < d - 10:
        lat = life.choice((-.35, .35)) if life.random() < .6 else life.choice((-2.0, 2.0)); cx, cz = a_[0]+ux*t+nx*lat, a_[1]+uz*t+nz*lat
        surface('manhole', blob(cx, cz, .5, 10, .02), 'uiDark', H_DECAL, cut=False)
        surface('manhole-ring', blob(cx, cz, .4, 10, .02), 'pantsCargo', H_DECAL2, cut=False)
        for q in (0,): surface('manhole-bar', rquad(cx+ux*q, cz+uz*q, .62, .04, math.atan2(nz, nx)), 'uiDark', H_DECAL2+.0003, cut=False)
        t += life.uniform(55, 130)
    t = life.uniform(9, 30)
    while t < d - 8:
        side = life.choice((1, -1)); cx, cz = a_[0]+ux*t+nx*side*(RH-.32), a_[1]+uz*t+nz*side*(RH-.32)
        surface('drain', rquad(cx, cz, .95, .32, math.atan2(uz, ux)), 'uiDark', H_DECAL, cut=False)
        for q in (-2, 0, 2): surface('drain-bar', rquad(cx+ux*q*.13, cz+uz*q*.13, .04, .28, math.atan2(uz, ux)), 'pantsLight', H_DECAL2, cut=False)
        t += life.uniform(40, 90)
    t = life.uniform(25, 60)
    while t < d - 14:
        for side, lat in ((1, 1.5), (-1, -1.5)):   # right-hand traffic: arrows point along each lane's travel direction
            cx, cz = at(a_, ux, uz, nx, nz, t, lat)
            L_, W_, hw = 2.7, .75, .32; fx, fz = ux*side, uz*side; gx, gz = nx, nz
            def pt(f, g): return [cx+fx*f+gx*g, cz+fz*f+gz*g]
            surface('lane-arrow', [pt(-L_/2, -hw/2), pt(L_*.1, -hw/2), pt(L_*.1, -W_/2), pt(L_/2, 0), pt(L_*.1, W_/2), pt(L_*.1, hw/2), pt(-L_/2, hw/2)], 'silver', H_DECAL2, cut=False)
        t += life.uniform(120, 220)
    t = life.uniform(3, 9)
    while t < d - 4:
        for _ in range(life.randint(1, 3)):   # litter drifted against the kerbs and across the lanes
            lat = life.choice((life.uniform(-(RH+.9), -(RH-.45)), life.uniform(RH-.45, RH+.9), life.uniform(-(RH-.7), RH-.7)))
            surface('litter', rquad(a_[0]+ux*(t+life.uniform(-3, 3))+nx*lat, a_[1]+uz*(t+life.uniform(-3, 3))+nz*lat, life.uniform(.18, .5), life.uniform(.12, .3), life.uniform(0, 3.14)), life.choice(('shirt', 'picketWhite', 'canvasTan', 'shirtLight', 'bandage')), (H_DECAL2+.0004) if abs(lat) < RH else (H_JOINT+.0004), cut=False)
        t += life.uniform(9, 18)
    t = life.uniform(20, 70)
    while t < d - 10:   # glass shards: a small glittering cluster, more of it at the crash scar
        if a_[0] < 800 or life.random() < .35:
            cx, cz = at(a_, ux, uz, nx, nz, t, life.uniform(-(RH-.7), RH-.7))
            for _ in range(life.randint(5, 9)):
                px, pz = cx+life.uniform(-.8, .8), cz+life.uniform(-.8, .8); ang = life.uniform(0, 6.28); r = life.uniform(.05, .13)
                surface('glass', ccw([[px+math.cos(ang)*r, pz+math.sin(ang)*r], [px+math.cos(ang+2.3)*r*.6, pz+math.sin(ang+2.3)*r*.6], [px+math.cos(ang+4.0)*r*.8, pz+math.sin(ang+4.0)*r*.8]]), 'lavenderLight', H_DECAL2+.0006, cut=False)
        t += life.uniform(25, 60)
# painted parking bays beside the campus (R5), on a dark pad past the shoulder: lines in worn silver, a few abandoned cars
for a_, b_ in region_segments(4):
    if math.dist(a_, b_) < 100: continue
    F = frame(a_, b_); d, ux, uz, nx, nz = F
    side = 1 if nz > 0 else -1; s0, s1 = 14, d-14; bi = inset_seg(a_, b_)   # l10-narrow-roads: the bays move in with the verge
    surface('bay-pad', strip(a_, F, s0, s1, side*(5.0-bi), side*(12.4-bi)), 'pantsDark', .0004, cut=False)
    s = s0 + 1.2
    while s < s1:
        surface('bay-line', strip(a_, F, s, s+.14, side*(5.2-bi), side*(11.8-bi)), 'silver', .0009, cut=False)
        s += 2.9
    surface('bay-line', strip(a_, F, s0+1.2, s1, side*(11.7-bi), side*(11.85-bi)), 'silver', .0009, cut=False)
    surface('bay-line', strip(a_, F, s0+1.2, s1, side*(5.15-bi), side*(5.3-bi)), 'silver', .0009, cut=False)
    for k, s in enumerate(range(int(s0+5), int(s1-5), 29)):
        x, z = a_[0]+ux*(s+1.4)+nx*side*(9.6-bi), a_[1]+uz*(s+1.4)+nz*side*(9.6-bi)
        dress(['veh.sedan-white', 'veh.suv-dark', 'veh.pickup-red'][k % 3], x, z, math.atan2(-nz*side, nx*side)+life.uniform(-.06, .06), decay='wrecked' if k % 2 else None)
# ---- roadside light points just outside the 6 m clearance (render-only lights come from NightAccents.cureAccents) ----
def place_life(i, frac, side, asset, lat, decay=None):
    """Scan the region's route from `frac` onwards (step 5 m, then the other lateral offsets) for the first spot dress() accepts."""
    pts = source['regions'][i]['route']; segs = [(p, q) for p, q in zip(pts, pts[1:]) if math.dist(p, q) >= 40]
    total = sum(math.dist(p, q) for p, q in segs)
    for step in range(0, int(total), 5):
        t = (frac * total + step) % total
        for p, q in segs:
            dd = math.dist(p, q)
            if t > dd: t -= dd; continue
            d_, ux, uz, nx, nz = frame(p, q)
            if t < 12 or t > d_ - 12: break
            for extra in (0, 1.6, 3.2, -1.2):
                for sd in (side, -side):
                    lat_ = lat + extra - inset_at(p[0]+ux*t)   # l10-narrow-roads
                    x, z = p[0]+ux*t+nx*sd*lat_, p[1]+uz*t+nz*sd*lat_
                    if asset.startswith('veh.'): yaw = math.atan2(-uz, ux)+(math.pi if life.random() < .5 else 0)+life.uniform(-.3, .3)
                    elif asset == 'bld.bus-stop': yaw = face((nx*sd, nz*sd))
                    else: yaw = life.uniform(0, 6.28)
                    pid = dress(asset, x, z, yaw, decay=decay, route_clear=6.2 if asset.startswith(('prop', 'bld', 'veh')) else None)
                    if pid: l.data['placements'][-1]['roadLife'] = True; return pid
            break
    print('road-life skipped', i, asset)
for i in range(5):
    for frac, side, asset, lat, decay in [(.12, 1, 'prop.cure-drum-stack', 6.7, None), (.38, -1, 'veh.sedan-white', 8.0, 'burned'), (.62, 1, 'prop.cure-drum-stack', 6.7, None), (.86, -1, 'veh.police-sedan', 8.0, None)] + ([(.5, 1, 'bld.bus-stop', 7.0, None)] if i in (1, 4) else []):
        place_life(i, frac, side, asset, lat, decay)
# world-fill: R6 keeps its look-l10b road-life pieces exactly (the life stream before it now sees different R1-R5 dressing).
for asset, x, z, yaw, decay in [('prop.cure-drum-stack', 2968.7, 55.0, 1.2431497489051833, None), ('veh.sedan-white', 3202.0, 83.8, 0.018822477619602096, 'burned'),
                                ('prop.cure-drum-stack', 3437.0, 86.7, 4.080784738108432, None), ('veh.police-sedan', 3565.8, -5.0, 4.682828832914439, None)]:
    if dress(asset, x, z, yaw, decay=decay, route_clear=6.2): l.data['placements'][-1]['roadLife'] = True
# ---- world-fill (PO #34, stunning blocker): a lived-in outskirts belt right beside the road ---------------------------------
# The game camera frames only ~+-7.5 m across the road at zoom 1 (+-11 m at 1.5), so the look-l10 frontage (houses 13-15 m,
# fronts 19-23 m back) stays off-frame. This belt fills 5.3-13 m from the centreline in plots of 9-17 m with 3-5 m gaps (AI and
# survivors still reach the road everywhere): low runs (hedges, garden walls, privacy fences, mil fences, jersey barriers) just
# past the sidewalk, trees/cars/stock in the middle band and a house, shed or ruin whose roof the camera sees from the near side.
# Same gameplay clearances as the dressing above (l10-dressing.test.ts: solid >= 5 m from the route, >= 4.5 m from detours);
# own random stream and appended last, so every earlier placement keeps its id. Existing assets only (instanced per asset).
fill = random.Random(1034)
FILL_TREE = ('prop.tree', 'prop.street-tree')
def fill_put(asset, a_, F, s, lat, side, yaw=None, decay=None, scale=1.0):
    d_, ux, uz, nx, nz = F
    lat -= lane_inset(a_, ux, uz, s)   # l10-narrow-roads
    x, z = at(a_, ux, uz, nx, nz, s, side*lat)
    # A standalone wreck already depicts the damaged body. Keep its original placement state.
    if asset == 'veh.wreck' or decay not in l.manifest[asset].get('decayVariants', []):
        decay = None
    if x >= FINALE_X - 12: return None
    if yaw == 'face': yaw = face((nx*side, nz*side))
    elif yaw == 'along': yaw = math.atan2(-uz, ux) + (math.pi if fill.random() < .5 else 0) + fill.uniform(-.12, .12)
    elif yaw is None: yaw = fill.uniform(0, math.tau)
    clear = 5.6 if asset.startswith(('bld.', 'kit.')) else 5.4 if asset.startswith('veh.') else 5.3
    pid = dress(asset, x, z, yaw, scale=scale, decay=decay, route_clear=5.0 if asset in FILL_TREE else clear)   # trees: trunk box; dress() still keeps the crown 4.4 m off every lane
    if pid: l.data['placements'][-1]['worldFill'] = True
    return pid
def fill_run(asset, a_, F, s0, s1, lat, side, step, skip=0.0):
    """Runs of 2-4 pieces; each run is drawn in +x/+z order so fence_run merges its pieces into one collider per unbroken stretch."""
    d_, ux, uz, nx, nz = F
    lat -= lane_inset(a_, ux, uz, s0)   # l10-narrow-roads
    s = s0
    while s + step <= s1 + .01:
        n = min(fill.randint(2, 4), int((s1 - s + .01) // step))
        if n < 1: break
        if fill.random() >= skip:
            # fence_run lets pieces butt (gap -.1) against anything: keep the whole run .3 m off every existing footprint
            # (Scene Lab static clipping: a mil-fence run cut into a service building), shortening it until it is clear.
            m = l.manifest[asset]['dimensions']; th = min(m['x'], m['z']) / 2 + .3
            for k in range(n, 0, -1):
                p0, p1 = at(a_, ux, uz, nx, nz, s, side*lat), at(a_, ux, uz, nx, nz, s + k*step, side*lat)
                mn = (min(p0[0], p1[0]) - th, min(p0[1], p1[1]) - th); mx = (max(p0[0], p1[0]) + th, max(p0[1], p1[1]) + th)
                lo, hi = (3, 4) if m['y'] < LOW else (0, 1)   # low runs only keep off tree trunks, taller ones off whole crowns
                if not any(mn[0] < t[hi][0] and mx[0] > t[lo][0] and mn[1] < t[hi][1] and mx[1] > t[lo][1] for t in taken): break
            else: k = 0
            if k:
                if (p1[0] - p0[0]) + (p1[1] - p0[1]) < 0: p0, p1 = p1, p0
                fence_run(asset, p0, p1, step, clear=5.3)
        s = s + n*step
def plot_yard(a_, F, s0, s1, side):
    run = fill.choice(['prop.hedge', 'prop.hedge', 'prop.cure-garden-wall', 'prop.privacy-fence'])
    fill_run(run, a_, F, s0, s1 - 3.2, 5.75, side, {'prop.hedge': 2.5, 'prop.cure-garden-wall': 3.5, 'prop.privacy-fence': 2.56}[run])
    fill_put(fill.choice(['prop.trash-bin', 'prop.recycling-bin', 'prop.mailbox-blue']), a_, F, s1 - 1.6, 5.9, side, 'face')
    fill_put(fill.choice(['prop.street-tree', 'prop.tree', 'prop.garden-bush', 'prop.street-tree-blossom']), a_, F, (s0 + s1) / 2 + fill.uniform(-2, 2), 8.2, side, scale=fill.uniform(.7, .9))
    fill_put(fill.choice(['bld.house-a', 'bld.house-b', 'bld.house-c', 'bld.house-d', 'bld.house-e', 'bld.shed']), a_, F, (s0 + s1) / 2, 11.6, side, 'face', decay=fill.choice([None, None, 'w2', 'w3']))
def plot_drive(a_, F, s0, s1, side):
    fill_put(fill.choice(['veh.sedan-blue', 'veh.sedan-green', 'veh.suv-green', 'veh.pickup-white', 'veh.suv-dark', 'veh.sedan-red']), a_, F, s0 + 3, 6.7, side, 'along', decay=fill.choice([None, 'wrecked', 'burned']))
    fill_put(fill.choice(['prop.garden-bush', 'prop.garden-bush-small', 'prop.trash-bags']), a_, F, s1 - 2, 6.0, side)
    fill_put(fill.choice(['bld.garage-detached', 'bld.shed', 'bld.house-c', 'bld.house-e']), a_, F, (s0 + s1) / 2, 11.0, side, 'face')
def plot_farm(a_, F, s0, s1, side):
    fill_run('prop.picket-fence', a_, F, s0, s1, 6.0, side, 2.64, skip=.3)
    for k in range(fill.randint(1, 2)): fill_put('prop.tree', a_, F, s0 + fill.uniform(2, s1 - s0 - 2), fill.uniform(8.0, 10.5), side, scale=fill.uniform(.7, 1.0))
    fill_put(fill.choice(['bld.shed', 'bld.garage-detached', 'prop.utility-pole']), a_, F, (s0 + s1) / 2, 12.5, side, 'face')
def plot_wrecks(a_, F, s0, s1, side, burned=False):
    fill_put(fill.choice(['veh.wreck', 'veh.sedan-white', 'veh.suv-dark', 'veh.pickup-red', 'veh.sedan-red']), a_, F, s0 + 3, 6.9, side, 'along', decay='burned' if burned or fill.random() < .5 else 'wrecked')
    fill_put(fill.choice(['prop.pallet', 'decay.blown-sandbags', 'prop.trash-bags', 'prop.crates']), a_, F, s1 - 2.5, 6.0, side)
    fill_put('prop.utility-pole', a_, F, (s0 + s1) / 2, 5.7, side, 'along')
    fill_put('prop.tree', a_, F, s1 - 3, 9.5, side, scale=fill.uniform(.75, 1.0))
def plot_works(a_, F, s0, s1, side):
    fill_run('prop.cure-mil-fence', a_, F, s0, s1, 5.7, side, 3.34, skip=.15)
    fill_put(fill.choice(['prop.cure-drum-stack', 'prop.pallet', 'prop.crates', 'prop.dumpster']), a_, F, s0 + 2.5, 7.6, side)
    fill_put(fill.choice(['prop.cure-container-stack', 'veh.box-truck', 'veh.military-truck', 'prop.cure-container-stack']), a_, F, (s0 + s1) / 2, 10.0, side, 'along', decay='wrecked' if fill.random() < .4 else None)
    fill_put(fill.choice(['bld.cure-service-building', 'bld.substation']), a_, F, (s0 + s1) / 2, 15.0, side, 'face')
def plot_post(a_, F, s0, s1, side):
    fill_run('prop.jersey-barrier', a_, F, s0, s1 - 3, 5.6, side, 3.0, skip=.2)
    fill_put(fill.choice(['prop.sandbag-pallet', 'decay.blown-sandbags']), a_, F, s1 - 1.5, 6.3, side)
    fill_put(fill.choice(['veh.tank', 'veh.military-truck', 'veh.military-truck', 'veh.evac-bus']), a_, F, (s0 + s1) / 2, 9.8, side, 'along', decay=fill.choice(['wrecked', 'burned']))
    fill_put(fill.choice(['kit.guard-tower', 'bld.cure-motor-shelter', 'prop.cure-mil-fence']), a_, F, (s0 + s1) / 2, 14.0, side, 'face')
def plot_campus(a_, F, s0, s1, side):
    fill_run('prop.hedge', a_, F, s0, s1 - 3, 5.75, side, 2.5, skip=.1)
    fill_put('prop.street-tree', a_, F, (s0 + s1) / 2, 8.0, side, scale=fill.uniform(.7, .85))
    fill_put(fill.choice(['prop.cure-iso-tent', 'prop.cure-generator', 'veh.ambulance', 'prop.tent']), a_, F, s1 - 2, 10.5, side, 'along', decay='wrecked' if fill.random() < .3 else None)
    fill_put(fill.choice(['bld.cure-lab-annex', 'bld.clinic-annex']), a_, F, (s0 + s1) / 2, 16.0, side, 'face')
def plot_ruin(a_, F, s0, s1, side):
    fill_put(fill.choice(['decay.makeshift-barricade', 'prop.pallet', 'decay.blown-sandbags']), a_, F, s0 + 1.8, 6.0, side)
    fill_put(fill.choice(['veh.sedan-white', 'veh.suv-dark', 'veh.police-sedan', 'veh.wreck', 'veh.pickup-white']), a_, F, (s0 + s1) / 2, 7.0, side, 'along', decay='burned')
    fill_put(fill.choice(['decay.burned-facade.house', 'decay.makeshift-barricade', 'prop.utility-pole']), a_, F, s1 - 2.5, 7.6, side, 'face')
    fill_put(fill.choice(['bld.house-a', 'bld.house-c', 'bld.house-e', 'bld.mainstreet-brick']), a_, F, (s0 + s1) / 2, 12.5, side, 'face', decay='w3')
FILL_PLOTS = {0: [(plot_farm, 3), (plot_wrecks, 3)], 1: [(plot_yard, 4), (plot_drive, 3)], 2: [(plot_works, 4), (plot_wrecks, 2)],
              3: [(plot_post, 4), (plot_wrecks, 2)], 4: [(plot_campus, 4), (plot_drive, 2)], 5: [(plot_ruin, 4), (lambda *q: plot_wrecks(*q, burned=True), 2)]}
fill_segments = [(i, s) for i in range(5) for s in region_segments(i)]   # not R6: see FINALE_X
fill_segments += [(2, s) for s in zip(source['detours'][0]['route'], source['detours'][0]['route'][1:])]
fill_segments += [(3, s) for s in zip(source['detours'][1]['route'], source['detours'][1]['route'][1:])]
fill_before = len(l.data['placements'])
for i, (a_, b_) in fill_segments:
    F = frame(a_, b_); d = F[0]
    if d < 16: continue
    fns = [f for f, _ in FILL_PLOTS[i]]; ws = [w for _, w in FILL_PLOTS[i]]
    for side in (1, -1):
        s = fill.uniform(5, 9)
        while s < d - 12:
            L = fill.uniform(9, 17)
            fill.choices(fns, ws)[0](a_, F, s, min(s + L, d - 5), side)
            s += L + fill.uniform(3, 5)
# Avenue: the zoom-1 frame shows only ~7 m of road length per verge at 6 m lateral, so plots alone leave most frames bare. Crowns
# overhanging the sidewalk (trunk 7.5-8.3 m out, crown edge >= 4.4 m from the centre line) put mass into every frame; they may
# overhang the low runs (LOW) and keep off everything taller.
AVENUE = {0: ('prop.tree', .55), 1: ('prop.street-tree', .95), 2: ('prop.tree', .35), 3: ('prop.tree', .3), 4: ('prop.street-tree', .9), 5: ('prop.tree', .5)}
for i, (a_, b_) in fill_segments:
    F = frame(a_, b_); d = F[0]
    if d < 16: continue
    asset, chance = AVENUE[i]
    for side in (1, -1):
        s = fill.uniform(3, 8)
        while s < d - 4:
            sc = fill.uniform(.85, 1.0)
            if fill.random() < chance: fill_put(asset, a_, F, s, 4.5 + 3.1*sc + fill.uniform(.15, .6), side, scale=sc)
            s += fill.uniform(8.5, 11.5)
for p in l.data['placements'][fill_before:]:
    if p['assetId'].startswith('bld.') and 2917 <= p['position'][0] <= 3700 and p.get('decorLights'): p['lightGroup'] = 'corridor-dark'
print('world-fill placements', len(l.data['placements']) - fill_before)
# ---- look-l10-l8-2 night fields (QA batch 20: "The night fields are mostly empty dark green apart from the courier's lamp") ----------
# Past the world-fill belt (> 9.5 m from the centre line, the corners of the zoom-1/1.5 frame): crop fields (furrow strips plus rows
# of standing crop blades), power lines across them, and story spots that carry their own light: abandoned camps with a campfire
# and lantern, burning wrecks with a debris trail, flood-lit evac points and a parked evac helicopter. All solids use dress() (same
# route/detour/anchor/encounter/console clearances, l10-dressing.test.ts) and stay before FINALE_X - 12, so R6/R7 and the calibrated
# finale are untouched. Fires/pools come from NightAccents.cureAccents (placement `fieldLight`), >= 12.5 m from the centre line so
# no pool reaches the E31-AC16 verge sample (5.5 m). Own random stream, appended last: every earlier placement keeps its id.
fld = random.Random(1029)
FIELD_TOKENS = [('trouserSeam', 'oliveSeam'), ('leatherShadow', 'khakiSeam'), ('oliveSeam', 'apronOlive')]
def fld_put(asset, x, z, yaw, decay=None, light=None, scale=1.0):
    if x >= FINALE_X - 12: return None
    # R3/R4 (depot, military zone) keep their fields as ground only: solid field pieces there moved the seed-32 finale
    # (tools/qa/l10-arrival-check.ts: high arrival null + courier death from R4, low -1.5 s from R3) although none touches the route.
    if 1837 < x <= 2467: return None
    if decay and decay not in l.manifest[asset].get('decayVariants', []): decay = None
    pid = dress(asset, x, z, yaw, scale=scale, decay=decay)
    if pid:
        l.data['placements'][-1]['fieldDressing'] = True
        if light: l.data['placements'][-1]['fieldLight'] = light
        # Field dressing blocks the player but is no AI nav/cover wall (as the first look-l10 verge dressing): the seed-32 finale
        # calibration (tools/qa/l10-arrival-check.ts) stalled at high when these ~250 pieces became crowd walls.
        for c in l.data['colliders']:
            if c['id'] == pid: c['aabb']['physicsOnly'] = True
    return pid
def blocked(mn, mx, pad=1.0):
    # Buildings, kits and vehicles own their plot: no field runs underneath them.
    return any(t[5].startswith(('bld.', 'kit.', 'veh.')) and mn[0] < t[1][0]+pad and mx[0] > t[0][0]-pad and mn[1] < t[1][1]+pad and mx[1] > t[0][1]-pad for t in taken)
def crop_field(a_, F, s0, s1, side, l0, l1, standing, tokens=None):
    """Furrow strips parallel to the road from l0 to l1 m out, cut around every building/kit/vehicle footprint; standing crops add
    a blade row (Grass lawn, footprints already excluded) on every second strip."""
    d_, ux, uz, nx, nz = F
    ins = lane_inset(a_, ux, uz, s0); l0 -= ins; l1 -= ins   # l10-narrow-roads
    dark, light = fld.choice(tokens or FIELD_TOKENS)
    w = fld.uniform(1.4, 1.8); k = 0; lat = l0; made = 0
    while lat + w <= l1 + .01:
        q0 = at(a_, ux, uz, nx, nz, s0, side*lat); q1 = at(a_, ux, uz, nx, nz, s1, side*(lat+w))
        mn = (min(q0[0], q1[0]), min(q0[1], q1[1])); mx = (max(q0[0], q1[0]), max(q0[1], q1[1]))
        # 1D cut along the strip: the s-intervals that blockers cover (axis-aligned route segments, so strips are axis-aligned too).
        cuts = []
        for t in taken:
            if not t[5].startswith(('bld.', 'kit.', 'veh.')): continue
            b0, b1 = t[0], t[1]
            if b0[0] < mx[0]+.8 and b1[0] > mn[0]-.8 and b0[1] < mx[1]+.8 and b1[1] > mn[1]-.8:
                c0 = (b0[0]-a_[0])*ux + (b0[1]-a_[1])*uz; c1 = (b1[0]-a_[0])*ux + (b1[1]-a_[1])*uz
                cuts.append((min(c0, c1)-.8, max(c0, c1)+.8))
        pieces, cur = [], s0
        for c0, c1 in sorted(cuts):
            if c0 > cur: pieces.append((cur, min(c0, s1)))
            cur = max(cur, c1)
        if cur < s1: pieces.append((cur, s1))
        for p0_, p1_ in pieces:
            if p1_ - p0_ < 4: continue
            a0 = at(a_, ux, uz, nx, nz, p0_, side*lat); a1 = at(a_, ux, uz, nx, nz, p1_, side*(lat+w))
            pmn = (min(a0[0], a1[0]), min(a0[1], a1[1])); pmx = (max(a0[0], a1[0]), max(a0[1], a1[1]))
            if any(seg_rect(r0, r1, pmn, pmx) < 6.5 - ins for r0, r1 in route_segments) or any(seg_rect(r0, r1, pmn, pmx) < 4 for r0, r1 in detour_segments + shortcut_segments): continue
            surface('field-furrow', strip(a_, F, p0_, p1_, side*lat, side*(lat+w)), dark if k % 2 else light, -.0012, cut=False)
            if standing and k % 2 == 0: l.data['lawns'].append(dict(min=[pmn[0]+.2, pmn[1]+.2], max=[pmx[0]-.2, pmx[1]-.2]))
            made += 1
        lat += w; k += 1
    return made
def power_line(a_, F, s0, s1, side, lat):
    d_, ux, uz, nx, nz = F
    # l10-narrow-roads: the pole line follows the road at the field edge (7.5-9.5 m, was 17-21 m) instead of off-frame.
    if not on_detour(a_, ux, uz): lat = 7.5 + (lat - 17) / 2 + (2.0 - lane_inset(a_, ux, uz, s0))
    s = s0
    while s <= s1:
        x, z = at(a_, ux, uz, nx, nz, s, side*lat); fld_put('prop.utility-pole', x, z, math.atan2(-uz, ux)); s += fld.uniform(24, 30)
# l10-narrow-roads: story spots move in by the 1 m the asphalt lost (at most): their fires stay >= 8.5 m past the new 3 m lane edge
# (NightAccents.cureAccents), clear of the E31-AC16 verge samples.
def story_in(a_, F, s): return min(1.0, lane_inset(a_, F[1], F[2], s))
def story_camp(a_, F, s, side):
    d_, ux, uz, nx, nz = F
    lat = fld.uniform(14, 17) - story_in(a_, F, s); x, z = at(a_, ux, uz, nx, nz, s, side*lat)
    kit = fld.choice(['kit.shelter-camp', 'prop.tent', 'prop.tent'])
    if not fld_put(kit, x, z, face((nx*side, nz*side)) + fld.uniform(-.4, .4), light='camp'): return False
    camp = l.data['placements'][-1]
    fx, fz = at(a_, ux, uz, nx, nz, s + fld.choice((-1, 1))*fld.uniform(4.5, 6), side*(lat - 1.2))
    camp['fireAt'] = [round(fx, 2), round(fz, 2)]
    for asset in ('prop.folding-chair', 'prop.folding-chair', 'decay.dropped-belongings', 'prop.trash-bags', 'prop.bbq'):
        cx, cz = fx + fld.uniform(-2.6, 2.6), fz + fld.uniform(-2.6, 2.6)
        if math.hypot(cx-fx, cz-fz) > 1.3: fld_put(asset, cx, cz, fld.uniform(0, math.tau))
    return True
def story_wreck(a_, F, s, side, burned=True):
    d_, ux, uz, nx, nz = F
    lat = fld.uniform(12.5, 15) - story_in(a_, F, s); x, z = at(a_, ux, uz, nx, nz, s, side*lat)
    asset = fld.choice(['veh.sedan-red', 'veh.suv-dark', 'veh.pickup-red', 'veh.sedan-white', 'veh.evac-bus', 'veh.military-truck', 'veh.police-sedan'])
    yaw = math.atan2(-uz, ux) + fld.uniform(.5, 1.2) * fld.choice((-1, 1))   # it left the road: skewed into the field
    if not fld_put(asset, x, z, yaw, decay='burned' if burned else 'wrecked', light='wreckfire' if burned else None): return False
    # Debris trail back towards the road: belongings, rubble, a crater where it came off.
    for k, asset in enumerate(('decay.blown-sandbags', 'decay.dropped-belongings', 'prop.trash-bags', 'decay.dropped-belongings')):
        tx, tz = at(a_, ux, uz, nx, nz, s - (k+1)*fld.uniform(2.2, 3.2), side*(lat - (k+1)*.9))
        fld_put(asset, tx, tz, fld.uniform(0, math.tau))
    return True
def story_evac(a_, F, s, side):
    """An overrun evac point in the field: iso tents and a generator round a flood-lit light tower, sandbags, an ambulance."""
    d_, ux, uz, nx, nz = F
    lat = fld.uniform(13.5, 16); x, z = at(a_, ux, uz, nx, nz, s, side*lat)
    if not fld_put('prop.light-tower', x, z, face((nx*side, nz*side)) + fld.uniform(-.3, .3), light='flood'): return False
    for ds, dl, asset in ((-6, 1.5, 'prop.cure-iso-tent'), (6, 1.5, 'prop.cure-iso-tent'), (-3, 4.5, 'prop.cure-generator'), (10, -1.5, 'veh.ambulance'), (-10, -2, 'prop.sandbag-pallet'), (3, -2.5, 'decay.dropped-belongings')):
        px, pz = at(a_, ux, uz, nx, nz, s + ds + fld.uniform(-1, 1), side*(lat + dl))
        fld_put(asset, px, pz, math.atan2(-uz, ux) + fld.uniform(-.25, .25), decay='wrecked' if asset == 'veh.ambulance' and fld.random() < .5 else None)
    return True
FIELD_REGIONS = {0: dict(fields=.9, standing=.6, stories=[(story_wreck, 3), (story_camp, 2), (story_evac, 1)]),   # crash outskirts: farmland
                 1: dict(fields=.6, standing=1, tokens=[('olive', 'apronOlive')], stories=[(story_camp, 2), (story_wreck, 1)]),   # fringe: overgrown yards
                 2: dict(fields=.6, standing=0, tokens=[('pantsCargo', 'trouserSeam'), ('khakiSeam', 'pantsCargo')], stories=[(story_wreck, 2), (story_camp, 1)]),   # depot: gravel lots
                 3: dict(fields=.75, standing=.5, stories=[(story_evac, 2), (story_wreck, 2), (story_camp, 1)]),
                 4: dict(fields=.7, standing=.7, stories=[(story_camp, 2), (story_evac, 1), (story_wreck, 1)])}
fields_before, field_strips = len(l.data['placements']), 0
for i, (a_, b_) in fill_segments:
    F = frame(a_, b_); d = F[0]; cfg = FIELD_REGIONS[i]
    if d < 24: continue
    fns = [f for f, _ in cfg['stories']]; ws = [w for _, w in cfg['stories']]
    for side in (1, -1):
        s = fld.uniform(4, 10)
        while s < d - 14:
            L = min(fld.uniform(28, 46), d - 6 - s)
            # The story spot first (fields are cut around it), a few tries along the parcel before giving up.
            if fld.random() < .8:
                fn = fld.choices(fns, ws)[0]
                for _ in range(4):
                    if fn(a_, F, s + L * fld.uniform(.2, .8), side): break
            if fld.random() < cfg['fields']:
                if fld.random() < .5: power_line(a_, F, s + 2, s + L - 2, side, fld.uniform(17, 21))
                field_strips += crop_field(a_, F, s, s + L, side, 6.6, fld.uniform(14, 17), fld.random() < cfg['standing'], cfg.get('tokens'))
            s += L + fld.uniform(6, 14)
# ...and R3's solid field pieces come out after the stream ran (pulled here, not skipped above, so the R5 pieces keep the exact
# random draws the finale calibration accepted: low tier 141.6 s with them, 143.2 s without; main 143.2 s).
_r3 = {p['id'] for p in l.data['placements'][fields_before:] if p.get('fieldDressing') and 1237 <= p['position'][0] <= 1837}
l.data['placements'] = [p for p in l.data['placements'] if p['id'] not in _r3]
l.data['colliders'] = [c for c in l.data['colliders'] if c['id'] not in _r3]
def _empty_ids(pid):
    asset, n = pid.rsplit(':', 1)
    return {f'inst:{asset}:{int(n) + 1}'}
_gone = set().union(*[_empty_ids(i) for i in _r3]) if _r3 else set()
for ob in [o for o in l.empties if o.name.split('.')[0] in _gone or any(o.name.startswith(f'crown:{i}:') for i in _r3)]:
    l.empties.remove(ob); bpy.data.objects.remove(ob, do_unlink=True)
print('look-l10-l8-2 field placements', len(l.data['placements']) - fields_before, 'strips', field_strips)
# Preserve the reviewed narrow-roads bake's surplus pruning. The census is now only a diagnostic:
# EntityStore gives props placement-keyed auxiliary IDs and actors a fixed level sequence, so fewer props
# no longer shift infected/Mega timing. Do not fail a dressing build on this historical census.
PUSHABLE_COUNT = 97
# src/data/physicsAssets.ts spreads its JSON parts in import order (split on 2026-12-02, 9823473b); merge them the same way.
_phys = {}
for _part in re.findall(r"from '\./(physicsAssets/[\w-]+\.json)'", (l.root / 'src/data/physicsAssets.ts').read_text()):
    _phys.update(json.loads((l.root / 'src/data' / _part).read_text()))
PUSHABLE = {k for k, v in _phys.items() if k.startswith(('prop.', 'haz.')) and v.get('pushable') and v.get('class') != 'fixed' and v.get('mass', 0) > 0 and v.get('boxes')}
_push = [p for p in l.data['placements'] if p['assetId'] in PUSHABLE]
_spare = [p['id'] for p in _push if (p.get('worldFill') or p.get('fieldDressing')) and p['position'][0] < 2467]
if len(_push) < PUSHABLE_COUNT:
    print(f'WARNING: D-CURE has {len(_push)} pushables (reviewed bake: {PUSHABLE_COUNT}); gameplay IDs are independent')
_cut = set(_spare[len(_spare) - (len(_push) - PUSHABLE_COUNT):]) if len(_push) > PUSHABLE_COUNT else set()
l.data['placements'] = [p for p in l.data['placements'] if p['id'] not in _cut]
l.data['colliders'] = [c for c in l.data['colliders'] if c['id'] not in _cut]
_gone = set().union(*[_empty_ids(i) for i in _cut]) if _cut else set()
for ob in [o for o in l.empties if o.name.split('.')[0] in _gone]:
    l.empties.remove(ob); bpy.data.objects.remove(ob, do_unlink=True)
print('pushable props', len(_push), '->', len(_push) - len(_cut), 'removed', sorted(_cut))
print('look-l10 dressing placements', len(l.data['placements']))
# Q-236: the foreground field pole's crossarm projects over player-start at
# high z1. Move that one station downstream after dressing so every other
# placement, clearance decision and random draw stays identical.
for p in l.data['placements']:
    if p['assetId'] != 'prop.utility-pole' or not p.get('fieldDressing') or p['position'][2] <= 0 or math.hypot(p['position'][0] - 547, p['position'][2]) >= 18: continue
    p['position'][0] += 18
    for edge in ('min', 'max'): p['visualAabb'][edge][0] += 18
    for c in l.data['colliders']:
        if c['id'] == p['id']:
            for edge in ('min', 'max'): c['aabb'][edge][0] += 18
    for ob in l.empties:
        if ob.name in _empty_ids(p['id']): ob.location.x += 18
# Q-234: join the spaced R3 barricade colliders after dressing so generated
# IDs and clearance decisions stay stable. Both detour lanes remain open.
l.data['colliders'].append(dict(id='r3-blocked-yard-continuous', aabb=dict(min=[1515.36,0,-26.5], max=[1518.64,1.5,66.5]), minTier=0, maxTier=6))
# Q-240: an improvised yard line, only in the 30 gaps between the authored R3 barricades.
# Add it after dressing so existing IDs, clearance decisions and colliders stay identical.
# Sandbags, crate stacks, salvaged fence panels and two dumpsters break up the repeated furniture.
_gap_colliders = len(l.data['colliders'])
_gap_rng = random.Random(240)
_gap_kinds = ['sacks', 'crates', 'panel', 'sacks', 'crates', 'fence',
              'sacks', 'panel', 'crates', 'sacks', 'panel', 'crates',
              'bin', 'sacks', 'crates', 'panel', 'sacks', 'fence',
              'crates', 'sacks', 'panel', 'crates', 'sacks', 'crates',
              'bin', 'panel', 'sacks', 'crates', 'fence', 'sacks']
_gap_props = {
    'sacks': ('prop.sandbag-pallet', 1516.3, .75),
    'crates': ('prop.crates', 1516.25, .85),
    'panel': ('prop.privacy-fence', 1515.72, 0),
    'fence': ('prop.crowd-fence', 1515.98, math.pi/2),
    'bin': ('prop.dumpster', 1516.42, 0),
}
for i, kind in enumerate(_gap_kinds):
    asset, x, yaw = _gap_props[kind]
    x += _gap_rng.uniform(-.16,.16)
    z = -23.5 + i*3 + _gap_rng.uniform(-.12,.12)
    yaw += _gap_rng.uniform(-.1,.1) if kind == 'crates' else _gap_rng.uniform(-.17,.17)
    l.place(asset, [x,0,z], yaw=yaw)
    l.data['placements'][-1].update(id=f'r3-gap-visual-{i}', decor=True)
    if kind == 'crates' and i in (1,8,14,23,27):
        l.place(asset, [x+.03,.62,z+.04], yaw=yaw-.25, scale=(.7,.7,.7))
        l.data['placements'][-1].update(id=f'r3-gap-visual-{i}-stack', decor=True)
del l.data['colliders'][_gap_colliders:]
# Q-241: vary only the 31 base-unit visuals after dressing, preserving all collider records,
# clearance decisions, placement IDs and random draws used by the rest of the level.
_r3_units = [p for p in l.data['placements'] if p['assetId'] == 'decay.makeshift-barricade'
             and abs(p['position'][0] - 1517) < .01 and -25 <= p['position'][2] <= 65]
assert len(_r3_units) == 31, f'expected 31 authored R3 barricade units, got {len(_r3_units)}'
_r3_rng = random.Random(241)
for i, p in enumerate(_r3_units):
    old_asset = p['assetId']
    yaw = _r3_rng.uniform(-.13, .13) * (1 if i % 2 else -1)
    settle = _r3_rng.choice([0, -.025, -.045, -.07])
    asset = 'prop.sandbag-pallet' if i in (4, 11, 18, 25) else 'prop.dumpster' if i in (8, 22) else old_asset
    # The continuous yard collider already contains every original compound box. Keep the
    # replacement visuals out of compound/dynamic-prop collision so their transforms add no solids.
    p.update(assetId=asset, yaw=yaw, decor=True)
    p['position'][1] = settle
    dims = l.manifest[asset]['dimensions']
    sx = abs(math.cos(yaw))*dims['x'] + abs(math.sin(yaw))*dims['z']
    sz = abs(math.sin(yaw))*dims['x'] + abs(math.cos(yaw))*dims['z']
    x, y, z = p['position']
    # Replace the visual AABB rather than mutating the original shared collider AABB.
    p['visualAabb'] = dict(min=[x-sx/2,y,z-sz/2], max=[x+sx/2,y+dims['y'],z+sz/2])
    marker = next(o for o in l.empties if o.name == f"inst:{old_asset}:{int(p['id'].rsplit(':', 1)[1]) + 1}")
    marker.rotation_euler.z = yaw
    marker.location.z = settle
    marker['assetId'] = asset
    marker.name = f"inst:{asset}:{int(p['id'].rsplit(':', 1)[1]) + 1}"
for p in l.data['placements']: p['maxTier']=6
for c in l.data['colliders']: c['maxTier']=6
# Semantic pavement shares the renderer's level top, no raised seam at the region/chunk boundary.
emit_surfaces()
# l9-l10-river: the gully's banks and floor (the river bed L9 crashed into), on the two chunks it crosses (z<0 and z>=0).
crash_gully(l, material, [('cure-0-1', 500, -100), ('cure-0-2', 500, 0)])
l.export()
