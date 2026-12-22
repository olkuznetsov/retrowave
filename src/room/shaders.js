// RetroWave Room — GLSL. Distances in metres (geometry is stored in mm and scaled on load).

const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
#define PI 3.14159265
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec3 lin(vec3 c){return c*(c*(c*.305306+.682171)+.012523);}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
`;

export const QUAD_VS = `#version 300 es
out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0,1); }`;

// ---------- the TV signal: our own "broadcast" while idle, the game's canvas when one is running ----------
export const TV_FS = `${COMMON}
in vec2 uv; out vec4 o; uniform sampler2D game; uniform float time, gameMix, snow, power; uniform sampler2D noiseT;
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.));}
// "Night drive": a 256x192 pixel-art broadcast with its own palette
vec3 drive(vec2 u){ vec2 P=floor(vec2(256,192)*u); vec2 p=P/vec2(256,192); float t=floor(time*30.)/30.; float hz=.44; vec3 c; float asp=256./192.;
  if(p.y>hz){ float s=(p.y-hz)/(1.-hz); vec3 a=vec3(1.,.42,.36),b=vec3(.72,.13,.52),d=vec3(.10,.05,.26); float dt=(mod(P.x+P.y,2.)-.5)*.05; float k=floor((s+dt)*9.)/9.; c=k<.35?mix(a,b,k/.35):mix(b,d,min((k-.35)/.5,1.));
    vec2 q=(p-vec2(.5,hz+.17))*vec2(asp,1.); float r=length(q); if(r<.215){ float yy=(q.y+.215)/.43; float gap=mod((q.y+t*.012)*46.,2.); bool cut=q.y<.05&&gap<mix(1.15,.25,clamp((q.y+.215)/.26,0.,1.)); if(!cut)c=mix(vec3(1.,.25,.45),vec3(1.,.88,.35),floor(yy*8.)/8.); }
    if(s>.45){ vec2 g=floor(P/2.); if(h12(g)>.988){ float w=.5+.5*sin(t*(2.+4.*h12(g+3.))+h12(g)*40.); c+=vec3(.7,.75,1.)*w; } }
    for(int i=0;i<2;i++){ float fi=float(i); float x=P.x*(.012+.008*fi)+fi*13.+t*(.05+.1*fi); float m=abs(fract(x)*2.-1.)*.6+abs(fract(x*2.7+.3)*2.-1.)*.28+abs(fract(x*6.1)*2.-1.)*.12; float hh=(.16-.07*fi)*m; if(p.y<hz+hh){ float edge=step(p.y,hz+hh-.012); c=mix(vec3(.55,.2,.75),mix(vec3(.16,.06,.32),vec3(.06,.03,.16),fi),edge); } }
  } else { float z=.10/(hz-p.y+.004); float bend=sin(t*.33)*.35; float cx=.5+bend*(1./(1.+z*2.2)-1.)*-.35*z*.28; float x=(p.x-cx)*z*2.6; float w=z*6.+t*9.; bool band=fract(w*.25)<.5; c=band?vec3(.10,.05,.26):vec3(.07,.035,.20); float gx=abs(fract(x*2.2)-.5); if(gx>.47-.0*z||fract(w*.25)<.04)c=mix(vec3(.85,.18,.75),c,clamp(z*.32,0.,.85));
    float rw=.62; if(abs(x)<rw){ c=band?vec3(.13,.13,.18):vec3(.11,.11,.16); if(abs(x)>rw*.9)c=band?vec3(.95,.92,.9):vec3(.9,.2,.3); if(abs(x)<.018*z+.02&&fract(w*.5)<.5)c=vec3(.95,.9,.5); }
    vec2 cp=(P-vec2(128.+sin(t*.33+.6)*-10.,24.+floor(sin(t*21.)*.7))); vec2 q=abs(cp); // the car
    if(q.x<26.&&cp.y>-10.&&cp.y<12.){ bool body=(cp.y<3.&&q.x<25.)||(cp.y>=3.&&q.x<17.-(cp.y-3.)*.45); if(body){ c=vec3(.10,.55,.62); if(cp.y>=4.&&cp.y<10.&&q.x<14.-(cp.y-3.)*.45)c=vec3(.05,.08,.18); if(cp.y>-3.&&cp.y<2.&&q.x>13.&&q.x<23.)c=vec3(1.,.25,.2); if(cp.y>0.&&cp.y<2.&&q.x<9.)c=vec3(.9); if(cp.y==2.)c=vec3(.35,.85,.88); } if(cp.y<-5.&&cp.y>-11.&&q.x>15.&&q.x<23.)c=vec3(.03); } }
  return c; }
