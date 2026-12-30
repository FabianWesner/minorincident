"""Parked and stranded heavy vehicles. Metres, facing +X. Seat markers
stay at the measured locations on the source rig, even on a rollover."""
import math
from . import palette, sockets
from .motor_pool import coachwork, tyre, wheel_name, GLASS, RED
from .street_furniture import BLACK, WHITE, STEEL, HONEY, turned
from .street_frontages import lettering

LIVERY = 'polo'
OLIVE = 'apronOlive'
CANVAS = 'khakiLight'
SIDES = (-1, 1)


def fleet(s, mounts):
    recipes = {
        'school-coach': school,
        'relief-coach': shuttle if s.decay else relief,
        'convoy-carrier': carrier,
        'convoy-hauler': hauler,
        'boxcar': freight,
        'parcel-lorry': parcel,
        'articulated': tractor,
    }
    recipes[s.asset.split('.')[1]](s)
    for key, (x, y, z) in mounts.items():
        sockets.empty(key, (x, -z, y), s.root)


def letter_side(s, text, x, y, z, height, ink):
    if s.lod == 2 and text != 'PARCEL':
        return
    sign = lettering(s, text, (x, y, z), height, ink, resolution=1 if s.lod == 2 else 3)
    sign.rotation_euler = (math.pi / 2, 0, math.pi if y > 0 else 0)


def rolling_wheel(s, x, side, track, radius, width):
    """One profiled dark steel casting per animated hub, local origin on the axle."""
    name = 'wheel' + ('F' if x>0 else 'R') + ('L' if side<0 else 'R')
    pivot = s.joint(name,(x,side*track,radius))
    rings = [(-.5,.84),(-.32,1),(.264,1),(.427,.968),(.5,.82),
             (.536,.675),(.476,.571),(.493,.349),(.583,.255),(.602,.123)]
    if s.lod:
        rings = [rings[i] for i in ((0,1,2,4,5,6,8) if s.lod==1 else (0,1,2,5,8))]
    wheel = turned(s,(0,0,0),[(a*width,b*radius) for a,b in rings],BLACK,(28,16,10))
    wheel.rotation_euler.x=-side*math.pi/2
    wheel.parent=pivot
    if not s.lod:
        for i in range(6):
            angle=i*math.tau/6
            s.tube('nut',(.187*math.cos(angle),side*.201,.187*math.sin(angle)),
                   .035,.063,BLACK,(math.pi/2,0,0),pivot)


def rolling_stock(s, back, front, axles, radius, track, width=.372, hinged=False):
    """Underside is visible in the rollover placements."""
    z = radius * 1.24
    s.box('frame', ((front + back)/2, 0, z), (front-back-.22, track*1.23, .334), BLACK)
    # Outer axles are F/R, the inner pair of an eight-wheeler F2/M (VehicleChassis maps them onto the physics wheels).
    names = {2: ('R', 'F'), 4: ('R', 'M', 'F2', 'F')}.get(len(axles), ())
    for i, x in enumerate(axles):
        for side in SIDES:
            if hinged:
                rolling_wheel(s, x, side, track, radius, width)
            else:
                tyre(s, x, side*track, radius, width, side, s.decay and x == axles[0] and side < 0,
                     wheel_name(names[i], side) if names else None)
        if s.lod < 2:
            s.tube('shaft', (x, 0, radius), .103, track*1.971, STEEL, (math.pi/2, 0, 0))
            s.tube('differential', (x, 0, radius), .221, .432, BLACK, (math.pi/2, 0, 0))
    if s.lod < 2:
        for side in SIDES:
            s.box('rail', ((front+back)/2, side*.512, radius), (front-back-.413, .148, .191), STEEL)
        s.tube('drive', ((front+back)/2, 0, radius*.779), .076, front-back-.718, STEEL, (0, math.pi/2, 0))
        for x in axles:
            for side in SIDES:
                s.box('mudflap',(x-radius-.075,side*track,radius*.852),(.059,width+.063,radius*1.21),BLACK)


def fascia(s, x, w, z, depth, finish, dent=False):
    """Split radiator, recessed lamp pairs and two-tone impact bar."""
    s.box('bumper', (x,0,z-.391), (.227, w*2.013, .188), STEEL, angle=.069 if dent else 0)
    s.box('rubber', (x+.092,0,z-.354), (.076, w*1.42, .105), BLACK)
    s.box('radiator', (x-.082,0,z), (.153,w*1.014,depth), BLACK)
    for k in SIDES:
        y = k*w*.752
        s.box('surround',(x-.08,y,z),(.224,.367,depth*.863),finish)
        s.tube('beam',(x+.039,y,z),.136,.067,WHITE,(0,math.pi/2,0))
        if s.lod < 2:
            s.tube('signal',(x+.066,y,z+.189),.057,.042,HONEY,(0,math.pi/2,0))
            s.box('towing-eye',(x+.11,k*w*.63,z-.409),(.112,.118,.249),BLACK)
    if s.lod < 2:
        for i in range(-2,3):
            s.box('louvre',(x+.015,0,z+i*depth*.156),(.064,w*.885,.041),STEEL)
        s.box('badge',(x+.055,0,z+.079),(.052,.227,.123),finish)


