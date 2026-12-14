"""Tailoring for residents outside Sunset Grove, in game metres."""
from pathlib import Path
import runpy
from atelier import linear, neighbor, bun, tote

sides = [('L', -1), ('R', 1)]


def pattern(f, original, **options):
    # Re-cut the same outfit at the new character's measurements. In particular
    # a returning resident can have a different height after the evacuation.
    script = Path(__file__).parents[3] / 'assets' / ('skin.' + original) / 'build.py'
    runpy.run_path(str(script), run_name='pattern')['design'](f, **options)


def dye(f, top, pants, hair=None, gloves=None, complexion=None):
    """Fixed story colours. Keep skin in the turning mask and keep hair
    switchable where a civilian can acquire a different hat."""
    for i,role in enumerate(f.roles):
        joint = f.names[f.owner[i]]
        tint = None
        if role == 1: tint = top
        elif role == -3: tint = pants
        elif role in (-2,-5) and hair: tint = hair
        elif role == -1 and joint.startswith('hand') and gloves: tint = gloves
        elif role == -1 and complexion: tint = complexion
        if tint:
            f.roles[i] = -21 if role == -2 else (-26 if role == -1 and tint == complexion else 0)
            f.colors[i*3:i*3+3] = linear(tint)


def wrap(f, joint='armL', linen='f9e1bc', stain=True):
    side=joint[-1]
    a=f.p[joint]
    end='foreArm' if joint.startswith('arm') else 'hand' if joint.startswith('foreArm') else 'foot'
    c=a.lerp(f.p[end+side],.51)
    r = .09 if end=='foreArm' else .073 if end=='hand' else .099
    f.loft(joint,linen,c,[(-.059,.8*r,.8*r),(-.048,r,r),(.041,r,r),(.063,.91*r,.93*r)],sides=12,rotation=(-.23 if side=='L' else .23,0,.1))
    f.loft(joint,'d6b496',c,[(-.01,r+.004,r+.006),(.008,r+.004,r+.006)],rotation=(.23,0,-.17))
    if stain:
        f.oval(joint,'a34435',(c.x+r*.83,c.y+.013,c.z+r*(.49 if side=='R' else -.49)),(.024,.033,.03),sides=8)


def sweep(f, color, size=1):
    y=f.p['head'].y+.135
    for i in range(5):
        z=.075*(i-2)
        f.loft('head',color,(.109,y,z),[
            (.061+.016*(i%3),0,0,.079,-.048),
            (.107,.025,.042,.076,-.029),
            (.177,.059,.073,.025,-.002),
            (.219,.071,.071,-.034,.016),
            (.256*size,.036,.044,-.086,.034),
            (.277*size,0,0,-.147,.048)],-21,10)


def cap(f,cloth,band,peak=False):
    y=f.p['head'].y+.135
    f.loft('head',band,(0,y,0),[(.073,.219,.236),(.128,.232,.241)],-21,16)
    f.oval('head',band,(.193,y+.094,0),(.174,.023,.228),-21,16,(0,0,-.118))
    sections = [(.116,.228,.24),(.161,.279,.273,.023),(.216,.255,.261,.048),(.241,.184,.198,.064),(.251,0,0,.052)] if peak else [
        (.114,.235,.243),(.172,.222,.236,-.014),(.237,.157,.181,-.024),(.269,.076,.085,-.037),(.271,0,0,-.037)]
    f.loft('head',cloth,(0,y,0),sections,-21,16)
    if peak:
        f.oval('head','ecae44',(.298,y+.205,0),(.02,.062,.047),-21,10,(0,0,.03))
        f.oval('head','fff8c6',(.316,y+.207,0),(.007,.032,.024),-21,10)
    else:
        f.oval('head',band,(-.043,y+.27,0),(.034,.019,.038),-21,8)


def utility(f,cloth,belt,trim):
    y,w=f.p['armR'].y,f.p['hip'].y
    f.loft('hip',belt,(0,w,0),[(-.036,.143,.194),(.035,.14,.199)],sides=16)
    f.loft('torso',cloth,(0,y,0),[(w-y+.042,.127,.188),(-.185,.144,.189),
        (-.108,.158,.203),(-.047,.138,.169),(.009,.096,.147)],sides=16)
    for side,k in sides:
        f.loft('torso',belt,(0,y,k*.108),[
            (-.163,.03,.032,.115),(-.105,.026,.034,.135),
            (-.043,.026,.037,.113),(.017,.041,.039,.083),
            (.044,.089,.033,.019),(.055,.058,.024)],sides=10)
        f.oval('hip',cloth,(.064,w-.003,k*.181),(.067,.076,.04),sides=8)
        f.oval('hip',trim,(.077,w+.019,k*.217),(.012,.012,.007),sides=6)
        knee=f.p['shin'+side]
        f.oval('shin'+side,belt,(knee.x+.077,knee.y-.023,knee.z),(.042,.095,.082),sides=10)
        a=f.p['foot'+side]
        f.loft('foot'+side,belt,a,[(-.067,.106,.086),(.035,.092,.084),(.084,.08,.08)],sides=10)
    f.oval('hip',trim,(.143,w,0),(.012,.032,.043),sides=8)


def cross(f, x, y, z, tint='e44332'):
    for width,height in [(.012,.039),(.04,.012)]:
        f.loft('torso',tint,(x,y,z),[(-height,.009,width),(height,.009,width)],sides=8)


def shelter(f,shirt,hair='a68a61'):
    neighbor(f,'fff6bb','eb9643')
    dye(f,shirt,'b5976b',hair)
    if hair=='a68a61': sweep(f,'ad8250',.98)
    y=f.p['armR'].y
    f.oval('torso','fff3d4',(.116,y-.092,.071),(.024,.051,.056))
    cross(f,.14,y-.089,.071)


def repair(f):
    y=f.p['armR'].y
    w=f.p['hip'].y
    f.oval('torso','904938',(.108,y-.161,-.089),(.02,.037,.032),sides=8)
    for i in range(3):
        f.loft('torso','8f5a47' if i!=1 else '62423a',(-.111,w,.058*(i-1)),[
            (-.079+i*.016,0,0,-.045),(-.031,.016,.028,-.028),(.011,.022,.03,-.007),(.072,.009,.014)],sides=7)


def footwear(f, leather, sole):
    for i,owner in enumerate(f.owner):
        if not f.names[owner].startswith('foot'): continue
        x,y,z=f.verts[i]
        f.colors[i*3:i*3+3]=linear(sole if y<.052 else leather)
        f.roles[i]=0


def crop_hair(f):
    y=f.p['head'].y+.135
    for i,owner in enumerate(f.owner):
        if f.names[owner]!='head' or f.roles[i] not in [-2,-5,-21]: continue
        x,h,z=f.verts[i]
        if h>y+.074:
            f.verts[i]=(x*.91,y+.074+(h-y-.074)*.32,z*.91)
