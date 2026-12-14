"""Street elevations with recessed double hung sashes and stacked loggias."""
from . import sockets
from .municipal import entrance
from .precinct import CLAY, GLASS, GOLD, INK, STONE, walls
from .street_furniture import turned
from .street_frontages import lettering

DECK = 'asphalt'
SURFACES = {'pal_'+paint for paint in (CLAY, GLASS, GOLD, DECK)}
WALKUP = (-.025, 0, 9.05, 12.06, 12.22)
FLATS = (*WALKUP[:4], 15.03)
SHOPS = (.12, 0, 9.16, 16.02, 9.27)


def bays(s, origin, normal, offsets, floors, dark_trim=False):
    """Align the glazed reveals to the face, even on the service alley."""
    a,b = normal
    x,y = origin
    for i, u in enumerate(offsets):
        cx,cy = x-b*u, y+a*u
        for level,z in enumerate(floors):
            def mould(d, w, h, thick, paint, rise=0):
                # A continuous chamfer round the frame catches the sun at low angles.
                rings = ((d-thick,0),(d-.042,0),(d,.049)) if not s.lod and h>.2 else ((d-thick,0),(d,0))
                vs = [(cx+a*t-b*m*(w/2-r),cy+b*t+a*m*(w/2-r),z+rise+n*(h/2-r))
                      for t,r in rings for m,n in ((-1,-1),(1,-1),(1,1),(-1,1))]
                last=len(vs)-4
                faces=[(3,2,1,0),tuple(range(last,last+4))]
                for j in range(0,last,4):
                    for k in range(4):
                        p=j+k
                        q=j+(k+1)%4
                        faces.append((p,q,q+4,p+4))
                s.mesh('sash',vs,faces,paint)

            warm = (i*3+level*5+a+b)%7 in (1,4)
            colour = GOLD if warm else GLASS
            mould(.116,1.52,1.996,.135,INK if dark_trim else STONE)
            mould(.157,1.31,1.787,.08,colour)
            if s.lod == 2:
                continue
            mould(.201,1.38,.103,.071,INK,.286)
            mould(.296,1.753,.145,.31,STONE,-.952)
            if s.lod == 0:
                mould(.202,.068,1.83,.083,INK)
                mould(.173,1.287,.186,.06,INK if not warm else STONE,.783)
                mould(.188,1.633,.131,.207,STONE,1.034)


def balcony(s, y, z, depth, width):
    edge = 4.5+depth
    centre = edge-depth/2
    s.box('veranda',(centre,y,z),(depth+.066,width+.19,.166),STONE)
    s.box('rail',(edge,y,z+.925),(.102,width+.066,.084),INK)
    s.box('toe',(edge,y,z+.197),(.113,width,.217),GLASS)
    for k in (-1,1):
        s.box('stanchion',(edge-.04,y+k*width/2,z+.506),(.111,.094,.842),INK)
        if s.lod<2:
            s.box('return',(centre,y+k*width/2,z+.925),(depth,.077,.081),INK)
    if s.lod==2:
        return
    bars = 10 if s.lod==0 else 4
    for i in range(1,bars):
        s.box('baluster',(edge-.018,y+width*(i/bars-.5),z+.574),(.051,.039,.672),INK)
    if not s.lod:
        for dy in (-.69,.67):
            s.beam('cantilever',(4.482,y+dy,z-.61),(edge-.102,y+dy,z-.06),.099,INK)


def cistern(s,h):
    centre = (1.494,3.535,h)
    for i in (-1,1):
        for j in (-1,1):
            s.box('leg',(centre[0]+i*.568,centre[1]+j*.568,h+.62),(.136,.134,.742),INK)
    turned(s,centre,[(.86,.92),(.96,.979),(2.24,.979),(2.35,.9)],'woodWarm',(20,14,9))
    turned(s,centre,[(2.275,1.062),(2.371,1.05),(2.728,.094)],GLASS,(20,14,9))
    for height in (.987,1.33,2.079):
        turned(s,centre,[(height,1),(height+.067,1)],INK,(20,14,9))


def roof_garden(s, building):
    """Three distinct roof uses: walk-up planters, a service deck and shop fans."""
    x,_,w,length,h=building
    if s.lod==2:
        return
    for side in (-1,1):
        cy=side*(length/2-.988)
        if building==WALKUP:
            s.box('garden-bed',(x,cy,h+.38),(4.493,.789,.141),CLAY)
            for k in (-1,1):
                s.box('rim',(x,cy+k*.354,h+.468),(4.58,.084,.158),STONE)
            for i in range(-4,5):
                s.tube('sage',(x+i*.463,cy,h+.517),.286,.17,GLASS)
                if not s.lod:
                    s.tube('flower',(x+i*.463,cy+.078,h+.621),.089,.046,GOLD)
        elif building==SHOPS:
            s.box('housing',(-1.78,cy,h+.544),(3.38,1.336,.526),STONE)
            for u in (-2.823,-1.774,-.725):
                s.tube('fan-rim',(u,cy,h+.828),.483,.056,INK)
                s.tube('fan',(u,cy,h+.865),.391,.022,GLASS)
                if not s.lod:
                    for j in range(3):
                        s.box('grill',(u,cy,h+.89+j*.012),(.85,.041,.018),STONE,angle=j*1.047)
            s.box('trunk',(-1.776,cy*.706,h+.396),(.537,2.994,.176),INK)
        else:
            s.box('duct',(-2.724,cy*.516,h+.454),(.55,3.694,.284),INK)
            s.box('flue',(-2.726,cy,h+.966),(1.014,.836,1.286),CLAY)
            for dz in (1.157,1.614):
                s.box('cap',(-2.731,cy,h+dz),(1.108,.946,.12),STONE)
            for u in (-2.928,-2.523):
                s.tube('crown',(u,cy,h+1.866),.159,.481,INK)
                s.tube('rain-cap',(u,cy,h+2.102),.201,.086,STONE)
    if not s.lod:
        for i in (-3,-2,2,3):
            s.box('joint',(x,i*1.28,h+.316),(w-.452,.036,.027),INK)


