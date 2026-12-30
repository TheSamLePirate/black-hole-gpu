// The lighthouses' lights on the sea (Sam, 19 Dec 2026): each lamp's glitter path — Cox and Munk's slopes (the weather's wind), Schlick's
// Fresnel for water, Smith's shadowing —, src/world/lighthouses/glints.ts glintRadiance its reference on the CPU (the same sums).
// The sea a sphere through the sea level under the eye, met analytically; the scene's depth stops the ray only where what it meets
// stands over the sea (land, a ship). Added to the image after the temporal histories (a flash leaves no trail), as the lamps.
struct Params { proj:vec4f, scale:vec4f, depthSize:vec4f, eye:vec4f, up:vec4f, sea:vec4f }
struct Glint { o:vec4f, rgb:vec4f }
@group(0) @binding(0) var<uniform> P:Params;
@group(0) @binding(1) var<storage,read> glints:array<Glint>;
@group(0) @binding(2) var<storage,read> depth:array<f32>;

const SKY_REACH:f32 = 60000.0;
const PI:f32 = 3.14159265;

@vertex fn vs(@builtin(vertex_index) vi:u32)->@builtin(position) vec4f {
  let c=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[vi];
  return vec4f(c,0,1);
}

fn depthAt(q:vec2i)->f32 {
  let c=clamp(q,vec2i(0),vec2i(P.depthSize.xy)-1);
  let z=depth[u32(c.y)*u32(P.depthSize.x)+u32(c.x)]*P.scale.x;
  return select(SKY_REACH,z,z>0.0);
}
// (the depth at a pixel: the nearest of the four about it — an outline, the sea's coarse rows, kept on the safe side)
fn reach(px:vec2f)->f32 {
  let f=px/P.proj.zw*P.depthSize.xy-0.5;
  let i=vec2i(floor(f));
  return min(min(depthAt(i),depthAt(i+vec2i(1,0))),min(depthAt(i+vec2i(0,1)),depthAt(i+vec2i(1,1))));
}
fn smithLambda(mu:f32,m2:f32)->f32 {
  let a=mu/sqrt(m2*max(1.0-mu*mu,1e-9));
  return select((1.0-1.259*a+0.396*a*a)/(3.535*a+2.181*a*a),0.0,a>=1.6);
}

fn dirAt(px:vec2f)->vec3f {
  return normalize(vec3f((px.x/P.proj.z*2.0-1.0)*P.proj.x,(1.0-px.y/P.proj.w*2.0)*P.proj.y,1.0));
}
// (MP13, 29 Dec 2026) the water's own face where the scene's depth has its waves (the near sea's, the open sea's mesh), from three texels;
// w how much of it is taken: whole to 120 m, none past 600 m — a wave under the pixel —, none across an outline
fn waveAt(px:vec2f,up:vec3f)->vec4f {
  let step=P.proj.zw/P.depthSize.xy;
  let i=vec2i(floor(px/step));
  let at=(vec2f(i)+0.5)*step;
  let a=depthAt(i);let b=depthAt(i+vec2i(1,0));let c=depthAt(i+vec2i(0,1));
  if(a>600.0||abs(b-a)>0.08*a||abs(c-a)>0.12*a+0.5){return vec4f(up,0.0);}
  let p=dirAt(at)*a;
  var n=cross(dirAt(at+vec2f(0.0,step.y))*c-p,dirAt(at+vec2f(step.x,0.0))*b-p);
  n=normalize(n+up*1e-9);
  if(dot(n,up)<0.0){n=-n;}
  if(dot(n,up)<0.7){return vec4f(up,0.0);}
  return vec4f(n,1.0-smoothstep(120.0,600.0,a));
}
// a Fresnel lens's light is a sheet: what goes down from it at sin(e), of what goes level (beams.ts BEAM_SIGMA_V), a hundredth strayed
fn sheet(s:f32)->f32 { let e=s/0.0436; return max(exp(-0.5*e*e),0.01); }

@fragment fn fs(@builtin(position) pos:vec4f)->@location(0) vec4f {
  let px=pos.xy;
  let ndc=vec2f(px.x/P.proj.z*2.0-1.0,1.0-px.y/P.proj.w*2.0);
  let d=normalize(vec3f(ndc.x*P.proj.x,ndc.y*P.proj.y,1.0));
  let up=P.up.xyz;let h=P.up.w;let R=P.sea.x;
  let eye=P.eye.xyz;
  // (the sea met: c = 2R·h' + h'², b = (R + h')·(d·up) — no R² summed in f32 —, the near root in its stable form)
  let hp=h+dot(eye,up);
  let du=dot(d,up);
  let b=(R+hp)*du;
  let c=2.0*R*hp+hp*hp;
  let disc=b*b-c;
  if(hp<=0.0||b>=0.0||disc<0.0){return vec4f(0.0);}
  let t=c/(-b+sqrt(disc));
  let tmax=reach(px);
  if(tmax<SKY_REACH&&tmax<t){
    let over=hp+du*tmax+tmax*tmax/(2.0*R);
    if(over>3.0+0.003*tmax){return vec4f(0.0);}
  }
  let Pt=eye+t*d;
  let flat=normalize(up+(Pt+up*h)/R);
  let wave=waveAt(px,flat);
  let n=normalize(mix(flat,wave.xyz,wave.w));
  // (the slopes the depth shows are no longer the statistics': the ripples' share alone)
  let m2=P.sea.y*mix(1.0,0.35,wave.w);
  let v=-d;
  let mv=dot(v,n);
  if(mv<=0.0){return vec4f(0.0);}
  let sigma=P.scale.z;
  let lv=smithLambda(mv,m2);
  var sum=vec3f(0.0);
  let N=u32(P.scale.w);
  for(var i=0u;i<N;i++){
    let g=glints[i];
    let Lv=g.o.xyz-Pt;
    let Rl=length(Lv);
    if(Rl<=1.0){continue;}
    let l=Lv/Rl;
    let ml=dot(l,n);
    if(ml<=0.0){continue;}
    let hs=v+l;
    let hl=length(hs);
    if(hl<=1e-6){continue;}
    let hh=hs/hl;
    let cb=dot(hh,n);
    if(cb<=0.0){continue;}
    let cb2=cb*cb;
    let tan2=(1.0-cb2)/cb2;
    let p=exp(-tan2/m2)/(PI*m2);
    let vh=max(dot(v,hh),0.0);
    let rho=0.02+0.98*pow(1.0-vh,5.0);
    let G=1.0/(1.0+lv+smithLambda(ml,m2));
    let L=rho*(g.o.w*sheet(dot(l,flat))/(Rl*Rl))*p*G*exp(-sigma*(Rl+t))/(4.0*mv*cb2*cb2);
    sum+=g.rgb.rgb*L;
  }
  return vec4f(sum*P.scale.y,0.0);
}
