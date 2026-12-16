"""Street shops. +X faces the pavement. Rear delivery doors and plant
face the alleys, often the side nearest the camera. All sizes in metres."""
import math
from .street_frontages import lettering
from .street_furniture import turned
from .precinct import arch

BRICK, STONE, INK, GLASS = 'brick', 'picketWhite', 'navy', 'backpackTeal'
GILT, RED = 'windowGlow', 'survivorRed'
DECK = 'asphalt'
BAKED = {'pal_'+token for token in (BRICK, GLASS, DECK)}
SILL = .57
SHOP_LINE = 2.64


def display(s, x, y, width, foot=SILL, top=SHOP_LINE, side=1, boards=False):
    height = top-foot
    z = (foot+top)/2
    s.box('reveal',(x,y,z),(.124,width,height),INK)
    s.box('plateGlass',(x+side*.061,y,z),(.064,width-.148,height-.14),GLASS)
    if s.lod < 2:
        s.box('transom',(x+side*.102,y,top-.367),(.056,width,.056),INK)
        s.box('sill',(x+side*.064,y,foot),(.282,width+.139,.118),STONE)
        for j in range(1,math.ceil(width)):
            u = y+width*(j/math.ceil(width)-.5)
            s.box('mullion',(x+side*.099,u,z),(.072,.072,height),INK)
    if boards and s.decay:
        for i,pitch in enumerate([.17,-.254,.26] if s.decay=='w3' else [.182]):
            slat = s.box('brace',(x+side*(.138+i*.046),y,z-.31+i*.265),(.061,width+.095,.173),STONE)
            slat.rotation_euler.x = pitch
    if not s.lod:
        for end in (-1,1):
            s.box('edging',(x+side*.082,y+end*(width-.083)/2,z),(.071,.058,height),STONE)


def sail(s,x,y,z,width,count,tint):
    """Curved canvas gores. A hem follows each panel, even on the distance model."""
    profile = [(0,.466),(.315,.43),(.578,.292),(.769,.037),(.769,-.087)]
    if s.lod: profile = [profile[0],profile[2],*profile[-2:]]
    samples = (5,3,1)[s.lod]
    for i in range(count):
        verts, faces = [],[]
        for j in range(samples+1):
            u = j/samples
            for k,(dx,dz) in enumerate(profile):
                drop = .076*math.sin(math.pi*u) if k==len(profile)-1 else 0
                verts.append((x+dx,y+width*((i+u)/count-.5),z+dz-drop))
                if j and k:
                    a = len(verts)-1
                    b = a-len(profile)
                    faces.append((b-1,b,a,a-1))
        s.mesh('gore',verts,faces+[tuple(reversed(f)) for f in faces],tint if i%2==0 else STONE)
    if s.lod < 2:
        for u in (-width*.48,width*.48):
            s.beam('stay',(x,y+u,z-.415),(x+.743,y+u,z),.047,INK)


def returns(s,depth,width,height,n):
    """High clerestories and downpipes give the sides their own rhythm."""
    for side in (-1,1):
        y = side*width
        for i in range(n):
            x = depth*((2*i+1)/n-1)
            z = 1.24 if i%2 else 1.05
            w = 1.11 if n==3 else 1.26
            arch(s,(x,y-.006*side,z),(0,side),w,1.479,.064,INK)
            arch(s,(x,y+.05*side,z+.086),(0,side),w-.195,1.286,.04,GLASS)
            s.box('sill',(x,y,z), (w+.151,.288,.137),STONE)
            if s.lod < 2:
                s.box('crossbar',(x,y+.113*side,z+.892),(w,.068,.071),INK)
                s.box('muntin',(x,y+.112*side,z+.736),(.06,.069,1.455),INK)
            if not s.lod:
                for u in (-.11,0,.11):
                    s.box('keystone',(x+u,y+.045*side,z+1.47-.43*u*u),(.098,.165,.226),STONE)
        if s.lod<2:
            x = depth-.251
            s.tube('downpipe',(x,y+.069*side,height/2),.079,height,INK)
            for z in (.489,height-.38):
                s.tube('clamp',(x,y+.069*side,z),.095,.072,STONE)