void main(){ vec2 u=uv; float line=floor(u.y*240.); float ft=floor(time*50.);
  float tear=step(.93,h11(floor(u.y*14.)+ft*.37))*snow; u.x+=(h11(line+ft)-.5)*.05*snow+tear*.12;
  vec3 a=gameMix>.99?vec3(0):drive(u); vec3 g=texture(game,vec2(u.x,1.-u.y)).rgb; vec3 c=mix(a,g,gameMix);
  float n=h12(vec2(floor(u.x*300.),line)+ft*vec2(17.3,9.1)); float roll=smoothstep(.0,.06,abs(fract(u.y*.5+time*.7)-.5)); vec3 sn=vec3(n*n*.95)*(.55+.45*roll);
  c=mix(c,sn,smoothstep(.0,1.,snow)); c=pow(max(c,0.),vec3(1.04));
  // switching on: a line that opens up, then settles
  float op=clamp(power*2.2,0.,1.),hx=clamp(power*6.,0.,1.); float yy=abs(uv.y-.5),xx=abs(uv.x-.5); float m=step(xx,.5*hx)*smoothstep(.5*op*op+.004,.5*op*op,yy); c=c*m+vec3(.8,.9,1.)*m*(1.-smoothstep(.0,1.,power))*1.4;
  o=vec4(c,1); }`;

// 9x1 texture: the current colour of every light (0-3 = average of each quarter of the picture, eased over a few frames)
export const LIGHTS_FS = `${COMMON}
in vec2 uv; out vec4 o; uniform sampler2D tv, prev; uniform vec3 lamps[5]; uniform float tvGain, ease;
void main(){ int i=int(gl_FragCoord.x); if(i>3){o=vec4(lamps[i-4],1);return;} vec2 c=vec2(i%2==0?.25:.75,i<2?.75:.25); vec3 s=vec3(0); for(int y=0;y<4;y++)for(int x=0;x<4;x++)s+=lin(textureLod(tv,c+(vec2(x,y)-1.5)*.125,5.).rgb); s=s/16.*tvGain; o=vec4(mix(texelFetch(prev,ivec2(i,0),0).rgb,s,ease),1); }`;

// Both reflection probes under the current light, once per frame
export const PROBE_FS = `${COMMON}
in vec2 uv; out vec4 o; uniform sampler2DArray probes; uniform sampler2D lights; uniform float scale[9];
void main(){ vec3 s=vec3(0); for(int i=0;i<9;i++){ vec3 p=texture(probes,vec3(uv.x,uv.y,float(i))).rgb; p*=p; s+=p*p*scale[i]*texelFetch(lights,ivec2(i,0),0).rgb; } o=vec4(s,1); }`;

export const ROOM_VS = `${COMMON}
layout(location=0) in vec3 aP; layout(location=1) in vec2 aN; layout(location=2) in vec2 aUV; layout(location=3) in vec2 aLM; layout(location=4) in uvec2 aId;
uniform mat4 vp; uniform vec3 lo, ext; uniform float time, purr, tailK; uniform vec3 catPos, headPos; uniform vec4 pose; uniform float fur; uniform int catId, tailId, headId, eyesId; uniform sampler2D lights;
out vec3 P, N, B0; out vec2 U, L; flat out int mat, obj; flat out vec3 lc[9]; invariant gl_Position;
mat3 rotY(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);} mat3 rotX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
void main(){ vec3 p=lo+aP*ext; vec2 e=aN*2.-1.; vec3 n=vec3(e,1.-abs(e.x)-abs(e.y)); if(n.z<0.)n.xy=(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.); n=normalize(n);
  mat=int(aId.x); obj=int(aId.y); B0=p;
  // pose: x = turn, y = nod, z = eyes open 0..1, w = ear twitch. The head is a separate object turning about the skull's centre
  bool head=obj==headId||obj==eyesId;
  if(obj==catId&&fur>=0.&&mat==MFUR){ vec3 q=(p-catPos)*1000.; float len=mix(6.5,3.2,smoothstep(34.,8.,q.y)); len=mix(len,11.,smoothstep(62.,16.,length((q-vec3(-108.,92.,22.))*vec3(1.,.8,.9)))); vec3 comb=vec3(.55,-.55,0.); p+=(n+comb*fur*.62)*fur*len*.001; }
  if(obj==tailId&&fur>=0.&&mat==MFUR) p+=(n+vec3(0.,-.4,0.)*fur)*fur*.0085;
  if(obj==headId&&fur>=0.&&mat==MFUR){ vec3 q=transpose(rotY(HEADRY))*(p-headPos)*1000.; float ear=smoothstep(40.,56.,q.y); float muz=smoothstep(34.,18.,length(q-vec3(0.,-14.,52.))); float cheek=smoothstep(20.,40.,abs(q.x))*smoothstep(10.,-22.,q.y); float eye=smoothstep(20.,13.,length(vec2(abs(q.x)-24.,q.y-3.)))*step(20.,q.z); float len=mix(4.2,1.3,max(muz,max(ear,eye))); len=mix(len,9.5,cheek*(1.-muz)); p+=(n+vec3(0.,-.35,-.15)*fur)*fur*len*.001; }
  if(obj==catId){ float h=p.y-catPos.y; float b=sin(time*(1.35+purr*2.))*.5+.5; float body=smoothstep(-.10,.03,p.x-catPos.x); p.y+=h*(.028+.01*purr)*b*body; p.z+=(p.z-catPos.z)*.02*b*body; p+=purr*.0006*sin(time*160.)*n; }
  if(obj==tailId){ vec3 q=p-catPos; float d=smoothstep(.02,-.20,q.y); float s=sin(time*.9)*.55+sin(time*.37+1.)*.45; p.x+=d*d*(.055*s*(1.-.7*tailK)+.012*sin(time*2.3+q.y*18.))+tailK*.215*smoothstep(.03,-.10,q.y); p.y+=tailK*.05*d; p.z+=d*.012*sin(time*.7); }
  if(head){ mat3 h2w=rotY(HEADRY); vec3 q=transpose(h2w)*(p-headPos), m=transpose(h2w)*n; if(obj==headId){ float e=smoothstep(.040,.085,q.y); float w=q.x>0.?max(pose.w,0.):max(-pose.w,0.); q.xz+=vec2(sign(q.x)*.006,-.010)*e*w; q.z-=e*.004*(1.-pose.z); }
    mat3 r=rotY(pose.x)*rotX(pose.y); p=headPos+h2w*(r*q); n=h2w*(r*m); p.y+=.0022*(sin(time*(1.35+purr*2.))*.5+.5); }
  P=p; N=n; U=aUV; L=aLM; for(int i=0;i<9;i++)lc[i]=texelFetch(lights,ivec2(i,0),0).rgb; gl_Position=vp*vec4(p,1); }`;

export const ROOM_FS = `${COMMON}
in vec3 P, N, B0; in vec2 U, L; flat in int mat, obj; flat in vec3 lc[9]; out vec4 o;
uniform sampler2DArray lms; uniform sampler2D lampLight, probe, tv, art, noiseT, arcT; uniform vec4 mats[72]; uniform vec4 mats2[72]; uniform float lmScale[9];
uniform vec3 cam, probe0, probe1, catPos; uniform float time, hoverK, crtPx, rain, tvOn, fadeIn; uniform int hoverId; uniform vec3 neonA, neonB, scr, headPos, gaze; uniform float fur; uniform vec4 pose; uniform int headId, tailId; uniform vec3 objPos[64];
const vec2 SH=vec2(.280,.210);
float n2(vec2 p){return texture(noiseT,p/256.).r;} float fbm(vec2 p){return n2(p)*.5+n2(p*2.03+7.)*.25+n2(p*4.1+3.)*.15+n2(p*8.2)*.1;}
vec3 tri(vec3 p){return p;}
vec3 bump(vec3 n,float h,float k){ vec3 dx=dFdx(P),dy=dFdy(P); vec3 r1=cross(dy,n),r2=cross(n,dx); float det=dot(dx,r1); vec3 g=(dFdx(h)*r1+dFdy(h)*r2)*sign(det); return normalize(abs(det)*n-g*k+1e-12*n); }
vec2 planar(vec3 p,vec3 n){ vec3 a=abs(n); return a.y>a.x&&a.y>a.z?p.xz:a.x>a.z?p.zy:p.xy; }
vec3 env(vec3 p,vec3 r,float rough,int which){ vec3 c=which==0?probe0:probe1; if(which==0){ vec3 bmin=vec3(-2.4,0.,-1.9),bmax=vec3(2.4,2.6,2.5); vec3 t=max((bmax-p)/r,(bmin-p)/r); float d=min(t.x,min(t.y,t.z)); r=normalize(p+r*d-c); } vec2 u=vec2(atan(r.x,-r.z)/(2.*PI)+.5,acos(clamp(r.y,-1.,1.))/PI); float l=clamp(rough*7.,0.,5.); float m=exp2(l)*.5/128.; u.y=clamp(u.y,m,1.-m)*.5+(which==0?0.:.5); return textureLod(probe,u,l).rgb; }
vec3 wood(vec3 p,vec3 n,vec3 alb,float seed,out float h){ vec2 q=planar(p,n); if(abs(n.x)>.7)q=q.yx; q+=seed*7.3; float w=n2(q*vec2(3.,22.)*2.)*2.; float g=fbm(vec2(q.x*5.+w*.6,q.y*95.+w*3.)); float r=sin((q.y*34.+w*2.2+fbm(q*vec2(6.,30.))*5.)*2.2)*.5+.5; h=g; float pore=smoothstep(.62,.8,n2(vec2(q.x*26.,q.y*620.))); return alb*mix(.62,1.38,g)*mix(.80,1.12,r)*(1.-.28*pore); }
vec4 artT(vec4 r,vec2 u){ return texture(art,mix(r.xy,r.zw,vec2(u.x,1.-u.y))); }
// the view from the window: rain, a distant skyline with lit flats, a tower with a red light
vec3 city(vec3 p,vec3 d){ vec3 c=mix(vec3(.030,.034,.085),vec3(.008,.012,.040),smoothstep(-.05,.5,d.y)); c+=vec3(.10,.035,.09)*exp(-max(d.y+.02,0.)*7.); float ang=d.z/max(-d.x,.05); 
  for(int i=0;i<3;i++){ float fi=float(i); float sc=mix(5.,11.,fi/2.); float x=ang*sc+fi*17.3+p.z*(.35-.15*fi); float id=floor(x),f=fract(x); float hh=(.05+.30*h11(id+fi*31.)*h11(id*1.7+fi))*(1.25-fi*.42); float y=d.y+.11-.03*fi; if(y<hh&&f>.03){ vec3 b=mix(vec3(.018,.020,.050),vec3(.006,.007,.020),fi/2.); vec2 wv=vec2(f*8.,y*mix(58.,95.,fi/2.)); vec2 wi=floor(wv); vec2 wf=fract(wv); float on=step(.66,h12(wi+id*9.1+fi*57.)); float tw=step(.02,h12(wi+id+floor(time*.13+h12(wi)*9.))); if(wi.x>0.&&wi.x<7.)b+=on*tw*step(.2,wf.x)*step(.3,wf.y)*mix(vec3(1.,.62,.25),vec3(.45,.7,1.),step(.8,h12(wi+3.)))*(.16+.12*fi); c=b; } }
  return c; }
