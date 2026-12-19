// The lighthouses' beams in the air (PLAN-PHARES-AAA PH5): a pixel's ray from the eye, the light of each beam scattered once by the
// haze towards it — src/world/lighthouses/beams.ts beamRadiance, its reference on the CPU (the same integral, the same samples):
// in the horizontal plane at the lantern, by the angle seen from it, over ±3 widths of the beam's axis. Added to the image after the
// temporal histories (a beam turning leaves no trail), stopped by what the scene's depth holds nearer.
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

fn phaseHG(c:f32,g:f32)->f32 { return (1.0-g*g)/(4.0*PI*pow(1.0+g*g-2.0*g*c,1.5)); }

@fragment fn fs(@builtin(position) pos:vec4f)->@location(0) vec4f {
  let px=pos.xy;
  let ndc=vec2f(px.x/P.proj.z*2.0-1.0,1.0-px.y/P.proj.w*2.0);
  let d=normalize(vec3f(ndc.x*P.proj.x,ndc.y*P.proj.y,1.0));
  // (the ray's reach: what the scene holds — the depth radial, as the lamps' —, else the sky's)
  let q=vec2u(px/P.proj.zw*P.depthSize.xy);
  let z=depth[min(q.y,u32(P.depthSize.y)-1u)*u32(P.depthSize.x)+min(q.x,u32(P.depthSize.x)-1u)]*P.scale.x;
  let tmax=select(SKY_REACH,z,z>0.0);
  let sigma=P.scale.z;let g=P.scale.w;
  let n=u32(P.depthSize.z);
  var sum=vec3f(0.0);
  for(var i=0u;i<n;i++){
    let b=beams[i];
    let O=b.o.xyz-P.eye.xyz;let U=b.up.xyz;let A=b.axis.xyz;
    let sh=b.axis.w;let sv=b.up.w;
    let dh=d-U*dot(d,U);let s=length(dh);
    if(s<1e-4){continue;}
    let e=dh/s;
    let Ph=-O+U*dot(O,U);
    let tau0=-dot(Ph,e);
    let N=Ph+tau0*e;
    let Dh=max(length(N),1.0);
    let nn=N/Dh;
    let thA=atan2(dot(A,e),dot(A,nn));
    let lo=max(atan(-tau0/Dh),thA-3.0*sh);
    let hi=min(atan((tmax*s-tau0)/Dh),thA+3.0*sh);
    if(!(hi>lo)){continue;}
    var acc=0.0;
    for(var k=0u;k<SAMPLES;k++){
      let th=lo+(f32(k)+0.5)/f32(SAMPLES)*(hi-lo);
      let t=(tau0+Dh*tan(th))/s;
      let v=t*d-O;
      let r=max(length(v),1.0);
      let el=asin(clamp(dot(v,U)/r,-1.0,1.0));
      let a=(th-thA)/sh;let bb=el/sv;
      let prof=exp(-a*a-bb*bb);
      let ct=cos(th);
      acc+=prof*phaseHG(-dot(v,d)/r,g)*exp(-sigma*(r+t))/(r*r)*(Dh/(s*ct*ct));
    }
    sum+=b.rgb.rgb*(sigma*b.o.w*acc*(hi-lo)/f32(SAMPLES));
  }
  return vec4f(sum*P.scale.y,0.0);
}