def delivery(s,back,width,tint):
    y = width*.43
    display(s,back,y,1.30,.093,2.351,-1)
    s.box('delivery',(back-.116,y,1.00),(.067,1.124,1.81),tint)
    for end in (-1,1):
        s.box('jamb',(back-.159,y+end*.603,1.204),(.104,.09,2.214),INK)
    s.box('kickplate',(back-.154,y,.361),(.061,1.087,.267),STONE)
    s.box('visionPanel',(back-.153,y,1.578),(.059,.699,.379),INK)
    s.box('pane',(back-.185,y,1.588),(.035,.568,.257),GLASS)
    s.box('step',(back-.144,y,.108),(.458,1.64,.216),STONE)
    s.box('pushrail',(back-.165,y,1.096),(.071,1.084,.081),INK)
    s.box('visor',(back-.19,y,2.38),(.589,1.86,.123),INK)
    display(s,back,-width*.406,width*.805,1.114,2.419,-1,True)
    if s.lod < 2:
        for d in (-.613,.613):
            s.beam('brace',(back,y+d,2.101),(back-.444,y+d,2.36),.065,INK)
        s.box('meter',(back-.088,0,.92),(.21,.435,.565),INK)
        for j in (-1,1):
            s.tube('conduit',(back-.115,j*.127,1.41),.035,2.8,INK)
            s.tube('dial',(back-.188,j*.095,.994),.074,.042,STONE,(0,math.pi/2,0))
    if not s.lod:
        for i in range(6):
            s.box('louvre',(back-.208,0,.715+i*.032),(.061,.34,.018),STONE)


def plant(s,roof,x,y,z,fans):
    """Air handler, isolators, fan guards and return trunk."""
    def part(name,at,size,token=INK):
        s.box(name,at,size,token,roof)
    span = fans*1.153
    part('curb',(x,y,z+.089),(1.05,span,.182))
    part('ac',(x,y,z+.316),(1.22,span+.036,.389),STONE)
    part('intake',(x-.61,y,z+.327),(.048,span-.119,.26))
    for j in range(fans):
        u = y+1.153*(j-(fans-1)/2)
        s.tube('well',(x,u,z+.512),.487,.043,INK,parent=roof)
        if s.lod<2:
            s.tube('hub',(x,u,z+.55),.112,.064,STONE,parent=roof)
            for i in range(4 if not s.lod else 2):
                s.box('guard',(x,u,z+.536),(.945,.044,.032),STONE,roof,math.pi*i/(4 if not s.lod else 2))
    if not s.lod:
        for i in range(4):
            part('slat',(x-.642,y,z+.226+.058*i),(.053,span-.167,.017),STONE)
    part('elbow',(x+.924,y,z+.119),(.71,.593,.229),STONE)
    part('vent',(x+1.263,y,z+.105),(.109,.721,.212))


def shell(s,depth,width,height,wall,cap=STONE):
    s.surface_keys = BAKED
    roof = s.joint('roof')
    s.box('masonry',(0,0,height/2),(2*depth,2*width,height),wall)
    s.box('plinth',(0,0,.243),(2*depth+.116,2*width+.116,.486),INK)
    s.box('course',(0,0,.494),(2*depth+.176,2*width+.176,.094),STONE)
    s.box('cornice',(0,0,height-.093),(2*depth+.299,2*width+.291,.168),cap)
    s.box('deck',(0,0,height),(2*depth+.08,2*width+.08,.159),DECK,roof)
    for k in (-1,1):
        s.box('flashing',(depth*k,0,height+.13),(.136,2*width,.19),INK,roof)
        s.box('coping',(0,width*k,height+.143),(2*depth+.129,.16,.17),INK,roof)
        if s.lod<2:
            if k > 0:
                s.box('drip',(0,0,height-.269),(depth*2+.166,width*2+.163,.063),INK)
            for j in (-1,1):
                s.box('pier',(depth*j,width*k,height/2),(.214,.239,height),STONE)
                for z in (.465,height-.228):
                    s.box('capital',(depth*j,width*k,z),(.305,.315,.195),INK)
    return roof