vec3 windowC(vec3 p,vec3 v){ vec2 q=vec2(-p.z,p.y); vec3 d=v; vec2 off=vec2(0); float drops=0.; for(int k=0;k<2;k++){ float s=k==0?16.:28.; vec2 g=q*vec2(s,s*.45); float col=floor(g.x); float sp=.25+.5*h11(col+float(k)*9.); g.y+=time*sp+h11(col)*9.; vec2 id=floor(g),f=fract(g)-.5; vec2 rnd=h22(id+float(k)*5.); vec2 c=vec2((rnd.x-.5)*.6+sin(g.y*3.+rnd.y*6.)*.07,(rnd.y-.5)*.5); vec2 e=(f-c)*vec2(1.,2.2); float r=length(e); float a=smoothstep(.16,.05,r)*step(.35,rnd.y); off+=e*a*2.4; drops+=a; float trail=smoothstep(.07,.0,abs(f.x-c.x))*smoothstep(-.1,.5,f.y-c.y)*step(.35,rnd.y); off.x+=(f.x-c.x)*trail*1.1; }
  d.z+=off.x*.5; d.y-=off.y*.5; vec3 c=city(p,normalize(d)); float st=smoothstep(.985,1.,n2(vec2(q.x*420.+q.y*30.,q.y*14.+time*26.))); return c*(1.+drops*.6)+st*.02; }
