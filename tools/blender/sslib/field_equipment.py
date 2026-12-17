"""Portable equipment. Keep outrigger clearances and the two mast heights
in the existing placement catalogue. Metres, +X forward, Z up."""
import json
import math
from pathlib import Path
from mathutils import Vector
from . import palette, sockets
from .street_furniture import BLACK, WHITE, SLATE, OAK, HONEY, IVORY, STEEL, turned

LENS = 'windowGlow'
RED = 'survivorRed'


def queue_rail(s):
    """Folded feet and a broad blue fabric middle with a reflector band."""
    # Keep the projected tube profile on the narrow end of the barrier.
    segments = 6 if s.lod==2 else 10
    for k in (-1,1):
        x = k*1.117
        s.tube('upright',(x,0,.574),.042,1.026,STEEL,segments=segments)
        s.tube('foot',(x,0,.066),.057,.623,SLATE,(math.pi/2,0,0))
        for end in (-1,1):
            s.tube('boot',(x,.281*end,.063),.063,.089,BLACK,(math.pi/2,0,0))
            s.beam('brace',(x,.219*end,.092),(x,0,.29),.052,STEEL)
        s.tube('sleeve',(x,0,.931),.059,.224,HONEY,segments=segments)
        for z in (.472,.884):
            s.box('lock',(k*1.155,0,z),(.076,.199,.085),STEEL)
    for z in (.289,1.081):
        s.tube('crossbar',(0,0,z),.044,2.25,STEEL,(0,math.pi/2,0),segments=segments)
    s.box('webbing',(0,0,.829),(2.106,.054,.352),SLATE)
    s.box('reflector',(0,0,.748),(2.108,.062,.059),HONEY)
    for j in range(-4,5):
        s.tube('infill',(.216*j,0,.684),.028,.77,STEEL)
        if s.lod<2 or j%2==0:
            s.box('tape',(j*.216,0,.906),(.143,.072,.089),WHITE)
    if s.lod<2:
        for i in (-1,1):
            for x in (-.768,.768):
                s.box('loop',(x,.033*i,1.017),(.142,.044,.16),SLATE)


def canvas_chair(s):
    for k in (-1,1):
        y = k*.243
        for sign in (-1,1):
            s.beam('leg',(.285*sign,y,.046),(-.222*sign,y,.518),.047,STEEL)
            s.tube('heel',(.284*sign,y,.047),.041,.083,BLACK,(math.pi/2,0,0))
        s.tube('pin',(0,y,.307),.054,.069,HONEY,(math.pi/2,0,0))
        s.beam('spine',(-.195,y,.447),(-.279,y,1.005),.052,STEEL)
    s.box('sling',(.016,0,.505),(.501,.473,.084),SLATE)
    s.box('back',(-.259,0,.901),(.082,.512,.257),SLATE).rotation_euler.y = -.148
    if s.lod<2:
        s.box('loop',(-.261,0,.933),(.093,.269,.075),HONEY)
        s.tube('bar',(.207,0,.125),.024,.509,STEEL,(math.pi/2,0,0))


def slatted_seat(s):
    for k in (-1,1):
        y = k*.709
        s.beam('back',(-.181,y,.391),(-.331,y,1.042),.073,SLATE)
        s.box('runner',(.052,y,.398),(.593,.083,.086),SLATE)
        for side in (-1,1):
            x = .06+side*.238
            s.beam('leg',(x,y,.04),(x-.086*side,y,.412),.079,SLATE)
            s.box('foot',(x,y,.036),(.151,.167,.072),BLACK)
        s.beam('arm',(.254,y,.431),(.23,y,.714),.053,SLATE)
        s.box('rest',(-.018,y,.718),(.562,.098,.077),SLATE)
    for j in range(4):
        s.box('slat',(-.133+.144*j,0,.464),(.132,1.902,.064),'hairChestnut')
        if j==3: continue
        x,z = -.219-j*.034,.706+j*.15
        s.box('slat',(x,0,z),(.067,1.902,.134),'hairChestnut').rotation_euler.y=-.224
        if not s.lod:
            for k in (-1,1):
                s.tube('stud',(x+.036,k*.71,z),.018,.021,STEEL,(0,math.pi/2,0))


