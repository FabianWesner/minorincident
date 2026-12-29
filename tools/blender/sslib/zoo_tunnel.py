"""Half-buried intake with keeper doors opening onto the apron.
Leave the rear SW notch free for the tank and the service path."""
from . import sockets, colliders

STONE='sidewalk'
WALL='brick'
PINE='backpackTealDark'
SILL=.12
FACE=3.1
LEAF=.9
HEAD=2.5


def tunnel_mouth(s):
    s.physics('fixed',0,False,'prop.stone-heavy')
    colliders.cuboid('hull',(6.6,5.6,3.8),(0,0,1.9),s.root)
    for name,p in [('Inside',(1.95,0)),('Tunnel',(-1.8,1.45)),('Threshold',(FACE,0))]:
        sockets.empty('outlet'+name,(*p,SILL),s.root)
    # L-shaped section with a window on the inside return and the
    # identical 1.8 m opening between the shutters.
    s.box('floor',(0,1.08,.06),(6.2,2.95,.12),STONE)
    s.box('apron',(2.69,-1.47,.06),(1.189,2.59,.12),STONE)
    s.box('back',(-2.819,1.1,1.62),(.498,2.936,3.24),WALL)
    s.box('return',(-.303,2.386,1.545),(5.16,.299,3.09),WALL)
    s.box('blind',(.197,.586,1.434),(.24,1.924,2.868),PINE)
    s.box('fascia',(2.617,0,2.833),(.92,5.193,.661),WALL)
    for k in (-1,1):
        s.box('tower',(2.617,k*1.745,1.613),(.966,1.684,3.226),WALL)
        s.box('shoe',(2.63,k*1.754,.388),(1.107,1.751,.648),STONE)
        s.box('frame',(3.073,k*1.07,1.369),(.25,.312,2.738),STONE,d=1)
        s.box('capital',(3.084,k*1.078,2.488),(.34,.432,.197),PINE,d=1)
        for i in range(5):
            s.box('rustication',(3.106,2.24*k,.913+i*.415),(.163,.479,.304),STONE,d=0)
        door=s.joint('door_main' if k<0 else 'door_main_right',(FACE-.05,k*LEAF,SILL))
        y=-k*(LEAF/2-.01)
        s.box('steel',(0,y,(HEAD-SILL)/2),(.07,LEAF-.02,HEAD-.13),PINE,parent=door,bevel=0)
        s.box('pane',(.041,y,1.666),(.04,.547,.432),STONE,parent=door,d=1)
        for j in range(3):
            s.box('grille',(.076,y+.147*(j-1),1.666),(.049,.04,.447),PINE,parent=door,d=0)
        s.box('kick plate',(.041,y,.29),(.039,.649,.283),STONE,parent=door,d=1)
    s.box('lamp',(3.123,0,2.812),(.137,1.324,.152),'glow')
    s.box('drip',(3.131,0,2.999),(.334,1.711,.094),PINE)
    s.box('spill',(2.137,2.593,2.224),(.803,.101,.121),'glow')
    s.light('vestibule',(2.19,2.761,2.313),kind='point',intensity=2.5,rng=5,
            group='self',emissive=['body_emi_windowGlow'])
    for z,paint in ((3.202,STONE),(3.376,PINE)):
        s.box('ridge',(0,1.149,z),(6.587,3.286,.166),paint)
        s.box('wing',(2.667,-1.641,z),(1.233,2.286,.166),paint)
    # Standing seams, ridge flashing and the service light inside the dogleg.
    for i in range(-5, 6):
        s.box('seam',(i*.57,1.149,3.47),(.074,3.24,.043),STONE,d=1,bevel=0)
    for k in (-1,1):
        s.box('coping',(k*3.198,1.149,3.48),(.169,3.27,.131),STONE,d=1)
        s.box('guide',(1.19,k*.79,.133),(1.72,.069,.021),'glow',d=1,bevel=0)
        s.box('jamb light',(3.125,k*.901,1.58),(.062,.04,1.21),'glow',d=1,bevel=0)
    s.box('inset',(.326,.552,1.45),(.053,1.697,2.528),STONE)
    for z in (.54,2.37):
        s.box('bulkhead',(.366,.475,z),(.054,1.491,.121),'glow',d=1,bevel=0)
    s.box('cowl',(-.937,1.124,3.946),(1.787,1.31,1.12),STONE)
    s.box('hood',(-.937,1.124,4.608),(2.09,1.571,.288),PINE)
    for i in range(4):
        s.box('louvre',(-.937,.465,3.651+i*.191),(1.524,.083,.101),PINE,d=1)
    for i in range(8):
        s.box('standing seam',(-2.857+i*.81,1.167,3.471),(.061,3.123,.067),PINE,d=0)