def entrance(s,depth,width,tint,raised=False):
    # A stone threshold bridges the grass between the door and the sidewalk.
    if raised:
        rise=.49/3
        for i in range(3):
            height=(3-i)*rise
            x=depth+.27+i*.25
            s.box('tread',(x,0,height/2),(.25,1.976,height),STONE)
            s.box('edge',(x+.125,0,height-.032),(.022,1.95,.05),INK)
    else:
        s.box('threshold',(depth+.32,0,.063),(.782,1.976,.126),STONE)
        s.box('scraper',(depth+.447,0,.132),(.429,1.144,.027),INK)
    if not raised and s.lod<2:
        for i in range(-2,3):
            s.box('runner',(depth+.451,i*.205,.148),(.395,.045,.02),STONE)
    display(s,depth,0,1.434,.01)
    s.box('kick',(depth+.106,0,.27),(.091,1.365,.454),tint)
    s.box('stile',(depth+.108,0,1.205),(.09,.079,2.26),INK)
    for k in (-1,1):
        display(s,depth,k*(width+.71)*.5,width-1.11,boards=k<0)
        if s.lod<2:
            s.box('handle',(depth+.196,k*.116,1.18),(.061,.052,.485),STONE)


def apothecary(s):
    d,w,h = 2.407,3.012,3.12
    roof = shell(s,d,w,h,STONE,GLASS)
    returns(s,d,w,h,2)
    delivery(s,-d,w,GLASS)
    entrance(s,d,w,GLASS)
    for face in (-1,1):
        s.box('signboard',(face*(d+.074),0,2.971),(.221,4.582,.638),GLASS)
        if s.lod < 2:
            lettering(s,'P H A R M A C Y',(face*(d+.193),0,2.97),.448,STONE,side=face)
    for k in (-1,1):
        sail(s,d,k*1.837,2.419,2.033,7,GLASS)
        s.box('bracket',(d+.329,k*2.761,2.973),(.808,.085,.081),INK)
        for dx,dz in ((.857,.297),(.297,.857)):
            offset = .014 if dx > dz else 0
            s.box('cross',(d+.573,k*(2.761+offset),2.917),(dx,.143,dz),GLASS)
            s.box('border',(d+.573,k*(2.842+offset),2.917),(dx-.073,.032,dz-.073),STONE)
    # Double-sided enamel blade announces the chemist along the alley.
    for face in (-1,1):
        x,y = d*face,1.294
        s.box('blade',(x,y,3.54),(.222,.991,1.079),GLASS)
        s.box('lip',(x,y,4.075),(.243,1.082,.098),STONE)
        for width,height in ((.733,.216),(.216,.733)):
            raised = .144 if width>height else .132
            s.box('inlay',(x+raised*face,y,3.637),(.074,width,height),STONE)
    plant(s,roof,-1.093,.439,h+.074,1)
    for x in (-.918,.882):
        s.box('skylight',(x,-1.603,h+.17),(1.364,1.35,.217),INK,roof)
        for j in range(3):
            s.box('pane',(x+(j-1)*.422,-1.603,h+.287),(.355,1.218,.048),GLASS)


def greengrocer(s):
    d,w,h = 3.573,4.334,3.38
    roof = shell(s,d,w,h,BRICK,RED)
    returns(s,d,w,h,3)
    delivery(s,-d,w,RED)
    entrance(s,d,w,RED,raised=True)
    sail(s,d,0,2.687,2*w,23,RED)
    s.box('fascia',(d+.16,0,3.403),(.293,5.83,.834),GLASS)
    s.box('border',(d+.184,0,3.783),(.336,5.859,.083),STONE)
    if s.lod < 2:
        lettering(s,'G R O C E R Y',(d+.313,0,3.412),.564)
    plant(s,roof,-2.253,1.262,h+.079,2)
    for y in (-2.651,-1.321):
        s.box('monitor',(1.472,y,h+.161),(3.487,1.18,.253),INK,roof)
        for j in range(6):
            s.box('light',(1.472+(j-2.5)*.568,y,h+.301),(.488,1.036,.051),STONE,roof)