def passenger_compartment(s, back, front, half, sill, header, posts, finish, rows, door_cut=None):
    """A real aisle, window-side benches and open pillars under a rolled cap."""
    z = (sill+header)/2
    for side in SIDES:
        y = side * half
        if door_cut and side > 0:
            # Stop side trim cleanly at the rear jamb of the front-right doorway.
            x1 = door_cut[0]
            s.box('rub-rail',((back+x1)/2,y,sill-.067),(x1-back-.12,.052,.082),BLACK)
            s.box('rail-light',((back+x1)/2,y,sill-.129),(x1-back-.20,.048,.041),STEEL)
        else:
            s.box('rub-rail',((back+front)/2,y,sill-.067),(front-back-.25,.052,.082),BLACK)
            s.box('rail-light',((back+front)/2,y,sill-.129),(front-back-.39,.048,.041),STEEL)
        for x in posts:
            s.box('stanchion',(x,y*.963,z),(.119,.121,header-sill+.025),finish)
        if s.lod < 2:
            if door_cut and side > 0:
                x1 = door_cut[0]
                s.box('vent-window',((back+x1)/2,y*.983,header-.178),(x1-back-.12,.05,.043),BLACK)
            else:
                s.box('vent-window',((back+front)/2,y*.983,header-.178),(front-back-.231,.05,.043),BLACK)
            for x in rows:
                seat_y = side*.804
                s.box('bench',(x-.247,seat_y,sill+.161),(.164,.803,.546),BLACK).rotation_euler.y=-.124
                s.box('headrest',(x-.286,seat_y,sill+.464),(.167,.673,.155),finish)
                if not s.lod:
                    s.box('cushion',(x,seat_y,sill-.079),(.476,.784,.177),BLACK)
    for x in (back,front):
        for k in SIDES:
            s.box('corner',(x,k*(half-.143),z),(.184,.223,header-sill+.044),finish)
        s.box('split',(x,0,z),(.088,.098,header-sill+.03),BLACK)


def coachwork_notched(s, name, rings, colour, curve, x0, x1, well_y, caps=True):
    """Loft like coachwork() with a clean rectangular doorway notch on the +Y side."""
    steps = (5, 3, 1)[s.lod]
    vs, fs = [], []
    for z, back, front, w in rings:
        r = min(curve, (front - back) * .237, w * .482)
        for corner in range(4):
            px = front - r if corner in (0, 3) else back + r
            py = (w - r) * (1 if corner < 2 else -1)
            for i in range(steps + 1):
                a = (corner + i / steps) * math.pi / 2
                vs.append((px + r * math.cos(a), py + r * math.sin(a), z))
            if corner == 0:
                # Insert the 4 U-notch vertices along the +Y straight edge.
                rx1 = min(x1, front - r - .002)
                vs.extend([(rx1, w, z), (rx1, well_y, z), (x0, well_y, z), (x0, w, z)])
    n = 4 * (steps + 1) + 4
    skip = {steps + 1, steps + 2, steps + 3}  # Inner U-notch walls are lined by the dark stepwell.
    if caps:
        fs.extend([tuple(reversed(range(n))), tuple(range(len(vs) - n, len(vs)))])
    for j in range(len(rings) - 1):
        for i in range(n):
            if i in skip:
                continue
            a, b = j * n + i, j * n + (i + 1) % n
            fs.append((a, b, b + n, a + n))
    return s.mesh(name, vs, fs, colour)


