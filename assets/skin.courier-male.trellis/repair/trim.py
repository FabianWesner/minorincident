# Authored detail over the projected paint: hair strands, pack, jacket trims, trousers, shoes, hands, underarm.
from paint import *
def poly(px,py,pts):
  """signed distance to a polygon, + inside"""
  p=np.array(pts,float); q=np.roll(p,-1,0); d=np.full(len(px),9.); ins=np.zeros(len(px),bool)
  for (ax,ay),(bx,by) in zip(p,q):
    ex,ey=bx-ax,by-ay; t=np.clip(((px-ax)*ex+(py-ay)*ey)/(ex*ex+ey*ey),0,1); d=np.minimum(d,np.hypot(px-ax-t*ex,py-ay-t*ey)); c=(ay>py)!=(by>py); ins^=c&(px<ax+(py-ay)*ex/(ey if ey else 1e-9))
  return np.where(ins,d,-d)
def trim(C,LB,D,means,rs):
  pos,nr,rg,capt,WW,cov,ys,xs=[D[k] for k in('pos','nr','rg','capt','WW','cov','ys','xs')]; x,y,z=pos.T; a=np.abs(z); sg=np.sign(z); N=NAMES.index
  lum=lambda c:c@np.array([.2126,.7152,.0722]); M={k:lin(v) for k,v in means.items()}; s8=lambda *c:lin(np.array(c)/255.)
  body=capt==0
  def put(k,c,m=1.):
    """k 0..1 per texel, colour (or per-texel colour), blended in"""
    k=np.clip(k,0,1)[:,None]; C[:]=C*(1-k)+np.asarray(c)*k*(np.asarray(m)[:,None] if np.ndim(m) else m)
  def shade(k,f): C[:]*=(1-(1-f)*np.clip(k,0,1))[:,None]
  line=lambda d,w:1-smooth(w*.6,w*1.4,np.abs(d))
  g1=rs.standard_normal(cov.shape); n1=cv2.GaussianBlur(g1,(0,0),7); n1=(n1/n1.std())[ys,xs]; n2=cv2.GaussianBlur(g1,(0,0),1.6); n2=(n2/n2.std())[ys,xs]
  # --- hair: nothing pale on the locks, deeper strands
  ear=(a>.112)&(y>1.10)&(y<1.23)&(x>-.075)&(x<.045)
  hz=(rg==0)&body&(y>1.10)&~ear&((x<-.02)|((a>.135)&(y>1.23))|(y>1.345)); weak=hz&(LB!=0)|((rg==0)&body&(x>.02)&(y>1.302)&(z<-.062)); put(weak*1.,M['hair']); LB[weak]=0
  hair=(LB==0)&body&~((rg==0)&(x>.045)&(y<1.30)&(a<.12)); hL=lum(M['hair']); q=lum(C)/hL
  C[hair]=(M['hair']*np.clip(q,.30,1.5)[:,None])[hair]*.35+C[hair]*.65
  az=np.arctan2(z,x+.04); el=np.arctan2(y-1.28,np.hypot(z,x+.04)); ph=az*np.maximum(np.cos(el),.45)
  st=np.sin(ph*62+2.5*np.sin(el*5+az*3))*.5+np.sin(ph*137+3*np.sin(el*4))*.35+.25*n2; back=smooth(.05,-.06,x)
  C[hair]*=np.exp((.20*st-.10)*(.35+.65*back))[hair][:,None]
  C[hair]*=(1-smooth(.02,-.10,x)[:,None]*np.array([.24,.19,.08]))[hair]
  fh=(rg==0)&body&(x>.045)&(y>1.255)&(y<1.312)&(a<.112); put(fh*(1-smooth(1.300,1.312,y)),s8(255,200,162)); LB[fh&(y<1.306)]=1
  # the cap lies in the shade of the locks; each lock: dark root, light bend, fine strands that run into the tip
  C[hair]=s8(86,44,34)*(M['hair']*0+1)*np.exp(.16*st)[hair][:,None]
  lk=capt==8; t,s=D['uvp'][lk,:2].T; vr=xs[lk]//(T*(AW//4)); w=s*(1+.25*t); st=np.zeros(len(t))
  for fr,am,ph in((9,.30,0),(17,.34,1.3),(31,.30,2.1),(53,.16,.4)): st+=am*np.sin(w*fr+ph+vr*2.3+np.sin(t*4+vr)*.7)
  gr=smooth(.35,.9,st)-1.25*smooth(.25,.9,-st); band_=np.exp(-((t-.50-.10*s)/.17)**2)
  C[lk]=s8(114,60,47)*(np.interp(t,[0,.18,.5,.8,1],[.42,.72,1.06,1.12,1.25])*np.exp(.44*gr)*(1-.50*smooth(.62,1.,np.abs(s))))[:,None]*(1+(band_*.30*(1+.6*gr))[:,None]*np.array([1.,.72,.55])); LB[lk]=0
  # ears: a clean rim, a shaded bowl; no specks along the jaw
  sk=(rg==0)&body&(LB==1); jaw=(rg==0)&body&(y>1.095)&(y<1.165)&(x>-.012)&(x<.10)&(a>.03)&((y<1.15)|~hair)|((rg==0)&body&(y>1.095)&(y<1.15)&(x>.015)&(x<.10)&(a>.03)); skin=s8(243,158,122); jaw&=(lum(C)<.62*lum(skin))|(LB==0); put(jaw*1.,skin); LB[jaw]=1
  # one clean hairline from the forehead round the temple to behind the ear
  hl=np.interp(x,[-.034,-.030,-.010,.022,.050,.075,.10],[1.05,1.180,1.215,1.222,1.262,1.300,1.306]); zone=(rg==0)&body&(y>1.105)&(a>.045); dn=zone&(y<hl)&(x>-.034); up_=zone&~dn
  put((dn&((LB!=1)|(y>hl-.05)&(ear|(x<.06))))*1.,s8(248,176,136)); LB[dn]=1; fx_=up_&((LB!=0)|(lum(C)>.45*lum(s8(248,176,136))))&(x<.10); put(fx_*1.,s8(86,44,34)); LB[up_]=0
  put((ear&(LB==1))*.75,s8(240,152,116)); er=capt==9; r_=D['uvp'][er,0]; q=np.zeros(len(x)); q[er]=r_
  put(er*1.,s8(248,164,128)); put(er*smooth(.86,.50,q),s8(196,98,74)); put(er*smooth(.45,.10,q)*.6,s8(150,66,54)); put(er*line(q-.97,.10)*.6,s8(255,190,156)); LB[er]=1
  neck=(rg<=1)&body&(LB==1)&(y<1.10); put(neck*.6,s8(226,136,102))
  own=D['uvp'][:,2]*body; side=own; W_=M['white']*.55+lum(M['white'])*np.array([1.04,.995,.94])*.45
  nh=(rg==0)&body&(WW[:,0]>.85)&(x<-.052)&(y>1.07)&(y<1.18)&(a<.115)&((LB!=2)|(y>1.105)); put(nh*1.,s8(86,44,34)); LB[nh]=0
  # inside the hood: one shaded cloth
  r_=np.hypot(x+.06,z)+1e-6; inw=-(nr[:,0]*(x+.06)+nr[:,2]*z)/r_; ho=body&(rg<=1)&(x<-.015)&(x>-.21)&((y>1.02)|(y>.95)&(a<.112)&(x>-.185))&(a<.145)&((inw>-.15)|(nr[:,1]>.55))&((y<1.088)|(LB!=0)&(y<1.105)); put(ho*1.,W_*np.array([.92,.90,.92]),np.interp(y,[1.0,1.06,1.10],[.45,.62,.88])); LB[ho]=2
  # --- pack
  tr=(rg==1)&body; teal=M['teal']; white=W_; red=M['red']; dark=M['dark']; orange=M.get('orange',s8(238,112,42))
  hood=tr&(y>.90)&(x<-.10)&(LB!=N('teal'))&~((np.abs(x+.155)<.035)&(a>.10)&(y<1.005)); hood&=(LB!=2)|(lum(C)<.45*lum(white)); put(hood*1.,white,np.clip(.93+.05*n1,.72,1.05)); LB[hood]=2
  tl=~ho&(rg<=1)&body&(x<-.02)&(y>1.03)&(y<1.105)&(LB==1); put(tl*1.,s8(86,44,34)); LB[tl]=0; ih=~ho&(rg<=1)&body&(y>1.03)&(y<1.11)&((x<0)|((a>.075)&(y>1.05)))&np.isin(LB,[N('red'),N('orange'),N('teal')]); ih|=~ho&(rg<=1)&body&(y>1.045)&(y<1.10)&(a>.085)&(x<.07)&(LB!=2); put(ih*1.,white*.8); LB[ih]=2
  sd=tr&(x<-.106)&(y<.87)&(a>.085)&(x>-.262)&(nr[:,0]>-.86); tag=(np.abs(x+.157)<.020)&(np.abs(y-.835)<.022)
  px=(x+.188)/.056; py=(y-.706)/.086; pr=(np.abs(px)**5+np.abs(py)**5)**.2
  put(sd&~tag,teal,np.clip(1+.05*n1+.05*n2,.8,1.2)*np.where(pr<1,1.10,.96)); LB[sd]=3+1 if N('teal')==4 else N('teal')
  P_=sd&~tag; shade(P_*line(pr-1.04,.055),.50); shade(P_*(pr<.97)*line(y-.728,.0032),.42); shade(P_*(pr<.97)*line(y-.7335,.004),.82)
  put(P_*(pr<.90)*(pr>.82)*((np.sin((x+y)*620)>-.2)),teal*1.7); put(P_*(pr<.80)*line(y-.7215,.0052),orange); put(P_*(np.abs(px)<.17)*line(y-.708,.012),orange*1.05); shade(P_*(np.abs(px)<.17)*line(y-.695,.0025),.5)
  bt=((rg==1)|(rg==3))&body&(x<-.112)&(y>.605)&(y<.70)&((nr[:,1]<-.45)|(y<.632)); put(bt*1.,teal*.55); LB[bt]=N('teal')
  # --- jacket: clean sides, one strap, snaps, welts, stitches, frayed hem
  jn=tr&(np.abs(x+.106)<.022)&(y>.875)&(y<.965)&(a>.09)&((LB==2)|(lum(C)>.45*lum(white))); put(jn*1.,teal*.7); LB[jn]=N('teal')
  own=tr&(x>-.106)&(y<.885)&(y>.615)&(a>.105)&((LB!=2)|(own<-.5)); sidez=own&((x<.065)|((a>.134)&(y<.80)))&~((x>.055)&(y>.80))
  fold=.5*np.sin((y*1.0+x*.55)*95+1.6*np.sin(x*38)+sg)+.35*np.sin((y-x*.9)*62+2); jk=np.clip(1+.13*fold+.05*n2,.68,1.25)*np.interp(y,[.62,.70,.86,.92],[.92,1.,.92,.80])
  put(sidez*(1-smooth(.045,.075,x)*(a<.134)),red,jk); LB[sidez]=N('red')
  sl=body&(rg>0)&(rg<3)&(D['uvp'][:,2]>.5)&(a>.12)&(y<.872)&(y>.735)&(LB!=2); put(sl*1.,white,np.clip(1+.12*fold,.7,1.1)); LB[sl]=2; shade(sidez*line(x+.106,.006),.5)
  strap=sidez&(np.abs(y-(.664+(x+.10)*.22))<.0135); put(strap,dark*1.25,1+.10*np.sign(np.sin(x*900))); shade(sidez*line(np.abs(y-(.664+(x+.10)*.22))-.0145,.0022),.5)
  seam=lambda k:(shade(k*line(x+.030,.0022),.50),put(k*line(x+.021,.0016)*(np.sin(y*560)>-.1)*.75,s8(226,120,112)))
  seam(sidez&~strap)
  sh=(rg<=2)&(rg>0)&body&(a>.150)&(y>.965)&(y<1.032)&(x>-.075)&(LB!=2)&(LB!=N('teal')); put(sh*1.,red,np.clip(1+.05*n2,.8,1.2)); LB[sh]=N('red')
  im=np.linalg.norm((lab(np.clip(srgb(C),0,1))[:,None]-PL[None])*[.4,1,1],axis=2).argmin(1); sm=(rg<=2)&body&(y>.94)&(y<1.035)&(x>-.085)&(a>.092)&~np.isin(im,[N('white'),N('teal'),N('red')]); put(sm*1.,red,np.clip(.9+.06*n1,.7,1.1)); LB[sm]=N('red')
  fr=tr&(x>.055); rd=fr&(LB==N('red'))
  # neckline free of red crumbs, eyelets, shade of the cords; clean straps with an orange tab and dark webbing below
  col=(rg<=1)&body&(x>.05)&(a<.050)&(y>.985)&(y<1.045)&~np.isin(LB,[1,2]); put(col*1.,white,np.clip(.90+.05*n1,.7,1.)); LB[col]=2; shade(col*smooth(.022,.0,a)*smooth(1.03,1.0,y),.72)
  cs=tr&(x>.06)&(y<.995)&(y>.755)&(LB==2); shade(cs*(1-smooth(.010,.019,np.abs(a-.0395))),.55)
  ey_=(rg<=1)&body&(x>.05); d=np.hypot(a-.0430,(y-1.036)*.9); put(ey_*(1-smooth(.0125,.0145,d)),s8(176,168,160)); shade(ey_*(1-smooth(.0070,.0092,d)),.25)
  sc_=np.where(z>0,np.interp(y,[.70,.80,.86,.92,.98,1.0],[.150,.131,.126,.117,.121,.124]),np.interp(y,[.70,.80,.86,.92,.98,1.0],[.150,.136,.130,.119,.122,.125])); u=a-sc_; near=tr&(x>.035)&(y>.655)&(y<1.0)&(a>.074)&(a<.165)&(LB!=2)|(tr&(x>.05)&(y>.66)&(y<.97)&(a>.080)&(a<.150)&(LB!=N('red'))&(side<.5))
  put(near*1.,red,np.clip(1+.10*fold+.05*n2,.72,1.2)); LB[near]=N('red'); fz_=tr&(x>.03)&(side<.5)
  st_=fz_&(y>=.860)&(y<1.0); hw=.0210; sharp=lambda w,q:1-smooth(w-.0012,w+.0012,np.abs(q))
  shade(fz_&(y>.70)&(y<1.0)&(np.abs(u)<.030),.80); put(st_*sharp(hw,u),teal,np.clip(1+.06*n2,.8,1.2)); shade(st_*line(np.abs(u)-hw,.0020),.40); put(st_*line(np.abs(u)-hw+.0052,.0013)*(np.sin(y*560)>-.1)*.8,teal*1.9)
  wb=fz_&(y<.812)&(y>.690); put(wb*sharp(.0125,u),dark*1.15,1+.10*np.sign(np.sin(y*900))); shade(wb*line(np.abs(u)-.0125,.0016),.45)
  tb=np.maximum(np.abs(u)/.0215,np.abs(y-.836)/.0285); tz=fz_&(y>.79)&(y<.88); shade(tz*(1-smooth(1.08,1.22,tb)),.40); put(tz*(1-smooth(.97,1.04,tb)),orange,np.clip(1+.05*n2,.8,1.2)); put(tz*line(tb-.80,.045)*(np.sin((y+u)*620)>-.1)*.8,s8(255,190,120)); LB[(st_|tz|wb)&(np.abs(u)<hw)]=N('teal')
  fr=tr&(x>.055); rd=fr&(LB==N('red')); wl=fr&(a>.088)&(a<.160)&(y>.642)&(y<.735)&((LB==2)|(lum(C)>2.*lum(red)))&(side<.5); put(wl*1.,red); LB[wl]=N('red')
  for sz,sy in((.0645,.991),(.0645,.907),(.0660,.748),(.0745,.633),(-.0610,.991),(-.0610,.907),(-.0635,.770),(-.0720,.633)):
    d=np.hypot(z-sz,y-sy); f=fr&(d<.020); put(f*(1-smooth(.0145,.019,d)),red); shade(f*(1-smooth(.0100,.0135,d)),.42); put(f*(1-smooth(.0072,.0096,d)),s8(232,226,220)); shade(f*line(d-.0050,.0012),.72); put(f*(1-smooth(.0018,.0034,np.hypot(z-sz-.002*0,y-sy-.0028))),s8(255,255,252))
  fq=np.nonzero(fr&(x>.03))[0]; ft=cKDTree(np.c_[a,y][fq]); A,B=[np.r_[pos[fq[ft.query(q)[1]],0],q[1],q[0]] for q in((.112,.703),(.140,.660))]; p3=np.c_[x,y,a]; ab=B-A; tt=np.clip((p3-A)@ab/(ab@ab),0,1); ln=np.array([.112,.703])+np.linspace(0,1,24)[:,None]*np.array([.022,-.034]); lp_=fq[ft.query(ln)[1]]; d=cKDTree(np.c_[pos[lp_,0],ln[:,1],ln[:,0]]).query(p3)[0]; f=fr&(a>.09)&(y<.725)&(y>.637)
  put(f*(1-smooth(.017,.026,d)),red,np.clip(1+.06*n2,.8,1.2)); shade(f*(1-smooth(.0068,.0100,d)),.40); put(f*(1-smooth(.0040,.0062,d)),s8(238,230,222))
  for w in(.0775,): put((rd&(y<.98)&(y>.645))*line(a-w-(.010*smooth(.70,.63,y)),.0015)*(np.sin(y*520)>-.1)*.7,s8(232,130,118))
  hm=((rg==1)|(rg==3))&body&(y>.6165)&(x>-.105)&(y<.640)&(a>.047)&(nr[:,1]>-.6); LB[hm]=N('red'); put(hm*1.,red*.80); put(hm*line(y-.6285-.0016*n2,.0042),s8(236,226,216)); shade(hm*line(y-.6375,.0018),.6)
  # --- trousers: one cloth, knee patches, flap, outseam, ribbed cuffs, a sock above the shoe
  lg=(rg==3)&body; tan=M['tan']; top=lg&(y>.21)&(y<.617)&(LB!=N('tan'))&(x>-.112); put(top*1.,tan*.9); LB[top]=N('tan'); tn=(LB==N('tan'))&(lg|(rg==4)); L=np.clip(lum(C)/lum(tan),.48,1.7); C[tn]=(tan*L[:,None])[tn]*.8+C[tn]*.2*0+(tan*L[:,None])[tn]*.2
  C[tn]*=(1+.055*np.sin((y+np.abs(((a*160)%2)-1)*.004)*1500))[tn][:,None]
  ky=.372; kz=.112; kd=poly(a-kz,y-ky,[(-.045,.034),(-.022,.056),(.030,.052),(.046,.030),(.044,-.036),(.022,-.058),(-.026,-.056),(-.046,-.030)]); k=tn&(x>.03)&(nr[:,0]>.10)&(y>.29)&(y<.46); put(k*smooth(-.001,.001,kd),tan*np.array([.74,.71,.67]),np.clip(lum(C)/lum(tan),.62,1.25)); shade(k*line(kd,.0020),.38); shade(k*line(kd+.0055,.0040),.80); put(k*line(kd-.0062,.0013)*(np.sin((a+y)*560)>-.1)*.8,tan*1.7)
  pkt=tn&(a>.150)&(y>.44)&(y<.575); shade(pkt*line(y-.527,.0026),.45); put(pkt*line(y-.5345,.0015)*(np.sin((x+a)*560)>-.1)*.8,tan*1.6); d=np.hypot(x-.045,y-.512); put(pkt*(nr[:,2]*sg>.4)*(1-smooth(.0062,.0085,d)),dark*1.6)
  os=tn&(nr[:,2]*sg>.45)&(y>.205)&(y<.435); shade(os*line(x+.006,.0020),.55); put(os*line(x-.003,.0015)*(np.sin(y*560)>-.1)*.6,tan*1.5)
  ang=np.arctan2(a-.125,x-.01); cf=(rg>=3)&body&(y>.170)&(y<.208); put(cf*1.,tan*.80,(1+.20*np.sign(np.sin(ang*46)))*np.interp(y,[.17,.178,.20,.208],[.6,1,1,.62])); LB[cf]=N('tan')
  sk_=(rg>=3)&body&(y<=.170)&(y>.146)&(((LB==N('tan'))|(LB==1))); put(sk_*1.,white*.70,(1+.10*np.sign(np.sin(ang*60)))*np.interp(y,[.146,.158,.170],[.95,.9,.55])); LB[sk_]=2
  # --- shoes: calmer white, label, eyelets, toe holes, tread
  fo=(rg>=3)&body&(y<.165); pd=fo&(x<.024)&(y>.126)&(LB==2)&~sk_; put(pd*1.,dark*1.1); LB[pd]=N('dark'); wh=fo&(LB==2)&~sk_; C[wh]*=.84; f_=a-.144
  tg=fo&(np.abs(f_)<.033)&(x>.045)&(y>.119)&(nr[:,0]>.15); put(tg*1.,white*.80,np.clip(1+.05*n2,.85,1.15)); shade(tg*line(np.abs(f_)-.031,.0028),.55)
  lx,ly=np.abs(f_)/.0175,np.abs(y-.1405)/.0085; b=np.maximum(lx,ly); put(tg*(1-smooth(1.22,1.34,b)),s8(226,216,206)); put(tg*(1-smooth(.92,1.04,b)),red*1.05); shade(tg*line(b-1.36,.09),.55)
  put(.75*smooth(.170,.190,x)*(fo&(y>.048)&(LB==2)),W_*.84,np.clip(1+.04*n2,.85,1.15)*np.interp(nr[:,1],[0,.8],[.86,1.])); toe=fo&(y>.050)&(nr[:,0]>-.2); shade(toe*line(x-(.178-.9*f_*f_/.05),.0024),.55)
  sd_=fo&(y>.046)&((np.abs(f_)>.030)|(x<.0))&(x<.172); lw=W_*.86; put((sd_&~tg)*1.,lw,np.clip(1+.05*n2,.8,1.15)); LB[sd_&~tg]=2
  panels=[(dark*1.0,[(.030,.04),(.125,.04),(.115,.088),(.085,.100),(.055,.098)]),(red,[(-.09,.04),(.038,.04),(.062,.090),(.048,.129),(-.09,.129)]),(dark*1.35,[(-.09,.129),(.028,.129),(.024,.20),(-.09,.20)]),(red,[(.108,.04),(.158,.04),(.156,.086),(.112,.112),(.078,.160),(.026,.160),(.030,.126),(.062,.116),(.088,.098),(.110,.076)])]
  for col_,pts in panels:
    pd_=poly(x,y,pts); k=sd_&~sk_; dk=col_ is panels[0][0]
    shade(k*line(pd_+.0030,.0030),.62); put(k*smooth(-.0009,.0009,pd_),col_,np.clip(1+.05*n1+(.16*np.sign(np.sin(x*900)*np.sin(y*900)) if dk else .05*n2),.6,1.3)); shade(k*line(pd_,.0013),.42)
    if not dk: put(k*line(pd_-.0052,.0012)*(np.sin((x+y)*620)>-.1)*.75,np.clip(col_*2.0+.06,0,1))
  LB[sd_&~tg&(lum(C)<.4*lum(white))]=N('red')
  for ex_,ey2 in((.052,.142),(.082,.124),(.106,.103),(.128,.087)): d=np.hypot(x-ex_,y-ey2); put(sd_*(1-smooth(.0036,.0048,d)),s8(204,194,184)); shade(sd_*(1-smooth(.0016,.0028,d)),.25)
  # laces: rounded bars over a dark tongue gap, a perforated toe
  lc=fo&(np.abs(f_)<.0315)&(x>.078)&(x<.166)&(y>.056)&(y<.122)&(nr[:,0]+nr[:,1]>.4); q_=((x+.10*np.abs(f_))/.0176)%1-.5; put(lc*1.,W_*np.interp(np.abs(q_),[0,.22,.33,.40,.5],[1.0,.90,.62,.26,.22])[:,None]); shade(lc*line(np.abs(f_)-.0310,.0016),.45)
  hx,hy=((x-.176)/.0088)%1-.5,((f_+.0044*(np.floor((x-.176)/.0088)%2))/.0088)%1-.5; pf=fo&(x>.176)&(x<.2115)&(np.abs(f_)<.026)&(y>.052)&(nr[:,1]>.35); shade(pf*(1-smooth(.13,.22,np.hypot(hx,hy))),.50)
  so=fo&(y<.0445)&(np.abs(nr[:,1])<.8); an=np.arctan2(f_,x-.07); w=np.abs((an*4.2+y*22)%1-.5); C[so]=(s8(214,204,194)*np.interp(y,[0,.010,.022,.040],[.55,.80,.92,.90])[:,None])[so]
  shade(so*(y>.017)*(y<.034)*line(w-.0,.15),.42); shade(so*line(y-.0145,.0028),.35); shade(so*(y<.0130)*(np.sin(an*34)>.35),.42); shade(fo*line(y-.0455,.0026)*(np.abs(nr[:,1])<.8),.45)
  un=fo&(nr[:,1]<-.6)&(y<.03); put(un*1.,s8(112,92,82),np.where(np.abs((x*42+np.abs(f_)*30)%1-.5)<.17,.45,1.)); LB[un]=N('dark')
  # --- hands: one skin from cuff to fingertip, knuckles, nails
  hb=s8(245,162,122); fa=(rg==2)&body&(LB==1)&(y<.68); hd=(capt>=3)&(capt<=5); sh_=np.clip(lum(C)/np.where(hd,lum(s8(244,168,126)),lum(M['skin'])),.55,1.12); 
  al=fa|hd; put(al*1.,hb,sh_); ow=nr[:,2]*sg; put(al*smooth(.60,.50,y)*.45,s8(240,136,104)); 
  fx=[.1555,.13,.1045,.0805]; kn=np.stack([np.exp(-(((x-k)/.0080)**2+((y-.549)/.0062)**2)) for k in fx]).max(0)*(ow>.2)*hd; put(kn*.55,s8(255,190,156)); kd=np.stack([np.exp(-(((x-k)/.0070)**2+((y-.5405)/.0022)**2)) for k in fx]).max(0)*(ow>.2)*hd; shade(kd,.66)
  gap=np.stack([np.exp(-((x-k)/.0022)**2) for k in(.1428,.1172,.0925)]).max(0)*hd*(ow>.1)*smooth(.572,.545,y); shade(gap,.70)
  fi=capt==4; shade(fi*np.exp(-((y-.516)/.0020)**2)*(ow>.1),.68)
  nl=np.stack([np.hypot((x-k-.001)/.0072,(y-.4965)/.0088) for k in fx]).min(0); nl=np.where(fi&(ow>.25),nl,9); th=np.where((capt==5)&(nr[:,0]>.35),np.hypot((z*sg-.262)/.0085,(y-.539)/.0105),9); nl=np.minimum(nl,th); shade(line(nl-1.05,.16),.66); put(1-smooth(.82,.98,nl),s8(255,212,188))
  # --- underarm skins: folds that run into the armpit
  ck=capt==1; fd=.5*np.sin((y*.8+x)*120+1.5*np.sin(y*40))+.4*np.sin((y-x*.8)*85+1); C[ck]=(white*.88*np.clip(1+.12*fd+.04*n2,.7,1.2)[:,None])[ck]
  tk=capt==2; C[tk]=(red*jk[:,None])[tk]; bk=tk&(x<-.100); C[bk]=teal*.8; seam(tk&(x>-.09)); LB[tk]=N('red')
  hd_=(rg<=1)&body&(LB==2)&(y>.88)&(x<.06); shade(hd_*(x<-.05)*line(a-.0,.0022),.55); hf=.6*np.sin((y*1.1-x*.7)*70+2*np.sin(a*30))+.4*np.sin((y+x)*120+a*60); C[hd_]*=np.clip(1+.10*hf,.8,1.12)[hd_][:,None]
  im=np.zeros(cov.shape+(3,),np.float32); im[ys,xs]=np.log(np.maximum(C,1e-3)); cw=cv2.GaussianBlur(cov.astype(np.float32),(0,0),3.5); bl=cv2.GaussianBlur(im,(0,0),3.5)/np.maximum(cw,1e-3)[...,None]; dt_=(im-bl)[ys,xs].mean(1); sh2=(capt==0)&(rg>0); n3=cv2.GaussianBlur(rs.standard_normal(cov.shape),(0,0),1.0); n3=(n3/n3.std())[ys,xs]
  C[sh2]*=np.exp(np.clip(.42*dt_,-.35,.25)+.018*n3)[sh2][:,None]
  # raglan seam stays; cords are plaited, their ends metal
  cd=capt==6; C[cd]=(white*np.where((np.sin(y*430+z*sg*260)>0)==(np.sin(y*430-z*sg*260)>0),1.06,.80)[:,None])[cd]
  tp=capt==7; C[tp]=(s8(170,166,162)*np.interp(y,[.752,.760,.768,.782,.788],[.55,1.25,.8,1.3,.6])[:,None])[tp]
  return C,LB
