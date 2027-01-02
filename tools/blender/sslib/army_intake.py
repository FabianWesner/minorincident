"""Civil defence canvas shelters. Dimensions in metres, open ends face +X."""
import math
from .ring import mark
from . import sockets
from .street_fixtures import flowers
from .street_furniture import WHITE, BLACK, HONEY, STEEL, turned

INK, SEA, LAMP, RED = 'navy', 'backpackTeal', 'windowGlow', 'survivorRed'
CLOTH, OLIVE = 'khakiLight', 'apronOlive'
SIDES = (-1,1)


def kerb_bed(s):
    flowers(s,.834,1.54,.369,7)


def pool(s):
    # Three air chambers with narrow pinched seams, a shallow basin and a toy boat.
    for i,paint in enumerate((INK,SEA,WHITE)):
        h=i*.109
        rings = [(h+a,r) for a,r in ((.002,.96),(.027,.996),(.072,.996),(.111,.951),(.12,.909),(.088,.865),(.017,.873))]
        turned(s,(0,0,0),rings,paint,(36,24,16),hollow=True)
    turned(s,(0,0,0),[(0,.923),(.219,.925)],'poloLight',(36,24,16))
    s.box('boat',(.193,.249,.231),(.362,.164,.061),RED,angle=.361)
    s.box('cabin',(.152,.24,.284),(.125,.111,.071),WHITE,angle=.361)
    if s.lod<2:
        s.tube('funnel',(.107,.217,.335),.024,.044,HONEY)


def ribs(s, centre, profile, length, cover, seam):
    """Folded waterproof skin tensioned between hoops, with shallow scallops between seams."""
    x,y,z = centre
    shape = profile
    n = len(shape)
    panels = (5,4,3)[s.lod]
    run = length/panels
    def point(a,p,r):
        b,h = shape[p]
        return (x+a,y+b*(1+r),z+h*(1+r))
    count=2*panels if s.lod<2 else panels
    vs=[point(length*(j/count-.5),p,(-.025 if j%2 and s.lod<2 else 0)-inside)
        for inside in (0,.018) for j in range(count+1) for p in range(n)]
    half=len(vs)//2
    faces=[]
    for j in range(count):
        for i in range(n-1):
            k=j*n+i
            faces += [(k,k+1,k+n+1,k+n),(k+half,k+n+half,k+n+1+half,k+1+half)]
        k=j*n
        faces += [(k,k+n,k+n+half,k+half),(k+n-1,k+n-1+half,k+2*n-1+half,k+2*n-1)]
    for i in range(n-1):
        k=count*n+i
        faces += [(i,i+half,i+1+half,i+1),(k,k+1,k+1+half,k+half)]
    s.mesh('flysheet',vs,[face[::-1] for face in faces],cover)
    for j in range(panels+1):
        a=run*(j-panels/2)
        for i in range(n-1):
            s.beam('binding',point(a,i,.006),point(a,i+1,.006),.042,seam)


def shelter(s,x,y,length,width,height,colour,trim):
    half=width/2
    profile=[(half*w,height*h) for w,h in
             ((-1,.04),(-.95,.49),(-.82,.748),(-.474,.919),(0,1),(.474,.919),(.82,.748),(.95,.49),(1,.04))]
    ribs(s,(x,y,0),profile,length,colour,trim)
    back,front=x-length/2,x+length/2
    s.box('groundsheet',(x,y,.046),(length,width*.98,.092),INK)
    for k in SIDES:
        s.box('skirt',(x,y+k*(half-.029),.181),(length-.016,.077,.251),trim)
        s.box('fold',(front-.04,y+k*.541*half,.786*height/2),(.118,half*.625,.764*height),colour)
        s.box('binding',(front+.022,y+k*.245*half,.387*height),(.054,.081,.732*height),trim)
        if s.lod<2 or colour==OLIVE:
            for i in range(2):
                wx=x+length*(i*.412-.212)
                wy=y+k*half*.957
                frame = s.box('vent',(wx,wy,height*.53),(.699,.089,.473),trim)
                pane=s.box('insectScreen',(wx,wy+k*.037,height*.53),(.592,.062,.328),INK)
                frame.rotation_euler.x=pane.rotation_euler.x=k*.282
                s.tube('tie',(wx,wy+k*.022,height*.635),.067,.728,colour,(0,math.pi/2,0))
            s.box('bed',(x-.16,y+k*half*.598,.387),(1.853,.487,.285),trim)
            s.box('pillow',(x-.804,y+k*half*.598,.551),(.391,.44,.121),WHITE)
    # Follow the full arch at the closed end. A laced tab covers the seam.
    outline = [(.974*u,.971*h) for u,h in profile]
    n=len(outline)
    vs=[(back+a,y+u,h) for a in (.017,.095) for u,h in outline]
    faces=[tuple(range(n)),tuple(reversed(range(n,n*2)))]
    for i in range(n):
        j=(i+1)%n
        faces.append((i,i+n,j+n,j))
    s.mesh('endWall',vs,faces,colour)
    s.box('welt',(back+.006,y,height*.5),(.041,.104,height*.907),trim)
    s.box('hem',(back+.007,y,.222),(.049,width*.952,.282),trim)
    if s.lod<2 or colour==OLIVE:
        s.box('vent',(back-.032,y,height*.669),(.093,1.287,.572),trim)
        s.box('insectScreen',(back-.083,y,height*.67),(.044,1.132,.455),INK)
        s.tube('fly',(back-.088,y,height*.815),.077,1.249,trim,(math.pi/2,0,0))
        for k in SIDES:
            s.box('cord',(back-.099,y+k*.366,height*.708),(.046,.051,.591),colour)
            s.beam('tape',(back-.02,y+k*.941*half,.231),(back-.022,y+k*.362*half,height*.924),.039,trim)
    s.box('header',(front-.062,y,.799*height),(.093,half*1.382,height*.213),colour)
    s.tube('rolledDoor',(front,y,.762*height),.099,half*.786,trim,(math.pi/2,0,0))
    if not s.lod:
        for dy in (-.287,.287):
            s.tube('buckle',(front,y+dy,.762*height),.112,.077,HONEY,(math.pi/2,0,0))
        s.box('lamp',(front+.031,y,.872*height),(.159,.321,.102),LAMP)