def relief_stepwell_and_door(s):
    """Real right-side opening, dark stepwell with two steps + floor, and single-draw bi-fold leaves (doorR + doorR2)."""
    x0, x1 = 3.09, 4.24
    well_y = -0.15
    y_out = 1.385
    z_bot, z_top = 0.56, 1.72
    # Step heights match vehicleDoors.ts 'veh.evac-bus' way:
    #   (3.61, 0, -2.2) -> (3.61, 0, -1.65) -> (3.61, 0.86, -1.1) -> (3.61, 1.14, -0.5)
    z_s1, z_s2, z_fl = 0.58, 0.86, 1.14
    y_s1, y_s2 = 1.18, 0.82
    # Watertight dark interior shell (treads, risers, back wall, jambs); back/underside are enclosed inside skirt.
    profile = [
        (y_out, z_bot),
        (y_out, z_s1),
        (y_s1, z_s1),
        (y_s1, z_s2),
        (y_s2, z_s2),
        (y_s2, z_fl),
        (well_y, z_fl),
        (well_y, z_top),
    ]
    m = len(profile)
    vs = [(x0, y, z) for y, z in profile] + [(x1, y, z) for y, z in profile]
    fs = [(i + 1, i + 1 + m, i + m, i) for i in range(m - 1)]
    # Rear and front jamb walls closing the stepwell up to z_top using shared profile corners.
    t0, t1 = len(vs), len(vs) + 1
    vs.extend([(x0, y_out, z_top), (x1, y_out, z_top)])
    for i in range(1, m - 1):
        fs.append((t0, i + 1, i))
        fs.append((t1, m + i, m + i + 1))
    s.mesh('stepwell', vs, fs, BLACK)

    # Bi-fold door: outer/front leaf doorR (hinge at front edge) + child leaf doorR2 (pivot at fold).
    # Each leaf is a single pal_picketWhite mesh whose vertex colours (COLOR_0) carry frame, blue panel, and dark glass.
    door_x1 = 4.2575
    door_w = 1.175
    leaf_w = door_w / 2  # 0.5875
    y_hinge = 1.414
    z_hinge = 0.5405
    door1 = s.joint('doorR', (door_x1, y_hinge, z_hinge))
    # Fold pivot on the inner face of the joint so leaves fold outward cleanly without self-overlap.
    door2 = sockets.empty('doorR2', (-leaf_w, -0.025, 0.0), door1)
    s.protected.add('doorR2')

    def build_leaf(tag, parent, dy_off):
        lvs, lfs = [], []

        def add_box(cx, cy, cz, sx, sy, sz, back_face=True):
            b = len(lvs)
            hx, hy, hz = sx / 2, sy / 2, sz / 2
            lvs.extend([
                (cx - hx, cy - hy, cz - hz), (cx + hx, cy - hy, cz - hz),
                (cx + hx, cy + hy, cz - hz), (cx - hx, cy + hy, cz - hz),
                (cx - hx, cy - hy, cz + hz), (cx + hx, cy - hy, cz + hz),
                (cx + hx, cy + hy, cz + hz), (cx - hx, cy + hy, cz + hz),
            ])
            lfs.extend([
                (b + 0, b + 3, b + 2, b + 1), (b + 4, b + 5, b + 6, b + 7),
                (b + 2, b + 3, b + 7, b + 6),
                (b + 0, b + 4, b + 7, b + 3), (b + 1, b + 2, b + 6, b + 5),
            ])
            if back_face:
                lfs.append((b + 0, b + 1, b + 5, b + 4))

        # Lower dark frame (matches original step-door height 1.125, z_world 0.5405..1.6655)
        add_box(-leaf_w / 2, dy_off, 1.125 / 2, leaf_w, 0.054, 1.125, back_face=True)
        # Lower blue livery panel (proud of frame; single outer quad at LOD2 to save tris/bytes)
        if s.lod == 2:
            b = len(lvs)
            px0, px1 = -leaf_w / 2 - 0.255, -leaf_w / 2 + 0.255
            pz0, pz1 = 1.169 - z_hinge - 0.4155, 1.169 - z_hinge + 0.4155
            py = dy_off + 0.039
            lvs.extend([(px0, py, pz0), (px1, py, pz0), (px1, py, pz1), (px0, py, pz1)])
            lfs.append((b + 0, b + 3, b + 2, b + 1))
        else:
            add_box(-leaf_w / 2, dy_off + 0.034, 1.169 - z_hinge, 0.51, 0.014, 0.831, back_face=False)
        # Upper window pane: thin two-sided sheet (2 quads = 4 tris, both sides visible, all LODs)
        wx0, wx1 = -leaf_w, 0.0
        wz0, wz1 = 1.125, 2.665 - z_hinge
        wy_out, wy_in = dy_off - 0.008, dy_off - 0.016
        b = len(lvs)
        lvs.extend([
            (wx0, wy_out, wz0), (wx1, wy_out, wz0), (wx1, wy_out, wz1), (wx0, wy_out, wz1),
            (wx0, wy_in, wz0), (wx1, wy_in, wz0), (wx1, wy_in, wz1), (wx0, wy_in, wz1),
        ])
        lfs.extend([(b + 0, b + 3, b + 2, b + 1), (b + 4, b + 5, b + 6, b + 7)])
        obj = s.mesh(f'doorLeaf_{tag}', lvs, lfs, WHITE)
        obj.parent = parent

    build_leaf('R1', door1, 0.0)
    build_leaf('R2', door2, 0.025)


def tint_door_leaves(root):
    """Multiply baked AO on single-draw pal_picketWhite door leaves by per-part palette ratios."""
    white = palette.mat(WHITE).diffuse_color[:3]
    dark = palette.mat(BLACK).diffuse_color[:3]
    blue = palette.mat(LIVERY).diffuse_color[:3]
    # Dark muted teal matching how the 18% backpackTeal bus panes read over the dark interior.
    glass = (0.032, 0.112, 0.114)
    ratio = lambda rgb: tuple(min(1.0, rgb[i] / white[i]) for i in range(3))
    c_dark, c_blue, c_glass = ratio(dark), ratio(blue), ratio(glass)
    for obj in root.children_recursive:
        if obj.type != 'MESH' or not obj.parent or obj.parent.name not in ('doorR', 'doorR2'):
            continue
        layer = obj.data.color_attributes.get('ao')
        if layer is None:
            continue
        dy_off = 0.0 if obj.parent.name == 'doorR' else 0.025
        for poly in obj.data.polygons:
            c = poly.center
            tint = c_glass if c.z > 1.125 else (c_blue if c.y > dy_off + 0.0275 else c_dark)
            for li in poly.loop_indices:
                ao_c = layer.data[li].color
                layer.data[li].color = (ao_c[0] * tint[0], ao_c[1] * tint[1], ao_c[2] * tint[2], 1.0)


def relief(s):
    """Reserve four draws for spinning hubs and one for the transparent glazing."""
    shuttle(s, hinged=True, real_door=True)
    finishes = {palette.mat(STEEL): WHITE, palette.mat(HONEY): WHITE, palette.mat(RED): LIVERY}
    for obj in s.body.children:
        if obj.type=='MESH' and obj.active_material in finishes:
            obj.data.materials[0] = palette.mat(finishes[obj.active_material])