vec3 lcd(vec2 u,int id){ vec2 g=floor(u*vec2(80.,72.)); vec2 p=g/vec2(80.,72.); float t=floor(time*12.)/12.; float s; float ground=.22+.06*floor(sin(floor((g.x+t*14.)/9.)*1.7)*2.); s=p.y<ground?.9:.12; if(p.y<ground&&p.y>ground-.045)s=.6; float cl=step(.62,n2(vec2((g.x+t*4.)*.55,g.y*1.5+40.)))*step(.6,p.y); s=max(s,cl*.38); vec2 hero=g-vec2(24.,16.+floor(ground*0.)+floor(abs(sin(t*3.2))*13.)+4.); if(abs(hero.x)<3.&&abs(hero.y)<4.)s=.98; if(abs(hero.x-1.)<1.&&abs(hero.y-1.)<1.)s=.1; float star=step(.93,h12(floor((g+vec2(t*20.,0.))/6.)))*step(.3,p.y); vec2 sf=mod(g+vec2(t*20.,0.),6.); if(star>0.&&sf.x>1.&&sf.x<4.&&sf.y>1.&&sf.y<4.)s=.7; s=floor(s*4.)/3.; vec3 a,b; if(id==0){a=vec3(.32,.38,.06);b=vec3(.03,.09,.04);}else if(id==1){a=vec3(.55,.80,.95);b=vec3(.12,.05,.25);}else{a=vec3(.95,.70,.45);b=vec3(.10,.08,.35);} vec2 f=fract(u*vec2(80.,72.)); float w=clamp(1.-fwidth(u.x*80.)*1.6,0.,1.); return mix(a,b,clamp(s,0.,1.))*(1.-.25*w*(step(.85,f.x)+step(.85,f.y))); }
vec3 crt(vec2 u){ vec2 px=vec2(dFdx(u.x),dFdy(u.y)); float lines=240.; float fw=fwidth(u.y)*lines; float lod=max(0.,log2(max(fwidth(u.x)*640.,fwidth(u.y)*480.))); vec3 c=lin(textureLod(tv,u,lod).rgb); vec3 soft=lin(textureLod(tv,u,lod+1.8).rgb), halo=lin(textureLod(tv,u,4.).rgb);
  c=mix(c,soft,.28)+halo*.10; float y=u.y*lines; float d=abs(fract(y)-.5); float b=lum(c); float beam=exp(-d*d*mix(17.,6.5,clamp(b,0.,1.))); float vis=clamp(1.25-fw*1.7,0.,1.); c*=mix(1.,beam*1.55,vis);
  float mx=u.x*640.; float mfw=fwidth(mx); vec3 msk=.5+.5*cos((mx+vec3(0.,.333,.667))*2.*PI); c*=mix(vec3(1.),.45+1.1*msk,clamp(1.2-mfw*2.2,0.,1.)*.75); return c; }
