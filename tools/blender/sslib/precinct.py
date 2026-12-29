"""Two-storey municipal hall. Blender coordinates, +X faces the duty desk."""
import json
import math
from . import sockets, colliders

CLAY, STONE, INK, GLASS, GOLD = 'brick', 'picketWhite', 'navy', 'backpackTeal', 'windowGlow'
HALL = (-1, -3, 8, 8, 6.2)
ANNEX = (-2, 3, 6, 4, 3.0)
STEPS = (10, 8, 4)


def arch(s, corner, normal, width, height, thickness, token):
    """Solid round-headed light. Local tangent runs left to right from outside."""
    x,y,z = corner
    a,b = normal
    r = width / 2
    steps = STEPS[s.lod]
    edge = [(-r,0),(r,0)] + [(r*math.cos(t*math.pi/steps),
                             height-r+r*math.sin(t*math.pi/steps)) for t in range(steps+1)]
    count = len(edge)
    vs = [(x+d*a-u*b,y+d*b+u*a,z+v) for d in (0,thickness) for u,v in edge]
    faces = [tuple(reversed(range(count))),tuple(range(count,2*count))]
    for i in range(count):
        j = (i+1)%count
        faces.append((i,j,j+count,i+count))
    s.mesh('vault',vs,faces,token)


def arcade(s, origin, normal, offsets, rows):
    x,y = origin
    a,b = normal
    for i,u in enumerate(offsets):
        cx,cy = x-u*b,y+u*a

        def trim(distance, z, width, height, depth, token):
            size = (depth,width,height) if a else (width,depth,height)
            s.box('tracery',(cx+a*distance,cy+b*distance,z),size,token)

        for z in rows:
            # Nested vaulted reveals, with a warm lamp in every third bay.
            arch(s,(cx,cy,z),normal,1.56,1.99,.092,STONE)
            arch(s,(cx+.078*a,cy+.078*b,z+.066),normal,1.36,1.82,.059,INK)
            arch(s,(cx+.126*a,cy+.126*b,z+.153),normal,1.15,1.54,.034,
                 GOLD if (i+int(z))%3 == 1 else GLASS)
            trim(.127,z,1.73,.14,.245,STONE)
            if s.lod == 2:
                continue
            trim(.167,z+.74,.076,1.22,.045,INK)
            trim(.166,z+1.116,1.24,.082,.043,INK)
            trim(.115,z+1.936,.196,.275,.126,STONE)
            if not s.lod:
                trim(.174,z+.514,1.15,.048,.036,INK)
                trim(.102,z-.111,1.51,.085,.184,INK)
                for k in (-1,1):
                    s.beam('fanlight',(cx+a*.182,cy+b*.182,z+1.115),
                           (cx+a*.182-b*k*.382,cy+b*.182+a*k*.382,z+1.538),.045,INK)


def walls(s, block, door_width, lintel, interior, roof):
    x,y,w,d,h = block
    thickness = .3
    side = (d-door_width)/2
    rear = x-(w-thickness)/2
    at = x+(w-thickness)/2
    s.box('flagstones',(x,y,.24),(w-.51,d-.51,.08),STONE,interior)
    s.box('back',(rear,y,(h+.2)/2),(thickness,d,h-.2),CLAY)
    s.box('spandrel',(at,y,(lintel+h)/2),(thickness,door_width,h-lintel),CLAY)
    for k in (-1,1):
        cy = y+k*(d-side)/2
        s.box('leaves',(at,cy,(h+.2)/2),(thickness,side,h-.2),CLAY)
        sy = y+k*(d-thickness)/2
        s.box('flank',(x,sy,(h+.2)/2),(w-.61,thickness,h-.2),CLAY)
        s.box('plinth',(at+.122,cy,.468),(.251,side,.523),STONE)
        s.box('waterTable',(x,sy+k*.14,.458),(w+.072,.207,.506),STONE)
        for j in (-1,1):
            px,py = x+j*(w/2-.138),y+k*(d/2-.138)
            s.box('rustication',(px,py,h*.517),(.501,.501,h-.223),STONE)
            if s.lod < 2:
                s.box('capital',(px,py,h-.394),(.62,.62,.166),STONE)
                s.box('foot',(px,py,.608),(.58,.58,.804),INK)
    s.box('eave',(x,y,h-.108),(w+.246,d+.252,.216),INK)
    s.box('dentil',(x,y,h+.058),(w+.51,d+.51,.118),STONE)
    s.box('coping',(x,y,h+.21),(w+.353,d+.35,.19),'asphalt',roof)
    # Centre is open during cutaway. Roof surfaces and plant follow its joint.
    for k in (-1,1):
        s.box('flashing',(x,y+k*(d/2-.03),h+.406),(w+.13,.179,.241),STONE)
        s.box('return',(x+k*(w/2-.034),y,h+.4),(.16,d-.251,.239),STONE)
    if s.lod < 2:
        for i in range(2):
            cx,cy = x-.714+i*1.418,y-.32
            s.box('soaker',(cx,cy,h+.349),(1.344,1.874,.084),INK)
            s.box('bank',(cx,cy,h+.469),(1.231,1.755,.16),GLASS)
            for k in (-1,1):
                s.box('housing',(cx+k*.603,cy,h+.488),(.086,1.832,.219),INK)
            for k in (-1,0,1):
                s.box('brace',(cx,cy+k*.855,h+.496),(1.261,.079,.208),STONE)
        for k in (-1,1):
            s.tube('exhaust',(x-2.418,y+k*.51,h+.429),.258,.28,INK)
            s.tube('rainCap',(x-2.418,y+k*.51,h+.575),.297,.071,STONE)


