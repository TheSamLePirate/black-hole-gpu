// What the water of each place is made of, where the bodies of a world are not
// all alike (looks.js `bodyLooks`): a brown river that runs into a clear lake.
// Every square of water (fields.js) gets a small picture of it, one texel to
// 8 x 8 of its cells, in which one body shades over into the next within some
// metres, and a river's water shows in a lake as far as it runs on in there.
// Each pixel of the surface reads it once, or twice where a square gives way
// to the next.
//
// The numbers themselves are in the picture, not which look it is: there may
// be as many looks as bodies, and what lies between two of them is a mixture.
//
//   const looks = await lookMaps(renderer, {fields, looks: bodyLooks(...), main})
//   looks.run(pass, layer, {P, base}, cells)      when a square moved or changed
//   looks.at(body, speed, x, z)      the numbers on the page (below.js)
import * as T from "../../three/build/three.webgpu.js"
import {texture,vec2,wgslFn,uniform,int} from "../../three/build/three.tsl.js"
import {FLOW_FIELDS,MAX_TURNS,commonWgsl,noiseWgsl} from './flow-wgsl.js'
import {readCode} from './foam-look.js'
import {uniformBlock,blockText,shaderModule,kernel,bindings,sharedTexture,once} from './gpu-kit.js'

const SIDE=8,PARTS=4
export const LOOK_FIELDS={made:`array<vec4f,${MAX_TURNS*PARTS}>`,mouths:`array<vec4f,${MAX_TURNS}>`,count:'u32'}
// A river's water is seen in a lake to about so many metres from its mouth,
// times the root of its cubic metres a second: ten times its width.
const FAR=48
export const lookWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var base: texture_2d<f32>;
@group(0) @binding(2) var<uniform> L: Looks;
@group(0) @binding(3) var lookOut: texture_storage_2d_array<rgba16float, write>;
${commonWgsl}${noiseWgsl}
// Whose water runs through the still water b at p: of the rivers that end in
// it, that of the nearest mouth for its size. And how much of it is left there.
fn visitor(b: u32, p: vec2f) -> vec2f {
  var best = 1e9;
  var who = 0.0;
  for (var k = 0u; k < L.count; k++) {
    let m = L.mouths[k];                    // x, z, 1 / size, river + 32 * lake
    if (u32(m.w) / 32u != b) { continue; }
    let d = length(p - m.xy) * m.z;
    if (d < best) { best = d; who = f32(u32(m.w) % 32u); }
  }
  return vec2f(who, smoothstep(${FAR}.0, ${FAR*.6}, best));
}
// Layers: absorption and how much water there is around here, scattering and
// onward, silt and grain, siltAbsorption; all times that first weight, so that
// what lies dry has no say where a pixel reads between two texels.
@compute @workgroup_size(8, 8)
fn blend(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  if (any(t >= P.cells / ${SIDE})) { return; }
  let middle = window(t * ${SIDE} + ${SIDE/2});
  let reach = max(4.0, 0.75 * ${SIDE}.0 * P.dx);
  let apart = max(i32(round(0.25 * reach / P.dx)), 1);
  var sum = array<vec4f, ${PARTS}>();
  var weight = 0.0;
  var all = 0.0;
  for (var k = 0; k < 81; k++) {
    let o = vec2i(k % 9 - 4, k / 9 - 4);
    let i = middle + apart * o;
    let near = exp(-0.14 * dot(vec2f(o), vec2f(o)));
    all += near;
    if (any(i < vec2i(0)) || any(i >= P.cells)) { continue; }
    let rest = textureLoad(base, texel(i), 0);
    let wet = rest.y > NOWHERE;
    let b = rest_body(rest.w);
    // (Ground that it can come to counts a little: when it rises that has its look. And all other
    // ground counts next to nothing, with the look of the world. It had no say at all: where a storm
    // ran up a beach farther than anybody had planned the water was as clear as glass, up to
    // a straight line across the waves.)
    let w = near * select(select(0.02, 0.001, b == 0u), 1.0, wet);
    let runs = length(unpack_flow(rest.z));
    var g = 0u;
    var share = 0.0;
    if (L.count > 0u && wet && runs > 0.004) {
      let p = place(i);
      let v = visitor(b, p);
      g = u32(v.x);
      share = select(0.0, v.y, g > 0u) * smoothstep(0.03, 0.22, runs * exp2(1.3 * gnoise(p * 0.055) + 0.9 * gnoise(p * 0.15 + 31.0) * step(P.dx, 1.0)));
    }
    let grain = sum[2].w + w * L.made[b * ${PARTS}u + 2u].w;
    for (var c = 0u; c < ${PARTS}u; c++) { sum[c] += w * vec4f(mix(L.made[b * ${PARTS}u + c], L.made[g * ${PARTS}u + c], share)); }
    // (The foam of a surf is as coarse where a brook runs into it.)
    sum[2].w = grain;
    weight += w;
  }
  let part = 1.0 / all;
  textureStore(lookOut, t, 0, vec4f(sum[0].xyz, weight) * part);
  for (var c = 1; c < ${PARTS}; c++) { textureStore(lookOut, t, c, sum[c] * part); }
}
`
export const lookKernel=device=>once(device,'water looks',async()=>{
  const code=blockText('Flow',FLOW_FIELDS)+blockText('Looks',LOOK_FIELDS)+lookWgsl,module=await shaderModule(device,'water looks',code)
  return kernel(device,{module,code,entry:'blend',names:['P','base','L','lookOut'],label:'water looks'})
})

// (One call reads one part; where a square gives way to the wider one, of both.)
export const lookPartWgsl=/* wgsl */`fn look_part(maps: texture_2d_array<f32>, smp: sampler, p: vec2f, grids: mat4x4f, part: i32, outside: vec4f) -> vec4f {
  let c = water_layer(p, grids);
  if (c < 0) { return outside; }
  let here = textureSampleLevel(maps, smp, fract(p / pick_column(grids, c).z), ${PARTS} * c + part, 0.0);
  let w = water_wider(p, c, grids);
  if (w <= 0.0) { return here; }
  return mix(here, textureSampleLevel(maps, smp, fract(p / pick_column(grids, c + 1).z), ${PARTS} * (c + 1) + part, 0.0), w);
}
`
const read=wgslFn(lookPartWgsl,[readCode])

// The picture knows where one water ends and the other begins to within some
// metres. Between them hang tongues and curls, finer than that, that turn over
// slowly.
const astray=wgslFn(/* wgsl */`fn look_astray(p: vec2f, time: f32) -> vec2f {
  let q = p + 2.4 * vec2f(ww_patch(p / 12.0 + vec2f(0.02, 0.013) * time), ww_patch(p / 12.0 + vec2f(41.3, 9.7) - vec2f(0.017, 0.021) * time));
  return q + 1.1 * vec2f(ww_patch(q / 4.1 + vec2f(3.3, 27.1) - vec2f(0.05, 0.03) * time), ww_patch(q / 4.1 + vec2f(17.7, 31.1) + vec2f(0.04, 0.05) * time));
}`,[readCode])

// (How much of its silt it holds up, `stir`, is one number for the shader.)
const four=(l,main)=>{const s=(l.stir??.8)/(main.stir??.8);return [[...l.absorption,1],[...l.scattering,l.onward],[...l.silt.map(v=>v*s),l.grain??1],[...l.siltAbsorption.map(v=>v*s),0]]}
// main: the look of what lies outside every square, the open sea, and of what
// belongs to no body anybody knows of: a storm that climbs a beach, a flood.
export async function lookMaps(renderer,{fields,looks:{list,of,mouths},main}){
  const device=renderer.backend.device,L=uniformBlock(device,'Looks',LOOK_FIELDS,'water looks'),groups=bindings()
  const given=new Float32Array(MAX_TURNS*PARTS*4),ends=new Float32Array(MAX_TURNS*4)
  for(let b=0;b<MAX_TURNS;b++)given.set(four(list[of[b]]??main,main).flat(),b*PARTS*4)
  mouths.forEach((m,k)=>ends.set([...m.at,1/m.size,m.river+32*m.into],k*4))
  L.set({made:given,mouths:ends,count:mouths.length}).flush()
  const side=fields.cells/SIDE,maps=sharedTexture(renderer,{name:'water looks',width:side,layers:fields.layers*PARTS,nearest:true}),K=await lookKernel(device)
  const views=Array.from({length:fields.layers},(_,k)=>maps.texture.createView({dimension:'2d-array',baseArrayLayer:k*PARTS,arrayLayerCount:PARTS}))
  const node=texture(maps.map,vec2(0)),outside=four(main,main).map(v=>uniform(new T.Vector4(...v)))
  const blended={}
  return {list,of,texture:maps.texture,bytes:maps.bytes,outside:outside.map(o=>o.value),
    run(pass,k,{P,base},cells){const s=Math.ceil(cells/SIDE/8);K.run(pass,groups.get(K,{P,base,L:L.buffer,lookOut:views[k]}),s,s)},
    // For the surface: what the water is made of at a place, a pixel's.
    nodes(p){
      const q=astray({p,time:fields.clock.w}).toVar()
      const [a,s,silt,takes]=outside.map((o,part)=>read({maps:node,smp:fields.smp,p:q,grids:fields.grids,part:int(part),outside:o}).toVar()),share=a.w.max(1e-5).reciprocal()
      return {absorption:a.xyz.mul(share),scattering:s.xyz.mul(share),silt:silt.xyz.mul(share),siltAbsorption:takes.xyz.mul(share),grain:silt.w.mul(share)}
    },
    // How fine the foam is at a place that is known to a pixel only.
    grain(p){
      const [a,silt]=[0,2].map(part=>read({maps:node,smp:fields.smp,p,grids:fields.grids,part:int(part),outside:outside[part]}).w)
      return silt.div(a.max(1e-5))
    },
    // The same in one place on the page, by the body there and how fast it
    // runs: {absorption, scattering, silt, onward}.
    at(body,speed=0,x=0,z=0){
      const own=list[of[body]]??main,ease=(v,a,b)=>{const t=Math.min(Math.max((v-a)/(b-a),0),1);return t*t*(3-2*t)};let best=Infinity,other=null
      for(const m of mouths)if(m.into===body){const d=Math.hypot(x-m.at[0],z-m.at[1])/m.size;if(d<best){best=d;other=list[of[m.river]]}}
      if(!other)return own
      const w=ease(speed,.03,.22)*ease(best,FAR,FAR*.6),mix=(a,b)=>a.map((v,c)=>v+(b[c]-v)*w)
      return w===0?own:Object.assign(blended,{absorption:mix(own.absorption,other.absorption),scattering:mix(own.scattering,other.scattering),silt:mix(own.silt,other.silt),onward:own.onward+(other.onward-own.onward)*w,grain:own.grain})
    },
    dispose(){maps.dispose();L.destroy();groups.clear()}
  }
}