void main(){ vec4 m=mats[mat], m2=mats2[mat]; vec3 alb=m.rgb, n=normalize(N), V=normalize(cam-P); if(dot(n,V)<0.&&dot(normalize(cross(dFdx(P),dFdy(P))),V)*0.<1.) n=normalize(n+V*(-dot(n,V)+.02)); float rough=m.a, f0=m2.x; int pat=int(m2.y+.5); vec3 emi=vec3(0); vec3 ng=n; vec3 lp=P-objPos[obj]; float h=0.; float specK=1., lidK=0.;
  if(pat==1){ float seed=floor(P.x*1.7+3.)*0.+float(obj); if(mat==MWALD){ vec3 q=lp; seed=floor(P.x/.376+.5); } alb=wood(mat==MWALD?P.zyx:P,n,alb,seed,h); rough=mix(rough*1.15,rough*.8,h); n=bump(n,h,.0009); }
  else if(pat==2){ float bw=.118; float bx=P.x/bw; float id=floor(bx); float z=P.z+h11(id)*3.; float bl=1.35; float jd=floor(z/bl); float r=h12(vec2(id,jd)); vec2 q=vec2(z*4.+r*30.,(P.x+r*3.)*70.); float g=fbm(q); float w=sin((P.x*46.+n2(vec2(z*3.+r*50.,P.x*22.))*4.)*3.)*.5+.5; alb*=mix(.55,1.45,g)*mix(.82,1.1,w)*mix(.72,1.25,r); float gx=min(fract(bx),1.-fract(bx))*bw, gz=min(fract(z/bl),1.-fract(z/bl))*bl; float gap=smoothstep(.0005,.0022,min(gx,gz)); float gv=clamp(1.5-fwidth(P.x)*260.,0.,1.); alb*=mix(1.,mix(.25,1.,gap),max(gv,.25)); rough=mix(.20,.40,fbm(P.xz*5.+r*9.))+.06*g; h=g*.5; n=bump(n,h,.0005); n=normalize(n+vec3((r-.5)*.012,0.,(h11(r*91.)-.5)*.012)); }
  else if(pat==3){ vec2 q=planar(P,n); h=fbm(q*46.)*.6+n2(q*240.)*.4; alb*=.93+.14*fbm(q*3.); n=bump(n,h,.0010); }
  else if(pat==4){ vec2 q=planar(lp,ng)*mix(1.,1.,1.); vec2 w=q*520.; float fz=clamp(1.4-fwidth(w.x)*.5,0.,1.); float weave=sin(w.x)*sin(w.y)*.5+.5; h=weave*fz; alb*=mix(1.,.72+.5*weave,fz)*(.86+.28*fbm(q*9.)); n=bump(n,h,.0005); float rim=pow(1.-max(dot(n,V),0.),3.); alb+=rim*alb*.8; }
  else if(pat==5){ vec2 q=P.xz-vec2(0.,.12); vec2 a=abs(q)-vec2(1.25,.82)+.10; float d=length(max(a,0.))+min(max(a.x,a.y),0.)-.10; float s=-d; vec3 c0=vec3(.055,.035,.105),c1=vec3(.62,.13,.10),c2=vec3(.78,.36,.08),c3=vec3(.72,.58,.36),c4=vec3(.05,.26,.28); float wob=(n2(q*60.)-.5)*.008; s+=wob; vec3 c=c0; if(s>.05)c=c3; if(s>.075)c=c0; if(s>.16)c=c1; if(s>.215)c=c2; if(s>.27)c=c3; if(s>.325)c=c4; if(s>.38)c=c0; vec2 g=q/.30; float dots=length(fract(g+vec2(.5*mod(floor(g.y),2.),0.))-.5); if(s>.46&&dots<.13)c=c2*.8; float wool=n2(P.xz*900.)*.6+n2(P.xz*330.)*.4; alb=c*(.55+.8*wool)*.8; h=wool; n=bump(n,h,.0022); }
  else if(pat==6){ // ginger tabby. c: millimetres in the part's own space
     vec3 c; bool hd=obj==headId, tl=obj==tailId; if(hd){ vec3 q=(B0-headPos)*1000.; float r=HEADRY; c=vec3(cos(r)*q.x-sin(r)*q.z,q.y,sin(r)*q.x+cos(r)*q.z); } else { vec3 q=(B0-catPos)*1000.; float r=radians(-10.); c=vec3(cos(-r)*q.x+sin(-r)*q.z,q.y,-sin(-r)*q.x+cos(-r)*q.z); }
     float wob=(n2(c.xy*.06+3.)-.5)*30.+(n2(c.zy*.07)-.5)*18.+(n2(c.xy*.3)-.5)*5.; float st=0., cream=0.;
     if(hd){ float a=abs(c.x+wob*.08); st=smoothstep(.25,.8,sin(a*.40+.6)*.5+.5)*smoothstep(13.,26.,c.y)*smoothstep(60.,40.,c.y); float ck=smoothstep(.35,.8,sin((c.y+a*.42+wob*.1)*.34)*.5+.5)*smoothstep(31.,43.,a)*smoothstep(16.,4.,c.y); st=max(st,ck*.85); st=max(st,smoothstep(6.,2.,abs(c.y-6.-(a-34.)*.18))*smoothstep(33.,38.,a)*smoothstep(56.,50.,a)*.9);
       cream=smoothstep(27.,14.,length((c-vec3(0.,-23.,50.))*vec3(.82,1.05,.7))); cream=max(cream,smoothstep(24.,17.,length((vec2(a-24.,c.y-4.))*vec2(.85,1.)))*step(24.,c.z)*.75); cream=max(cream,smoothstep(-26.,-40.,c.y)); }
     else if(tl){ float s=c.y<10.?c.y:c.x*-.8+c.z*.9; st=smoothstep(.35,.7,sin((s+wob*.25)*.17)*.5+.5); if(c.y<-178.)st=1.; }
     else { float back=smoothstep(26.,96.,c.y); st=smoothstep(.30,.74,sin((c.x+wob-abs(c.z)*.10+c.y*.10)*.150)*.5+.5)*back*smoothstep(-104.,-74.,c.x); st=max(st,smoothstep(17.,7.,abs(c.z+wob*.12))*smoothstep(130.,150.,c.y)); if(c.y<46.)st=max(st,smoothstep(.45,.75,sin((c.x+wob*.3)*.21)*.5+.5)*.8*smoothstep(8.,20.,c.y)); cream=smoothstep(52.,24.,length((c-vec3(-122.,78.,14.))*vec3(1.,.72,.85))); cream=max(cream,smoothstep(24.,12.,c.y)*step(c.x,-140.)); cream=max(cream,smoothstep(24.,12.,c.y)*smoothstep(48.,34.,c.x)*step(10.,c.x)*step(60.,c.z)); }
     alb=mix(alb*vec3(1.22,1.12,1.0),alb*vec3(.50,.36,.27),st*.9); alb=mix(alb,vec3(.74,.63,.50),cream*.92); if(hd&&c.y>34.&&c.z>-4.&&dot(ng,vec3(0.,0.,1.))>.35)alb=mix(alb,vec3(.55,.30,.24),.55);
     vec2 fq=hd?c.xy:vec2(dot(c,vec3(.9,.25,.4)),dot(c,vec3(-.2,.8,.5))); float tone=n2(fq*.45)*.5+n2(fq*vec2(.8,2.6)+9.)*.5; alb*=.80+.40*tone; specK=.12;
     if(fur>0.){ // one shell of the coat: keep the hairs tall enough to reach it. Hairs get coarser with distance, so they never shimmer
       float px=length(fwidth(B0))*1000.; float cell=1.05*exp2(max(0.,floor(log2(max(px*1.5,1e-3)/1.05)+1.))); vec3 g=mat3(.36,.48,-.80,-.80,.60,0.,.48,.64,.60)*(c+(vec3(n2(c.xy*.9),n2(c.yz*.9+5.),n2(c.zx*.9+9.))-.5)*2.4)/cell; vec3 id=floor(g); vec3 f=fract(g)-.5; float h1=h12(id.xy+id.z*17.3), h2=h12(id.zy*1.7+id.x*5.1); vec3 off=vec3(h1,h2,fract(h1*7.7+h2))-.5; vec3 e=f-off*.6; vec3 nl=mat3(.36,.48,-.80,-.80,.60,0.,.48,.64,.60)*ng; e-=nl*dot(e,nl); float tall=.42+.58*h1; float rad=.62*(1.-fur/tall); if(fur>tall||length(e)>max(rad,.10)) discard; }
     float depth=max(fur,0.); alb*=mix(.46,1.16,depth)*(fur>0.?1.:.9); float rim=pow(1.-clamp(dot(ng,V),0.,1.),2.2); alb+=rim*vec3(.30,.20,.12)*depth; n=normalize(ng+V*.12); }
  else if(pat==26){ // the eye: slit pupil that follows you, a wet highlight
     vec2 e=vec2(U.x*2.-1.,U.y*2.-1.); vec2 q=e*vec2(1.15,1.05)-gaze.xy; float r=length(q); float slit=length(q*vec2(mix(2.6,1.25,gaze.z),.82)); float iris=smoothstep(.98,.90,r); vec3 col1=mix(vec3(.62,.60,.10),vec3(.20,.42,.10),smoothstep(.25,.9,r)); col1*=.75+.5*n2(vec2(atan(q.y,q.x)*22.,r*5.)); alb=mix(vec3(.02,.016,.012),col1,iris); alb*=smoothstep(.50,.62,slit)*.97+.03; alb*=smoothstep(1.35,1.0,length(e)); rough=.05; emi=alb*.10;
     float o1=pose.z, arc=e.x*e.x; float up=mix(-.42,1.25,o1)-arc*mix(-.22,.55,o1), lo1=mix(-.42,-1.2,o1)+arc*mix(.22,.35,o1); float inside=min(up-e.y,e.y-lo1); float lid=1.-smoothstep(0.,.05,inside);
     float hair=n2(vec2(e.x*46.,e.y*14.+7.))*.5+n2(vec2(e.x*90.,e.y*30.))*.5; vec3 fc=mix(vec3(.62,.40,.24),vec3(.46,.20,.07),smoothstep(-.2,.9,e.y))*(.55+.75*hair); fc=mix(fc,vec3(.05,.03,.025),smoothstep(.13,.03,abs(inside+.02))*.9);
     alb=mix(alb,fc,lid); emi*=1.-lid; rough=mix(rough,.95,lid); specK=1.-lid*.9; lidK=lid; }
  else if(pat==7){ float x=abs(U.x*2.-1.); float v=U.y; float vein=smoothstep(.09,.0,abs(fract(v*9.-x*1.7)-.5)*(.5+x)); float mid=smoothstep(.06,.0,x); alb*=.75+.6*n2(vec2(v*30.,x*20.)); alb=mix(alb,alb*2.1+vec3(.02,.03,0.),max(vein*.35,mid*.7)); h=vein; n=bump(n,-max(vein*.5,mid),.0014); }
  else if(pat==16){ vec2 q=planar(P,ng); h=n2(q*2600.)*.6+n2(q*900.)*.4; float fz=clamp(1.5-fwidth(q.x)*1800.,0.,1.); n=bump(n,h*fz,.00012); rough+=.06*(h-.5); alb*=.97+.06*fbm(q*20.); }
  else if(pat==18){ vec4 a=artT(vec4(0.,0.,.25,.6667),U); alb=lin(a.rgb)*.82; if(obj!=0&&P.y<.6)rough=.35; }
  else if(pat==19){ alb=lin(artT(vec4(.25,0.,.5,.6667),U).rgb)*.82; }
  else if(pat==20){ alb=lin(artT(vec4(.5,0.,.75,.6667),U).rgb)*.82; }
  else if(pat==21){ float s=float(obj)*3.1+floor(m.r*97.); float e=fract(U.y*1.); vec3 b=vec3(.75,.68,.55); if(e>.70&&e<.86)alb=mix(alb,b,.85); if(e>.12&&e<.16)alb=b*.8; if(e>.18&&e<.20)alb=b*.8; float g=step(.35,n2(vec2(U.x*14.+s*9.,floor(e*40.)*5.))); if(e>.74&&e<.82&&U.x>.15&&U.x<.85)alb=mix(alb,vec3(.05),g*.8); if(e>.28&&e<.62){ vec2 q=vec2(U.x,(e-.28)/.34)*2.-1.; float r=length(q); alb=mix(alb,mix(alb*2.2,vec3(.9,.5,.2),step(.5,fract(r*3.+s))),step(r,.8)*.7); } }
  else if(pat==22){ if(abs(ng.y)<.95){ float s=.5+.5*sin(P.y*0.); float r=radians(-38.); vec2 q=vec2(sin(r)*lp.x*-1.+cos(r)*lp.z,lp.y); q=vec2(lp.x*-sin(r)+lp.z*cos(r),lp.y); vec3 c=alb; float d=q.y-q.x*1.6; float k=(d-.55)/.085; if(k>0.&&k<4.){ int i=int(k); c=i==0?vec3(.62,.05,.22):i==1?vec3(.75,.25,.05):i==2?vec3(.75,.55,.12):vec3(.04,.38,.42); c*=smoothstep(0.,.06,fract(k))*smoothstep(1.,.94,fract(k))*.9+.1; } alb=c; } }
  vec3 E=vec3(0); float tvW=0.; vec3 c0=vec3(scr.xy+vec2(0.),scr.z); vec3 toTV=c0-P; float dTV=length(toTV); vec3 lt=toTV/dTV; float kTV=1.; { float a=dot(ng,lt),b=dot(n,lt); kTV=clamp((b+.25)/(max(a,0.)+.25),.45,1.7); }
  for(int i=0;i<4;i++){ vec3 e=texture(lms,vec3(L,float(i))).rgb; e*=e*lmScale[i]; tvW+=lum(e); E+=e*kTV*lc[i]; } E+=texture(lampLight,L).rgb;
  if(obj==hoverId) E+=hoverK*(.012+.16*pow(1.-max(dot(n,V),0.),2.))*vec3(.6,.85,1.);
  bool metal=f0>.3; vec3 F0=metal?alb*1.4:vec3(f0); float nv=max(dot(n,V),0.); vec3 F=F0+(max(vec3(1.-rough),F0)-F0)*pow(1.-nv,5.); vec3 col=alb*E*(metal?.25:1.); vec3 R=reflect(-V,n);
  if(pat!=9){ // glossy light: the room from the probe, the TV picture itself traced exactly
    float ao=clamp(lum(E)*6.+.15,0.,1.); vec3 s=env(P,R,rough,0)*ao; float zs=scr.z; if(R.z<-.02&&P.z>zs+.03){ float t=(zs-P.z)/R.z; vec2 q=(P.xy+R.xy*t-scr.xy); float blur=(rough*rough*1.7+.008)*t; vec2 a=smoothstep(SH+blur,SH-blur*.8,abs(q)); float cl=max(-R.z,0.); float ex=max(dot(ng,lt),0.)*max(lt.z*-1.,0.)*.2352/(PI*dTV*dTV); float occ=clamp(tvW/(ex*.62+1e-5),0.,1.); vec3 pic=lin(textureLod(tv,q/SH*.5+.5,clamp(log2(blur*900.),0.,7.)).rgb); s+=pic*3.4*a.x*a.y*occ*cl*min(1.,.05/(blur*blur*4.+.045)); } col+=s*F*specK; }
  if(pat==9){ vec3 pic=crt(U)*2.3; float edge=smoothstep(0.,.012,U.x)*smoothstep(0.,.012,1.-U.x)*smoothstep(0.,.015,U.y)*smoothstep(0.,.015,1.-U.y); float fr=.04+.55*pow(1.-nv,5.); vec3 rr=env(P,R,.02,1); col=pic*edge*tvOn+vec3(.0035,.004,.0045)+rr*fr+alb*E*.5; }
  else if(pat==10||pat==11){ vec3 c=pat==10?neonA:neonB; float w=pow(nv,1.5); col=c*(.55+.75*w)+vec3(lum(c))*w*w*.35+col*.25; }
  else if(pat==12){ vec3 c=lc[6]; float t=clamp((P.y-1.42)/.27,0.,1.); col+=c*(mat==13?2.4:(.36+.5*exp(-pow((t-.42)*2.2,2.)))*(.94+.06*sin(atan(lp.z,lp.x)*90.))); }
  else if(pat==13){ col=windowC(P,-V)*(.9)+env(P,R,.03,0)*(.03+.4*pow(1.-nv,5.)); }
  else if(pat==14){ int id=objPos[obj].y<1.?3:(U.x>-1.?0:0); vec3 c; if(obj==LCD0)c=lcd(U,0);else if(obj==LCD1)c=lcd(U,1);else if(obj==LCD2)c=lcd(U,2);else{ vec2 g=floor(U*vec2(48.,7.)); float bar=step(g.y/7.,.15+.8*n2(vec2(floor(g.x/2.)*9.,floor(time*8.)*3.))*(.4+.6*lum(lc[0]+lc[1]))); c=vec3(.15,.95,.75)*bar*step(.5,mod(g.x,2.))*step(.2,fract(U.y*7.)); c=c*.6+.01; } col=c*(obj==LCD0?.10:.20)+col*.6; }
  else if(pat==15){ col=(mat==MLEDR?vec3(3.,.12,.05):vec3(.2,2.4,.35))*(.4+.6*nv); }
  else if(pat==17){ float a=lp.y; vec3 rd=-V; vec3 q=lp; float acc=0.; float g=0.; for(int i=0;i<14;i++){ q+=rd*.0075; if(length(q.xz)>.052)break; float f=0.; for(int k=0;k<5;k++){ float fk=float(k); float ph=fract(time*(.021+.006*fk)+fk*.217); float y=.092+.15*(.5-.5*cos(ph*2.*PI)); vec3 c=vec3(.012*sin(time*.21+fk*2.1),y,.012*cos(time*.17+fk*1.3)); float r=.0135+.006*sin(fk*3.+1.); vec3 e=(q-c)*vec3(1.,.82+.2*sin(time*.4+fk),1.); f+=r*r/dot(e,e); } f+=.00030/max((a*0.+q.y-.078)*(q.y-.078),2e-5); float s=smoothstep(.95,1.25,f); acc=max(acc,s*(1.-float(i)*.03)); g+=min(f,1.)*.03; } float up=clamp((.262-a)/.18,0.,1.); vec3 liq=vec3(.55,.07,.16)*(.10+.75*up*up)+g*vec3(.5,.12,.06); vec3 wax=mix(vec3(1.,.26,.05),vec3(1.,.62,.16),up); col=(mix(liq,wax*(.5+1.1*up),acc))*2.0*lum(lc[8])+env(P,R,.03,0)*(.04+.6*pow(1.-nv,5.)); }
  else if(pat==23){ vec2 u=vec2(U.x,1.-U.y); vec2 rs=vec2(176.,132.); vec2 q=u*rs; vec2 fw=max(fwidth(q),1e-4); vec3 c=lin(texture(arcT,mix(u,(floor(q)+.5)/rs,clamp(1.6-max(fw.x,fw.y)*1.2,0.,1.))).rgb); float ln=.70+.30*cos((q.y-.5)*2.*PI); c*=mix(1.,ln*1.35,clamp(1.3-fw.y*2.2,0.,1.)); vec2 vg=u*(1.-u); c*=smoothstep(0.,.012,vg.x)*smoothstep(0.,.012,vg.y); col=c*1.15+lin(textureLod(arcT,u,3.).rgb)*.10+env(P,R,.03,0)*(.03+.5*pow(1.-nv,5.))+.002; }
  else if(pat==25){ vec3 c=m.b>0.&&mat==MSTR2?vec3(.12,.76,1.):vec3(.65,.81,1.); col=c*3.2; }
  else if(pat==24){ vec4 a=artT(vec4(.75,0.,1.,.125),U); col=lin(a.rgb)*(1.15+.05*sin(time*50.))*.9; }
  if(pat==26) col+=emi+vec3(1.)*pow(max(dot(reflect(-V,n),normalize(vec3(-.35,.75,.55))),0.),420.)*1.6*(1.-lidK);
  o=vec4(max(col,0.)*fadeIn,1); }`;

// First pass: depth only, so the costly shader below runs once per pixel, for the surface you actually see
export const DEPTH_FS = `#version 300 es
precision lowp float; void main(){}`;

// The five layers of lamps (neon, neon, lamp, window, fixed lights) folded into one; redrawn a strip at a time, only when a lamp changes
export const FOLD_FS = `${COMMON}
in vec2 uv; out vec4 o; uniform sampler2DArray lms; uniform vec3 lamps[5]; uniform float scale[9];
void main(){ ivec2 q=ivec2(gl_FragCoord.xy); vec3 s=vec3(0); for(int i=4;i<9;i++){ vec3 e=texelFetch(lms,ivec3(q,i),0).rgb; s+=e*e*scale[i]*lamps[i-4]; } o=vec4(s,1); }`;

export const DUST_VS = `${COMMON}
uniform mat4 vp; uniform float time, px; uniform sampler2D lights; uniform vec3 scr; out vec4 c; out float bl;
void main(){ float i=float(gl_VertexID); vec3 r=vec3(h11(i+1.),h11(i+57.),h11(i+113.)); vec3 p=vec3(mix(-1.7,1.7,r.x),mix(.35,2.1,fract(r.y+time*.004*(r.z-.35))),mix(-1.35,1.6,r.z)); p+=.06*vec3(sin(time*.23+i),sin(time*.31+i*2.),cos(time*.19+i*3.)); vec3 d=p-scr; float l=length(d); float cone=smoothstep(.15,.8,d.z/l); vec3 e=(texelFetch(lights,ivec2(0),0).rgb+texelFetch(lights,ivec2(1,0),0).rgb+texelFetch(lights,ivec2(2,0),0).rgb+texelFetch(lights,ivec2(3,0),0).rgb)*.25*cone*.30/(l*l+.25)+texelFetch(lights,ivec2(6,0),0).rgb*.012; gl_Position=vp*vec4(p,1); float s=px*(.0011+.0016*r.x)/gl_Position.w; gl_PointSize=clamp(s,1.2,26.); bl=s; c=vec4(e*(.35+.65*sin(time*.6+i*7.)*sin(time*.6+i*7.))*clamp(s/1.6,.15,1.)*min(1.,5./max(s,5.)),1); }`;
export const DUST_FS = `${COMMON}
in vec4 c; in float bl; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; o=vec4(c.rgb*smoothstep(1.,.2,d),0.); }`;

export const DOWN_FS = `${COMMON}
in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 d){ vec3 c=texture(t,uv+d*px).rgb; if(first>0.){ c=min(c,vec3(30.)); c/=1.+lum(c)*.12; } return c; }
void main(){ vec3 a=s(vec2(0))*.125; a+=(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125; a+=(s(vec2(0,-2))+s(vec2(0,2))+s(vec2(-2,0))+s(vec2(2,0)))*.0625; a+=(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125; o=vec4(a,1); }`;
export const UP_FS = `${COMMON}
in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float k;
void main(){ vec3 a=texture(t,uv).rgb*4.; a+=(texture(t,uv+vec2(px.x,0)).rgb+texture(t,uv-vec2(px.x,0)).rgb+texture(t,uv+vec2(0,px.y)).rgb+texture(t,uv-vec2(0,px.y)).rgb)*2.; a+=texture(t,uv+px).rgb+texture(t,uv-px).rgb+texture(t,uv+vec2(px.x,-px.y)).rgb+texture(t,uv+vec2(-px.x,px.y)).rgb; o=vec4(a/16.*k,1); }`;
export const FINAL_FS = `${COMMON}
in vec2 uv; out vec4 o; uniform sampler2D hdr, bloom; uniform float time, ev, bloomK, asp;
vec3 agx(vec3 c){ // AgX (Troy Sobotka), Benjamin Wrensch's polynomial fit
  c=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104)*c; c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.,1.); vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
  float l=lum(c); c=pow(max(c,0.),vec3(1.18)); c=l*0.+mix(vec3(lum(c)),c,1.32); c=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116)*c; return clamp(c,0.,1.); }
void main(){ vec2 d=uv-.5; float r2=dot(d*vec2(asp,1.),d*vec2(asp,1.)); vec2 ca=d*min(r2,.4)*.0032; vec3 c=vec3(texture(hdr,uv+ca).r,texture(hdr,uv).g,texture(hdr,uv-ca).b); c=mix(c,texture(bloom,uv).rgb,bloomK); c*=ev*mix(1.,.62,smoothstep(.12,1.3,r2)); c=agx(c); float g=h12(gl_FragCoord.xy+fract(time)*vec2(311.,173.))-.5; c+=g*.028*(1.-.6*lum(c)); o=vec4(c+(h12(gl_FragCoord.yx+7.)-.5)/255.,1); }`;
