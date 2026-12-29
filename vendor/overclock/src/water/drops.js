// What spray is made of when one looks closely: a square of drops as they hang
// in the air, and of the torn water they came off, made once on the GPU at
// start-up. It can be laid side by side; spray.js cuts its clouds out of it.
//   r  drops of a millimetre, very many
//   g  drops like peas and smaller
//   b  drops as thick as a finger, few
//   a  how far a place is inside of water that still holds together, 0..1,
//      as much of one as of the other: what is over a number shows, and the
//      number rises while it falls apart
// All of it is dense in some places and thin in others: torn water leaves in
// jets. Farther off the drops run together into a haze by themselves.
// And a second picture, of white water as one sees it from there (strewn-wgsl.js).
import * as T from "../../three/build/three.webgpu.js"
import {noiseWgsl} from './flow-wgsl.js'
import {tiledWgsl} from './falls-wgsl.js'
import {STREWN,STREWN_THROWS,STREWN_PARTS,STREWN_COUNTS,strewnBakeWgsl} from './strewn-wgsl.js'
import {shaderModule,kernel,sharedTexture,gpuTexture,once} from './gpu-kit.js'

// Metres across, and texels.
export const DROPS_TILE=.64,DROPS_SIZE=512
const SIZE=DROPS_SIZE
// How many of each, and threads with beads on them.
const MANY=[9000,1900,170,70],ALL=MANY.reduce((a,b)=>a+b)

export const dropsWgsl=/* wgsl */`
@group(0) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var raw: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> pile: array<atomic<u32>>;
${noiseWgsl}
${tiledWgsl}
const SIZE = ${SIZE};
const TEXEL = ${DROPS_TILE/SIZE};
var<private> dice: u32;
fn roll() -> f32 {
  dice = dice * 747796405u + 2891336453u;
  let w = ((dice >> ((dice >> 28u) + 4u)) ^ dice) * 277803737u;
  return f32(((w >> 22u) ^ w) >> 8u) / 16777216.0;
}
fn dense(uv: vec2f) -> f32 {
  let d = clamp(0.42 + 1.1 * (tiled(uv, vec2f(3.0), 1.0) + 0.6 * tiled(uv, vec2f(6.0), 2.0) + 0.35 * tiled(uv, vec2f(12.0), 3.0) + 0.2 * tiled(uv, vec2f(24.0), 4.0)), 0.0, 1.0);
  return d * d;
}
// A drop of the radius r, metres.
fn put(uv: vec2f, r: f32, part: u32) {
  let c = uv * f32(SIZE);
  let R = r / TEXEL;
  let a = vec2i(floor(c - R - 1.0));
  let b = vec2i(floor(c + R + 1.0));
  for (var y = a.y; y <= b.y; y++) {
    for (var x = a.x; x <= b.x; x++) {
      let much = clamp(R + 0.5 - distance(vec2f(f32(x), f32(y)) + 0.5, c), 0.0, 1.0);
      if (much > 0.0) { atomicMax(&pile[u32((y + SIZE) % SIZE * SIZE + (x + SIZE) % SIZE) * 3u + part], u32(255.0 * much)); }
    }
  }
}
// (How many are larger than a size falls with its power of two and a half.)
fn between(least: f32, most: f32) -> f32 { return pow(mix(pow(least, -2.5), pow(most, -2.5), roll()), -0.4); }
@compute @workgroup_size(64)
fn strew(@builtin(global_invocation_id) id: vec3u) {
  let n = id.x;
  if (n >= ${ALL}u) { return; }
  dice = n * 747796405u + 2891336453u;
  _ = roll();
  _ = roll();
  var uv = vec2f(roll(), roll());
  for (var k = 0; k < 40 && roll() > dense(uv); k++) { uv = vec2f(roll(), roll()); }
  if (n < ${MANY[0]}u) { put(uv, between(0.0007, 0.0015), 0u); return; }
  if (n < ${MANY[0]+MANY[1]}u) { put(uv, between(0.0015, 0.0034), 1u); return; }
  if (n < ${MANY[0]+MANY[1]+MANY[2]}u) { put(uv, between(0.0036, 0.011), 2u); return; }
  // A thread: it bends, and gets thinner towards both ends.
  let r = roll();
  let long = 0.02 + 0.09 * r * r;
  let wide = 0.0009 + 0.0012 * roll();
  let steps = u32(ceil(1.5 * long / TEXEL));
  let part = 1u + u32(roll() < 0.5);
  var way = 6.2831853 * roll();
  var turn = 0.05 * (roll() - 0.5);
  for (var k = 0u; k < steps; k++) {
    turn = 0.985 * (turn + 0.012 * (roll() - 0.5));
    way += turn;
    uv = fract(uv + vec2f(cos(way), sin(way)) * long / f32(steps) / ${DROPS_TILE});
    put(uv, wide * (1.0 - 0.7 * abs(2.0 * f32(k) / f32(steps) - 1.0)) * select(1.0, 2.4, roll() < 0.02), part);
  }
}
@compute @workgroup_size(8, 8)
fn draw(@builtin(global_invocation_id) id: vec3u) {
  let k = (id.x + id.y * ${SIZE}u) * 3u;
  let at = (vec2f(id.xy) + 0.5) / f32(SIZE);
  // Ridges, so that it tears into threads and rags and not into blots.
  let uv = at + 0.03 * vec2f(tiled(at, vec2f(5.0), 11.0), tiled(at, vec2f(5.0), 12.0)) + 0.012 * vec2f(tiled(at, vec2f(11.0), 13.0), tiled(at, vec2f(11.0), 14.0));
  var sum = 1.1 * dense(at);
  var part = 1.0;
  for (var n = 4.0; n < 65.0; n *= 2.0) {
    sum += part * (1.0 - abs(2.0 * tiled(uv, vec2f(n), 20.0 + n)));
    part *= 0.62;
  }
  let torn = 0.5 + 0.5 * tanh((sum - 1.44) / 0.73);
  textureStore(dst, id.xy, vec4f(vec3f(f32(atomicLoad(&pile[k])), f32(atomicLoad(&pile[k + 1u])), f32(atomicLoad(&pile[k + 2u]))) / 255.0, torn));
}
@compute @workgroup_size(8, 8)
fn mip(@builtin(global_invocation_id) id: vec3u) {
  let a = vec2i(id.xy) * 2;
  if (any(vec2i(id.xy) >= vec2i(textureDimensions(dst)))) { return; }
  textureStore(dst, id.xy, 0.25 * (textureLoad(raw, a, 0) + textureLoad(raw, a + vec2i(1, 0), 0) + textureLoad(raw, a + vec2i(0, 1), 0) + textureLoad(raw, a + vec2i(1, 1), 0)));
}
`