def coach_shell(s):
    """Retained frame and the last section of roof above the driver's compartment."""
    ash = 'pantsLight'
    coachwork(s,'sill',[(.613,-4.373,4.432,1.18),(.742,-4.563,4.531,1.374),
                       (1.29,-4.571,4.527,1.409),(1.72,-4.531,4.508,1.391)],'pantsCargo',.26)
    coachwork(s,'visor',[(2.663,2.257,4.569,1.418),(2.827,2.413,4.539,1.405),
                         (3.046,2.568,4.363,1.198)],ash,.324)
    s.box('rearImpact',(-4.582,0,.72),(.223,2.627,.211),ash)
    s.box('frontImpact',(4.592,0,.793),(.181,2.481,.277),STEEL)
    for k in SIDES:
        s.box('stripe',(-.652,k*1.41,1.366),(6.738,.089,.111),LIVERY)
        s.box('roofRail',(-.111,k*1.364,2.665),(8.631,.131,.138),BLACK)
        for i,x in enumerate((-4.33,-3.18,-1.69,.184,2.114,3.012,4.31)):
            s.box('strut',(x,k*1.339,2.145),(.116,.133,1.071),ash).rotation_euler.y=.084*math.sin(4*i)
            if s.lod<2:
                s.box('flash',(x,k*1.42,1.27),(.246,.102,.492),ash).rotation_euler.y=.315*k
        for i in range(4):
            x=-3.8+i*1.524
            s.box('seat',(x,k*.625,1.939),(.119,.832,.605),ash).rotation_euler.y=.239*i
            if s.lod<2:
                s.box('cushion',(x+.248,k*.651,1.785),(.587,.764,.123),BLACK)
    for x in (-4.238,-2.61,-.87,1.147):
        s.box('rib',(x,0,2.685),(.138,2.725,.093),ash).rotation_euler.x=.165*math.sin(x)


def shuttle(s, hinged=False, real_door=False):
    """Window centres line up with the three occupied rows at both kerbs."""
    rolling_stock(s,-4.59,4.58,[-2.965,2.38],.471,1.176,hinged=hinged)
    if s.decay == 'burned':
        return coach_shell(s)
    skirt_rings = [(.613,-4.373,4.432,1.18),(.742,-4.563,4.531,1.374),
                   (1.29,-4.571,4.527,1.409),(1.72,-4.531,4.508,1.391)]
    belt_rings = [(1.297,-4.586,4.555,1.423),(1.714,-4.557,4.535,1.416)]
    if real_door:
        coachwork_notched(s,'skirt',skirt_rings,LIVERY,.26,3.09,4.24,-0.15)
        coachwork_notched(s,'belt',belt_rings,WHITE,.25,3.09,4.24,-0.15)
    else:
        coachwork(s,'skirt',skirt_rings,LIVERY,.26)
        coachwork(s,'belt',belt_rings,WHITE,.25)
    coachwork(s,'peak',[(2.669,-4.572,4.569,1.418),(2.827,-4.519,4.539,1.405),
                        (2.937,-4.459,4.446,1.299),(2.985,-4.354,4.363,1.198)],WHITE,.324)
    passenger_compartment(s,-4.402,4.411,1.41,1.704,2.677,[-4.34,-3.18,-1.69,.184,2.114,3.012,4.31],
                          LIVERY,[-3.63,-2.4,-.6,1.25,2.46], door_cut=(3.09, 4.24) if real_door else None)
    fascia(s,4.594,1.273,1.014,.528,LIVERY,bool(s.decay))
    if s.decay:
        # The front panels buckle above the deflated tyre. Keep the
        # destination light and band visible through the split glazing.
        for k in SIDES:
            for i in range(-2,3):
                s.beam('shatter',(1.289,k*1.379,2.117),
                       (1.182+.267*i,k*1.425,2.46-.133*abs(i)),.049,STEEL)
            s.box('dent',(2.419,k*1.439,1.019),(1.073,.089,.492),STEEL,angle=.118*k).rotation_euler.y=-.14
            s.box('shorn-sill',(2.408,k*1.462,1.04),(.866,.063,.149),STEEL).rotation_euler.y=.273
    for side in SIDES:
        y = side*1.419
        s.box('telltale',(-4.566,side*1.07,1.139),(.1,.158,.508),RED)
        s.box('destination-band',(-.663,y,1.442),(6.57,.037,.107),HONEY)
        if not (real_door and side > 0):
            s.box('step-door',(3.67,side*1.414,1.103),(1.175,.057,1.125),BLACK)
            for x in (3.382,3.954):
                s.box('door-insert',(x,side*1.438,1.169),(.51,.037,.831),LIVERY)
        if s.lod < 2:
            s.box('mirror',(4.331,side*1.429,2.26),(.143,.104,.339),BLACK)
            s.beam('arm',(4.26,side*1.325,2.571),(4.36,side*1.429,2.371),.065,STEEL)
            for x in (-1.254,.486):
                s.box('luggage',(x,y*.985,1.03),(1.658,.088,.453),LIVERY)
                s.box('catch',(x,y*1.021,1.117),(.204,.057,.063),STEEL)
        letter_side(s,'TRANSIT',-.461,side*1.463,1.037,.389,WHITE)
        s.box('aircon',(side*2.508,0,3.01),(1.41,1.264,.131),STEEL)
        if s.lod < 2:
            for j in range(-2,3):
                s.box('fin',(side*2.508+j*.206,0,3.081),(.068,.896,.031),BLACK)
    s.box('rollsign',(4.516,0,2.694),(.141,1.851,.328),BLACK)
    if s.lod < 2:
        for side in SIDES:
            for x in (-3.607, 2.45):
                s.box('sunroof', (x,side*.859,2.989), (.581,.515,.066),LIVERY)
                s.box('lip', (x,side*.859,3.032 if s.decay else 3.015), (.54,.471,.049),BLACK)
        lettering(s,'04   EVAC',(4.593,0,2.708),.297,HONEY)
        lettering(s,'04',(.159,0,2.995),1.344,LIVERY,resolution=3).rotation_euler = (0,0,-math.pi/2)
    s.box('tailbar',(-4.582,0,.72),(.223,2.627,.211),STEEL)
    # Retain transparent panes in the shared coach batch.
    mat = palette.mat(GLASS)
    mat.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .18
    mat.diffuse_color = (*mat.diffuse_color[:3], .18)
    mat.surface_render_method = 'BLENDED'
    s.surface_keys = {'pal_'+GLASS}
    for side in SIDES:
        if real_door and side > 0:
            # Stop right-side glazing at the rear door jamb; door leaves carry the doorway glass.
            s.box('pane',((-4.312+3.08)/2,side*1.353,2.179),(3.08+4.312,.026,.972),GLASS)
        else:
            s.box('pane',(-.01,side*1.353,2.179),(8.604,.026,.972),GLASS)
        s.box('screen',(side*4.391,0,2.181),(.026,2.584,.958),GLASS)
    if real_door:
        relief_stepwell_and_door(s)


