"""A cast-iron island platform and ticket hall on the surveyed station slab."""
import math
from . import sockets
from .street_furniture import turned
from .street_frontages import lettering

CREAM, CERAMIC, IRON, OCHRE, SLATE = 'picketWhite','backpackTeal','navy','windowGlow','sidewalk'
SIDES=(-1,1)
BEAMS=(-24,-12,0,12,24)
PORTS={
    'stairsArrivalSocket':(6,2,.6), 'sealedStreetStairSocket':(6,8.5,4.4),
    'concoursePlatformSocket':(0,-10,.6), 'tunnelStartSocket':(-30,-23,.6),
    'tunnelEndSocket':(30,-23,.6), 'shelterCampSocket':(0,1,.6)
}


def gates(s):
    # Two banks flank the central aisle on 1.8 metre centres. The open
    # gaps between them leave the platform visible from the street.
    for i in (-7,-6,2,3,4,5,6):
        x=i*1.8
        s.box('skid',(x,-5,.671),(.84,1.825,.143),IRON)
        s.box('gate',(x,-5,1.123),(.632,1.47,.815),CERAMIC)
        s.box('lid',(x,-5,1.531),(.689,1.572,.112),CREAM)
        s.box('punch',(x,-5.491,1.599),(.294,.453,.119),IRON)
        if s.lod<2:
            s.box('valid',(x,-5.499,1.666),(.137,.222,.035),OCHRE)
            s.tube('spindle',(x+.419,-5,1.08),.167,.25,IRON,(0,math.pi/2,0))
            for j in range(3):
                a=j*math.tau/3+.21
                s.beam('arm',(x+.488,-5,1.08),(x+.488,-5+.486*math.cos(a),1.08+.486*math.sin(a)),.067,CREAM)


def hall(s):
    s.box('mosaic',(0,-.013,.298),(29.946,19.966,.596),SLATE)
    # Dark baseboards run up to the two service thresholds.
    for left,right in ((-15,-11.2),(-8.8,8.8),(11.2,15)):
        x=(left+right)*.5
        span=right-left
        s.box('wall',(x,9.854,2.553),(span,.292,3.98),CREAM)
        for z,h,paint in ((.914,.645,IRON),(1.628,.493,CERAMIC),(4.32,.202,CERAMIC)):
            s.box('dado',(x,9.668,z),(span-.01,.126,h),paint)
    for k in SIDES:
        x=10*k
        name='maintenanceDoor'+('A' if k<0 else 'B')
        sockets.empty(name+'Socket',(x,10,.6),s.root)
        door=s.joint(name,(x-1.1,9.67,.6))
        s.box('leaf',(1.1,0,1.3),(2.2,.142,2.6),IRON,door)
        s.box('push',(1.1,-.111,1.294),(1.97,.107,.166),IRON,door)
        s.box('header',(x,9.849,3.843),(2.405,.312,1.368),CREAM)
        s.box('frieze',(x,9.643,3.703),(2.633,.194,.694),CERAMIC)
        if s.lod<2:
            title=lettering(s,'SERVICE',(x,9.531,3.729),.388,CREAM)
            title.rotation_euler=(math.pi/2,0,0)
        s.box('return',(k*14.769,5.51,2.491),(.397,8.598,3.799),CREAM)
        s.box('stripe',(k*14.604,5.523,1.628),(.105,8.561,.502),CERAMIC)
        # Back the tile panels at the inside faces of the station shell.
        s.box('hallSide',(k*14.8,-4.4,2.553),(.4,11.2,3.98),CREAM)
        s.box('platformWall',(k*22.5,-9.8,2.553),(15,.4,3.98),CREAM)
    for i in range(16):
        h=3.8*(i+1)/16
        s.box('step',(6,2+i*.375,.6+h/2),(3.4,.374,h),SLATE)
    for x in (4.219,7.781):
        s.beam('rail',(x,2,1.604),(x,8,5.392),.121,IRON)
        for y in (2,5,8):
            s.box('post',(x,y,1.08+(y-2)*3.8/6),(.112,.112,1.056),IRON)
    s.box('shutter',(6,8.31,4.95),(3.8,.18,1.6),CERAMIC)
    for j in range(6):
        s.box('slat',(6,8.211,4.233+j*.278),(3.687,.092,.084),IRON)
    s.box('kiosk',(-11,3,1.336),(4,3,1.5),CERAMIC)
    s.box('hatch',(-11,3,2.746),(3.84,2.881,1.347),IRON)
    s.box('fascia',(-11,3,3.496),(4.522,3.484,.297),OCHRE)
    s.box('sill',(-11,1.381,2.057),(4.257,.542,.174),CREAM)
    for j in (-1,0,1):
        s.box('jamb',(-11+1.828*j,1.509,2.727),(.174,.183,1.394),CERAMIC)
    for x in (-5.8,-3.5):
        s.box('dispenser',(x,8.7,1.642),(1.451,1.007,2.12),OCHRE)
        s.box('screen',(x,8.19,1.948),(1.179,.122,1.036),IRON)
        s.box('slot',(x,8.105,1.326),(.893,.229,.127),CERAMIC)