export const dropsTexture=renderer=>once(renderer.backend.device,'water drops',async()=>{
  const device=renderer.backend.device,levels=1+Math.log2(SIZE),module=await shaderModule(device,'drops',dropsWgsl)
  const [strew,draw,mip]=await Promise.all([['strew','pile'],['draw','pile dst'],['mip','raw dst']].map(([entry,names])=>
    kernel(device,{module,code:dropsWgsl,entry,names:names.split(' '),label:'water drops '+entry})))
  const t=sharedTexture(renderer,{name:'water drops',width:SIZE,mips:levels,type:T.UnsignedByteType,anisotropy:4})
  const pile=device.createBuffer({label:'drops',size:SIZE*SIZE*12,usage:GPUBufferUsage.STORAGE})
  const e=device.createCommandEncoder({label:'drops'}),pass=e.beginComputePass()
  strew.run(pass,strew.group({pile}),Math.ceil(ALL/64))
  draw.run(pass,draw.group({pile,dst:t.view(0,0)}),SIZE/8,SIZE/8)
  for(let m=1;m<levels;m++){const n=Math.max(1,(SIZE>>m)/8|0);mip.run(pass,mip.group({raw:t.view(0,m-1),dst:t.view(0,m)}),n,n)}
  pass.end();device.queue.submit([e.finish()]);pile.destroy()
  return t
})

export const strewnPicture=device=>once(device,'water strewn',async()=>{
  const code=strewnBakeWgsl,module=await shaderModule(device,'strewn',code)
  const [strew,count,sum,draw]=await Promise.all([['strew','pile'],['count','pile counts'],['sum','counts'],['draw','pile counts dst']].map(([entry,names])=>
    kernel(device,{module,code,entry,names:names.split(' '),label:'water strewn '+entry})))
  const t=gpuTexture(device,{label:'water strewn',size:STREWN,format:'rgba8unorm'}),usage=GPUBufferUsage.STORAGE,view=t.texture.createView()
  const pile=device.createBuffer({label:'strewn',size:STREWN*STREWN*4*STREWN_PARTS,usage}),counts=device.createBuffer({label:'strewn, counted',size:4*STREWN_COUNTS,usage})
  const e=device.createCommandEncoder({label:'strewn'}),pass=e.beginComputePass(),n=STREWN/8
  strew.run(pass,strew.group({pile}),Math.ceil(STREWN_THROWS/64),STREWN_PARTS)
  count.run(pass,count.group({pile,counts}),n,n)
  sum.run(pass,sum.group({counts}),STREWN_PARTS)
  draw.run(pass,draw.group({pile,counts,dst:view}),n,n)
  pass.end();device.queue.submit([e.finish()]);pile.destroy();counts.destroy()
  return {texture:t.texture,view,bytes:t.bytes}
})
