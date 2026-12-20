// The lighthouses' lights on the sea (Sam, 19 Dec 2026): each lamp's glitter path, src/world/lighthouses/glints.ts glintRadiance its
// statistical reference on the CPU (Cox and Munk's slopes from the weather's wind, Schlick's Fresnel, Smith's shadowing).
// The sea a sphere through the sea level under the eye, met analytically; the scene's depth stops the ray only where what it meets
// stands over the sea (land, a ship). Added to the image after the temporal histories (a flash leaves no trail), as the lamps.
// (Sam, 20 Dec 2026: « c'est juste une tache blanche, pas une vraie réflexion »): where the sea's FFT waves are drawn (sea/fft-gpu.ts,
// the tracer's seaWavesFft — the same texture, the same axes and clock), each pixel's facet is the waves' own: the slopes the cascades
// resolve at the pixel's footprint tilt the normal, those they do not (LEAN's variance, the tail finer than them) spread its
// lobe — the path broken into the glints of the facets turned to the lamp, dark water between. The statistical path first, its
// waves read only where it shows (a few pixels: the cost is the path's). Without the waves (the FFT off): the statistical path.
struct Params {
  proj:vec4f, scale:vec4f, depthSize:vec4f, eye:vec4f, up:vec4f, sea:vec4f,
  // (the waves: their axes in the camera's [tu, its weight m], [tc, the cascades computed], [the anchor's offsets, Cox–Munk's along
  // and across], the cascades' periods [m], their anchors' offsets (P.seafft[4], [5]))
  wu:vec4f, wc:vec4f, off:vec4f, per:vec4f, a4:vec4f, a5:vec4f,
}
struct Glint { o:vec4f, rgb:vec4f }
@group(0) @binding(0) var<uniform> P:Params;
@group(0) @binding(1) var<storage,read> glints:array<Glint>;
@group(0) @binding(2) var<storage,read> depth:array<f32>;
@group(0) @binding(3) var seaFft:texture_2d_array<f32>;
@group(0) @binding(4) var seaSamp:sampler;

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
// (a cascade's coordinates for x on the sea's anchored axes [m] — trace.wgsl seaUv)
// (the sea's slopes are peaked, their tails heavier than a Gaussian's — Cox and Munk's kurtosis: a mixture of two Gaussians of the
// same variance, nine tenths narrowed to 0.8 and one tenth widened to 2.8. The steep facets of the tail catch a lamp seen aside: the
// path ends in scattered sparks, not on a Gaussian's edge — Sam, 20 Dec 2026: « visibles uniquement en face, très nets sur les bords »)
const PK_A=0.8;const PK_B=2.8;const PK_W=0.1;
fn peaked(q:f32)->f32 {
  return (1.0-PK_W)*exp(-q/PK_A)/PK_A+PK_W*exp(-q/PK_B)/PK_B;
}
fn seaUv(x:vec2f,c:u32)->vec2f {
  let o=select(P.a5,P.a4,c<2u);
  let off=select(o.zw,o.xy,(c&1u)==0u);
  return (x+off)/P.per[c];
}

