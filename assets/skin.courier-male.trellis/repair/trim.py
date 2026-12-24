# Authored detail over the projected paint: hair strands, pack, jacket trims, trousers, shoes, hands, underarm.
from paint import *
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
  fh=(rg==0)&body&(x>.045)&(y>1.255)&(y<1.312)&(a<.112); put(fh*(1-smooth(1.300,1.312,y)),s8(255,210,161)); LB[fh&(y<1.306)]=1
  lk=capt==8; t,s=D['uvp'][lk,:2].T; hn=smooth(-.6,.6,s+.25*np.sin(t*5)); vr=(xs[lk]//(T*(AW//4)))*1.7; st=np.sin(s*7+t*3+vr)*.5+np.sin(s*13-t*4+vr*2)*.35
  C[lk]=M['hair']*(np.interp(t,[0,.35,.75,1],[.62,1.0,1.18,1.12])*np.exp(.24*st)*(1-.38*smooth(.66,.95,np.abs(s))))[:,None]*(1+hn[:,None]*np.array([.16,.06,.02]))
  C[lk]*=np.where((vr>3)[:,None],np.array([.76,.81,.92]),1.); LB[lk]=0
  # ears: a clean rim, a shaded bowl; no specks along the jaw
  sk=(rg==0)&body&(LB==1); jaw=(rg==0)&body&(y>1.095)&(y<1.165)&(x>-.012)&(x<.10)&(a>.03)&((y<1.15)|~hair)|((rg==0)&body&(y>1.095)&(y<1.15)&(x>.015)&(x<.10)&(a>.03)); skin=s8(243,158,122); jaw&=(lum(C)<.62*lum(skin))|(LB==0); put(jaw*1.,skin); LB[jaw]=1
  e_=ear&(LB==1); put(e_*.75,s8(246,164,128)); bowl=np.hypot((x+.018)/.014,(y-1.172)/.021); inn=e_&(x>-.05); put(inn*(1-smooth(.70,1.15,bowl))*.7,s8(190,96,72)); put(inn*np.exp(-((bowl-1.35)/.22)**2)*.5,s8(255,186,150))
  neck=(rg<=1)&body&(LB==1)&(y<1.10); put(neck*.6,s8(226,136,102))
  own=D['uvp'][:,2]*body; W_=M['white']*.55+lum(M['white'])*np.array([1.04,.995,.94])*.45
  # --- pack
  tr=(rg==1)&body; teal=M['teal']; white=W_; red=M['red']; dark=M['dark']; orange=M.get('orange',s8(238,112,42))
  hood=tr&(y>.90)&(x<-.10)&(LB!=N('teal'))&~((np.abs(x+.155)<.035)&(a>.10)&(y<1.005)); hood&=(LB!=2)|(lum(C)<.45*lum(white)); put(hood*1.,white,np.clip(.93+.05*n1,.72,1.05)); LB[hood]=2
  ih=(rg<=1)&body&(y>1.03)&(y<1.10)&(x<0)&np.isin(LB,[N('red'),N('orange'),N('teal')]); put(ih*1.,white*.8); LB[ih]=2
  sd=tr&(x<-.106)&(y<.87)&(a>.085)&(x>-.262)&(nr[:,0]>-.86); tag=(np.abs(x+.157)<.020)&(np.abs(y-.835)<.022)
  px=(x+.188)/.056; py=(y-.706)/.086; pr=(np.abs(px)**5+np.abs(py)**5)**.2
  put(sd&~tag,teal,np.clip(1+.05*n1+.05*n2,.8,1.2)*np.where(pr<1,1.10,.96)); LB[sd]=3+1 if N('teal')==4 else N('teal')
  P_=sd&~tag; shade(P_*line(pr-1.04,.055),.50); shade(P_*(pr<.97)*line(y-.728,.0032),.42); shade(P_*(pr<.97)*line(y-.7335,.004),.82)
  put(P_*(pr<.90)*(pr>.82)*((np.sin((x+y)*620)>-.2)),teal*1.7); put(P_*(pr<.80)*line(y-.7215,.0052),orange); put(P_*(np.abs(px)<.17)*line(y-.708,.012),orange*1.05); shade(P_*(np.abs(px)<.17)*line(y-.695,.0025),.5)
  bt=((rg==1)|(rg==3))&body&(x<-.112)&(y>.605)&(y<.70)&((nr[:,1]<-.45)|(y<.632)); put(bt*1.,teal*.55); LB[bt]=N('teal')
  # --- jacket: clean sides, one strap, snaps, welts, stitches, frayed hem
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
  for sz,sy in((.0645,.991),(.0645,.907),(.0660,.748),(.0745,.633),(-.0610,.991),(-.0610,.907),(-.0635,.770),(-.0720,.633)):
    d=np.hypot(z-sz,y-sy); f=fr&(d<.020); put(f*(1-smooth(.0145,.019,d)),red); shade(f*(1-smooth(.0100,.0135,d)),.42); put(f*(1-smooth(.0072,.0096,d)),s8(232,226,220)); shade(f*line(d-.0050,.0012),.72); put(f*(1-smooth(.0018,.0034,np.hypot(z-sz-.002*0,y-sy-.0028))),s8(255,255,252))
  fq=np.nonzero(fr&(x>.03))[0]; ft=cKDTree(np.c_[a,y][fq]); A,B=[np.r_[pos[fq[ft.query(q)[1]],0],q[1],q[0]] for q in((.112,.703),(.140,.660))]; p3=np.c_[x,y,a]; ab=B-A; tt=np.clip((p3-A)@ab/(ab@ab),0,1); ln=np.array([.112,.703])+np.linspace(0,1,24)[:,None]*np.array([.022,-.034]); lp_=fq[ft.query(ln)[1]]; d=cKDTree(np.c_[pos[lp_,0],ln[:,1],ln[:,0]]).query(p3)[0]; f=fr&(a>.09)&(y<.725)&(y>.637)
  put(f*(1-smooth(.017,.026,d)),red,np.clip(1+.06*n2,.8,1.2)); shade(f*(1-smooth(.0068,.0100,d)),.40); put(f*(1-smooth(.0040,.0062,d)),s8(238,230,222))
  for w in(.0775,): put((rd&(y<.98)&(y>.645))*line(a-w-(.010*smooth(.70,.63,y)),.0015)*(np.sin(y*520)>-.1)*.7,s8(232,130,118))
  hm=((rg==1)|(rg==3))&body&(y>.6165)&(x>-.105)&(y<.640)&(a>.047)&(nr[:,1]>-.6); LB[hm]=N('red'); put(hm*1.,red*.80); put(hm*line(y-.6285-.0016*n2,.0042),s8(236,226,216)); shade(hm*line(y-.6375,.0018),.6)
  # --- trousers: one cloth, knee patches, flap, outseam, ribbed cuffs, a sock above the shoe
  lg=(rg==3)&body; tan=M['tan']; top=lg&(y>.21)&(y<.617)&(LB!=N('tan'))&(x>-.112); put(top*1.,tan*.9); LB[top]=N('tan'); tn=(LB==N('tan'))&(lg|(rg==4)); L=np.clip(lum(C)/lum(tan),.48,1.7); C[tn]=(tan*L[:,None])[tn]*.8+C[tn]*.2*0+(tan*L[:,None])[tn]*.2
  C[tn]*=(1+.055*np.sin((y+np.abs(((a*160)%2)-1)*.004)*1500))[tn][:,None]
  ky=.372; kz=.112; kp=(np.abs((a-kz)/.045)**3.2+np.abs((y-ky)/.052)**3.2)**(1/3.2); k=tn&(x>.035)&(nr[:,0]>.15)&(y>.29)&(y<.46); put(k*(1-smooth(.96,1.02,kp)),tan*np.array([.60,.58,.56]),np.clip(lum(C)/lum(tan),.8,1.15)); shade(k*line(kp-1.01,.035),.50); put(k*line(kp-.88,.025)*(np.sin(np.arctan2(y-ky,a-kz)*44)>-.1)*.8,tan*1.55)
  pkt=tn&(a>.150)&(y>.44)&(y<.575); shade(pkt*line(y-.527,.0026),.45); put(pkt*line(y-.5345,.0015)*(np.sin((x+a)*560)>-.1)*.8,tan*1.6); d=np.hypot(x-.045,y-.512); put(pkt*(nr[:,2]*sg>.4)*(1-smooth(.0062,.0085,d)),dark*1.6)
  os=tn&(nr[:,2]*sg>.45)&(y>.205)&(y<.435); shade(os*line(x+.006,.0020),.55); put(os*line(x-.003,.0015)*(np.sin(y*560)>-.1)*.6,tan*1.5)
  ang=np.arctan2(a-.125,x-.01); cf=(rg>=3)&body&(y>.170)&(y<.208); put(cf*1.,tan*.80,(1+.20*np.sign(np.sin(ang*46)))*np.interp(y,[.17,.178,.20,.208],[.6,1,1,.62])); LB[cf]=N('tan')
  sk_=(rg>=3)&body&(y<=.170)&(y>.146)&(((LB==N('tan'))|(LB==1))); put(sk_*1.,white*.70,(1+.10*np.sign(np.sin(ang*60)))*np.interp(y,[.146,.158,.170],[.95,.9,.55])); LB[sk_]=2
  # --- shoes: calmer white, label, eyelets, toe holes, tread
  fo=(rg>=3)&body&(y<.165); pd=fo&(x<.024)&(y>.126)&(LB==2)&~sk_; put(pd*1.,dark*1.1); LB[pd]=N('dark'); wh=fo&(LB==2)&~sk_; C[wh]*=.84; f_=a-.144
  tg=fo&(np.abs(f_)<.033)&(x>.045)&(y>.119)&(nr[:,0]>.15); put(tg*1.,white*.80,np.clip(1+.05*n2,.85,1.15)); shade(tg*line(np.abs(f_)-.031,.0028),.55)
  lx,ly=np.abs(f_)/.0175,np.abs(y-.1405)/.0085; b=np.maximum(lx,ly); put(tg*(1-smooth(1.22,1.34,b)),s8(226,216,206)); put(tg*(1-smooth(.92,1.04,b)),red*1.05); shade(tg*line(b-1.36,.09),.55)
  put(.75*smooth(.170,.190,x)*(fo&(y>.048)&(LB==2)),W_*.84,np.clip(1+.04*n2,.85,1.15)*np.interp(nr[:,1],[0,.8],[.86,1.])); toe=fo&(y>.050)&(nr[:,0]>-.2); shade(toe*line(x-(.178-.9*f_*f_/.05),.0024),.55)
  rdp=fo&(LB==N('red'))&(nr[:,2]*np.sign(f_)*sg>.35); d=np.minimum(np.hypot(x-.062,y-.128),np.hypot(x-.085,y-.108)); put(rdp*(1-smooth(.0045,.0062,d)),s8(222,214,206)); shade(rdp*(1-smooth(.0016,.0030,d)),.3); put(rdp*line(y-.0585,.0016)*(np.sin(x*560)>-.1)*.8,s8(240,150,136))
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
  # raglan seam stays; cords are plaited, their ends metal
  cd=capt==6; C[cd]=(white*np.where((np.sin(y*430+z*sg*260)>0)==(np.sin(y*430-z*sg*260)>0),1.06,.80)[:,None])[cd]
  tp=capt==7; C[tp]=(s8(170,166,162)*np.interp(y,[.752,.760,.768,.782,.788],[.55,1.25,.8,1.3,.6])[:,None])[tp]
  return C,LB