def canopy(s,roof):
    for x in BEAMS:
        for y in (-17,-11):
            profile=[(.598,.487),(.78,.483),(1.129,.319),(4.214,.258),(4.683,.467),(4.816,.492)]
            turned(s,(x,y,0),profile,CERAMIC,(12,8,5))
            s.box('shoe',(x,y,.896),(.854,.628,.827),IRON)
            s.box('cap',(x,y,4.872),(1.31,1.248,.327),CREAM)
            if s.lod<2:
                for k in SIDES:
                    s.beam('gusset',(x,y,3.706),(x+1.29*k,y,4.922),.137,CERAMIC)
                s.tube('gilt',(x,y,1.343),.38,.103,OCHRE)
        s.box('truss',(x,-14,5.121),(.355,8.31,.415),IRON,roof)
        s.box('lamp',(x,-14,4.83),(.276,2.384,.187),OCHRE)
    for y in (-11,-17):
        s.box('spine',(0,y,5.3),(60,.58,.35),IRON,roof)
    for i in range(-5,5):
        s.box('edge',(i*6+3,-19.646,.638),(5.956,.564,.081),OCHRE)
        if s.lod<2:
            for j in range(8):
                s.box('marker',(i*6+.452+j*.727,-19.563,.68),(.113,.342,.019),IRON)
    for k in SIDES:
        x=k*17
        s.box('blade',(x,-14.003,3.946),(.304,5.403,1.273),CERAMIC)
        for i in SIDES:
            s.box('stay',(x,-14.013+i*1.892,4.818),(.127,.128,.834),IRON)
        if s.lod<2:
            lettering(s,'LAKESHORE',(x+.177,-14,4.074),.668,CREAM)
            lettering(s,'M E T R O',(x+.182,-14,3.599),.317,OCHRE)


def platform(s,roof):
    # The rail-side arcade is visible from both ends of the service lane.
    # Return the cornice into the end bays rather than floating a beam
    # across a cut-away wall.
    for k in SIDES:
        side=24*k
        for y in (-17,-11):
            s.beam('knee',(side,y,3.719),(k*28.854,y,5.267),.173,CERAMIC)
        s.box('endBand',(k*29.84,-14,5.258),(.297,6.212,.394),IRON,roof)
    for j in range(10):
        x=j*6-27
        s.box('tile',(x,-17.719,.606),(5.989,.359,.022),CERAMIC)
        s.box('border',(x,-18.026,.614),(5.992,.123,.021),CREAM)
        s.box('lamp',(x,-17.113,5.086),(2.145,.565,.147),OCHRE)
        if s.lod<2:
            for i in range(3):
                s.box('inlay',(x-2+i*2,-18.718,.615),(.362,.349,.029),IRON,angle=.785)
                s.box('eye',(x-2+i*2,-18.718,.631),(.185,.182,.027),CREAM,angle=.785)
            s.box('joint',(x+2.993,-14.785,.604),(.046,9.487,.017),IRON)
            s.box('bracket',(x,-17.148,5.073),(2.314,.102,.259),IRON)
        if not s.lod:
            for i in range(6):
                s.box('edgeTile',(x-2.5+i,-19.071,.613),(.724,.089,.025),CREAM)


def station(s):
    s.asymmetric_front=True
    roof=s.joint('roof')
    sockets.empty('interior',(0,0,.6),s.root)
    for name,p in PORTS.items():
        sockets.empty(name,p,s.root)
    s.box('island',(0,-15,.3),(60,9.999,.6),SLATE)
    s.box('ballast',(0,-23,.085),(60,5.999,.17),IRON)
    canopy(s,roof)
    platform(s,roof)
    hall(s)
    gates(s)
    for x,y in ((-3,5.8),(1.2,5.8),(-20,-13),(26.7,-13),(7,-13),(-7,-13)):
        for k in SIDES:
            s.box('leg',(x+1.41*k,y,.803),(.179,.622,.434),IRON)
        s.box('seat',(x,y,1.044),(3.826,.811,.192),CERAMIC)
        s.box('back',(x,y+.39,1.445),(3.836,.169,.714),CERAMIC)
        if not s.lod:
            for j in (-1,0,1):
                s.box('divider',(x+j*.959,y,1.199),(.077,.784,.168),OCHRE)
