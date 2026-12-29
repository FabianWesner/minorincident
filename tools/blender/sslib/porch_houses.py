"""Porch houses, built around the existing walk planes, +X towards the gate."""
import math
from . import sockets
from .street_furniture import turned

GLASS = 'uiDark'
WHITE = 'picketWhite'
CLAY = 'brick'
TAR = 'asphalt'
SLAB = .147


def gable(s,roof,ends,y,span,eaves,rise,paint,skin=TAR):
    """Pitched deck with independent rake boards. The triangle fills the
    loft, so lifting the roof exposes no double-sided slab."""
    left,right = ends
    mid = (right+left)/2
    run = span/2
    slope = math.atan2(rise,run)
    hyp = math.hypot(run,rise)
    for k in (-1,1):
        tip = left if k<0 else right
        x = tip-k*.265
        front = [(x,y-run+.21,eaves-.053),(x,y+run-.21,eaves-.053),(x,y,eaves+rise-.073)]
        verts = front+[(x-k*.147,u,v) for _,u,v in front]
        faces = [(0,1,2),(5,4,3),(0,3,4,1),(1,4,5,2),(2,5,3,0)]
        s.mesh('attic',verts,faces if k>0 else [f[::-1] for f in faces],paint)
        at = (mid,y+k*run/2,eaves+rise/2)
        tile = s.box('deck',at,(right-left,hyp+.074,SLAB),skin,roof)
        tile.rotation_euler.x = -k*slope
        s.box('soffit',(mid,y+k*run,eaves-.08),(right-left,.141,.196),WHITE,roof)
        for end in (left-.038,right+.038):
            rake = s.box('rake',(end+k*.006,at[1],at[2]),(.102,hyp+.246,.208),WHITE,roof)
            rake.rotation_euler.x = -k*slope
        if not s.lod:
            n = math.ceil(right-left)*2
            for j in range(n):
                along = left+(j+.5)*(right-left)/n
                s.box('tail',(along,y+k*(run-.174),eaves-.106),(.106,.397,.138),WHITE,roof)
    s.box('ridge',(mid,y,eaves+rise+.048),(right-left+.145,.196,.146),skin,roof)


def window(s,origin,axis,width,trim,board=False):
    """Sash with a recessed dark reveal. The board belongs to the damage state."""
    x,y,z = origin
    a,b = axis
    def part(label,at,h,offset,w,height,d,token):
        dims = (d,w,height) if a else (w,d,height)
        return s.box(label,(x+a*offset-b*at,y+b*offset+a*at,z+h),dims,token)
    part('surround',0,0,.026,width+.161,1.399,.143,WHITE)
    part('glass',0,0,.097,width,1.229,.063,GLASS)
    part('muntin',0,0,.142,.057,1.236,.058,WHITE)
    part('sash',0,.12,.143,width-.061,.059,.059,WHITE)
    part('sill',0,-.716,.083,width+.334,.118,.282,WHITE)
    if s.lod<2:
        for side in (-1,1):
            p = side*(width/2+.198)
            part('shutter',p,0,.056,.221,1.327,.095,trim)
            if not s.lod:
                for i in range(-3,4):
                    part('louvre',p,i*.151,.105,.169,.046,.048,trim)
        part('drip',0,.731,.081,width+.284,.097,.238,WHITE)
    if board and s.decay:
        for i in range(3 if s.decay=='w3' else 1):
            plank = part('slat',0,(i-1)*.243,.199+i*.058,width+.496,.163,.061,CLAY)
            angle = -.339 if i%2 else .248
            if a: plank.rotation_euler.x = a*angle
            else: plank.rotation_euler.y = b*angle


