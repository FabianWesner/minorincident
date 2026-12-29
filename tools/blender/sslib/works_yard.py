"""Maintenance buildings and stone abutments. X east and Z up in Blender."""
import math
from .evacuation import lights, optic, SIDES, DARK
from .street_furniture import WHITE, STEEL, HONEY, OAK
from .porch_houses import gable
from .street_frontages import lettering

TEAL = 'tealLight'
RED = 'brick'


def shed(s):
    """Tool store in the back garden. The porch step is on the +X side."""
    roof = s.joint('roof')
    s.box('pad',(0,0,.098),(4.694,4.717,.196),STEEL)
    s.box('boarded walls',(0,0,1.307),(3.227,3.124,2.411),TEAL)
    gable(s,roof,(-1.949,1.949),0,3.903,2.441,1.016,TEAL,DARK)
    for k in SIDES:
        s.box('sill',(0,k*1.578,.343),(3.378,.135,.21),WHITE)
        for j in SIDES:
            s.box('corner',(k*1.599,j*1.557,1.307),(.149,.154,2.35),WHITE)
        s.box('threshold',(k*1.78,-.32,.259),(.444,1.522,.154),OAK)
        s.box('opening',(k*1.638,-.318,1.324),(.089,1.374,2.111),DARK)
        for i in SIDES:
            y = -.328+i*.319
            s.box('barn door',(k*1.703,y,1.286),(.139,.611,2.058),OAK)
            s.beam('brace',(k*1.784,y-.24*i,.588),(k*1.784,y+.24*i,1.851),.078,WHITE)
            s.box('trim',(k*1.742,-.327+i*.698,1.282),(.177,.119,2.276),WHITE)
        for h in (.45,2.158):
            s.box('tie',(k*1.795,-.326,h),(.069,1.25,.134),WHITE)
        s.box('lintel',(k*1.768,-.323,2.388),(.166,1.628,.145),DARK)
        s.box('window',(-.16,k*1.589,1.77),(1.322,.093,1.063),WHITE)
        s.box('pane',(-.16,k*1.656,1.77),(1.152,.061,.921),DARK)
        s.box('vertical',(-.16,k*1.729,1.773),(.062,.066,1.038),WHITE)
        s.box('cross',(-.16,k*1.732,1.747),(1.23,.077,.064),WHITE)
        if s.lod<2:
            for i in range(-5,6):
                x = i*.274
                if x<-.86 or x>.54:
                    s.box('batten',(x,k*1.57,1.438),(.062,.065,2.069),TEAL)
                rake = s.box('standing seam',(x*1.223,k*.982,3.017),(.036,2.148,.109),DARK,roof)
                rake.rotation_euler.x = -k*.48
            s.box('box',(-.16,k*1.885,1.128),(1.405,.385,.272),OAK)
            for i in range(7):
                x = -.74+i*.194
                s.tube('pansy',(x,k*(1.859+.085*math.cos(i)),1.286+.021*(i%3)),.102,.113,
                       WHITE if i%2 else TEAL)
    for k in SIDES:
        s.box('window-ledge',(-.16,1.947*k,1.269),(1.449,.36,.065),WHITE)
        s.tube('water butt',(-1.831,k*1.832,.557),.301,.739,TEAL)
        for h in (.279,.828):
            s.tube('band',(-1.831,k*1.832,h),.314,.054,DARK)
    for light in lights('bld.shed'):
        x,z,negative_y = light['position']
        if light['name']=='light:window':
            lens = s.box('window light',(x,-negative_y,z),(1.094,.039,.873),WHITE)
        else:
            s.box('arm',(1.741,-negative_y,z+.183),(.434,.076,.082),DARK)
            s.tube('shade',(x,-negative_y,z+.131),.203,.107,DARK)
            lens = s.tube('lamp',(x,-negative_y,z-.01),.132,.251,WHITE)
        optic(s,light,lens)


