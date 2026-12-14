"""Elevated switchback. Follow the established highwayPoint contract in
src/content/districts/highwayRamp.ts. Metres, +X towards the low approach.
All sweeps share the same stations so the lane and its edge stay continuous.
"""
import math
from mathutils import Vector
from sslib import colliders
from sslib.evacuation import lights, optic
from sslib.street_frontages import lettering, run
from sslib.street_furniture import STEEL, WHITE, SLATE, HONEY, turned

ID = 'kit.highway-onramp'
ASPHALT = 'asphalt'
PORCELAIN = 'sidewalk'
GREEN = 'tealDark'
RUST = 'brick'
SIDES = (-1, 1)


def point(t, offset=0, dz=0):
    slope = -4.3 * math.tau / 24 * math.cos(math.tau*t)
    cross = Vector((-slope,1,0)).normalized()
    x = -12 + 24*t
    y = -4.3*math.sin(math.tau*t)
    z = .70+5*(1-t*t)
    return Vector((x,y,z)) + cross*offset + Vector((0,0,dz))


def contacts(s):
    """Keep the original three pier and sixteen inclined deck markers."""
    for t in (.13,.39,.62):
        p = point(t,-2.05)
        height = p.z-.70
        colliders.cuboid('pier'+str(t),(1.85,1.68,height),(p.x,p.y,height/2),s.root)
    for i in range(16):
        t = (i+.5)/16
        axis = point(t+.001)-point(t-.001)
        size = (axis.length/.002/16,5.76,.70)
        marker = colliders.cuboid('deck'+str(i),size,point(t,0,-.35),s.root)
        tilt = -math.atan2(axis.z,math.hypot(axis.x,axis.y))
        marker.rotation_euler = (0,tilt,math.atan2(axis.y,axis.x))


def sweep(s, name, section, token, stations, side=1):
    """Closed clockwise perimeter, viewed from the foot of the ramp."""
    verts,faces = [],[]
    ring = section if side==1 else list(reversed(section))
    width = len(ring)
    for t in stations:
        verts.extend(point(t,u*side,v) for u,v in ring)
    faces.append(tuple(range(width)))
    base = len(verts)-width
    faces.append(tuple(base+i for i in reversed(range(width))))
    for start in range(0,base,width):
        for j in range(width):
            a,b = start+j,start+(j+1)%width
            faces.append((a,a+width,b+width,b))
    return s.mesh(name,verts,faces,token)


def strip(s,name,a,b,bottom,top,token,ticks,side=1):
    sweep(s,name,[(a,top),(b,top),(b,bottom),(a,bottom)],token,ticks,side)


def smooth_deck(meshes):
    # The shoulders have different gradients on the inside and outside of
    # a bend. Share the normals of coincident asphalt corners after batching.
    # Exclude the vertical edges and underside so the kerb stays sharp.
    road = next(o.data for o in meshes if o.active_material.name=='pal_'+ASPHALT)
    sums = {}
    indices = {}
    for face in road.polygons:
        if face.normal.z < .55:
            continue
        face.use_smooth = True
        for i in face.vertices:
            key = tuple(road.vertices[i].co)
            indices[i] = key
            sums[key] = sums.get(key,Vector()) + face.normal
    normals = [sums[indices[i]].normalized() if i in indices else v.normal for i,v in enumerate(road.vertices)]
    road.normals_split_custom_set_from_vertices(normals)