def walls(s,back,front,w,h,floor,y,paint,trim,hinge=None):
    """Open shell. The leaf of the emergence house is hinged in its own frame."""
    s.surface_keys = {'pal_'+GLASS}
    depth = front-back
    mid = (front+back)/2
    s.box('foundation',(mid,0,floor/2),(depth+.078,2*w+.064,floor),CLAY)
    s.box('apron',(mid,0,floor-.059),(depth+.116,2*w+.158,.116),WHITE)
    s.box('back',(back+.078,0,h/2),(.156,w*2,h),paint)
    for k in (-1,1):
        s.box('side',(mid,k*(w-.094),h/2),(depth-.031,.188,h),paint)
        end = k*w
        opening = y+k*.537
        s.box('front',(front-.09,(end+opening)/2,h/2),(.18,abs(end-opening),h),paint)
        for x in (back,front):
            s.box('quoin',(x,k*w,h/2),(.136,.134,h),WHITE)
    height = 2.071
    header = floor+height
    s.box('lintel',(front-.09,y,(header+h)/2),(.18,1.081,h-header),paint)
    for k in (-1,1):
        s.box('jamb',(front+.037,y+k*.595,floor+height/2),(.181,.133,height+.139),WHITE)
    s.box('hood',(front+.061,y,header+.058),(.204,1.493,.158),WHITE)
    if hinge:
        pivot = s.joint('door_front',hinge)
        s.box('panel',(0,.537,height/2),(.095,1.065,height),trim,pivot)
        for v in (.318,.762,1.354,1.778):
            s.box('field',(.052,.541,v),(.064,.808,.321),trim,pivot)
        s.box('pull',(.114,.932,.97),(.12,.102,.136),trim,pivot)
    else:
        s.box('leaf',(front,y,floor+height/2),(.12,1.079,height),trim)
        s.box('glazing',(front+.059,y,floor+1.481),(.04,.75,.824),GLASS)
        s.box('sash',(front+.092,y,floor+1.487),(.052,.766,.047),WHITE)
        s.box('knob',(front+.125,y+.414,floor+.962),(.116,.083,.086),WHITE)
    s.box('cornice',(mid,0,h-.107),(depth+.16,w*2+.166,.149),WHITE)
    if not s.lod:
        for i in range(1,math.floor((h-floor)/.192)):
            z = floor+i*.192
            for k in (-1,1):
                s.box('lap',(mid,k*w,z),(depth,.052,.04),paint)
                edge = k*w
                bound = y+k*.626
                s.box('lap',(front,(edge+bound)/2,z),(.054,abs(edge-bound),.041),paint)
            s.box('lap',(back,0,z),(.046,2*w-.056,.042),paint)
    roof = s.joint('roof')
    return roof


def porch(s,front,outer,y,span,floor,h,trim,steps=.26):
    """Recessed skirting and splayed column bases under a covered porch."""
    mid = (front+outer)/2
    s.box('skirt',(mid,y,floor/2),(outer-front-.133,span-.127,floor-.059),CLAY)
    s.box('deck',(mid,y,floor-.049),(outer-front,span,.098),CLAY)
    for j in (1,2):
        top = floor*(3-j)/3
        if floor==.54 and j==2: top=.20
        s.box('step',(outer+(j-.5)*steps,y,top/2),(steps,1.932,top),WHITE)
    for sign in (-1,1):
        u = y+sign*(span/2-.133)
        x = outer-.133
        length = h-floor
        turned(s,(x,u,floor),[(0,.149),(.556,.144),(.584,.166),(.708,.163),
                               (.724,.105),(length-.184,.082),(length-.168,.132),(length,.131)],WHITE)
        for z in (.143,.811):
            s.box('handrail',(mid,u,floor+z),(outer-front-.154,.108,.103),trim)
        count = (8,5,3)[s.lod]
        for j in range(1,count+1):
            at = front+(outer-front-.141)*j/(count+1)
            s.box('spindle',(at,u,floor+.466),(.052,.058,.667),WHITE)
        s.beam('knee',(x,u,h-.482),(x,u-sign*.418,h),.092,WHITE)
    s.box('tie',(outer-.085,y,h-.05),(.201,span,.151),WHITE)


def chimney(s,x,y,top):
    s.box('stack',(x,y,top-.736),(.562,.611,1.313),CLAY)
    s.box('crown',(x,y,top-.082),(.658,.694,.164),WHITE)
    s.box('soot',(x,y,top-.009),(.419,.466,.044),GLASS)
    if s.lod < 2:
        for i in range(1,5):
            s.box('course',(x,y,top-.142-i*.221),(.59,.639,.046),CLAY)


def attic_light(s,x,y,z,trim):
    # A divided bullseye inset against the triangular gable end.
    for offset,radius,paint in ((0,.307,WHITE),(.037,.244,GLASS)):
        s.tube('oculus',(x+offset,y,z),radius,.057,paint,(0,math.pi/2,0))
    s.box('mullion',(x+.069,y,z),(.031,.039,.488),trim)
    s.box('transom',(x+.075,y,z),(.037,.481,.041),trim)


