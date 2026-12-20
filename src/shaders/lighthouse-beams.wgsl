// The lighthouses' beams in the air (PLAN-PHARES-AAA PH5): a pixel's ray from the eye, the light of each beam scattered once by the
// haze towards it — src/world/lighthouses/beams.ts beamRadiance, its reference on the CPU (the same integral, the same samples):
// in the horizontal plane at the lantern, by the angle seen from it, over ±3 widths of the beam's axis. Added to the image after the
// temporal histories (a beam turning leaves no trail), stopped by what the scene's depth holds nearer. Drawn at half the image's
// resolution (a quarter of its pixels) then brought up by lighthouse-beams-up.wgsl — the beams are soft but for the outlines the
// depth keeps; P.proj.zw the size of the image drawn, the half one then.
struct Params { proj:vec4f, scale:vec4f, depthSize:vec4f, eye:vec4f }
struct Beam { o:vec4f, axis:vec4f, up:vec4f, rgb:vec4f }
@group(0) @binding(0) var<uniform> P:Params;
@group(0) @binding(1) var<storage,read> beams:array<Beam>;
@group(0) @binding(2) var<storage,read> depth:array<f32>;

const SAMPLES:u32 = 8u;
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
fn reach(px:vec2f)->f32 {
  let f=px/P.proj.zw*P.depthSize.xy-0.5;
  let i=vec2i(floor(f));let w=f-floor(f);
  let a=depthAt(i);let b=depthAt(i+vec2i(1,0));let c=depthAt(i+vec2i(0,1));let d=depthAt(i+vec2i(1,1));
  let lo=min(min(a,b),min(c,d));let hi=max(max(a,b),max(c,d));
  if(hi>lo*1.25){return depthAt(vec2i(px/P.proj.zw*P.depthSize.xy));}
  return mix(mix(a,b,w.x),mix(c,d,w.x),w.y);
}
fn phaseHG(c:f32,g:f32)->f32 { return (1.0-g*g)/(4.0*PI*pow(1.0+g*g-2.0*g*c,1.5)); }

// (where a·t² + b·t + c ≤ 0 within [t0, t1]: up to two stretches — beams.ts heightStretches)
struct Stretches { n:u32, p:array<vec2f,2> }
fn heightStretches(a:f32,b:f32,c:f32,t0:f32,t1:f32)->Stretches {
  var o:Stretches;o.n=0u;
  var lo=array<f32,2>(t0,t0);var hi=array<f32,2>(t1,t1);var m=0u;
  if(abs(a)<1e-12){
    if(abs(b)<1e-12){ if(c<=0.0){m=1u;} }
    else if(b>0.0){hi[0]=min(t1,-c/b);m=1u;}
    else {lo[0]=max(t0,-c/b);m=1u;}
  } else {
    let disc=b*b-4.0*a*c;
    if(disc<=0.0){ if(a<0.0){m=1u;} }
    else {
      let sq=sqrt(disc);
      let r1=min((-b-sq)/(2.0*a),(-b+sq)/(2.0*a));let r2=max((-b-sq)/(2.0*a),(-b+sq)/(2.0*a));
      if(a>0.0){lo[0]=max(t0,r1);hi[0]=min(t1,r2);m=1u;}
      else {hi[0]=min(t1,r1);lo[1]=max(t0,r2);hi[1]=t1;m=2u;}
    }
  }
  for(var i=0u;i<m;i++){ if(hi[i]>lo[i]){o.p[o.n]=vec2f(lo[i],hi[i]);o.n++;} }
  return o;
}