def shipping_case(s):
    s.box('chest',(0,0,.329),(1.112,.955,.593),OAK)
    for k in (-1,1):
        for z in (.048,.601):
            s.box('edge',(k*.554,0,z),(.097,1.048,.095),IVORY)
            s.box('band',(0,k*.48,z),(1.097,.094,.093),IVORY)
        s.box('strap',(0,k*.304,.346),(1.13,.061,.649),SLATE)
        for end in (-1,1):
            s.box('post',(k*.548,.481*end,.323),(.098,.086,.61),IVORY)
        if s.lod<2:
            s.box('label',(k*.563,0,.353),(.033,.377,.263),WHITE)
            for i in range(3):
                s.box('type',(k*.583,0,.293+.051*i),(.015,.283-.056*i,.021),SLATE)
            s.beam('brace',(-.469,k*.499,.092),(.469,k*.499,.571),.063,IVORY)


def dunnage(s):
    for i in range(-1,2):
        s.box('runner',(0,.516*i,.023),(1.01,.167,.046),OAK)
        for k in (-1,0,1):
            s.box('block',(.425*k,.516*i,.097),(.151,.149,.124),OAK)
    for j in range(5):
        s.box('deck',((j-2)*.211,0,.182),(.168,1.2,.052),IVORY)


def power_unit(s,x):
    s.box('chassis',(x,0,.386),(1.816,1.145,.187),BLACK)
    lid = s.box('silencer',(x,0,.868),(1.625,1.071,.827),HONEY)
    if not s.lod: lid.modifiers['bevel'].width = .107
    s.box('lid',(x,0,1.274),(1.501,.983,.102),HONEY)
    s.box('tank',(x+.316,0,1.349),(.428,.776,.079),STEEL)
    s.tube('filler',(x+.382,-.281,1.397),.083,.055,BLACK)
    s.box('handle',(x-.412,0,1.452),(.405,.065,.056),BLACK)
    for k in (-1,1):
        s.box('bracket',(x-.412+k*.176,0,1.382),(.056,.067,.161),BLACK)
    s.box('airFilter',(x-.81,0,.851),(.079,.824,.529),BLACK)
    for k in (-1,1):
        y = k*.677
        s.tube('tyre',(x-.123,y,.323),.323,.198,BLACK,(math.pi/2,0,0))
        s.tube('hub',(x-.123,y+k*.101,.323),.209,.057,STEEL,(math.pi/2,0,0))
        s.tube('cap',(x-.123,y+k*.14,.323),.106,.046,BLACK,(math.pi/2,0,0))
        s.box('guard',(x-.123,y,.679),(.772,.289,.086),BLACK)
        s.box('vent',(x-.366,k*.54,.981),(.468,.048,.347),BLACK)
        s.box('controls',(x+.411,k*.535,.914),(.366,.073,.479),BLACK)
        s.box('gauge',(x+.422,k*.574,1.005),(.234,.025,.113),STEEL)
        s.box('reflector',(x+.455,k*.573,.569),(.471,.058,.081),RED)
        if s.lod<2:
            for j in range(4):
                s.box('grille',(x-.365,k*.566,.878+.071*j),(.397,.035,.029),STEEL)
            for j in (-1,1):
                s.tube('switch',(x+.412+j*.071,k*.575,.844),.051,.059,HONEY if j<0 else RED,(math.pi/2,0,0))
            for a in range(5):
                theta = math.tau*a/5
                s.tube('lug',(x-.123+.154*math.cos(theta),y+k*.136,.323+.154*math.sin(theta)),.021,.038,BLACK,(math.pi/2,0,0))