def bivouac(s):
    shelter(s,0,0,2.898,2.941,1.974,OLIVE,CLOTH)


def registration_bay(s,x):
    y=-3
    for side in SIDES:
        xp=x+side*.809
        s.box('end',(xp,y,.48),(.054,.71,.793),INK)
        s.box('foot',(xp,y,.126),(.135,.82,.144),STEEL)
    s.box('desktop',(x,y,.857),(1.892,.826,.091),CLOTH)
    s.box('front',(x,y-.342,.503),(1.862,.117,.667),SEA)
    for z,col in ((.193,INK),(.31,HONEY),(.753,WHITE)):
        s.box('tape',(x,y-.397,z),(1.818,.048,.066),col)
    s.box('seat',(x,y+.836,.547),(.476,.421,.084),CLOTH)
    s.box('backrest',(x,y+1,.813),(.464,.061,.477),INK).rotation_euler.x=-.188
    for i in SIDES:
        s.box('support',(x+i*.172,y+.836,.308),(.067,.321,.468),INK)
    if s.lod==2:
        return
    s.box('taskLamp',(x-.652,y-.036,.982),(.216,.238,.173),INK)
    s.tube('lantern',(x-.652,y-.036,1.14),.089,.168,LAMP)
    s.box('cover',(x-.652,y-.036,1.251),(.208,.227,.072),INK)
    for i,col in enumerate((INK,RED,WHITE)):
        s.box('folder',(x+.551,y-.066,.937+i*.063),(.397,.371,.065),col,angle=.113-i*.066)
    s.box('panel',(x,y,.984),(.424,.206,.177),INK)
    s.box('tablet',(x,y,1.14),(.437,.056,.29),INK).rotation_euler.x=.245
    s.box('screen',(x,y-.03,1.14),(.352,.03,.212),SEA).rotation_euler.x=.245
    s.box('inspection',(x,-3.22,2.788),(.868,.193,.105),LAMP)


def canopy(s):
    """Stitched green awning. The sign face sits just forward of the lower hem."""
    x,y=2.63,-3
    panels = (12,8,4)[s.lod]
    span = 6.24/panels
    for j in range(panels):
        centre=x+span*(j-(panels-1)/2)
        s.box('fabric',(centre,y,2.925),(span-.006,2.038,.106),SEA).rotation_euler.x=.164
        if s.lod<2:
            s.box('seam',(centre-span/2,y,2.976),(.035,2.034,.075),INK).rotation_euler.x=.164
    s.box('skirt',(x,-3.912,2.592),(6.314,.119,.404),INK)
    s.box('piping',(x,-3.981,2.399),(6.286,.046,.039),HONEY)
    for k in SIDES:
        xp=x+k*3.054
        for yp,h in ((-3.892,2.76),(-2.082,3.098)):
            s.tube('upright',(xp,yp,h/2),.053,h,STEEL)
            s.box('foot',(xp,yp,.164),(.231,.217,.204),INK)
            if s.lod<2:
                s.tube('coupler',(xp,yp,1.42),.074,.167,SEA)
                s.beam('diagonal',(xp,yp,2.064),(xp-.47*k,yp,h-.12),.051,STEEL)
    for dx in (.4,2.3,4.8):
        registration_bay(s,dx)