def craftsman(s):
    # The simulation door uses a 1.06 m leaf, +X outward, and three
    # floor contacts measured along the ramp from 1.404 m.
    y = 1.56
    paint,trim = 'khakiLight','backpackTeal'
    roof = walls(s,-3.22,1.404,3.221,3.105,.54,y,paint,trim,(1.404,1.02,.54))
    gable(s,roof,(-3.48,1.68),0,6.886,3.097,1.337,paint)
    porch(s,1.404,2.994,y,2.773,.54,2.868,trim)
    gable(s,roof,(1.003,3.198),y,3.159,2.882,.885,paint)
    window(s,(1.404,-1.384,1.581),(1,0),1.869,trim,True)
    for k in (-1,1):
        window(s,(-.934,k*3.221,1.673),(0,k),1.325,trim)
        window(s,(-3.22,k*1.656,1.687),(-1,0),1.416,trim,k<0)
    attic_light(s,1.415,-.297,3.669,WHITE)
    chimney(s,-1.934,-1.314,4.474)
    sockets.empty('entrySocket',(3.17,y,.54),s.root)
    sockets.empty('lamp_porch',(1.43,2.39,2.3),s.root)



def garden_paths(s,dimensions,landing):
    # Narrow paths leave the authored lawn, flower beds and hedge intact.
    width,span = dimensions
    s.box('run',(0,landing,.039),(width,1.654,.078),'sidewalk')
    s.box('return',(-width/2+.319,0,.033),(.624,span,.066),'sidewalk')
    if s.lod<2:
        for i in range(3):
            s.box('paver',(width/2-.224-i*.451,landing,.083),(.427,1.538,.038),WHITE)


def veranda(s):
    """Raised deck set back in the long hedged garden."""
    paint,trim = 'denimLight','brass'
    roof = walls(s,-3.808,.142,3.141,4.031,.849,0,paint,trim)
    gable(s,roof,(-4.167,.406),0,6.759,4.002,1.617,paint)
    garden_paths(s,(9.403,7.8),1.889)
    s.box('deck',(1.773,0,.769),(3.488,6.12,.166),CLAY)
    s.box('skirt',(1.736,0,.38),(3.446,5.984,.677),trim)
    for k in (-1,1):
        for x in (-2.823,-.913):
            window(s,(x,k*3.141,2.067),(0,k),1.142,trim,x< -1)
        window(s,(.142,k*1.854,2.067),(1,0),1.214,trim)
        window(s,(-3.808,k*1.54,2.067),(-1,0),1.297,trim,k<0)
        s.box('beam',(1.827,k*2.965,3.226),(3.514,.173,.247),trim)
        for x in (.29,3.33):
            s.box('post',(x,k*2.964,1.986),(.168,.187,2.472),WHITE)
            s.beam('knee',(x,k*2.964,2.632),(x,k*2.383,3.229),.115,WHITE)
        for j in range(7):
            x = .553+j*.412
            s.box('baluster',(x,k*2.961,1.271),(.082,.081,.906),WHITE)
        s.box('rail',(1.842,k*2.961,1.745),(3.045,.164,.133),trim)
    spars = (9,7,5)[s.lod]
    for i in range(spars):
        x = .186+i*3.317/(spars-1)
        s.box('arbour',(x,0,3.391),(.114,6.43,.144),trim)
    for k in (-1,1):
        for j in range(3):
            s.box('header',(1.773,k*(2.412+j*.176),3.49),(3.521,.129,.072),WHITE)
    for i in range(4):
        h = .849*(4-i)/5
        s.box('step',(3.64+i*.275,1.889,h/2),(.272,1.341,h),trim)
    for x,y in ((.42,1.05),(.61,-2.65),(3.15,2.64)):
        turned(s,(x,y,.853),[(0,.176),(.527,.253),(.531,.308),(.611,.309)],CLAY)
    for k in (-1,1):
        s.box('bench',(1.769,-1.215+k*.643,1.268),(2.093,.361,.094),trim)
        for x in (.924,2.573):
            s.box('leg',(x,-1.215+k*.643,1.026),(.104,.243,.466),GLASS)
    for x in (.924,2.573):
        s.box('foot',(x,-1.215,1.249),(.162,.507,.837),WHITE)
    s.box('tabletop',(1.77,-1.215,1.67),(2.22,.823,.109),trim)
    attic_light(s,.141,0,4.632,WHITE)
    chimney(s,-3.042,.985,5.631)