def burned_coach(s):
    """The central roof is gone, leaving the ribs over the aisle exposed."""
    oxide = 'leather'
    soot = 'asphalt'
    rolling_stock(s,-3.888,3.765,[-2.525,2.803],.56,1.319)
    coachwork(s,'floor',[(.698,-3.82,1.798,1.33),(.865,-3.973,1.963,1.535),
                          (1.049,-3.941,1.974,1.549)],soot,.233)
    coachwork(s,'bonnet',[(.954,1.793,3.819,1.187),(1.623,1.78,3.81,1.166),
                          (1.799,1.752,3.257,.889)],oxide,.327)
    fascia(s,3.872,1.178,1.332,.698,oxide,True)
    rims=[-3.764,-2.766,-1.756,-.746,.264,.793,1.823]
    passenger_compartment(s,-3.812,1.838,1.548,1.828,2.996,rims,oxide,[-3.254,-2.246,-1.238,-.229,1.19])
    for side in SIDES:
        y=side*1.52
        for i,(l,r) in enumerate(zip(rims,rims[1:])):
            s.box('skirt',((l+r)/2,y,1.446),((r-l)-.015,.113,.806),soot if i in (0,3) else oxide)
            if s.lod<2:
                s.box('char',((l+r)/2,y*1.045,1.721),((r-l)-.039,.057,.127),BLACK)
                if i%2==0:
                    s.box('paint',((l+r)/2,y*1.046,1.116),((r-l)*.835,.049,.156),HONEY)
        s.box('cantRail',(-.98,y,2.994),(5.776,.137,.14),BLACK)
        s.box('tornPost',(-1.26,y*.963,2.327),(.112,.129,1.152),oxide).rotation_euler.y=-.893
    for i,x in enumerate(rims):
        if i==3:continue
        s.box('roofBow',(x,.013,3.083),(.108,3.12,.145),oxide).rotation_euler.x=.136 if i==2 else 0
    for x in (-3.421,1.428):
        s.box('cowl',(x,0,3.206),(1.128,3.043,.152),soot)
        s.box('vent',(x,.104,3.304),(.786,.807,.145),BLACK)
    s.box('rear',(-3.882,0,1.437),(.159,2.871,1.046),oxide)
    s.box('bumper',(-3.964,0,.802),(.239,2.913,.229),STEEL)
    s.box('bonnet flap',(2.742,0,2.147),(1.247,1.773,.102),soot).rotation_euler.y=.614


def school(s):
    """Blunt American bonnet. Missing panes and a crushed nose on the wreck."""
    if s.decay == 'burned':
        return burned_coach(s)
    rolling_stock(s,-3.888,3.765,[-2.525,2.803],.56,1.319)
    coachwork(s,'saloon',[(.697,-3.844,1.798,1.33),(.865,-3.973,1.963,1.535),
                          (1.866,-3.941,1.974,1.549)],HONEY,.233)
    coachwork(s,'bonnet',[(.954,1.793,3.819,1.187),(1.623,1.78,3.81,1.166),
                          (1.899,1.752,3.257 if s.decay else 3.667,.889)],HONEY,.327)
    coachwork(s,'crown',[(2.981,-3.994,2.027,1.542),(3.144,-3.94,1.975,1.521),
                         (3.308,-3.816,1.86,1.395),(3.391,-3.681,1.761,1.16)],HONEY,.268)
    # The ribs and two hatch vents carry the silhouette from above.
    for i in range(7):
        s.box('roof-bow',(-3.454+i*.814,0,3.407),(.067,2.292,.04),STEEL)
    for k in SIDES:
        if s.lod < 2:
            s.box('rain-channel',(-.95,k*1.182,3.388),(5.134,.05,.052),HONEY)
        s.box('hatch',(-1+k*1.619,0,3.396),(.867,.957,.071),STEEL)
        s.box('vent',(-1+k*1.619,0,3.437),(.67,.765,.055),BLACK)
        for x in (-.22,0,.22):
            s.box('louvre',(-1+k*1.619+x,0,3.466),(.127,.754,.033),STEEL)
    passenger_compartment(s,-3.812,1.838,1.548,1.828,2.996,
                          [-3.764,-2.766,-1.756,-.746,.264,.793,1.823],
                          HONEY,[-3.254,-2.246,-1.238,-.229,1.19])
    fascia(s,3.872,1.178,1.332,.698,HONEY,s.decay)
    for side in SIDES:
        for z in (.918,1.214):
            s.box('stripe',(-1.023,side*1.537,z),(5.495,.069,.104),BLACK)
        s.box('visor',(-.963,side*1.519,2.987),(5.752,.108,.122),BLACK)
        for x in (1.951,-3.917):
            s.box('panel',(x,side*1.031,3.068),(.192,.564,.244),BLACK)
            for j in (0,1):
                s.tube('warning',(x+(.099 if x>0 else -.099),side*(.917+.226*j),3.071),.092,.047,
                       RED if j else WHITE,(0,math.pi/2,0))
        if s.lod < 2:
            letter_side(s,'COUNTY   SCHOOLS',-1.339,side*1.572,1.46,.369,BLACK)
            if s.decay:
                s.beam('torn-frame',(-1.741,side*1.573,2.851),(-.924,side*1.533,1.859),.054,STEEL)
        if s.decay:
            s.box('shards',(-2.282,side*1.459,2.42),(2.918,.044,1.114),GLASS)
        else:
            s.box('panes',(-1.004,side*1.459,2.42),(5.62,.044,1.114),GLASS)
        s.box('mirror',(1.851,side*1.563,2.53),(.162,.143,.363),BLACK)
        if not s.lod:
            s.beam('arm',(1.728,side*1.47,2.861),(1.856,side*1.562,2.425),.048,STEEL)
    if s.lod < 2:
        lettering(s,'SCHOOL',(2.042,0,3.131),.298,BLACK)
    s.box('bumper',(-3.964,0,.802),(.239,2.913,.229),STEEL)