def medallion(s):
    # Six-point star in a stepped, blue enamel surround on the main clock pier.
    s.box('pier',(3.134,-3,4.765),(.29,2.369,3.55),STONE)
    s.box('inset',(3.294,-3,4.831),(.126,2.057,3.115),INK)
    for x,rad,token in [(3.38,.912,STONE),(3.45,.793,GLASS),(3.498,.727,INK)]:
        s.tube('seal',(x,-3,4.95),rad,.083,token,(0,math.pi/2,0))
    vs = [(3.566,-3,4.95)]
    for i in range(12):
        t = i*math.pi/6
        r = .653 if i%2 == 0 else .307
        vs.append((3.55,-3+r*math.sin(t),4.95+r*math.cos(t)))
    s.mesh('star',vs,[(0,1+(i+1)%12,i+1) for i in range(12)],GOLD)
    for z,w in [(3.717,1.44),(3.895,1.123),(6.645,2.064),(6.796,1.39)]:
        s.box('chevron',(3.183,-3,z),(.409,w,.108),GOLD if z<4 else STONE)
    for k in (-1,1):
        for i in range(2 if s.lod < 2 else 1):
            s.box('fin',(3.237,-3+k*(1.16+i*.18),3.372),(.433,.137,6.178-i*.437),STONE)


def portico(s):
    s.box('awning',(3.55,-3,2.845),(1.232,4.18,.204),INK)
    s.box('fascia',(4.108,-3,2.614),(.11,4.127,.37),INK)
    s.box('leadingEdge',(4.109,-3,2.947),(.204,4.267,.083),GOLD)
    s.box('archivePlate',(1.049,3,2.652),(.125,1.614,.311),INK)
    for side in (-1,1):
        y = -3+side*1.586
        s.beam('tie',(3.134,y,3.741),(4.008,y,2.961),.065,INK)
        s.box('lantern',(3.3,y,2.17),(.351,.313,.564),GOLD)
        for z in [1.874,2.467]:
            s.box('bracket',(3.197,y,z),(.616,.371,.095),INK)
    # Keep authored pivot, travel and dimensions.
    door = s.joint('doorMain',(3,-4,.28))
    s.box('oakLeaf',(0,.90,1.18),(.13,1.8,2.36),'denimBlue',door)
    if s.lod < 2:
        for y in (.465,1.334):
            s.box('field',(0,y,1.29),(.178,.737,1.772),'denimBlue',door)
        s.box('latchingBar',(0,1.506,1.032),(.27,.118,.316),'denimBlue',door)
    door.rotation_euler.z = -math.pi/2
    colliders.cuboid('doorMain',(.13,1.8,2.36),(0,.90,1.18),door)
    door['ss_door'] = json.dumps({'axis':'Y','openAngle':-90,'initialState':'open'})