def terrace(s,y):
    # Pieced fabric carried on a bell-shaped metal crown, with a folded skirt.
    centre = .746
    turned(s,(centre,y,0),[(.20,.31),(.326,.27),(.367,.079),(.937,.055),
                           (1.016,.249),(1.017,.537),(1.106,.546)],INK)
    s.tube('porcelain',(centre,y,1.123),.524,.044,STONE)
    s.tube('runner',(centre,y,2.053),.035,1.864,INK)
    for k in range(10):
        steps = (5,3,2)[s.lod]
        vertices = [(centre,y,3.019)]
        faces = []
        for j in range(steps+1):
            t = j/steps
            a = math.tau*(k+t)/10
            bow = math.sin(math.pi*t)
            for radius,z in ((.554,2.881),(.926,2.661),(1.101,2.448),(1.096,2.374-.108*bow)):
                r = radius*(1-.029*bow)
                vertices.append((centre+math.cos(a)*r,y+math.sin(a)*r,z+.029*bow))
            if j:
                p = (j-1)*4+1
                faces.append((0,p,p+4))
                faces.extend((p+i,p+i+1,p+i+5,p+i+4) for i in range(3))
        s.mesh('scallop',vertices,faces+[tuple(reversed(f)) for f in faces],RED if k%2 else STONE)
    s.tube('cap',(centre,y,3.03),.077,.104,RED)
    for k in (-1,1):
        cy = y+k*.873
        s.tube('chair',(centre,cy,.68),.274,.096,RED)
        for side in (-1,1):
            x = centre+side*.18
            s.beam('leg',(x,cy-.212,.19),(x,cy+.166,.661),.051,INK)
            s.beam('leg',(x,cy+.212,.19),(x,cy-.166,.661),.051,INK)
            s.beam('back',(x,cy+.14*k,.68),(x,cy+.24*k,1.14),.058,INK)
        s.box('crest',(centre,cy+.224*k,1.124),(.492,.081,.183),RED)
        if not s.lod:
            s.tube('cup',(centre+k*.287,y+.092,1.212),.067,.14,STONE)
            s.tube('coffee',(centre+k*.287,y+.092,1.282),.053,.009,INK)


def patisserie(s):
    d,w,h = 1.571,3.968,3.451
    roof = shell(s,d,w,h,BRICK,RED)
    # The paved terrace is part of the footprint. Its planting coordinates
    # are shared with the authored crown beds in the placement catalogue.
    s.box('terrace',(0,0,.094),(7.398,18.72,.188),STONE)
    entrance(s,d,w,RED)
    delivery(s,-d,w,RED)
    returns(s,d,w,h,2)
    sail(s,d,0,2.498,7.411,21,RED)
    for side in (-1,1):
        terrace(s,5.4*side)
        s.box('soil',(-1.75,side*6.574,.251),(2.199,4.876,.21),BRICK)
        s.box('kerb',(-2.919,side*6.57,.344),(.15,5.019,.328),STONE)
        for x,y in [(2.13,side*1.374),(1.149,side*6.652)]:
            turned(s,(x,y,0),[(.188,.255),(.659,.357),(.673,.399),(.771,.41)],BRICK)
        s.box('frieze',(d*side,0,3.43),(.385,6.118,.852),INK)
        for z in (3.071,3.791):
            s.box('bead',(d*side,0,z),(.446,6.191,.062),STONE)
        if s.lod<2:
            lettering(s,'C A F E   •   P I E S',((d+.206)*side,0,3.428),.506,side=side)
    turned(s,(2.077,-3.608,0),[(.188,.26),(.755,.382)],BRICK)
    # Glazed ridge lantern, visible from the back street too.
    for side in (-1,1):
        pitch = -.432*side
        sash = s.box('lantern',(.575*side,0,h+.467),(1.269,4.423,.077),GLASS)
        sash.rotation_euler.y = pitch
        for i in range(9):
            bar = s.box('sash',(.571*side,(i-4)*.542,h+.518),(1.265,.065,.069),STONE,roof)
            bar.rotation_euler.y = pitch
    s.box('cap',(0,0,h+.798),(.137,4.564,.159),INK,roof)
    for y in (-2.133,2.133):
        s.box('valley',(0,y,h+.513),(.185,.174,.777),INK,roof)
    for x in (-1.136,1.136):
        s.box('glazingBar',(x,0,h+.158),(.128,4.517,.303),INK,roof)
    for u in (-3.33,3.33):
        s.box('chimney',(-.736,u,h+.559),(.622,.573,1.077),INK,roof)
        s.box('cowl',(-.736,u,h+1.155),(.711,.658,.164),STONE,roof)