def carrier(s):
    """Eight-wheel relief carrier, high rear deck and a ring of crew hatches."""
    w = 1.418
    rolling_stock(s,-2.761,2.831,[-2.006,-.707,.675,1.966],.615,1.229,.412)
    coachwork(s,'hull',[(.673,-2.356,2.473,1.047),(1.256,-2.748,2.831,w),
                        (1.42,-2.769,2.785,w),(1.957,-2.541,1.367,1.244),
                        (2.261,-2.281,1.076,1.151)],OLIVE,.127)
    coachwork(s,'brow',[(1.977,-.372,1.329,1.191),(2.119,-.311,1.267,1.161)],BLACK,.116)
    for k in SIDES:
        s.box('mudguard',(0,k*w,1.309),(5.33,.16,.135),CANVAS)
        for i in range(-2,3):
            x = i*.953
            plate = s.box('side-panel',(x,k*1.35,1.661),(.9,.117,.459),CANVAS if i%2 else OLIVE)
            plate.rotation_euler.x = k*.347
            if s.lod < 2:
                s.box('handle',(x,1.423*k,1.561),(.39,.083,.061),BLACK)
        s.box('nose-light',(2.683,k*1.123,1.447),(.172,.364,.165),WHITE)
        s.box('tail-light',(-2.688,k*1.167,1.421),(.211,.236,.193),RED)
        s.box('vision',(.566,k*1.129,2.067),(.708,.117,.18),BLACK)
        if s.lod < 2:
            s.tube('crew-cover',(-1.699,k*.64,2.278),.334,.136,BLACK)
            s.tube('cap',(-1.699,k*.64,2.332),.281,.119,CANVAS)
            s.box('light-cage',(2.612,k*1.119,1.556),(.308,.45,.061),BLACK)
            s.beam('lift',(1.83,k*.68,1.816),(2.446,k*.68,1.57),.085,STEEL)
    # A folded canvas roll, a raised observer cupola and panel number.
    s.tube('bedroll',(-2.362,0,2.187),.222,2.017,CANVAS,(math.pi/2,0,0))
    x = -.399
    turned(s,(x,0,2.244),[(0,.823),(.108,.873),(.361,.779),(.493,.592)],OLIVE)
    turned(s,(x,0,2.709),[(0,.603),(.124,.545),(.207,.479)],BLACK)
    lid = s.tube('hatch',(x-.298,0,3.015),.465,.162,CANVAS)
    lid.rotation_euler.y = -.924 if s.decay else .362
    if s.lod < 2:
        for i in range(4):
            s.box('vent',(-1.793+i*.129,0,2.278),(.061,.449,.062),BLACK)
        label = lettering(s,'12',(1.867,0,1.792),.727,WHITE)
        label.rotation_euler = (0,.354,-math.pi/2)
        s.tube('case',(-.861,-.749,2.588),.163,.594,BLACK)
        if s.decay:
            s.box('crooked-plate',(1.11,1.434,1.367),(1.277,.177,.418),OLIVE).rotation_euler.y=.534


def lorry_cab(s, x, span, z, half, colour, short=False):
    """The cab is centred on the driver's hip. Split windscreen under a visor."""
    a,b = x-span/2,x+span/2
    coachwork(s,'cab',[(.786,a+.069,b-.089,half-.11),(1.134,a,b,half),
                       (z+.091,a,b,half)],colour,.169)
    coachwork(s,'window',[(z+.067,a+.039,b-.049,half-.044),(z+.906,a+.046,b-.209,half-.069)],GLASS)
    coachwork(s,'cap',[(z+.879,a-.039,b+.016,half+.028),(z+1.06,a-.019,b-.045,half),
                       (z+1.131,a+.112,b-.176,half-.123)],colour,.196)
    for k in SIDES:
        y = half*k
        s.box('post',(a+.22,y*.926,z+.478),(.496,.202,.825),colour)
        s.beam('pillar',(b-.166,y*.904,z+.066),(b-.306,y*.904,z+.954),.14,colour)
        s.box('step',(x,y*.972,.843),(1.116,.281,.154),STEEL)
        if s.lod < 2:
            s.box('door',(x+.146,y,1.214+(.119 if not short else 0)),(1.158,.048,z-.901),colour)
            s.box('handle',(x-.247,y*1.023,z-.128),(.233,.058,.068),BLACK)
            s.box('mirror',(b-.129,y*1.079,z+.492),(.132,.095,.349),BLACK)
            s.beam('arm',(b-.318,y*.981,z+.777),(b-.13,y*1.081,z+.549),.046,STEEL)
    s.beam('mullion',(b-.047,0,z+.07),(b-.205,0,z+.898),.089,BLACK)
    if s.lod < 2:
        for i in range(-2,3):
            s.box('marker',(b-.219,i*.349,z+1.127),(.123,.136,.092),HONEY)