def roadway(s):
    count = (96,72,48)[s.lod]
    ticks = [i/count for i in range(count+1)]
    s.surface_keys = {'pal_'+ASPHALT}
    s.finish_normals = smooth_deck
    width = 2.329
    section = [(-width + i*width/3,0) for i in range(7)]
    sweep(s,'pavement',section+[(width,-.174),(-width,-.174)],ASPHALT,ticks)
    sweep(s,'box girder',[(-2.741,-.163),(2.741,-.163),(2.741,-.369),
                           (2.151,-.703),(-2.151,-.703),(-2.741,-.369)],PORCELAIN,ticks)
    for k in SIDES:
        strip(s,'edge',2.088,2.186,.009,.021,WHITE,ticks,k)
        sweep(s,'outer web',[(2.316,.064),(2.616,.207),(2.873,.164),
                              (2.881,-.568),(2.591,-.649),(2.312,-.113)],SLATE,ticks,k)
        strip(s,'copper flashing',2.835,2.893,-.311,-.185,RUST,ticks,k)
        strip(s,'shoe',2.361,2.778,.101,.294,STEEL,ticks,k)
        strip(s,'top rail',2.487,2.663,.821,.941,HONEY,ticks,k)
        strip(s,'beam',2.458,2.681,.64,.819,SLATE,ticks,k)
        if s.lod<2:
            strip(s,'rail',2.542,2.606,.467,.529,STEEL,ticks,k)
        for j in range(0,count,4 if s.lod==2 else count//24):
            t = (j+.5)/count
            start = point(t,k*2.568,-.369)
            end = point(t,k*2.568,.888)
            s.beam('stanchion',start,end,.155,SLATE)
            if s.lod<2:
                s.beam('strap',point(t,k*2.867,-.514),point(t,k*2.867,.134),.119,STEEL)
                s.beam('bracket',point(t,k*2.861,.105),point(t,k*2.59,.671),.097,STEEL)
                s.box('cats eye',point(t,k*2.471,.743),(.125,.124,.114),WHITE)
        for j in range(12):
            i = j*count//12
            strip(s,'reflector',2.419,2.471,.703,.773,WHITE,ticks[i:i+3],k)
    for i in range(0,count,count//24):
        t = i/count
        strip(s,'centre dash',-.039,.039,.008,.016,HONEY,[t,t+.012,t+.024])
    if s.lod<2:
        for i in (0,1,2,3,4):
            t = .061+i*.221
            strip(s,'deck seam',-2.061,2.061,.005,.009,SLATE,[t,t+.003])


def piers(s):
    for t in (.13,.39,.62):
        x,y,h = point(t,-2.05,-.7)
        s.box('pier shoe',(x,y,.218),(1.848,1.678,.436),PORCELAIN)
        turned(s,(x,y,0),[(.427,.778),(.677,.732),(.789,.624),
                          (h-.871,.579),(h-.573,.769),(h-.104,.814)],STEEL,(16,12,8))
        lateral = point(t,-.936,-1.088)
        tangent = point(t+.001)-point(t-.001)
        yaw = math.atan2(tangent.y,tangent.x)
        s.box('hammerhead',lateral,(1.681,3.669,.798),SLATE,angle=yaw)
        s.beam('knee',(x,y,h-1.771),point(t,.716,-.861),.483,STEEL)
        for z in (.723,1.01):
            s.tube('paint',(x,y,z),.764,.165,HONEY)
        if s.lod < 2:
            s.tube('neck',(x,y,h-.676),.777,.238,RUST)
            s.tube('toe',(x,y,.494),.784,.138,SLATE)
            for k in SIDES:
                s.box('buffer',(x+k*.604,y-.785,.367),(.315,.309,.735),HONEY)
                s.box('reflector',(x+k*.604,y-.808,.44),(.343,.326,.151),SLATE)


def lamps(s):
    """Hooked sodium heads on the surveyed lamp positions."""
    mounts = ((.06,-1),(.34,1),(.78,1))
    for light,(t,k) in zip(lights(ID),mounts):
        base = point(t,k*2.58,.96)
        mast = base + Vector((0,0,2.7))
        tip = mast + Vector((0,-.45,.06))
        x,y,z = tip + Vector((0,0,-.43))
        # The catalogue stores millimetre-rounded coordinates. Use the same
        # curve as the deck markers for the full-precision lamp centres.
        light['position'] = (x,z,-y)
        s.beam('mast',base,mast,.137,SLATE)
        s.beam('hook',mast,tip,.116,SLATE)
        s.tube('collar',(base.x,base.y,base.z+.26),.149,.773,HONEY)
        s.tube('hood',(x,y,z+.248),.297,.166,SLATE)
        s.tube('rim',(x,y,z-.201),.236,.091,HONEY)
        optic(s,light,s.tube('lamp',(x,y,z),.183,.397,WHITE))
        if s.lod<2:
            s.tube('stud',(x,y,z+.376),.094,.137,HONEY)
            s.beam('bracket',(x,base.y,z-.207),(x,y,z+.262),.059,STEEL)


def guide_sign(s):
    """A two-sided enamel route blade and a smaller illuminated tab."""
    cx,y = 1,7.6
    for side in SIDES:
        x = cx+side*4.35
        s.box('shoe',(x,y,.254),(.842,.85,.508),PORCELAIN)
        s.tube('column',(x,y,4.421),.166,8.728,SLATE)
        for z in (.617,6.135,8.318):
            s.tube('clamp',(x,y,z),.228,.293,HONEY)
        s.beam('brace',(x,y,6.239),(x-side*1.973,y,8.366),.156,STEEL)
        if s.lod < 2:
            for j in range(3):
                s.box('mark',(x,y,1.41+j*.618),(.351,.347,.279),HONEY)
    for z in (6.15,8.318):
        s.box('beam',(cx,y,z),(8.941,.315,.232),SLATE)
    s.box('rim',(cx,y,7.27),(7.296,.36,2.671),WHITE)
    s.box('tab',(cx,y,8.909),(3.36,.274,.669),HONEY)
    for k in SIDES:
        s.box('enamel',(cx,y+.19*k,7.27),(7.064,.133,2.475),GREEN)
        facing = math.pi if k>0 else 0
        def label(title,x,z,size,paint,depth):
            obj = lettering(s,title,(x,y+k*depth,z),size,paint,resolution=3 if not s.lod else 2)
            obj.rotation_euler = (math.pi/2,0,facing)
        label('EVAC  04',cx+.658*k,7.626,.979,WHITE,.271)
        label('EXIT',cx,8.904,.704,SLATE,.149)
        if s.lod<2:
            label('SUNSET  GROVE',cx+.659*k,6.748,.472,WHITE,.27)
        s.box('tab',(cx-2.574*k,y+.267*k,7.261),(1.51,.075,2.463),HONEY)
        for j in (0,1):
            x = cx-(2.697-j*.605)*k
            for sign in SIDES:
                s.beam('chevron',(x+.266*k,y+.322*k,7.261+sign*.672),(x-.192*k,y+.322*k,7.261),.161,SLATE)
        for i in range(-2,3):
            s.box('work light',(cx+i*1.419,y+k*.441,8.64),(.757,.518,.162),SLATE)
            if s.lod<2:
                s.box('lens',(cx+i*1.419,y+k*.481,8.554),(.613,.332,.054),WHITE)


def build_ramp(s):
    contacts(s)
    roadway(s)
    piers(s)
    lamps(s)
    guide_sign(s)


run(ID,__file__,recipe=build_ramp,physics=False)
