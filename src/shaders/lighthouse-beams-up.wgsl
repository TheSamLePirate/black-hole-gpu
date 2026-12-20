// The lighthouses' beams brought up to the full image (PLAN-PHARES-AAA, the beams at half resolution, 20 Dec 2026): each pixel the
// four half-resolution samples about it (lighthouse-beams.wgsl, its ray's reach in alpha), weighted bilinearly and by how near their
// reach is to the pixel's own — a beam stopped by a tower, a cliff, the land keeps its outline; across an outline with no sample of
// its side, the one of the nearest reach. Added to the image (the beams' light), after the temporal histories as the beams were.
struct Params { full:vec4f, half:vec4f, depthSize:vec4f }
@group(0) @binding(0) var<uniform> P:Params;
@group(0) @binding(1) var beams:texture_2d<f32>;
@group(0) @binding(2) var<storage,read> depth:array<f32>;

const SKY_REACH:f32 = 60000.0;

@vertex fn vs(@builtin(vertex_index) vi:u32)->@builtin(position) vec4f {
  let c=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[vi];
  return vec4f(c,0,1);
}

// (the pixel's reach as lighthouse-beams.wgsl reach() has it: the same depth, read the same way)
fn depthAt(q:vec2i)->f32 {
  let c=clamp(q,vec2i(0),vec2i(P.depthSize.xy)-1);
  let z=depth[u32(c.y)*u32(P.depthSize.x)+u32(c.x)]*P.depthSize.z;
  return select(SKY_REACH,z,z>0.0);
}
fn reach(px:vec2f)->f32 {
  let f=px/P.full.xy*P.depthSize.xy-0.5;
  let i=vec2i(floor(f));let w=f-floor(f);
  let a=depthAt(i);let b=depthAt(i+vec2i(1,0));let c=depthAt(i+vec2i(0,1));let d=depthAt(i+vec2i(1,1));
  let lo=min(min(a,b),min(c,d));let hi=max(max(a,b),max(c,d));
  if(hi>lo*1.25){return depthAt(vec2i(px/P.full.xy*P.depthSize.xy));}
  return mix(mix(a,b,w.x),mix(c,d,w.x),w.y);
}

@fragment fn fs(@builtin(position) pos:vec4f)->@location(0) vec4f {
  let r=reach(pos.xy);
  let f=pos.xy*P.half.xy/P.full.xy-0.5;
  let i0=vec2i(floor(f));let w=f-floor(f);
  let hmax=vec2i(P.half.xy)-1;
  var sum=vec3f(0.0);var ws=0.0;
  var best=vec3f(0.0);var bestD=1e30;
  for(var k=0;k<4;k++){
    let o=vec2i(k&1,k>>1);
    let s=textureLoad(beams,clamp(i0+o,vec2i(0),hmax),0);
    let bw=select(1.0-w.x,w.x,o.x==1)*select(1.0-w.y,w.y,o.y==1);
    // (how near its reach is to the pixel's: within ~5 % the same surface, the sky's the same sky)
    let dz=abs(s.a-r)/(0.05*min(r,s.a)+1.0);
    let wk=bw*exp(-dz*dz);
    sum+=wk*s.rgb;ws+=wk;
    if(abs(s.a-r)<bestD){bestD=abs(s.a-r);best=s.rgb;}
  }
  let c=select(best,sum/max(ws,1e-6),ws>1e-3);
  return vec4f(c,0.0);
}