def hauler(s):
    """Folded ridge canvas over a separate cargo bed, with tied-down side flaps."""
    rolling_stock(s,-3.404,3.367,[-2.53,-1.249,2.324],.606,1.203,.387)
    lorry_cab(s,.44,1.694,1.93,1.244,OLIVE)
    coachwork(s,'nose',[(1.212,1.11,3.369,1.194),(1.656,1.082,3.341,.996),
                        (1.949,1.081,2.777 if s.decay else 3.292,.912)],OLIVE)
    fascia(s,3.345,1.249,1.452,.823,OLIVE,s.decay)
    s.box('bed',(-2.006,0,1.514),(2.873,2.719,.527),OLIVE)
    coachwork(s,'cover',[(1.766,-3.437,-.581,1.373),(2.982,-3.434,-.585,1.33),
                         (3.399,-3.404,-.619,.973),(3.611,-3.363,-.652,.503)],CANVAS,.189)
    for k in SIDES:
        s.box('fender',(2.357,k*1.139,1.318),(1.586,.569,.176),OLIVE)
        s.box('locker',(-.449,k*1.034,1.12),(.447,.599,.789),BLACK)
        s.box('tie-down',(-2.033,k*1.376,1.805),(2.664,.073,.116),OLIVE)
        for x in (-2.742,-1.233):
            s.beam('webbing',(x,k*1.422,1.801),(x,k*1.376,3.023),.084,OLIVE)
            s.beam('webbing',(x,k*1.376,3.023),(x,k*1.003,3.434),.085,OLIVE)
            s.beam('webbing',(x,k*1.003,3.434),(x,k*.505,3.641),.085,OLIVE)
            if k>0:
                s.box('webbing',(x,0,3.636),(.084,1.007,.085),OLIVE)
        if s.lod < 2:
            s.box('strap',(-1.98,k*1.346,2.458),(2.557,.064,.071),OLIVE)
            for x in (-3.181,-2.421,-1.569,-.824):
                s.box('brace',(x,k*1.362,1.539),(.119,.082,.498),STEEL)
                s.beam('cord',(x,k*1.398,1.819),(x+.189,k*1.355,2.485),.051,BLACK)
            if not s.lod:
                letter_side(s,'17',.618,k*1.285,1.496,.329,WHITE)
        s.tube('stack',(-.496,k*1.21,2.418),.081,2.099,BLACK)
    if s.lod < 2:
        s.box('tailgate',(-3.421,0,1.808),(.141,2.474,.919),OLIVE)
        s.box('opening',(-3.439,0,2.648),(.07,1.851,.761),BLACK)
        s.tube('flap',(-3.434,0,3.028),.149,1.969,CANVAS,(math.pi/2,0,0))


def parcel(s):
    box_truck(s,False)


def tractor(s):
    box_truck(s,True)


def box_truck(s, long):
    """Two signatures, a short urban parcel body and a full ribbed reefer."""
    back,end,height,w = (-8.51,3.78,4.708,1.479) if long else (-3.389,1.019,3.944,1.316)
    x,front,ink = (5.114,8.48,RED) if long else (2.03,3.301,LIVERY)
    axles = [-7.21,-6.069,2.493,3.654,7.269] if long else [-2.341,2.339]
    rolling_stock(s,back,front,axles,.541,w-.202,.324)
    lorry_cab(s,x,2.334,1.81 if long else 1.644,1.246,ink,True)
    if long:
        coachwork(s,'bonnet',[(.951,5.87,8.379,1.189),(1.668,5.811,8.36,.951),
                              (1.904,5.816,8.214,.839)],RED)
        coachwork(s,'fairing',[(2.916,4.01,5.964,1.191),(3.31,4.018,5.419,1.163),
                               (3.908,4.069,4.706,1.061)],RED,.279)
    fascia(s,front,1.233,1.279,.636,ink)
    mid = (back+end)/2
    length = end-back
    top = (height+1.275)/2
    coachwork(s,'box',[(1.262,back,end,w),(height-.123,back,end,w),
                       (height,back+.081,end-.076,w-.073)],WHITE,.094)
    for k in SIDES:
        y = k*w
        for z in [1.357,height-.146]:
            s.box('gutter',(mid,y,z),(length,.066,.148),STEEL)
        s.box('ribbon',(mid,y,1.856),(length-.149,.068,.459),ink)
        # Put the company name on a solid panel clear of the vertical ribs.
        s.box('placard',(mid,k*(w+.04),top+.248),(length*.794,.059,1.121),ink)
        if s.lod == 2 and not long:
            letter_side(s,'PARCEL',mid,k*(w+.077),top+.248,.65,WHITE)
        elif s.lod == 2:
            for i in (-1,0,1):
                s.box('parcel-mark',(mid+i*.56,k*(w+.079),top+.249),(.335,.035,.68),WHITE).rotation_euler.y=.452
        else:
            count = 15 if long else 6
            for i in range(count):
                x = back+.145+i*(length-.296)/(count-1)
                s.box('rib',(x,y,top),(.071,.064,height-1.559),STEEL)
            letter_side(s,'NORTH  COAST' if long else 'PARCEL',mid,k*(w+.077),top+.248,1.003 if long else .65,WHITE)
            for i in range(6):
                s.box('reflector',(back+.51+i*(length-.98)/5,y*1.028,1.293),(.254,.048,.077),HONEY)
            s.box('rail',(mid,y*.815,.797),(length*.316,.089,.187),STEEL)
            s.box('latch',(back-.034,k*.529,top),(.121,.095,height-1.557),STEEL)
        s.box('tail',(back-.007,k*.991,1.171),(.1,.319,.129),RED)
    if not s.lod:
        for i in range(5):
            s.box('roof-ridge',(mid,(i-2)*.475,height+.013),(length-.501,.079,.049),STEEL)
    s.box('liftgate',(back-.012,0,.77),(.168,2.487,.219),BLACK)

