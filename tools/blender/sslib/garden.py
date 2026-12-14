"""Branch shapes below the wind-driven crowns in the manifest."""
import argparse
import math
import shutil
import sys
from pathlib import Path
from mathutils import Vector
from .foliage_asset import build
from .street_furniture import turned, OAK

BARK='hairChestnut'
MOSS='foliageDark'


def run(asset,recipe):
    parser=argparse.ArgumentParser()
    parser.add_argument('--glb',required=True)
    parser.add_argument('--quality')
    parser.add_argument('--lod1')
    parser.add_argument('--lod2')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    for lod,path in enumerate((args.glb,args.lod1,args.lod2)):
        default = Path(__file__).resolve().parents[3]/'assets'/asset/f'model.lod{lod}.glb'
        build(asset,path or default,growth=recipe,lod=lod)
        if lod==0:
            source = default.with_name('model.glb')
            if source != Path(path).resolve():
                shutil.copyfile(path,source)


def bough(s,points,paint):
    """Sweep tapering rings normal to the tangent even through a crook."""
    n=(11,8,6)[s.lod]
    vs,fs=[],[]
    path = [Vector(p[:3]) for p in points]
    for j,p in enumerate(path):
        axis=(path[min(j+1,len(path)-1)]-path[max(0,j-1)]).normalized()
        q=Vector((0,0,1)).rotation_difference(axis)
        radius=points[j][3]
        for i in range(n):
            angle=math.tau*i/n
            r=radius*(1+.056*math.cos(4*angle))
            vs.append(p+q@Vector((r*math.cos(angle),r*math.sin(angle),0)))
        if j:
            for i in range(n):
                a=(j-1)*n+i
                b=(j-1)*n+(i+1)%n
                fs.append((a,b,b+n,a+n))
    fs.extend([tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))])
    s.mesh('branch',vs,fs,paint)


def bole(s,phase,paint):
    skew=.197*math.sin(phase)
    bough(s,[(0,0,.002,.327),(.012,.036,.213,.251),(-.052,-skew,.877,.192),
             (-.094,-skew,1.437,.159),(.084,0,2.117,.18),(.139,.041,2.431,.138),
             (-.015,.117,2.539,.126),(-.069,.34,3.126,.079),(-.154,.327,4.212,.017)],paint)
    for i in range(6):
        a=phase+i*math.tau/6
        x,y=math.cos(a),math.sin(a)
        bough(s,[(.115*x,.115*y,.306,.123),(.351*x,.372*y,.124,.11),
                 ((.57-.031*(i%3))*x,.551*y,.047,.042)],paint)
    for i in range(5):
        a=phase+i*math.tau/5
        x,y=math.cos(a),math.sin(a)
        high=1.859+.183*i
        bough(s,[(.034,.061,high,.127),(.399*x,.397*y,high+.156,.118),
                 (.689*x,.656*y,high+.228,.082),(1.188*x,1.193*y,high+.925,.042),
                 (1.479*x,1.521*y,high+1.106,.013)],paint)
        if s.lod!=2:
            bough(s,[(.68*x,.661*y,high+.235,.063),(.79*x-.36*y,.819*y+.32*x,high+.623,.043),
                     (.99*x-.527*y,.977*y+.435*x,high+1.064,.017)],paint)
    if s.lod<2:
        for i in range(10):
            a=phase+i*2.381
            h=.027+.062*(i%3)
            x,y=.408*math.cos(a),.434*math.sin(a)
            bough(s,[(x,y,.054,.043),(x*1.186,y*1.123,.133,.035),(x*1.38,y*1.34,.148+h,.008)],MOSS)


def plane(s):
    bole(s,.52,OAK)
    for i in range(4):
        t=.321+i*.273
        a=i*2.438
        s.box('scar',(-.045+.174*math.cos(a),-.09+.171*math.sin(a),t),(.056,.118,.145),BARK,angle=a)


def cherry(s):
    bole(s,2.554,BARK)
    for i in range((34,20,10)[s.lod]):
        a=i*2.399
        r=.554+1.276*abs(math.sin(i*1.322))
        petal=turned(s,(0,0,0),[(0,.069),(.011,.078),(.021,.036)],
                     'flamingoPink' if i%3 else 'flamingoBlush',(6,5,4))
        petal.scale.y=.68
        petal.location=(r*math.cos(a),r*math.sin(a),.01)
        petal.rotation_euler.z=a


def ash(s):
    bole(s,4.737,OAK)
    bough(s,[(-.087,.161,.394,.153),(-.229,.321,.833,.134),(-.382,.387,1.566,.107),
             (-.741,.617,2.179,.073),(-.917,.961,3.118,.028)],OAK)


def cluster(s,x,r,h,flower):
    bough(s,[(x,0,.01,.088*h),(x-.05,.008,.28*h,.05*h),(x+.063,.05,.569*h,.024*h)],BARK)
    for j in range((9,7,5)[s.lod]):
        a=math.tau*j/9
        dx,dy=r*math.cos(a),r*math.sin(a)
        high=(.26+.041*(j%3))*h
        bough(s,[(x,0,h*.14,.021),(x+dx*.7,dy*.79,high,.023),
                 (x+dx,dy,high+.143*h,.013)],MOSS)
        if flower and j%2==0:
            turned(s,(x+dx,dy,high+.147*h),[(-.043,.017),(.016,.052),(.044,.018)],flower,(8,6,5))


def privet(s):
    for i in range(3):
        cluster(s,(i-1)*.774,.266,1.246,None)
    for y in (-.257,.257):
        s.box('border',(0,y,.069),(2.515,.061,.138),OAK)


def dogwood(s):
    cluster(s,-.284,.457,1.196,'picketWhite')
    cluster(s,.204,.452,.904,'flamingoBlush')


def azalea(s):
    cluster(s,0,.433,.649,'flamingoPink')
