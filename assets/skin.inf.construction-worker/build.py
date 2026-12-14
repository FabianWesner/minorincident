"""Site crew with ribbed hard hat, reflective tabard and a low tool belt."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2] / 'tools' / 'blender' / 'figures'))
from atelier import export
from outbreak import body
from responders import crown, finish


def design(f):
    at, coat = body(f, 1.02, .26, 'e57026', '375070', 'a26237', '503732', 'helmet', sleeves='395074',ragged=False)
    crown(f, 1.02, 'f8ba25', 'ffe25a', 'site')
    f.loft('torso','494250',at(.48,.171),[(-.173,.017,.036),(.073,.035,.071),(.208,.014,.112)])
    coat('e9ecad', [(.32,.954,.012),(.415,.982,.012)])
    coat('493643', [(-.094,.966,.018),(.09,.958,.015)])
    for k in (-1,1):
        f.loft('torso','ffed93',at(.46,0,.13*k),[
            (-.08,.15,.029),(.04,.176,.029),(.151,.167,.029),(.21,.134,.03),(.255,.047,.03)])
        f.oval('hip','865435',at(-.048,.109,.19*k),(.08,.091,.092))
    finish(f, 'a2ac81', '6f4535')


export(__file__, design)
