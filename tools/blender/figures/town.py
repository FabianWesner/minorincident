"""Tailoring for residents outside Sunset Grove, in game metres."""
from atelier import linear, neighbor, bun, tote

sides = [('L', -1), ('R', 1)]


def _man_a(f):
    neighbor(f,'153f60','ffc457')
    h,y=f.p['armR'].y,f.p['head'].y+.135
    for i in range(2):
        f.bead('torso','f4dbb0',(-.123,h-.112-i*.042,-.067),(-.123,h-.112-i*.042,.067),.011)
    f.oval('torso','ef8234',(.116,h-.104,-.098),(.013,.032,.031),sides=8)
    for i in range(3):
        f.oval('head','653727',(.107-.057*i,y+.177,.012),(.087,.087,.201-i*.014),-2,12,(-.257,.318,.041))
    for name,k in [('L',-1),('R',1)]:
        a,b=f.p['leg'+name],f.p['shin'+name]
        p=a.lerp(b,.482)
        f.oval('leg'+name,'bd9662',(p.x,p.y,p.z+.078*k),(.071,.077,.027),-3,8)
        f.bead('leg'+name,'69432c',(p.x-.056,p.y+.043,p.z+.103*k),(p.x+.056,p.y+.043,p.z+.103*k),.011,role=-3)
    p=f.p['foreArmL'].lerp(f.p['handL'],.838)
    f.oval('foreArmL','ffd474',(p.x,p.y,p.z-.055),(.036,.036,.012),sides=8)
    f.oval('foreArmL','203d50',(p.x,p.y,p.z-.063),(.028,.028,.011),sides=8)


def _man_b(f):
    neighbor(f,'a04429','ffdda1',True)
    h=f.p['armR'].y
    y=f.p['head'].y+.135
    f.cord('torso','f9c767',[(-.166,h+.063,-.107),(-.214,h+.02,0),(-.166,h+.063,.107)],.016)
    f.loft('head','396084',(-.015,y,0),[(.076,.229,.215),(.142,.217,.207),(.206,.177,.169),
                                               (.252,.115,.111),(.269,.046,.048)],-21,16)
    f.oval('head','203552',(.176,y+.079,0),(.169,.023,.186),-21,14,(0,0,-.077))
    f.oval('head','fdf0cf',(.169,y+.155,0),(.043,.089,.147),-21,14,(0,0,.257))
    f.oval('head','e5582b',(.21,y+.163,0),(.014,.059,.069),-21,12,(0,0,.21))
    f.bead('head','fcb83a',(.221,y+.156,-.067),(.221,y+.156,.067),.012,role=-21)
    f.bead('head','293956',(.224,y+.138,-.06),(.224,y+.138,.06),.011,role=-21)
    f.oval('head','e59e44',(-.015,y+.267,0),(.034,.024,.036),-21,8)
    # Round the jaw but leave a clear window for the changing mouth.
    f.oval('head','5e3020',(.099,y-.155,0),(.089,.053,.133),-5,10)
    for k in (-1,1):
        f.oval('head','67372c',(.107,y-.106,k*.119),(.062,.075,.061),-5,10,(k*.46,.354*k,-.255))
        f.oval('head','5d352b',(.088,y-.044,k*.161),(.046,.089,.033),-5,8)
        f.oval('head','693120',(.196,y-.069,k*.044),(.014,.016,.047),-5,8,(.038*k,.373*k,0))
        if f.lod < 2:
            f.cord('head','90b7c5',[(-.206,y+.109,k*.109),(-.143,y+.207,k*.115),(-.032,y+.27,0)],.006,-21)


def _woman_a(f):
    neighbor(f,'fff5ca','df6f58')
    bun(f,.191,.161,.1,'ffc463')
    h,w=f.p['armR'].y,f.p['hip'].y
    y=f.p['head'].y+.135
    for k in (-1,1):
        f.bead('torso','ffcd64',(-.03,w+.055,-.166),(-.03+k*.067,w+.066,-.196),.017,.041)
        f.oval('torso','fff6e3',(.068,h-.074,k*.121),(.059,.161,.066),sides=10,rotation=(-.27*k,.29*k,0))
        f.cord('torso','eeb276',[(.052,h+.053,k*.094),(.128,h-.066,k*.066),(.122,w+.034,k*.095)],.012)
        for i in range(3 if f.lod < 2 else 1):
            f.oval('head','723e30',(-.074+ i*.056,y-.09+i*.013,.195*k),
                    (.057,.091,.044),-2,8,(-.137*k,.34*k,.565))
    tote(f,'f4c783','ce7538')
    f.cord('torso','27554a',[(-.057,w-.101,-.275),(0,w-.048,-.29),(.03,w+.004,-.276)],.006)
    for k in (-1,1):
        f.oval('torso','2b8871',(.029*k,w-.042+k*.025,-.281),(.029,.013,.008),sides=6,rotation=(0,0,-.719*k))


def _woman_b(f):
    neighbor(f,'795089','ebccff')
    bun(f,.089,.222,.123,'ffc36d')
    h=f.p['armR'].y
    for k in (-1,1):
        f.cord('torso','ba3444',[(.046,h+.043,k*.108),(.132,h-.071,k*.061),(.135,h-.176,k*.013)],.011)
        f.oval('torso','dcccf4',(.109,h-.02,k*.074),(.017,.068,.035),sides=8,rotation=(k*.466,-.235*k,.238))
    f.loft('torso','af4c51',(.133,h-.216,0),[(-.057,.011,.056),(.059,.011,.056)],sides=8)
    f.loft('torso','fff3cd',(.137,h-.222,0),[(-.046,.012,.049),(.048,.011,.049)],sides=8)
    f.bead('torso','4e96a7',(.149,h-.242,-.03),(.149,h-.242,.03),.008)
    tote(f,'6f3a30','3a2a29')


def _elderly(f):
    neighbor(f,'854133','edc894')
    h,y=f.p['armR'].y,f.p['head'].y+.135
    f.loft('head','5d3c37',(0,y,0),[(.066,.232,.23),(.122,.239,.237)],-21,16)
    f.oval('head','5e382d',(.19,y+.105,0),(.119,.021,.201),-21,12,(0,0,-.122))
    f.loft('head','a26235',(0,y,0),[(.093,.204,.221),(.135,.273,.266,.017),(.204,.221,.236,-.038),
             (.237,.148,.176,-.068),(.264,.032,.052,-.079)],-21,16,(0,0,-.1))
    f.oval('head','54332c',(-.079,y+.274,0),(.029,.016,.03),-21,6)
    for k in (-1,1):
        f.bead('torso','a4683e',(.067,h+.038,k*.086),(.139,h-.104,0),.028,.013)
        f.oval('head','dad1b6',(.169,y+.051,k*.091),(.021,.017,.062),0,8,(.16*k,.485*k,0))
        if f.lod<2:
            f.cord('head','c88a52',[(.239,y+.109,k*.151),(.133,y+.166,k*.16),(-.079,y+.274,0)],.005,-21)
    for j in range(-1,2):
        x,z=.13-.023*j*j,.084*j
        f.loft('torso','fcb25e' if j==0 else 'df7050',(x,h-.207,z),
               [(-.073,0,0),(.0,.012,.046),(.073,0,0)],sides=4,rotation=(0,-.42*j,0))


_patterns = {
    'civilian-man-a': _man_a,
    'civilian-man-b': _man_b,
    'civilian-woman-a': _woman_a,
    'civilian-woman-b': _woman_b,
    'civilian-elderly': _elderly,
}


def pattern(f, original):
    """Cut the authored outfit on the resident’s own rig."""
    _patterns[original](f)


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