def upper(s,d,w,count,z,height):
    """Deep sash windows punctuated by masonry piers."""
    bay = 2*w/count
    for side in (-1,1):
        for i in range(count):
            u = (i-(count-1)/2)*bay
            width = bay*.722
            display(s,d*side,u,width,z,z+height,side,i==1 and s.decay=='w3')
            if s.lod<2:
                s.box('hood',(side*(d+.074),u,z+height),(.194,width+.194,.139),STONE)
            if not s.lod:
                for k in (-1,1):
                    s.box('console',(side*(d+.084),u+k*.391*width,z-.151),(.204,.134,.234),STONE)
        for k in (-1,1):
            arch(s,(k*d*.486,w*side,z),(0,side),1.284,height,.101,INK)
            arch(s,(k*d*.486,(w+.09)*side,z+.107),(0,side),1.105,height-.184,.046,GLASS)
            s.box('mullion',(k*d*.486,(w+.126)*side,z+height*.48),(.056,.067,height),INK)


def ironmongers(s):
    d,w,h = 3.086,5.539,5.81
    roof = shell(s,d,w,h,BRICK,RED)
    upper(s,d,w,5,3.713,1.539)
    returns(s,d,w,h,3)
    delivery(s,-d,w,RED)
    entrance(s,d,w,RED)
    for k in (-1,1):
        s.box('bill',(k*(d+.097),0,3.141),(.182,9.309,.819),INK)
        for z in (2.766,3.495):
            s.box('enamel',(k*(d+.118),0,z),(.218,9.373,.077),RED)
        if s.lod<2:
            lettering(s,'M A P L E    H A R D W A R E',(k*(d+.202),0,3.122),.604,side=k)
    s.box('awning',(d+.337,0,2.673),(.864,10.784,.148),RED)
    for y in (-5.191,-.863,.863,5.191):
        s.box('brace',(d+.339,y,1.375),(.141,.173,2.637),RED)
        s.beam('gusset',(d+.34,y,2.274),(d+.726,y,2.623),.073,INK)
    for j in range(3):
        y = (j-1)*3.204
        lean = .334 if j!=2 or s.decay!='w3' else .116
        monitor = s.box('northLight',(0,y,h+.579),(5.826,3.006,.17),INK,roof)
        monitor.rotation_euler.x = lean
        s.box('glazing',(0,y+1.319,h+.506),(5.58,.133,.924),DECK,roof)
        for i in range(7):
            sash = s.box('rib',((i-3)*.927,y,h+.669),(.104,3.11,.073),STONE,roof)
            sash.rotation_euler.x = lean
        for side in (-1,1):
            x = side*2.844
            vs = [(x,y-1.355,h+.058),(x,y+1.344,h+.058),(x,y+1.344,h+.495+lean*1.436)]
            s.mesh('gable',vs,[(0,1,2),(2,1,0)],BRICK)


