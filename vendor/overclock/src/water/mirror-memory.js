// What the water mirrors besides the solid scene: falling water, spray and
// foam are drawn after the picture that the water reads (scene-copy.js), so
// they would be missing in it. The finished picture of the frame before has
// them. It is kept at half size with smaller levels, taken straight from
// the target it was drawn into before the next frame starts: no pass is
// interrupted for it. Clouds in space are not in that target either: the
// finish lays them over the scene (clouds/three-clouds.js), so they are laid
// over what is kept here too, each in front of what it was in front of.
import * as T from "../../three/build/three.webgpu.js"
import {texture,uniform,vec2} from "../../three/build/three.tsl.js"
import {shaderModule,kernel,sharedTexture,once} from './gpu-kit.js'

const code=/* wgsl */`
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn half(@builtin(global_invocation_id) id: vec3u) {
  let o = vec2i(id.xy);
  if (any(o >= vec2i(textureDimensions(dst)))) { return; }
  let last = vec2i(textureDimensions(src)) - 1;
  var sum = vec3f(0.0);
  for (var k = 0; k < 4; k++) { sum += min(textureLoad(src, min(o * 2 + vec2i(k & 1, k >> 1), last), 0).rgb, vec3f(40.0)); }
  textureStore(dst, o, vec4f(0.25 * sum, 1.0));
}
// Each smaller level, with the fourth number too.
@compute @workgroup_size(8, 8)
fn smaller(@builtin(global_invocation_id) id: vec3u) {
  let o = vec2i(id.xy);
  if (any(o >= vec2i(textureDimensions(dst)))) { return; }
  let last = vec2i(textureDimensions(src)) - 1;
  var sum = vec4f(0.0);
  for (var k = 0; k < 4; k++) { sum += textureLoad(src, min(o * 2 + vec2i(k & 1, k >> 1), last), 0); }
  textureStore(dst, o, 0.25 * sum);
}
// The first level with clouds: light to add, and the share of the rest that
// still shows (the same numbers that the finish takes). That share is kept as
// the fourth number: how much of what stands there no cloud or mist hides.
@group(0) @binding(2) var clouds: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
fn lit(at: vec2i) -> vec3f { return min(textureLoad(src, at, 0).rgb, vec3f(40.0)); }
@compute @workgroup_size(8, 8)
fn plain(@builtin(global_invocation_id) id: vec3u) {
  let o = vec2i(id.xy);
  if (any(o >= vec2i(textureDimensions(dst)))) { return; }
  let size = vec2f(textureDimensions(src));
  let last = vec2i(size) - 1;
  var sum = vec3f(0.0);
  for (var k = 0; k < 4; k++) { sum += lit(min(o * 2 + vec2i(k & 1, k >> 1), last)); }
  let c = textureSampleLevel(clouds, smp, (vec2f(o) * 2.0 + 1.0) / size, 0.0);
  textureStore(dst, o, vec4f(min(0.25 * sum * c.a + c.rgb, vec3f(40.0)), c.a));
}
// The picture of the clouds is smaller than the scene, and each cell of it
// says how far off that stood which it ends at. Every pixel takes the cells
// that look at the same thing as it does, as in the finish (lay in
// clouds/three-clouds.js). With their plain mean half of the bright sky behind
// the clouds shone through along every twig, and under a grey sky a wood stood
// blue in the water.
struct Eye { back: mat4x4f, clear: vec4f }
@group(0) @binding(4) var limits: texture_2d<f32>;
@group(0) @binding(5) var depths: texture_depth_2d;
@group(0) @binding(6) var<uniform> eye: Eye;
fn alike(far: f32, there: vec4f) -> vec4f {
  let r = max(min(vec4f(far), there), vec4f(1.0)) / max(max(vec4f(far), there), vec4f(1.0));
  let r4 = r * r * r * r;
  return select(r4 * r4 * r, vec4f(1.0), (there > vec4f(1e8)) & vec4<bool>(far > 1e8));
}
@compute @workgroup_size(8, 8)
fn veiled(@builtin(global_invocation_id) id: vec3u) {
  let o = vec2i(id.xy);
  if (any(o >= vec2i(textureDimensions(dst)))) { return; }
  let size = vec2f(textureDimensions(src));
  let last = vec2i(size) - 1;
  let n = vec2i(textureDimensions(clouds));
  let at = (vec2f(o) * 2.0 + 1.0) / size * vec2f(n) - 0.5;
  let f = at - floor(at);
  let i = clamp(vec4i(vec2i(floor(at)), vec2i(floor(at)) + 1), vec4i(0), n.xyxy - 1);
  let there = vec4f(textureLoad(limits, i.xy, 0).r, textureLoad(limits, i.zy, 0).r, textureLoad(limits, i.xw, 0).r, textureLoad(limits, i.zw, 0).r);
  let four = mat4x4f(textureLoad(clouds, i.xy, 0), textureLoad(clouds, i.zy, 0), textureLoad(clouds, i.xw, 0), textureLoad(clouds, i.zw, 0));
  let near = vec4f(1.0 - f.x, f.x, 1.0 - f.x, f.x) * vec4f(1.0 - f.yy, f.yy) + 0.05;
  var sum = vec4f(0.0);
  var all = 0.0;
  for (var k = 0; k < 4; k++) {
    let p = min(o * 2 + vec2i(k & 1, k >> 1), last);
    let z = textureLoad(depths, p, 0);
    let v = eye.back * vec4f((vec2f(p) + 0.5) / size * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), z, 1.0);
    let far = select(length(v.xyz / v.w), 1e9, z == eye.clear.x);
    let w = near * alike(far, there);
    var total = dot(w, vec4f(1.0));
    var veil = four * w;
    // Through a small gap in a tree none of them may look. Then those farther
    // around tell what hangs behind it.
    var wide = 1.5;
    for (var ring = 0; ring < 3 && total < 0.01; ring++) {
      for (var side = 0; side < 8; side++) {
        let a = (f32(side) + 0.37 * f32(ring)) * 0.7853982;
        let q = clamp(vec2i(round(at + vec2f(cos(a), sin(a)) * wide)), vec2i(0), n - 1);
        let same = alike(far, vec4f(textureLoad(limits, q, 0).r)).x;
        if (same > 0.1) { veil += textureLoad(clouds, q, 0) * same; total += same; }
      }
      wide *= 1.9;
    }
    // (A gap that nobody knows of counts as leaves.)
    if (total < 0.01) {
      if (far > 1e8) { continue; }
      veil = four * near; total = dot(near, vec4f(1.0));
    }
    veil /= total;
    sum += vec4f(lit(p) * veil.a + veil.rgb, veil.a);
    all += 1.0;
  }
  if (all < 0.5) { sum = four[0]; all = 1.0; }
  textureStore(dst, o, min(sum / all, vec4f(40.0)));
}`
// How much a kilometre of damp air (murk, as the clouds give it) and of the
// rain in it hides, as the exponent of what is left. Rain as sky-picture.js
// has it for land under a sky that was saved.
export const dullAir=(murk,rain)=>murk+4*.24*rain*rain
const LEVELS=6
export const memoryKernel=device=>once(device,'water mirror memory',async()=>{
  const module=await shaderModule(device,'mirror memory',code),make=(entry,names)=>kernel(device,{module,code,entry,names,label:'water mirror memory '+entry})
  return Promise.all([make('half',['src','dst']),make('smaller',['src','dst']),make('plain',['src','dst','clouds','smp']),make('veiled',['src','dst','clouds','limits','depths','eye'])])
})
export async function mirrorMemory(renderer){
  const device=renderer.backend.device,[half,smaller,plain,veiled]=await memoryKernel(device)
  const smp=once(device,'mirror memory sampler',()=>device.createSampler({label:'mirror memory',magFilter:'linear',minFilter:'linear'}))
  const none=new T.DataTexture(new Uint16Array(4),1,1,T.RGBAFormat,T.HalfFloatType)
  none.name='nothing mirrored yet';none.minFilter=none.magFilter=T.LinearFilter;none.needsUpdate=true
  const node=texture(none,vec2(0)),on=uniform(0),clouded=uniform(0),dull=uniform(0)
  const eye=device.createBuffer({label:'mirror memory eye',size:80,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),lens=new Float32Array(20)
  let target=null,seen=null,kept=null,groups=[],size=[0,0],over=new WeakMap()
  function make(source,w,h){
    kept?.dispose()
    size=[w,h];const wide=Math.max(1,w>>1),high=Math.max(1,h>>1),levels=Math.min(LEVELS,1+Math.floor(Math.log2(Math.max(wide,high))))
    kept=sharedTexture(renderer,{name:'water mirror memory',width:wide,height:high,mips:levels,anisotropy:16})
    kept.map.wrapS=kept.map.wrapT=T.ClampToEdgeWrapping
    groups=Array.from({length:levels},(_,m)=>({group:(m?smaller:half).group({src:m?kept.view(0,m-1):source.createView(),dst:kept.view(0,m)}),x:Math.ceil((wide>>m||1)/8),y:Math.ceil((high>>m||1)/8)}))
    seen=source;node.value=kept.map;over=new WeakMap()
  }
  // The clouds over the first level. What is known of a still sky is only its
  // picture (then clouds.limit is missing).
  function above(pass,clouds,depth,{x,y}){
    const {picture,limit}=clouds,exact=limit&&depth
    let g=over.get(picture)
    if(!g||g.depth!==(exact?depth:null)){
      const own={src:seen.createView(),dst:kept.view(0,0),clouds:picture}
      over.set(picture,g={depth:exact?depth:null,group:exact?veiled.group({...own,limits:limit,depths:depth.createView({aspect:'depth-only'}),eye}):plain.group({...own,smp})})
    }
    if(exact){lens.set(clouds.lens);lens[16]=clouds.clear;device.queue.writeBuffer(eye,0,lens)}
    ;(exact?veiled:plain).run(pass,g.group,x,y)
  }
  // clouded: 1 when clouds were laid over what is kept. dull: how much of
  // the light a metre of the air near the land takes away now (dullAir): the
  // scene drawn so far, which stands in where nothing is kept, has no mist.
  const api={node,on,clouded,dull,get bytes(){return kept?.bytes??0},
    // () => the clouds that were laid over the last frame: {picture, limit,
    // lens, clear} (`cover` in clouds/three-clouds.js), or null for none.
    clouds:null,
    // The main view is about to be drawn into this target.
    watch(t){target=t},
    // Nobody looks: what was kept is old when they do again.
    pause(){target=null;on.value=0},
    // Before the next one.
    keep(encoder){
      const source=target?.texture&&renderer.backend.get(target.texture).texture
      const depth=target?.depthTexture&&renderer.backend.get(target.depthTexture).texture
      target=null
      if(!source||source.sampleCount>1||source.format!=='rgba16float'){on.value=0;return}
      if(source!==seen||source.width!==size[0]||source.height!==size[1])make(source,source.width,source.height)
      const pass=encoder.beginComputePass({label:'water mirror memory'})
      const clouds=api.clouds?.()
      clouded.value=clouds?1:0
      for(const [m,g] of groups.entries())if(!m&&clouds)above(pass,clouds,depth,g);else (m?smaller:half).run(pass,g.group,g.x,g.y)
      pass.end();on.value=1
    },
    dispose(){kept?.dispose();none.dispose();eye.destroy();groups=[];seen=null}}
  return api
}