@fragment fn fs(@builtin(position) pos:vec4f)->@location(0) vec4f {
  let px=pos.xy;
  let ndc=vec2f(px.x/P.proj.z*2.0-1.0,1.0-px.y/P.proj.w*2.0);
  let d=normalize(vec3f(ndc.x*P.proj.x,ndc.y*P.proj.y,1.0));
  // (the ray's reach: what the scene holds — the depth radial, as the lamps' —, else the sky's. The depth is read at a lower
  // resolution: interpolated between the four about the pixel, the nearest kept across an outline — the sky, a cliff)
  let tmax=reach(px);
  let sigma=P.scale.z;let g=P.scale.w;
  let n=u32(P.depthSize.z);
  let E=PI*0.5-1e-6;
  var sum=vec3f(0.0);
  for(var i=0u;i<n;i++){
    let b=beams[i];
    let O=b.o.xyz-P.eye.xyz;let U=b.up.xyz;let A=b.axis.xyz;
    let sh=b.axis.w;let sv=b.up.w;
    let du=dot(d,U);
    let dh=d-U*du;let s=length(dh);
    if(s<1e-4){continue;}
    let e=dh/s;
    let ou=dot(O,U);
    // (the sea under the beam met analytically — a plane at its level under the lantern —: the depth stops the ray only nearer
    // where what it meets stands over the sea by 3 m and 0.3 % of its distance — land, a ship —; the sea's own depth, coarse far out
    // and on the curved sea, cut the beam in blocks along the horizon — e2e phares-nuit, 19 Dec 2026)
    let heye=b.rgb.w-ou;
    let tSea=select(1e30,heye/max(-du,1e-9),du< -1e-6&&heye>0.0);
    let over=heye+du*tmax>max(3.0+0.003*tmax,0.5*heye);
    let tb=select(min(tSea,SKY_REACH),tmax,tmax<SKY_REACH&&over);
    let Ph=-O+U*ou;
    let tau0=-dot(Ph,e);
    let N=Ph+tau0*e;
    let nl=length(N);
    let Dh=max(nl,1e-3);
    let nn=select(cross(U,e),N/max(nl,1e-9),nl>1e-3);
    let thA=atan2(dot(A,e),dot(A,nn));
    // (1) the window: ±3 widths about the axis seen from the lantern, as a stretch of the ray (a window reaching ±90°: its end)
    let w0=max(thA-3.0*sh,-E);let w1=min(thA+3.0*sh,E);
    if(!(w1>w0)){continue;}
    let tA=select(max((tau0+Dh*tan(w0))/s,0.0),0.0,w0<=-E);
    let tB=select(min((tau0+Dh*tan(w1))/s,tb),tb,w1>=E);
    if(!(tB>tA)){continue;}
    // (2) the beam's height: ±3 heights seen from the lantern — a quadratic in t
    let k=tan(3.0*sv);
    let Oh=O-U*ou;
    let st=heightStretches(du*du-k*k*s*s,-2.0*(du*ou-k*k*dot(dh,Oh)),ou*ou-k*k*dot(Oh,Oh),tA,tB);
    // (3) over each, equiangular samples about the lantern in space (the 1/r² where it peaks)
    let delta=dot(O,d);
    let D3=max(length(O-delta*d),1.0);
    var L=0.0;
    let K=SAMPLES/max(st.n,1u);
    for(var p=0u;p<st.n;p++){
      let a0=atan((st.p[p].x-delta)/D3);let a1=atan((st.p[p].y-delta)/D3);
      var acc=0.0;
      for(var j=0u;j<K;j++){
        let al=a0+(f32(j)+0.5)/f32(K)*(a1-a0);
        let t=delta+D3*tan(al);
        let v=t*d-O;
        let r=max(length(v),1.0);
        let vu=dot(v,U);
        let el=asin(clamp(vu/r,-1.0,1.0));
        let vh=max(length(v-U*vu),1e-6);
        let az=acos(clamp(dot(v,A)/vh,-1.0,1.0));
        let x=az/sh;let y=el/sv;
        acc+=exp(-x*x-y*y)*phaseHG(-dot(v,d)/r,g)*exp(-sigma*(r+t));
      }
      L+=sigma*b.o.w*acc*(a1-a0)/f32(K)/D3;
    }
    sum+=b.rgb.rgb*L;
  }
  // (alpha: the ray's reach [m] — the half-resolution image's own depth, read by lighthouse-beams-up.wgsl to keep the outlines;
  // the full-resolution draw blends it away)
  return vec4f(sum*P.scale.y,tmax);
}