def colonial(s):
    """Broken pitch and a projecting second storey above an axial stoop."""
    paint,trim = 'windowGlow','tealDark'
    roof = walls(s,-3.413,1.818,3.231,5.451,.581,0,paint,trim)
    garden_paths(s,(9,8.038),0)
    s.box('cornice',(-.81,0,3.032),(5.583,6.829,.163),WHITE)
    porch(s,1.818,3.361,0,2.238,.581,2.843,trim,.315)
    gable(s,roof,(1.698,3.653),0,2.914,2.852,.902,paint)
    gable(s,roof,(-3.812,2.213),0,4.741,6.806,.539,paint)
    for k in (-1,1):
        for x in (-2.223,.507):
            for floor in (1.683,4.162):
                window(s,(x,k*3.231,floor),(0,k),1.431,trim,x<0 and floor<2)
        for side,x in ((1,1.818),(-1,-3.413)):
            for floor in (1.668,4.19):
                window(s,(x,k*1.969,floor),(side,0),1.277,trim,k<0 and floor<2)
        # Knee of the gambrel follows the upper gable without a second eave.
        xmid = -.794
        lean = -k*.956
        panel = s.box('mansard',(xmid,k*2.882,6.065),(6.036,1.893,.161),TAR,roof)
        panel.rotation_euler.x = lean
        for x in (-3.844,2.246):
            s.box('barge',(x,k*2.882,6.065),(.136,1.933,.226),WHITE,roof).rotation_euler.x = lean
        s.box('eave',(xmid,k*3.418,5.296),(6.119,.174,.196),WHITE,roof)
        for end in (-3.528,1.922):
            vs = [(end,k*3.351,5.317),(end,k*2.314,6.829),(end,0,6.829),(end,0,5.317)]
            s.mesh('attic',vs,[(0,1,2,3),(3,2,1,0)],paint)
    for end,side in ((1.922,1),(-3.528,-1)):
        window(s,(end,0,6.187),(side,0),1.042,trim)
    chimney(s,-2.591,.506,7.489)
    sockets.empty('entrySocket',(4.25,.01,.2),s.root)


def cottage(s):
    paint,trim = 'canvasTan','redDark'
    roof = walls(s,-3.613,1.821,3.112,3.302,.659,-1.048,paint,trim)
    garden_paths(s,(8.569,8.01),-1.048)
    gable(s,roof,(-3.927,2.069),0,6.728,3.286,2.09,paint)
    porch(s,1.821,3.63,-1.048,3.82,.659,2.979,trim)
    gable(s,roof,(1.258,3.81),-1.048,4.209,2.985,1.412,paint)
    window(s,(1.821,1.964,1.724),(1,0),1.483,trim,True)
    window(s,(-3.613,0,4.022),(-1,0),1.073,trim)
    for k in (-1,1):
        window(s,(-3.613,k*1.683,1.859),(-1,0),1.345,trim,k<0)
        for x in (-2.501,.553):
            window(s,(x,k*3.112,1.841),(0,k),1.371,trim)
    for i in range(5):
        s.box('vent',(3.58,-1.048,3.312+i*.107),(.111,.871-i*.097,.077),trim)
    attic_light(s,1.804,0,4.649,WHITE)
    chimney(s,-2.66,-1.38,5.163)
    sockets.empty('entrySocket',(3.97,-.01,.2),s.root)


def coach_door(s, joint, width):
    """Raised panels on a joint with an overhead hinge."""
    for i in range(5):
        h = -.246-i*.469
        s.box('board',(.023,0,h),(.109,width,.464),WHITE,joint)
        for k in (-1,0,1):
            y=k*width*.319
            s.box('field',(.083,y,h),(.046,width*.286,.319),WHITE,joint)
            if s.lod<2:
                for j in (-1,1):
                    s.box('stile',(.106,y+j*width*.123,h),(.038,.041,.33),WHITE,joint)


def carriage(s):
    s.surface_keys={'pal_'+GLASS}
    roof=s.joint('roof')
    y=-.13
    paint,trim=('khakiSeam',CLAY) if s.decay else ('canvasTan',CLAY)
    garden_paths(s,(6.36,7.416),y)
    s.box('floor',(-.037,y,.16),(3.288,4.629,.232),CLAY)
    s.box('back',(-1.497,y,1.58),(.148,4.474,2.822),paint)
    gable(s,roof,(-1.806,1.747),y,4.87,2.996,1.259,paint)
    for k in (-1,1):
        cy=y+k*2.171
        s.box('wall',(-.062,cy,1.559),(2.929,.142,2.807),paint)
        s.box('corner',(1.456,y+k*2.007,1.575),(.197,.477,2.803),paint)
        s.box('jamb',(1.547,y+k*1.806,1.547),(.213,.14,2.723),WHITE)
        window(s,(-.22,y+k*2.237,1.701),(0,k),1.006,trim)
        if not s.lod:
            for j in range(13):
                s.box('lap',(0,cy+k*.077,.328+.202*j),(2.916,.034,.057),paint)
    s.box('frame',(1.526,y,3.045),(.228,4.243,.142),WHITE)
    s.box('lintel',(1.413,y,2.547),(.131,3.546,.446),trim)
    s.box('glass',(1.527,y,2.546),(.086,3.344,.298),GLASS)
    for i in range(-2,3):
        s.box('mullion',(1.609,y+i*.596,2.54),(.113,.084,.368),WHITE)
    for i in range(4):
        # The sectional door parks overhead, clear of the pickup route.
        x=1.18-.49*i
        s.box('fold',(x,y,2.735),(.482,3.521,.126),trim)
        s.box('slat',(x-.133,y,2.65),(.057,3.434,.051),paint)
    top=s.joint('door_main',(1.46,y,3.02))
    s.box('upperPanel',(.03,0,-.158),(.154,3.549,.282),trim,top)
    s.box('handle',(.178,0,-.309),(.092,.436,.059),trim,top)
    sockets.empty('entrySocket',(1.76,y,.24),s.root)


