"""A striped shirt under a crossover apron. Brass pencil behind the right ear."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export, neighbor, bun


def design(f):
    neighbor(f,'c4473e','fff2c6')
    bun(f,.079,.211,.116,'f3583a')
    h,w=f.p['armR'].y,f.p['hip'].y
    y=f.p['head'].y+.135
    f.bead('head','ffc444',(-.117,y+.104,.212),(.105,y+.003,.233),.013)
    f.bead('head','f87a72',(-.155,y+.123,.209),(-.112,y+.101,.213),.014)
    f.bead('head','ead299',(.102,y+.005,.233),(.136,y-.015,.237),.013,.002)
    for name,k in [('L',-1),('R',1)]:
        arm='arm'+name
        for t in ((.1,.318,.477) if f.lod<2 else (.317,)):
            a,b=f.p[arm],f.p['foreArm'+name]
            f.bead(arm,'c54638',a.lerp(b,t),a.lerp(b,t+.104),.089,.088,sides=10)
        f.cord('torso','28747a',[(-.116,w+.064,-.127*k),(-.143,h-.155,0),
                    (-.113,h-.021,k*.129),(.016,h+.028,k*.13),(.112,h-.061,k*.106)],.023)
        f.oval('torso','ffbd40',(.144,h-.074,k*.081),(.016,.02,.02),sides=6)
        f.oval('torso','19616c',(-.144,w+.049,k*.052),(.033,.048,.061),sides=8,rotation=(.35*k,0,0))
    f.loft('torso','168687',(.082,w,0),[(-.104,.087,.211),(.056,.067,.175),
            (.174,.061,.137),(h-w-.054,.069,.129)],sides=14)
    f.loft('torso','124d5c',(.124,w,0),[(-.023,.049,.097),(.092,.044,.117)],sides=10)
    f.bead('torso','ffc142',(.169,w+.092,-.088),(.169,w+.092,.088),.009)


export(__file__,design)