def flood(s,light):
    x,z,negative_y = light['position']
    y = -negative_y
    # The swing frame straddles the supplied aim point of the optical head.
    tilt = .285
    def panel(name,dx,w,h,d,paint):
        at = (x+dx*math.cos(tilt),y,z-dx*math.sin(tilt))
        item = s.box(name,at,(d,w,h),paint)
        item.rotation_euler.y = tilt
        return item
    panel('housing',-.163,.818,.563,.212,BLACK)
    panel('rim',-.045,.791,.518,.104,STEEL)
    lens = panel('lens',.009,.714,.434,.059,LENS)
    lens.data.materials[0] = palette.mat(LENS,True)
    mount = s.joint('head_'+light['name'].split(':')[1])
    lens.parent = mount
    lamp = sockets.empty(light['name'],(x,y,z),s.root)
    dx,dz,neg_dy = light['direction']
    lamp.rotation_euler = Vector((dx,-neg_dy,dz)).to_track_quat('-Z','Y').to_euler()
    data = {k:v for k,v in light.items() if k not in ('name','position','direction')}
    data.update(penumbra=.35,flare=True,animation=None,emissiveNodes=[mount.name],tiers='all')
    lamp['ss_light'] = json.dumps(data)
    for k in (-1,1):
        s.box('bumper',(x-.173,y+k*.385,z),(.312,.09,.505),HONEY).rotation_euler.y=tilt
    if s.lod<2:
        for i in range(-2,3):
            s.box('fin',(x-.279,y+i*.142,z+.034),(.098,.053,.407),STEEL).rotation_euler.y=tilt
    s.box('bracket',(x-.253,y,z-.338),(.218,.341,.142),BLACK)
    for k in (-1,1):
        s.tube('swivel',(x-.148,y+k*.419,z),.075,.068,HONEY,(math.pi/2,0,0))
        if s.lod<2:
            for u in (-.144,.144):
                s.box('guard',(x+.054,y+u,z),(.021,.017,.444),STEEL).rotation_euler.y=tilt
            s.box('yoke',(x-.155,y+k*.343,z-.174),(.095,.071,.456),BLACK)


def mobile_lighting(s,base,mast,span,fixture):
    # Source of truth for both the lens centres and the existing power groups.
    anchors = Path(__file__).resolve().parents[3]/'src/data/lightAnchors.json'
    lights = json.loads(anchors.read_text())[fixture]
    levels = sorted({light['position'][1] for light in lights})
    power_unit(s,base)
    s.box('tow',((base+mast)/2,0,.394),(abs(mast-base)+.209,.219,.172),STEEL)
    height = levels[-1]
    turned(s,(mast,0,0),[(.269,.153),(1.612,.15),(1.656,.123),(2.944,.119),
                          (2.954,.089),(height+.277,.088)],STEEL)
    for z in (.706,1.574,2.913):
        s.tube('clamp',(mast,0,z),.177,.131,BLACK)
    for k in (-1,1):
        foot = k*(span-.119)
        s.beam('stabilizer',(mast,0,.383),(mast,foot,.197),.123,BLACK)
        s.tube('shoe',(mast,foot,.047),.119,.094,BLACK)
        s.tube('screw',(mast,foot,.246),.057,.407,HONEY)
    for z in levels:
        s.box('rack',(mast,0,z-.339),(.191,1.659,.122),STEEL)
    for light in lights:
        x,z,negative_y = light['position']
        s.beam('cradle',(mast,-negative_y,z-.335),(x-.153,-negative_y,z-.228),.121,BLACK)
        flood(s,light)
    if s.lod<2:
        for k in (-1,1):
            s.beam('guy',(base,k*.324,1.279),(mast,0,2.873),.029,BLACK)


def twin_flood(s):
    mobile_lighting(s,-.392,.842,.951,'prop.light-tower')


def quad_flood(s):
    s.box('drawbar',(.716,0,.447),(1.796,.19,.132),BLACK)
    s.tube('jack',(1.385,0,.337),.083,.674,STEEL)
    mobile_lighting(s,-.691,-.041,1.34,'prop.light-tower-trailer')
