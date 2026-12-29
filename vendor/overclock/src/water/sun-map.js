// Does the sun reach a place in the air or under the water? The renderer keeps
// a map of that for its materials (the sun's shadow map: the ground, trees,
// houses, all that casts a shadow). This lets compute passes read it too.
//
//   const map = sunMap(renderer, sun)
//   const now = map.now()   // each frame: {view, matrix, how, bias, texels}
//   sun_open(sunDepth, now.matrix, now.how, now.bias, place, texels)   // WGSL: 0 to 1
//
// how: 0 there is no map (everything is in the sun), 1 or 2 which way its
// depths count. texels: across one metre of ground, for the width of its edge.
import {once} from './gpu-kit.js'

export function sunMap(renderer,sun){
  const {backend}=renderer,{device}=backend,views=new WeakMap()
  const none=once(device,'no sun map',()=>device.createTexture({label:'no sun map',size:[1,1],format:'depth32float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT}).createView())
  const nothing={view:none,matrix:new Array(16).fill(0),how:0,bias:0,texels:[1,1]}
  return {now(){
    const shadow=sun?.castShadow&&renderer.shadowMap.enabled?sun.shadow:null,depth=shadow?.map?.depthTexture
    const t=depth&&!depth.isArrayTexture?backend.get(depth)?.texture:null
    if(!t||t.depthOrArrayLayers!==1||t.sampleCount!==1)return nothing
    let view=views.get(t)
    if(!view)views.set(t,view=t.createView({aspect:'depth-only',dimension:'2d'}))
    const c=shadow.camera,m=shadow.mapSize
    return {view,matrix:shadow.matrix.elements,how:renderer.reversedDepthBuffer?2:1,bias:shadow.bias-.0004,
      texels:[m.x/Math.max(c.right-c.left,1),m.y/Math.max(c.top-c.bottom,1)]}
  }}
}

// (Nine readings, `reach` texels apart: soft edges.)
export const sunMapWgsl=/* wgsl */`
fn sun_open(map: texture_depth_2d, matrix: mat4x4f, how: i32, bias: f32, p: vec3f, reach: vec2f) -> f32 {
  if (how == 0) { return 1.0; }
  let c = matrix * vec4f(p, 1.0);
  let q = vec3f(c.x / c.w, 1.0 - c.y / c.w, c.z / c.w);
  if (any(q.xy <= vec2f(0.0)) || any(q.xy >= vec2f(1.0)) || q.z >= 1.0) { return 1.0; }
  let size = vec2f(textureDimensions(map));
  let last = vec2i(size) - 1;
  var sum = 0.0;
  for (var k = 0; k < 9; k++) {
    let o = vec2f(f32(k % 3) - 1.0, f32(k / 3) - 1.0);
    let z = textureLoad(map, clamp(vec2i(q.xy * size + o * reach), vec2i(0), last), 0);
    if (how == 1) { sum += select(0.0, 1.0, q.z + bias <= z); } else { sum += select(0.0, 1.0, q.z - bias >= z); }
  }
  return sum / 9.0;
}
`
