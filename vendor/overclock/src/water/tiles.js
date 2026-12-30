// The mesh of the water: one square patch of 8 x 8 quads, drawn many times
// in rings around the eye, each ring twice as coarse as the one inside it.
// A compute pass picks the patches that hold water and lie in view, so dry
// land costs nothing and nobody has to build a mesh for a river. A vertex
// slides onto the coarser ring's grid before the rings meet: no cracks and
// no pops.
import * as T from "../../three/build/three.webgpu.js"
import {attribute,positionGeometry,uniform,float,vec3,wgslFn} from "../../three/build/three.tsl.js"
import {uniformBlock,blockText,shaderModule,kernel,bindings,once} from './gpu-kit.js'
import {readCode} from './foam-look.js'
import {BANDS,COUNTS} from './sight.js'

// HALF: how many squares wide a ring is from the eye to its rim. A square is as wide as the
// hundredth part or so of how far away it is: with half as many the waves of some metres on
// the open sea were flat pictures from 60 m on, and hid nothing behind them.
const QUADS=8,HALF=96,PER_RING=(2*HALF/QUADS)**2
// How far from the eye whipped water stands up in lumps, metres. What lies nearer is drawn twice,
// as high as those reach and as it lies (picture-wgsl.js `far_heaps`). NEAR: how many patches
// that may be: all of the first three rings.
export const HEAPS_FAR=40
export const NEAR=2.5*PER_RING
const FIELDS={planes:'array<vec4f,6>',beside:'array<vec4f,6>',eye:'vec4f',grids:'mat4x4f',datum:'f32',quad:'f32',lift:'f32',sea:'f32',rings:'u32',most:'u32',levels:'i32',horizon:'f32'}
// How far beside the picture water counts as in view: the turn of the camera
// (radians) and metres.
const TURN=.26,MARGIN=1.5
// Where a corner of a patch lies and how wide its squares are there. tile: a
// patch as 'pick' writes it. corner: 0 to 8 both ways. drawn_out: from what
// width of square on a ring goes on to the horizon, and how many times as far.
export const placeWgsl=/* wgsl */`
fn water_place(tile: vec4f, corner: vec2f, eye: vec2f, drawn_out: vec2f) -> vec3f {
  let q = tile.z;
  let raw = tile.xy + corner * q;
  let far = abs(raw - eye);
  let morph = smoothstep(${(.625*HALF).toFixed(1)}, ${(.84375*HALF).toFixed(1)}, max(far.x, far.y) / q);
  let on = raw - fract(corner * 0.5) * 2.0 * q * morph - eye;
  let reach = clamp((max(abs(on.x), abs(on.y)) / q - ${HALF/2}.0) / ${HALF/2}.0, 0.0, 1.0);
  return vec3f(eye + on * (1.0 + reach * reach * select(0.0, drawn_out.y, q > drawn_out.x)), q * (1.0 + morph));
}
`
// How wide a piece of the solved water a corner there reads: as wide as a square was while
// a ring had half as many. The squares are finer now for the waves that the mesh adds by itself, and
// the water's own cells have nothing to do with those. How wide they are read says how near a place
// counts as well: where a film on a wall may stand over the pool at its foot, how the lip of a fall
// lies, whether water hangs from a stone (`water_corner_at` in fields.js, `hangs` in
// picture-wgsl.js). With the finer squares that reached twice as far, and a film on the rock beside
// a fall held up a spike of smooth water five metres high.
// q: how wide the squares of the patch are, quad: how wide they are here, as water_place has it.
export const readsWgsl=/* wgsl */`
fn water_reads(p: vec2f, q: f32, quad: f32, eye: vec2f) -> f32 {
  let d = max(abs(p.x - eye.x), abs(p.y - eye.y)) / q;
  return select(q * (1.0 + smoothstep(${(.3125*HALF).toFixed(1)}, ${(.421875*HALF).toFixed(1)}, d)), 2.0 * quad, d >= ${HALF/2}.0);
}
`
const code=/* wgsl */`
@group(0) @binding(0) var<uniform> U: Tiles;
@group(0) @binding(1) var surfaces: texture_2d_array<f32>;
@group(0) @binding(2) var<storage, read_write> tiles: array<vec4f>;
struct Args { indices: u32, instances: atomic<u32>, first: u32, base: u32, start: u32 }
@group(0) @binding(3) var<storage, read_write> args: Args;
// For sight.js: how many patches of each band are in view or just beside it.
@group(0) @binding(4) var<storage, read_write> counts: array<atomic<u32>, ${COUNTS}>;
@group(0) @binding(5) var<storage, read> mist: array<vec4f, 2>;
// The same patches once more, those near the eye first and then the others, and what draws them:
// five numbers for each.
@group(0) @binding(6) var<storage, read_write> parted: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> partedArgs: array<atomic<u32>, 10>;
fn beside(near: vec3f, last: vec3f) -> bool {
  for (var f = 0; f < 6; f++) {
    let p = U.beside[f];
    if (dot(p.xyz, select(near, last, p.xyz > vec3f(0.0))) + p.w < 0.0) { return false; }
  }
  return true;
}
@compute @workgroup_size(1)
fn veiled() {
  if (mist[0].w > 0.5 && beside(mist[0].xyz, mist[1].xyz)) { atomicStore(&counts[${2*BANDS}], 1u); }
}
fn ring_centre(q: f32) -> vec2f { let s = ${2*QUADS}.0 * q; return round(U.eye.xy / s) * s; }
// The last ring is drawn out to the horizon.
fn drawn_out(p: vec2f, q: f32) -> vec2f {
  let d = p - U.eye.xy;
  let s = clamp((max(abs(d.x), abs(d.y)) / q - ${HALF/2}.0) / ${HALF/2}.0, 0.0, 1.0);
  return U.eye.xy + d * (1.0 + s * s * max(U.horizon / (${HALF}.0 * q) - 1.0, 0.0));
}
fn holds(c: i32, lo: vec2f, hi: vec2f) -> bool {
  let g = U.grids[c];
  return g.w > 0.0 && all(lo >= g.xy + 0.02 * g.z) && all(hi <= g.xy + 0.98 * g.z);
}
@compute @workgroup_size(64)
fn pick(@builtin(global_invocation_id) id: vec3u) {
  let ring = id.x / ${PER_RING}u;
  if (ring >= U.rings) { return; }
  let k = id.x % ${PER_RING}u;
  let q = U.quad * f32(1u << ring);
  let side = ${QUADS}.0 * q;
  let lo = ring_centre(q) - ${HALF}.0 * q + vec2f(f32(k % ${2*HALF/QUADS}u), f32(k / ${2*HALF/QUADS}u)) * side;
  let hi = lo + side;
  if (ring > 0u) {
    let c = ring_centre(0.5 * q);
    let e = ${HALF/2}.0 * q + 0.01 * q;
    if (all(lo > c - e) && all(hi < c + e)) { return; }
  }
  var least = lo;
  var most2 = hi;
  if (ring == U.rings - 1u && U.sea > -9.0e4) {
    let a = drawn_out(lo, q);
    let b = drawn_out(hi, q);
    let c = drawn_out(vec2f(lo.x, hi.y), q);
    let d = drawn_out(vec2f(hi.x, lo.y), q);
    least = min(min(a, b), min(c, d));
    most2 = max(max(a, b), max(c, d));
  }
  var low = 1e6;
  var high = -1e6;
  var layer = -1;
  for (var c = 0; c < 4; c++) { if (holds(c, lo, hi)) { layer = c; break; } }
  if (layer >= 0) {
    let n = i32(textureDimensions(surfaces).x);
    let dx = U.grids[layer].z / f32(n);
    let m = clamp(i32(ceil(log2(side / (4.0 * dx)))), 0, U.levels - 1);
    let t = dx * f32(1 << u32(m));
    let size = n >> u32(m);
    let a = vec2i(floor(lo / t + 0.01));
    let b = vec2i(floor(hi / t - 0.01));
    for (var y = a.y; y <= b.y; y++) {
      for (var x = a.x; x <= b.x; x++) {
        let s = textureLoad(surfaces, ((vec2i(x, y) % size) + size) % size, layer, m);
        if (s.y > 0.0) { low = min(low, s.x); high = max(high, s.x); }
      }
    }
  }
  if (high < low) {
    if (U.sea < -9.0e4 || layer >= 0) { return; }
    low = U.sea - U.datum;
    high = low;
  }
  // (What hangs between two levels belongs to both.)
  var deepest = low;
  var highest = high;
  if (layer >= 0 && layer < 2) {
    let n = i32(textureDimensions(surfaces).x);
    let m = U.levels - 1;
    let t = U.grids[layer].z / f32(n >> u32(m));
    let size = n >> u32(m);
    let reach = max(side, 3.0);
    let a = vec2i(floor((lo - reach) / t));
    let b = vec2i(floor((hi + reach) / t));
    let far = max((b - a + 3) / 4, vec2i(1));
    for (var y = a.y; y <= b.y; y += far.y) {
      for (var x = a.x; x <= b.x; x += far.x) {
        let s = textureLoad(surfaces, ((vec2i(x, y) % size) + size) % size, layer, m);
        if (s.y > 0.0) { deepest = min(deepest, s.x); highest = max(highest, s.x); }
      }
    }
  }
  if (beside(vec3f(least.x, deepest + U.datum - U.lift, least.y), vec3f(most2.x, highest + U.datum + U.lift, most2.y))) {
    let apart = length(max(max(least - U.eye.xy, U.eye.xy - most2), vec2f(0.0)));
    atomicAdd(&counts[${BANDS} + select(select(3, layer + 1, layer >= 0 && layer < 2), 0, layer == 0 && apart < U.eye.w)], 1u);
  }
  let near = vec3f(least.x, low + U.datum - U.lift, least.y);
  let last = vec3f(most2.x, high + U.datum + U.lift, most2.y);
  for (var f = 0; f < 6; f++) {
    let p = U.planes[f];
    if (dot(p.xyz, select(near, last, p.xyz > vec3f(0.0))) + p.w < 0.0) { return; }
  }
  let at = atomicAdd(&args.instances, 1u);
  if (at < U.most) { tiles[at] = vec4f(lo, q, f32(layer)); }
  let eye = U.eye.xzy;
  let close = length(max(max(near - eye, eye - last), vec3f(0.0))) < ${HEAPS_FAR}.0;
  let n = atomicAdd(&partedArgs[select(6u, 1u, close)], 1u);
  if (n < select(U.most, ${NEAR}u, close)) { parted[n + select(${NEAR}u, 0u, close)] = vec4f(lo, q, f32(layer)); }
}
`

