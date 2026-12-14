"""Little brother's red school cap, zip jacket and blue school pack."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from town import pattern, cap, crop_hair, sides


def design(f):
    pattern(f,'civilian-kid',brother=True)
    crop_hair(f)
    cap(f,'e0382a','bb2331')
    y=f.p['head'].y+.135
    f.oval('head','ffebc4',(.213,y+.177,0),(.025,.069,.112),sides=14,rotation=(0,0,.26))
    f.oval('head','ffb62c',(.238,y+.182,0),(.011,.041,.045),sides=10,rotation=(0,0,.26))
    h=f.p['armR'].y
    f.loft('torso','1a4d77',(-.181,h-.139,0),[
        (-.051,.019,.058),(-.035,.054,.099),(.028,.057,.108),(.054,.029,.084)])
    f.oval('torso','ffb62c',(-.24,h-.134,0),(.01,.025,.026),sides=10)
    f.loft('torso','fff0d6',(0,h,0),[
        (-.238,.01,.042,.112),(-.163,.015,.045,.112),(-.06,.018,.051,.105),(.012,.009,.048,.083)])
    for side,k in sides:
        upper,fore,hand=(f.p[j+side] for j in ('arm','foreArm','hand'))
        f.oval('arm'+side,'db2b33',upper,(.083,.076,.079))
        f.bead('arm'+side,'db2b33',upper,fore,.08,.066,sides=10)
        f.oval('foreArm'+side,'c42031',fore,(.067,.073,.065))
        f.bead('foreArm'+side,'de343c',fore,fore.lerp(hand,.76),.067,.055,sides=10)
        for i,col in enumerate(('215688','c72f35')):
            f.loft('shin'+side,col,f.p['foot'+side],[(.048+.025*i,.065,.062),(.062+.025*i,.067,.063)])
    # Keep the white toes, with a red upper to match the cap.
    from town import footwear
    footwear(f,'cf2f35','fff0d6')


export(__file__,design)