def apartments(s,tall):
    if s.decay in ('w5', 'w6'):
        from .open_shells import apartment
        return apartment(s,tall)
    s.surface_keys = SURFACES
    building = FLATS if tall else WALKUP
    x,_,width,length,height = building
    walls(s,building,1.22,2.63,s.body,s.joint('roof'))
    s.box('foundation',(x,0,.117),(width+.09,length+.12,.234),STONE)
    entrance(s,4.5,4.98 if tall else 5.15,11.16 if tall else 8.99)
    upper = [4.67+i*2.85 for i in range(4 if tall else 3)]
    for k in (-1,1):
        bays(s,(0,k*length/2),(0,k),(-2.516,0,2.516),[1.84]+upper,tall)
        for z in upper[::2]:
            s.box('string',(x,k*(length/2+.011),z-1.42),(width,.178,.124),STONE)
        if tall:
            for column in (1.24,5.25):
                s.box('pier',(4.58,k*column,height/2),(.31,.398,height-.23),STONE)
        s.box('lamp',(4.717,k*.94,1.847),(.271,.252,.407),GOLD)
    bays(s,(-4.55,0),(-1,0),(-4.17,-1.37,1.37,4.17),[1.83]+upper)
    bays(s,(4.5,0),(1,0),(-4.27,-1.985,1.985,4.27),[1.84]+upper,tall)
    bays(s,(4.5,0),(1,0),(0,),upper,tall)
    s.box('canopy',(4.797,0,2.935),(.872 if tall else 1.33,2.612,.233),GLASS)
    for z in upper:
        for y in ((-3.18,3.18) if tall else (0,)):
            balcony(s,y,z-1.137,.61 if tall else .95,3.77 if tall else 2.26)
    roof_garden(s,building)
    if tall:
        cistern(s,height)


def walkup(s):
    apartments(s,False)


def flats(s):
    apartments(s,True)


def shop(s,y,title,paint):
    """Transom, shaded display and a short scalloped valance below the sign."""
    door = y+1.55
    s.box('frame',(4.76,y,1.67),(.237,4.987,2.994),INK)
    s.box('display',(4.899,y-.669,1.65),(.121,3.376,1.903),GLASS)
    s.box('shopDoor',(4.905,door,1.383),(.146,1.121,2.401),paint)
    s.box('light',(4.99,door,1.784),(.063,.889,1.161),GOLD)
    s.box('transom',(4.885,y,2.93),(.084,4.767,.303),GOLD)
    s.box('fascia',(4.779,y,3.824),(.252,4.888,.888),paint)
    s.box('drip',(4.845,y,4.284),(.425,5.062,.081),STONE)
    s.box('apron',(4.94,y-.667,.667),(.254,3.414,.122),STONE)
    for k in (-1,1):
        s.box('pier',(4.766,y+k*2.497,1.75),(.393,.179,3.298),STONE)
    if s.lod<2:
        lettering(s,title,(4.941,y,3.824),.614,STONE)
        for i in range(-1,2):
            s.box('mullion',(4.982,y-.692+i*.875,1.653),(.099,.073,1.884),INK)
        s.box('handle',(5.021,door-.434,1.174),(.091,.077,.338),INK)
        if not s.lod:
            for i in range(4):
                s.box('lamp',(4.977,y-1.95+i*.851,2.452),(.054,.497,.13),GOLD)
    strips=9 if s.lod<2 else 1
    span=4.903/strips
    for i in range(strips):
        cy=y+span*(i-(strips-1)/2)
        cloth=STONE if i%2 else paint
        s.box('shade',(5.035,cy,3.139),(.741,span-.009,.115),cloth).rotation_euler.y=.426
        s.box('scallop',(5.342,cy,2.866),(.101,span-.005,.284-.021*(i%2)),cloth)


def terrace(s):
    if s.decay in ('w5', 'w6'):
        from .open_shells import shopping_row
        return shopping_row(s)
    s.surface_keys = SURFACES
    x,_,w,length,h=SHOPS
    walls(s,SHOPS,1.24,2.65,s.body,s.joint('roof'))
    roof_garden(s,SHOPS)
    s.box('slab',(x,0,.115),(w+.093,length+.143,.23),STONE)
    s.box('frieze',(4.53,0,1.56),(.298,1.34,2.767),CLAY)
    for k in (-1,1):
        bays(s,(0,k*length/2),(0,k),(-2.586,0,2.586),(1.942,5.689,7.897))
    for i,(label,paint,back) in enumerate((('FERN',GLASS,-4.8),('BAKERY',CLAY,-.4),('VINYL',INK,5.6))):
        y=(i-1)*5.2
        sockets.empty(f'shop{i+1}DoorSocket',(4.7,y+1.55,.2),s.root)
        sockets.empty(f'rear{i+1}DoorSocket',(-4.75,back,.2),s.root)
        shop(s,y,label,paint)
        bays(s,(4.7,0),(1,0),(y-1.055,y+1.055),(5.689,7.897))
        bays(s,(-4.46,0),(-1,0),(-y-1.192,-y+1.192),(5.12,7.81))
        s.box('delivery',(-4.543,back,1.456),(.225,1.52,2.612),INK)
        s.box('transom',(-4.694,back,2.49),(.086,1.263,.349),GOLD)
        s.box('parapet',(4.652,y,9.744),(.286,4.936,.76),paint)
        s.box('cap',(4.66,y,10.161),(.347,5.039,.111),STONE)