export const tileKernel=device=>once(device,'water tiles',async()=>{
  const text=blockText('Tiles',FIELDS)+code,module=await shaderModule(device,'water tiles',text)
  const [pick,veiled]=await Promise.all([['pick','U surfaces tiles args counts parted partedArgs'],['veiled','U counts mist']].map(([entry,names])=>kernel(device,{module,code:text,entry,names:names.split(' '),label:'water tiles '+entry})))
  return {pick,veiled}
})
// The six planes around what a camera sees, inwards: four numbers for each, less than nothing
// on the far side. by: metres that they stand farther out.
const frustum=new T.Frustum(),matrix=new T.Matrix4()
export function planesOf(camera,by=0,through=matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)){
  frustum.setFromProjectionMatrix(through,camera.coordinateSystem,camera.reversedDepth)
  return new Float32Array(frustum.planes.flatMap(p=>[p.normal.x,p.normal.y,p.normal.z,p.constant+by]))
}
export async function waterTiles(renderer,{fields,quad=.125,rings=8,most=8192,lift=.6}){
  const backend=renderer.backend,device=backend.device
  const U=uniformBlock(device,'Tiles',FIELDS,'water tiles'),K=await tileKernel(device)
  const geometry=new T.InstancedBufferGeometry(),position=new Float32Array((QUADS+1)**2*3),index=[]
  for(let j=0,o=0;j<=QUADS;j++)for(let i=0;i<=QUADS;i++,o+=3){position[o]=i;position[o+2]=j}
  for(let j=0;j<QUADS;j++)for(let i=0;i<QUADS;i++){
    const a=j*(QUADS+1)+i,b=a+1,c=a+QUADS+1,d=c+1
    if((i+j)&1)index.push(a,c,b,b,c,d);else index.push(a,c,d,a,d,b)
  }
  geometry.setAttribute('position',new T.BufferAttribute(position,3));geometry.setIndex(index)
  const rows=new T.StorageInstancedBufferAttribute(new Float32Array(most*4),4)
  const args=new T.IndirectStorageBufferAttribute(new Uint32Array([index.length,0,0,0,0]),1)
  backend.createStorageAttribute(rows);backend.createIndirectStorageAttribute(args)
  geometry.setAttribute('waterTile',rows);geometry.setIndirect(args)
  geometry.instanceCount=most
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),Infinity)
  const B=GPUBufferUsage,groups=bindings()
  const buffers={tiles:backend.get(rows).buffer,args:backend.get(args).buffer,
    parted:device.createBuffer({label:'water patches, near and far',size:16*(NEAR+most),usage:B.STORAGE|B.VERTEX}),
    partedArgs:device.createBuffer({label:'water patches, near and far, how many',size:40,usage:B.STORAGE|B.INDIRECT|B.COPY_DST})}
  const eye=uniform(new T.Vector2()),out=uniform(new T.Vector2(1e9,0)),broad=new T.Matrix4(),reset=new Uint32Array([index.length,0,0,0,0]),resetParted=new Uint32Array([...reset,...reset])
  const view=fields.maps.surface.texture.createView({dimension:'2d-array'})

  // The vertex: its place in the world and what the fields say there.
  const lies=wgslFn(placeWgsl)({tile:attribute('waterTile','vec4'),corner:positionGeometry.xz,eye,drawn_out:out}).toVar(),place=lies.xy
  const seen=wgslFn(/* wgsl */`fn water_corner(surfaces: texture_2d_array<f32>, p: vec2f, quad: f32, grids: mat4x4f, beyond: vec2f) -> vec4f { return water_vertex(surfaces, p, quad, grids, beyond); }`,[readCode])
  const reads=wgslFn(readsWgsl)({p:place,q:attribute('waterTile','vec4').z,quad:lies.z,eye})
  const found=seen({surfaces:fields.nodes.surface,p:place,quad:reads,grids:fields.grids,beyond:fields.beyond}).toVar()
  return {
    geometry,eye,out,rings,finest:quad,
    // For passes that draw the mesh themselves (picture.js): the patches in
    // view, how many (as a draw takes it), the same with those near the eye
    // before the others, and the corners of one patch.
    buffers,corners:index,
    // The same for any place: height above the datum, depth, layer + 1.
    at:(p,quad)=>seen({surfaces:fields.nodes.surface,p,quad:float(quad),grids:fields.grids,beyond:fields.beyond}),
    // World position of a vertex; depth and layer + 1 beside it.
    position:vec3(place.x,found.x.add(fields.datum),place.y),depth:found.y,layer:found.z,place,quad:lies.z,
    // Pick the patches for a camera. sea: level of a sea without shores, or
    // null. counts: a buffer (sight.js), near: as far as its first band goes,
    // mist: the box of the air over the water.
    update({camera,encoder,sea=null,swell=0,counts,near=0,mist}){
      camera.updateMatrixWorld()
      const e=camera.matrixWorld.elements,planes=planesOf(camera)
      // The same view, some degrees wider all round.
      broad.copy(camera.projectionMatrix)
      for(const k of [0,5]){
        const half=Math.atan(1/Math.abs(broad.elements[k]))
        broad.elements[k]*=camera.isPerspectiveCamera?Math.tan(half)/Math.tan(Math.min(half+TURN,1.5)):.8
      }
      const beside=planesOf(camera,MARGIN,broad.multiply(camera.matrixWorldInverse))
      eye.value.set(e[12],e[14])
      const widest=quad*2**(rings-1),horizon=camera.far*.985
      out.value.set(sea===null?1e9:widest*.75,Math.max(horizon/(HALF*widest)-1,0))
      fields.beyond.value.set(sea===null?0:sea-fields.datum.value,sea===null?0:60)
      U.set({planes,beside,eye:[e[12],e[14],e[13],near],grids:fields.grids.value.elements,datum:fields.datum.value,quad,lift:lift+swell,sea:sea??-1e5,rings,most,levels:fields.levels,horizon}).flush()
      device.queue.writeBuffer(buffers.args,0,reset);device.queue.writeBuffer(buffers.partedArgs,0,resetParted)
      const pass=encoder.beginComputePass({label:'water tiles'})
      K.pick.run(pass,groups.get(K.pick,{U:U.buffer,surfaces:view,...buffers,counts}),Math.ceil(rings*PER_RING/64))
      if(mist)K.veiled.run(pass,groups.get(K.veiled,{U:U.buffer,counts,mist}),1)
      pass.end()
    },
    async count(){
      const b=device.createBuffer({size:20,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),e=device.createCommandEncoder()
      e.copyBufferToBuffer(buffers.args,0,b,0,20);device.queue.submit([e.finish()])
      await b.mapAsync(GPUMapMode.READ)
      const n=new Uint32Array(b.getMappedRange())[1];b.destroy()
      return {tiles:n,triangles:n*index.length/3}
    },
    dispose(){geometry.dispose();U.destroy();buffers.parted.destroy();buffers.partedArgs.destroy();groups.clear()}
  }
}