def switchyard(s):
    """Two ribbed transformers, ceramic bell stacks and a caged inspection walk."""
    s.box('bed',(0,0,.123),(6.612,6.99,.246),STEEL)
    s.box('grit',(0,0,.247),(5.14,5.699,.062),DARK)
    for k in SIDES:
        x = k*1.173
        s.box('pad',(x,0,.422),(2.115,3.201,.309),STEEL)
        s.box('tank',(x,0,1.274),(1.57,2.227,1.589),TEAL)
        s.box('flange',(x,0,2.087),(1.692,2.427,.189),DARK)
        s.tube('pressure tank',(x+.526,0,2.448),.231,2.134,STEEL,(math.pi/2,0,0))
        for side in SIDES:
            s.box('strip',(x,side*1.142,1.292),(1.577,.077,.444),HONEY)
            s.box('post',(k*2.444,side*2.637,1.438),(.189,.19,2.423),DARK)
            s.box('top',(k*2.444,side*2.637,2.619),(.244,.242,.173),HONEY)
            s.box('frame',(x,side*1.713,2.13),(.19,.178,3.803),DARK)
            if s.lod<2:
                for i in range(8):
                    s.box('radiator',(x+side*.82,i*.247-.864,1.341),(.232,.111,1.272),STEEL)
        s.box('busbar',(x,0,3.973),(.231,4.134,.17),STEEL)
        for i in range(-1,2):
            y = i*.724
            s.tube('stub',(x-.201,y,2.783),.061,1.339,DARK)
            for j in range(4 if s.lod<2 else 2):
                s.tube('bell',(x-.201,y,2.362+j*.219),.183,.119,WHITE)
            s.tube('cap',(x,y,4.276),.148,.488,WHITE)
            s.beam('conduit',(x-.201,y,3.233),(x,y,4.112),.047,OAK)
        for z in (.516,2.366):
            s.box('rail',(0,k*2.677,z),(4.972,.09,.082),DARK)
            s.box('rail',(k*2.479,0,z),(.089,5.42,.09),DARK)
        bars = 17 if s.lod<2 else 8
        for i in range(bars):
            t = (i+.5)/bars-.5
            s.box('grille',(4.847*t,k*2.683,1.433),(.038,.041,1.874),STEEL)
            s.box('grille',(k*2.492,5.242*t,1.437),(.037,.045,1.889),STEEL)
        s.box('board',(k*2.527,0,1.572),(.113,1.011,.86),HONEY)
        if s.lod<2:
            lettering(s,'!',(k*2.589,0,1.589),.971,DARK,side=k)
        for y in (-2.364,2.364):
            s.box('kerb',(k*2.894,y,.338),(.43,1.373,.219),STEEL)
            for i in range(-1,2):
                s.box('flash',(k*2.892,y+i*.369,.447),(.366,.185,.049),HONEY,angle=.162)


def span(s):
    """The deck is 3.18 m above the asset origin, on the existing double kerb."""
    s.surface_keys = {'pal_asphalt'}
    s.box('canal',(0,0,.084),(16.075,12.214,.168),DARK)
    s.box('bed',(0,0,2.932),(13.103,6.792,.374),STEEL)
    s.box('asphalt',(0,0,3.131),(13.027,5.797,.097),'asphalt')
    for i in range(-4,5):
        s.box('divider',(i*1.415,0,3.189),(.698,.099,.022),HONEY)
    for k in SIDES:
        x = k*5.976
        # Serrated expansion plates follow each end of the asphalt ribbon.
        s.box('joint',(k*6.418,0,3.19),(.169,5.689,.031),STEEL)
        for j in range(13):
            s.box('finger',(k*6.351,(j-6)*.398,3.211),(.183,.162,.024),DARK)
        s.box('abutment',(x,0,1.497),(1.284,7.931,2.982),RED)
        s.box('shoulder',(x,0,2.571),(1.488,8.243,.328),STEEL)
        s.box('stripe',(0,k*2.566,3.188),(12.817,.079,.023),WHITE)
        s.box('kerb',(0,k*3.159,3.242),(13.04,.561,.247),STEEL)
        s.box('sill',(0,k*3.342,3.404),(12.003,.233,.213),DARK)
        s.box('brace',(0,k*3.34,4.179),(11.926,.173,.172),WHITE)
        for j in SIDES:
            y = 3.182*j
            s.box('quoin',(x,y,3.776),(.809,.789,1.493),RED)
            for z in (3.502,4.428):
                s.box('cap',(x,y,z),(.896,.875,.149),STEEL)
            s.tube('foot',(x,y,4.616),.297,.263,DARK)
            s.tube('post',(x,y,5.325),.093,1.3,DARK)
            s.beam('swan',(x,y,5.78),(x,j*2.669,6.047),.093,DARK)
            s.box('arm',(x,j*2.669,6.054),(.106,.481,.106),DARK)
            s.box('signal',(x,j*2.779,3.911),(.394,.072,.583),HONEY)
        lattice(s,k)
    for light in lights('bld.river-bridge'):
        x,z,negative_y = light['position']
        y = -negative_y
        s.tube('hood',(x,y,z+.244),.268,.149,DARK)
        s.tube('finial',(x,y,z+.371),.094,.236,HONEY)
        s.tube('rim',(x,y,z-.219),.249,.097,DARK)
        optic(s,light,s.tube('globe',(x,y,z),.204,.431,WHITE))


def lattice(s,k):
    y = k*3.327
    panels = 14
    def girder(t):
        return (-5.703+t*11.406,y,3.579+1.619*math.sin(math.pi*t))
    for j in range(panels):
        a,b = girder(j/panels),girder((j+1)/panels)
        s.beam('arch',a,b,.244,RED)
        s.beam('rod',(a[0],y,3.423),(a[0],y,4.183),.089,DARK)
        s.beam('truss',(a[0],y,3.45),(b[0],y,4.132),.072,STEEL)
        if a[2]>4.351:
            s.beam('suspender',(a[0],y,4.164),a,.081,RED)
        if s.lod<2:
            s.tube('boss',a,.098,.312,WHITE,(math.pi/2,0,0))
            s.box('coping',(a[0]+.394,k*3.029,3.367),(.781,.39,.066),WHITE)
    s.box('enamel',(0,k*3.241,4.632),(2.819,.149,.689),DARK)
    if s.lod<2:
        for j in SIDES:
            text = lettering(s,'RIVER  ST', (0,k*3.241+j*.081,4.648),.387,WHITE,resolution=3)
            text.rotation_euler=(math.pi/2,0,0 if j<0 else math.pi)
    s.box('cap',(0,k*3.245,4.991),(2.996,.222,.113),HONEY)