def triage(s):
    x,y=3.7,3.5
    # Taut four-sided pavilion with a broad lip above the examination bed.
    for i in range(4):
        corners=[(-1.61,-1.61),(1.61,-1.61),(1.61,1.61),(-1.61,1.61)]
        xa,ya=corners[i]
        xb,yb=corners[(i+1)%4]
        vs=[(x+a,y+b,z+off) for off in (-.091,0) for a,b,z in
            ((xa,ya,2.329),(xb,yb,2.329),(xb*.373,yb*.373,2.876),(xa*.373,ya*.373,2.876))]
        s.mesh('awning',vs,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],WHITE)
        s.tube('post',(x+xa*.929,y+ya*.929,1.173),.048,2.332,STEEL)
        s.box('valance',(x+(xa+xb)/2,y+(ya+yb)/2,2.208),
              (3.137,.09,.207) if ya==yb else (.09,3.137,.207),RED)
    s.box('crown',(x,y,2.858),(1.238,1.238,.131),WHITE)
    flat = s.lod == 2
    s.mesh('firstAid', *mark((x,y,2.984 if flat else 2.951), .934, 0 if flat else .067, 'Z', (24,16,12)[s.lod]), SEA)
    s.box('curtain',(x,y+1.48,1.319),(2.907,.069,1.719),WHITE)
    s.box('bed',(x,y+.392,.733),(.829,1.86,.241),SEA)
    s.box('roll',(x,y+1.033,.879),(.69,.373,.143),CLOTH)
    for k in SIDES:
        s.box('support',(x,y+.373+k*.677,.37),(.697,.074,.633),INK)
        if s.lod<2:
            s.tube('canister',(x-.835,y+k*.303,.577),.191,.96,WHITE)
            s.tube('valve',(x-.835,y+k*.303,1.078),.08,.121,SEA)
            s.box('lamp',(x+k*1.11,y-1.6,2.033),(.472,.146,.11),LAMP)
    s.box('bag',(x+.161,y-.274,1.021),(.516,.362,.31),SEA)
    verts, faces = mark((x+.161,y-.481 if flat else y-.458,1.021), .236, 0 if flat else .046, 'Y', 12)
    s.mesh('aid', verts, [f[::-1] for f in faces] if flat else faces, WHITE)


def arrivals(s):
    for k in SIDES:
        y=k*1.7
        s.box('post',(5.9,y,1.392),(.173,.163,2.694),INK)
        s.box('beacon',(5.9,y,2.888),(.154,.151,.196),LAMP)
        s.box('boot',(5.9,y,.337),(.351,.341,.547),SEA)
        if s.lod<2:
            for z in (.71,1.754,2.049):
                s.box('tape',(5.9,y,z),(.188,.178,.1),HONEY)
        turned(s,(5.823,k*2.236,.079),[(0,.224),(.101,.227),(.152,.163),(.67,.033)],RED)
        s.tube('stripe',(5.823,k*2.236,.524),.094,.116,WHITE)
        for i in range(6):
            x=-1.52+i*1.234
            s.tube('bollard',(x,k*1.456,.534),.053,.929,STEEL)
            s.tube('base',(x,k*1.456,.141),.182,.13,INK)
            if s.lod<2:
                s.tube('cap',(x,k*1.456,.989),.079,.106,HONEY)
            if i:
                mid=(x-.617,k*1.456,.771)
                for dx in (-1.234,0):
                    s.beam('cord',mid,(x+dx,k*1.456,.923),.046,RED)
    s.box('sign',(5.9,0,2.43),(.151,3.723,.739),INK)
    s.box('lip',(5.929,0,2.823),(.196,3.737,.06),HONEY)


def aid_centre(s):
    # Cable guards bound the aisle. Leave the paving visible across the whole camp.
    for y in (-5.133,5.133):
        for i in range(9):
            x=(i-4)*1.4
            s.box('rubber',(x,y,.062),(1.39,.282,.112),INK)
            s.box('protector',(x,y,.124),(1.207,.144,.051),HONEY if i%2 else STEEL)
    s.box('mat',(-.704,4.099,.062),(2.723,1.732,.124),SEA)
    for k in SIDES:
        shelter(s,-4.1,k*3.3,3.716,2.922,2.46,WHITE,SEA)
        s.box('aisle',(.077,k*1.218,.064),(11.81,.088,.011),HONEY)
        for j in range(2):
            x,y=-.71+.874*k,3.664+j*.89
            s.box('case',(x,y,.337),(.809,.736,.533),INK)
            s.box('strap',(x,y,.613),(.832,.758,.119),SEA)
            for i in range(3 if s.lod<2 else 1):
                s.tube('water',(x+(i-1)*.231,y,.849),.102,.378,WHITE)
                if s.lod<2:
                    s.tube('seal',(x+(i-1)*.231,y,1.037),.069,.061,SEA)
    arrivals(s)
    canopy(s)
    triage(s)
    for name,p in [('aisleStart',(5.6,0,.08)),('aisleEnd',(-2.6,0,.08)),
                   ('registration',(2.3,-2.4,.08)),('triageSpot',(3.15,3.3,.08))]:
        sockets.empty(name,p,s.root)