def freight(s):
    """Two connected units parked on a pair of steel rails."""
    wheel_radius = .554
    for axle in [-10.968,-9.489,-2.889,-1.41,1.533,3.076,9.341,10.884]:
        for side in SIDES:
            s.tube('railwheel',(axle,side*1.257,wheel_radius+.089),wheel_radius,.241,BLACK,(math.pi/2,0,0))
            if s.lod < 2:
                s.tube('hub',(axle,side*1.436,.637),.221,.267,STEEL,(math.pi/2,0,0))
    for k in SIDES:
        for x in [-10.229,-2.149,2.305,10.112]:
            s.box('truck',(x,k*1.442,.719),(2.642,.161,.273),BLACK)
        s.box('sill',(k*6.265,0,1.198),(11.946,3.534,.279),BLACK)
    s.box('coupler',(0,0,.989),(1.39,.597,.381),STEEL)
    boxcar(s)
    locomotive(s)


def boxcar(s):
    body = 'brick'
    coachwork(s,'freight',[(1.302,-12.226,-.339,1.722),(4.451,-12.227,-.339,1.722),
                           (4.651,-12.173,-.41,1.46),(4.733,-12.131,-.463,.857)],body)
    for k in SIDES:
        y = k*1.741
        s.box('door',(-6.077,y,2.831),(3.085,.152,2.883),RED)
        s.box('runner',(-6.077,y*1.034,4.228),(4.185,.127,.106),BLACK)
        s.box('rail',(-6.259,y,1.403),(11.831,.087,.178),HONEY)
        if s.lod < 2:
            for i in range(13):
                if i in (5,6,7,8):
                    continue
                s.box('rib',(-11.938+i*.93,y,2.967),(.146,.119,3.047),RED)
            for x in [-7.455,-4.699]:
                s.box('bolt',(x,k*1.834,2.781),(.098,.081,2.604),BLACK)
            for direction in SIDES:
                s.beam('strut',(-7.363,k*1.821,2.866),(-4.783,k*1.821,2.866+direction*1.179),.095,body)
            letter_side(s,'R R',-10.12,k*1.813,3.437,.734,WHITE)
            for i in range(7):
                s.box('rung',(-.883,k*1.839,1.697+i*.377),(.571,.102,.069),STEEL)
    if s.lod < 2:
        for i in range(9):
            s.box('crown',(-11.686+i*1.326,0,4.684),(.111,2.527,.159),STEEL)


def locomotive(s):
    coachwork(s,'drive',[(1.309,.364,7.316,1.271),(4.046,.367,7.314,1.27),
                         (4.446,.521,7.232,.877)],LIVERY,.223)
    coachwork(s,'drivers',[(1.319,7.226,9.764,1.636),(3.491,7.226,9.761,1.63),
                           (4.64,7.226,9.479,1.487)],LIVERY)
    coachwork(s,'windscreen',[(3.429,7.317,9.79,1.651),(4.437,7.286,9.553,1.519)],BLACK)
    coachwork(s,'brow',[(4.446,7.149,9.89,1.692),(4.737,7.271,9.608,1.531)],HONEY)
    coachwork(s,'nose',[(1.338,9.673,11.917,1.249),(2.699,9.643,11.841,1.212),
                        (3.119,9.606,11.656,.929)],LIVERY,.339)
    s.box('pilot',(12.01,0,1.122),(.582,3.423,.773),HONEY)
    for x in [1.681,3.382,5.083]:
        s.tube('fan-shroud',(x,0,4.443),.721,.173,BLACK)
        if s.lod < 2:
            s.tube('rotor',(x,0,4.519),.546,.067,STEEL)
            for i in range(4):
                s.box('grate',(x,0,4.577),(1.161,.076,.061),BLACK,angle=i*math.pi/4)
    for k in SIDES:
        s.box('stripe',(3.788,k*1.268,3.005),(6.753,.051,.618),HONEY)
        s.box('handrail',(6.34,k*1.854,2.266),(11.701,.081,.102),HONEY)
        s.box('sill',(6.277,k*1.792,1.303),(11.899,.192,.137),STEEL)
        s.box('pillar',(8.991,k*1.562,3.914),(.103,.227,1.107),LIVERY)
        s.box('step-light',(12.044,k*1.271,1.569),(.18,.294,.202),WHITE)
        s.tube('headlight',(11.806,k*.225,2.921),.17,.169,WHITE,(0,math.pi/2,0))
        for i in range(7):
            s.box('stanchion',(.585+i*1.919,k*1.848,1.791),(.083,.084,.952),HONEY)
        if s.lod < 2:
            letter_side(s,'275',8.477,k*1.657,2.761,.814,WHITE)
            s.box('number-plate',(9.816,k*.903,4.515),(.156,.819,.327),BLACK)
            if not s.lod:
                lettering(s,'275',(9.897,k*.903,4.504),.318,WHITE)
            for i in range(8):
                s.box('louvre',(1.009+i*.341,k*1.278,3.693),(.142,.088,.571),BLACK)
            s.beam('pillar',(9.688,k*1.474,3.394),(9.469,k*1.396,4.51),.135,HONEY)