def mercantile(s):
    d,w,h = 3.046,4.676,7.194
    roof = shell(s,d,w,h,BRICK)
    returns(s,d,w,h,3)
    upper(s,d,w,4,3.342,1.43)
    upper(s,d,w,4,5.302,1.44)
    delivery(s,-d,w,INK)
    entrance(s,d,w,RED)
    sail(s,d,0,2.53,8.981,19,INK)
    for z in (3.119,5.018):
        s.box('stringcourse',(0,0,z),(2*d+.377,2*w+.321,.119),STONE)
    for k in (-1,1):
        for i in range(3):
            s.box('attic',(k*d,0,h+.222+i*.225),(.252,6.613-i*1.673,.268),BRICK)
            s.box('ledge',(k*d,0,h+.352+i*.225),(.316,6.771-i*1.673,.073),STONE)
        if s.lod<2:
            for j in range(15):
                s.box('corbel',(k*d,(j-7)*.589,h-.28),(.431,.205,.28),STONE)
    plant(s,roof,0,2.366,h+.078,2)
    for i in (-1,1):
        x,y = i*1.822,-2.962
        s.box('flue',(x,y,h+.635),(.554,.628,1.226),BRICK)
        s.box('cowl',(x,y,h+1.281),(.689,.77,.128),STONE)
    for y in (-3.994,-2.659,-1.324,.011):
        if s.decay=='w3' and y>0:
            continue
        s.box('foot',(-.12,y,h+.169),(2.019,1.217,.223),INK,roof)
        for x in (-.556,.326):
            s.box('pane',(x,y,h+.289),(.841,1.128,.041),DECK,roof)


def fountain(s):
    # The curb board has a separate, illuminated two-sided panel, at x=1.245.
    # Preserve its mounting axis and clearance to the original hedge.
    d,w,h = 2.598,3.393,3.328
    roof = shell(s,d,w,h,STONE,RED)
    entrance(s,d,w,RED)
    returns(s,d,w,h,2)
    delivery(s,-d,w,RED)
    for z in (.343,2.738,3.081):
        s.box('ribbon',(0,0,z),(2*d+.363,2*w+.371,.117),RED)
    for side in (-1,1):
        s.box('shelf',(d*side,0,2.768),(1.682,7.175,.169),RED)
        s.box('lip',((d+.786)*side,0,2.687),(.136,7.191,.139),STONE)
        for k in (-1,1):
            s.tube('chrome',((d+.628)*side,k*3.073,1.337),.083,2.674,INK)
            s.tube('boot',((d+.628)*side,k*3.073,.28),.129,.56,RED)
    s.box('pad',(0,0,.048),(6.97,11.745,.096),INK)
    s.box('board',(1.245,-4.2175,2.249),(.24,2.875,1.972),INK)
    for u in (-1.184,1.184):
        s.tube('post',(1.245,-4.2175+u,.729),.112,1.361,RED)
    # Streamline pylon, three stainless chevrons and a round enamel clock.
    at = 1.301
    for k in (-1,1):
        s.box('fin',(at,k*.437,4.591),(.47,.258,2.683),RED)
        s.box('spine',(at,k*.71,4.151),(.437,.267,1.905),INK)
        for j in range(3):
            s.box('wing',(at,k*1.325,4.473-j*.275),(.245,1.194+j*.312,.128),RED)
    s.tube('bezel',(at,0,5.234),1.064,.567,INK,(0,math.pi/2,0))
    for k in (-1,1):
        x = at+.318*k
        s.tube('dial',(x,0,5.234),.934,.091,STONE,(0,math.pi/2,0))
        for i in range(12):
            a = math.tau*i/12
            s.box('hour',(x+.068*k,.776*math.sin(a),5.234+.776*math.cos(a)),(.066,.079,.079),RED)
        for angle,length in [(.87,.675),(-1.088,.464)]:
            s.beam('clockHand',(x+.103*k,0,5.234),(x+.103*k,k*math.sin(angle)*length,
                   5.234+math.cos(angle)*length),.093,INK)
    plant(s,roof,-1.487,1.063,h+.079,2)