def public_face(s):
    for y,k in [(-7,-1),(1,1)]:
        arcade(s,(-1,y),(0,k),(-2.51,0,2.51),(3.526,))
        for u in (-3.666,1.666):
            arcade(s,(u,y),(0,k),(0,),(.886,))
        for z,depth,token in [(2.971,.149,STONE),(3.185,.08,INK)]:
            s.box('course',(-1,y,z),(8.288,.336,depth),token)
        for x in (-2.237,.237):
            s.box('order',(x,y,4.612),(.29,.391,2.723),STONE)
        if not s.lod:
            for i in range(16):
                s.box('corbel',(-4.75+i*.5,y+k*.078,5.885),(.25,.342,.223),STONE)
    s.box('noticeCase',(-1,-7.101,1.591),(3.535,.219,1.327),INK)
    for z in (.918,2.257):
        s.box('gilding',(-1,-7.127,z),(3.621,.242,.085),GOLD)
    if s.lod < 2:
        for x in (-3.666,1.666):
            s.box('trough',(x,-7.286,.659),(1.662,.431,.365),INK)
            for i in range(6):
                s.tube('boxwood',(x-.672+i*.264,-7.312,.863),.171,.196,GLASS)
                if not s.lod:
                    for side in (-1,1):
                        s.tube('flower',(x-.669+i*.264+side*.061,-7.32+side*.089,.955+.033*math.sin(i)),.076,.103,GOLD)
    arcade(s,(3,-3),(1,0),(-2.565,2.565),(.887,3.638))
    arcade(s,(-5,-3),(-1,0),(-2.511,0,2.511),(.937,3.608))
    arcade(s,(-2,5),(0,1),(-1.322,1.322),(.758,))
    arcade(s,(-5,3),(-1,0),(0,),(.761,))


def yard(s):
    for y in (5.15,7.60):
        for x in (-4.9,-2.4,.1,2.6,5.1):
            s.box('gatepost',(x,y,1.152),(.155,.155,1.896),INK)
            s.box('postcap',(x,y,2.104),(.222,.222,.12),GOLD)
        for z in (.469,1.976):
            s.box('rail',(.1,y,z),(10,.092,.087),INK)
        n = (33,21,13)[s.lod]
        for i in range(n):
            x = -4.74+i*9.68/(n-1)
            s.box('spear',(x,y,1.24),(.054,.064,1.572),INK)
    for z in (.523,1.917):
        s.box('rail',(-4.9,6.375,z),(.098,2.45,.09),INK)
    for y in (-5.6,-.4,6.3):
        for row in range(3):
            for i in range(3-row%2):
                at = y+(i-1+row%2*.5)*.597
                bag = s.box('cover',(4.9-row*.064,at,.339+row*.224),
                            (.647,.586,.261),GOLD,angle=.087*math.sin(y+i+row))
                if not s.lod:
                    bag.modifiers['bevel'].width = .101


def station(s):
    s.surface_keys = {'pal_'+token for token in (CLAY,GLASS,GOLD,'asphalt')}
    roof,interior = s.joint('roof'),s.joint('interior')
    s.box('apron',(0,0,.098),(12,16,.196),STONE)
    walls(s,HALL,2,2.90,interior,roof)
    walls(s,ANNEX,1.2,2.40,interior,roof)
    public_face(s)
    medallion(s)
    portico(s)
    yard(s)
    for name,pos in [('entranceSocket',(3.25,-3,.2)),('armorySocket',(1.3,3,.2)),('yardEntrySocket',(5.5,6.3,.2)),('coverLeftSocket',(4.25,-5.6,.2)),('coverRightSocket',(4.25,-.4,.2))]:sockets.empty(name,pos,s.root)
    # Wall proxies preserve both apertures; the yard and entrance remain navigable.
    for name,size,pos in [('rear',( .3,8,6.1),(-4.85,-3,3.15)),('sideL',(8,.3,6.1),(-1,-6.85,3.15)),('sideR',(8,.3,6.1),(-1,.85,3.15)),('entryL',(.3,3,6.1),(2.85,-5.5,3.15)),('entryR',(.3,3,6.1),(2.85,-.5,3.15)),('lintel',(.3,2,3.3),(2.85,-3,4.55)),('armoryRear',(.3,4,2.8),(-4.85,3,1.6)),('armorySide',(6,.3,2.8),(-2,4.85,1.6))]:colliders.cuboid(name,size,pos,s.root)
    s.physics()
    return s