@fragment fn fs(@builtin(position) pos:vec4f)->@location(0) vec4f {
  let px=pos.xy;
  let ndc=vec2f(px.x/P.proj.z*2.0-1.0,1.0-px.y/P.proj.w*2.0);
  let d=normalize(vec3f(ndc.x*P.proj.x,ndc.y*P.proj.y,1.0));
  let up=P.up.xyz;let h=P.up.w;let R=P.sea.x;let m2=P.sea.y;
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
  let n0=normalize(up+(Pt+up*h)/R);
  let v=-d;
  let mv0=dot(v,n0);
  if(mv0<=0.0){return vec4f(0.0);}
  let sigma=P.scale.z;
  let N=u32(P.scale.w);
  // (1) the statistical path: each lamp's mean radiance over Cox and Munk's slopes — where it is nil, no facet of the sea can show it
  let lv=smithLambda(mv0,m2);
  var stat=vec3f(0.0);
  for(var i=0u;i<N;i++){
    let g=glints[i];
    let Lv=g.o.xyz-Pt;
    let Rl=length(Lv);
    if(Rl<=1.0){continue;}
    let l=Lv/Rl;
    let ml=dot(l,n0);
    if(ml<=0.0){continue;}
    let hs=v+l;
    let hl=length(hs);
    if(hl<=1e-6){continue;}
    let hh=hs/hl;
    let cb=dot(hh,n0);
    if(cb<=0.0){continue;}
    let cb2=cb*cb;
    let tan2=(1.0-cb2)/cb2;
    let p=peaked(tan2/m2)/(PI*m2);
    let vh=max(dot(v,hh),0.0);
    let rho=0.02+0.98*pow(1.0-vh,5.0);
    let G=1.0/(1.0+lv+smithLambda(ml,m2));
    stat+=g.rgb.rgb*rho*(g.o.w/(Rl*Rl))*p*G*exp(-sigma*(Rl+t))/(4.0*mv0*cb2*cb2);
  }
  let nC=u32(P.wc.w+0.5);
  // (no waves drawn, or nothing worth their reading here: the mean. The threshold a hundred-thousandth of the image's white — a facet
  // turned to the lamp shines 10 to 100 times the mean about it: at a thousandth, the waves read only on the path's bright core, its
  // rim cut sharp and the fainter lamps', seen aside, never — Sam, 20 Dec 2026)
  if(nC==0u||P.wu.w<=0.0||max(stat.r,max(stat.g,stat.b))*P.scale.y<1e-5){return vec4f(stat*P.scale.y,0.0);}
  // (2) the waves' facet at the pixel: the slopes the cascades resolve over its footprint, their variance (LEAN) and the tail's
  let m=P.wu.w;
  let tu=P.wu.xyz;let tc=P.wc.xyz;
  let x=vec2f(dot(Pt,tu)+P.off.x,dot(Pt,tc)+P.off.y);
  let foot=max(t*P.depthSize.z/sqrt(max(mv0,0.05)),1e-3);
  var su=0.0;var sc=0.0;var vu=0.0;var vc=0.0;var vx=0.0;
  for(var k=0u;k<min(nC,4u);k++){
    let lod=max(log2(foot*256.0/P.per[k]),0.0);
    let uv=seaUv(x,k);
    let s=textureSampleLevel(seaFft,seaSamp,uv,i32(3u*k+1u),lod);
    let pr=textureSampleLevel(seaFft,seaSamp,uv,i32(3u*k+2u),lod);
    su+=s.x;sc+=s.y;
    vu+=max(s.z-s.x*s.x,0.0);
    vc+=max(s.w-s.y*s.y,0.0);
    vx+=pr.z-s.x*s.y;
  }
  let n=normalize(n0-(su*tu+sc*tc)*m);
  // (the slopes left unresolved: the cascades' within the footprint, and the tail finer than the cascades computed — Cox and Munk's
  // where the waves weigh nothing (m 0))
  let su2=max(mix(P.off.z,P.sea.z,m)+vu*m*m,1e-5);
  let sc2=max(mix(P.off.w,P.sea.w,m)+vc*m*m,1e-5);
  var cuc=vx*m*m;
  cuc=clamp(cuc,-0.98*sqrt(su2*sc2),0.98*sqrt(su2*sc2));
  let det=max(su2*sc2-cuc*cuc,1e-12);
  let tun=normalize(tu-n*dot(n,tu));
  let tcn=cross(n,tun);
  let mv=max(dot(n,v),0.02);
  let m2r=su2+sc2;
  let lvr=smithLambda(mv,m2r);
  var sum=vec3f(0.0);
  for(var i=0u;i<N;i++){
    let g=glints[i];
    let Lv=g.o.xyz-Pt;
    let Rl=length(Lv);
    if(Rl<=1.0){continue;}
    let l=Lv/Rl;
    let ml=dot(l,n);
    if(ml<=0.0){continue;}
    let hh=normalize(v+l);
    let hz=max(dot(n,hh),1e-3);
    let hu=dot(tun,hh)/hz;let hc=dot(tcn,hh)/hz;
    // (the half-vector's slope under the unresolved slopes' Gaussian about the facet — as the Sun's glint, trace.wgsl seaShade)
    let D=peaked(0.5*(hu*hu*sc2-2.0*hu*hc*cuc+hc*hc*su2)/det)/(2.0*PI*sqrt(det)*hz*hz*hz*hz);
    let G=1.0/(1.0+lvr+smithLambda(ml,m2r));
    let F=0.02+0.98*pow(1.0-max(dot(v,hh),0.0),5.0);
    // (grazing, capped as the Sun's — no sparks along the limb)
    sum+=g.rgb.rgb*(g.o.w/(Rl*Rl))*exp(-sigma*(Rl+t))*min(D*G*F/(4.0*mv),8.0);
  }
  // (a quarter of the mean under the facets — the same light on average —: the glow the eye and the lens spread about each glint, and
  // the glints finer than the pixel; this pass comes after the image's bloom, its sparks would stand hard-edged on black)
  return vec4f(mix(sum,stat,0.25)*P.scale.y,0.0);
}