def saltbox(s):
    s.surface_keys={'pal_'+GLASS}
    paint,trim=('khakiSeam',CLAY) if s.decay else ('canvasTan',CLAY)
    roof=s.joint('roof')
    # The porch faces the side walk. Keep the two original pivots independent.
    s.box('plinth',(0,0,.219),(6.072,5.084,.438),CLAY)
    for k in (-1,1):
        s.box('end',(k*2.929,0,2.082),(.18,5,3.308),paint)
        for y in (-1.181,1.186):
            window(s,(k*3.018,y,1.94),(k,0),1.144,trim,board=True)
        window(s,(k*3.04,0,4.615),(k,0),1.071,trim)
    s.box('back',(0,2.414,2.077),(5.807,.184,3.324),paint)
    s.box('wall',(-1.43,-2.433,2.061),(3.016,.193,3.292),paint)
    s.box('wall',(2.076,-2.437,2.081),(1.682,.188,3.331),paint)
    s.box('header',(.648,-2.418,3.251),(1.184,.203,.953),paint)
    gable(s,roof,(-3.33,3.271),0,5.328,3.685,2.993,paint)
    s.box('porch',(.3,-3.347,.351),(5.448,1.663,.692),CLAY)
    for i in range(3):
        s.box('step',(.351,-4.328-i*.421,.268-i*.092),(1.862,.427,.544-i*.184),WHITE)
    if s.decay:
        # One surviving end of the porch and a slumped section.
        s.box('leanTo',(-1.731,-3.345,3.197),(1.87,2.281,.173),TAR,roof).rotation_euler.x=.329
        for x in (-.768,.476,1.728,2.855):
            s.box('spar',(x,-3.31,3.181),(.111,2.298,.162),TAR,roof).rotation_euler.x=.329
        s.box('slump',(1.702,-3.251,2.763),(2.442,1.844,.131),TAR,roof).rotation_euler.x=.703
    else:
        s.box('leanTo',(.31,-3.345,3.197),(5.894,2.281,.173),TAR,roof).rotation_euler.x=.329
    for x in (-2.27,-.82,1.66,2.855):
        s.box('pillar',(x,-3.993,1.856),(.144,.144,2.321),WHITE)
        s.box('foot',(x,-3.993,.972),(.236,.247,.578),CLAY)
    window(s,(-1.246,-2.53,1.939),(0,-1),1.257,trim,board=True)
    leaf=s.joint('door_entry',(.15,-2.65,.71))
    s.box('entry',(.529,0,1.05),(1.051,.146,2.105),trim,leaf)
    s.box('fan',(.531,-.081,1.514),(.845,.062,.741),trim,leaf)
    s.box('garage',(-.314,4.05,1.541),(5.511,3.042,2.763),paint)
    s.box('base',(-.277,4.05,.184),(5.605,3.108,.368),CLAY)
    gable(s,roof,(-3.26,2.766),4.063,3.343,2.971,1.166,paint)
    for x in (-1.78,1.165):
        window(s,(x,5.57,1.588),(0,1),1.196,trim)
    for x in (-2.943,2.333):
        s.box('corner',(x,5.561,1.584),(.196,.156,2.7),WHITE)
    coach_door(s,s.joint('door_garage',(2.49,4.05,2.72)),2.618)
    s.box('drive',(3.241,4.05,.112),(1.681,3.013,.219),CLAY)
    sockets.empty('lamp_garage',(2.7,5.49,2.45),s.root)
    sockets.empty('lamp_porch',(-.56,-2.8,2.45),s.root)
