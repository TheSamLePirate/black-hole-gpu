// The foam on open water, as a net. What a crest leaves behind floats, and what floats
// gathers where the water under it draws together: along lines, and most where lines meet.
// So it is no field of blots with holes in it but threads with knots, some fingers wide,
// drawn out along the wind the longer it lies there.
//
// That is how its picture is made, once, when the water loads (whitecaps.js `foamWeb`): grains
// lie evenly over a tile, each is carried by eddies of five sizes as far as they carry it
// before they turn over, and then they are counted. (x = a + grad phi(a) is how Zel'dovich
// (1970) made the web of galaxies out of an even gas: Astron. Astrophys. 5, 84. The cause is
// the same.) Each place of the picture then says how many of all places have more grains than it
// has, as a normal number: where only a share of the water is to be white, those are white
// whose number is below that of the share, wherever that share comes from.
//
// Averages of such numbers are normal too, and it is known how much an average over so many
// texels still varies. So a pixel that covers a whole net knows how much of it is
// white without seeing any of it, and there is as much foam from however far.
//   r  lace: as eddies leave it, the same each way
//   g  streaks: drawn out along the wind (y)
//   b  lumps of some hands' breadth, for what is torn from the edges of whipped water
//   a  the same some paces wide
// (all as normal numbers, from -3 to 3)
import {noiseWgsl} from './flow-wgsl.js'
import {tiledWgsl} from './falls-wgsl.js'

// Texels, each way; metres across the wind and along it that a tile of each covers.
export const WEB=512,LACE=Object.freeze([12.8,12.8]),STREAKS=Object.freeze([12.8,51.2])
export const WEB_LEVELS=1+Math.log2(WEB)
// Grains for each texel, each way; how finely a grain is shared out among four; how finely
// their numbers are told apart: so many steps, from this power of two on over so many.
const OVER=3,UNIT=4096,STEPS=4096,LOWEST=-10,OCTAVES=16
export const WEB_GRAINS=WEB*OVER,WEB_COUNTS=STEPS
// The eddies: cells of a tile, how far they carry a grain against how wide they are, and
// how much of that goes round and draws nothing together. even: how wide around a place
// (metres) and how far its number is weighed against what lies there on the whole, so that
// thin threads far from any knot count as well. (Carried farther than about to where they meet,
// grains that crossed fill the room between two lines, with an edge like a ruler's along the
// wind: so the streaks have less of it.)
const KINDS=[
  {size:LACE,eddies:[[5,5,.15,.25],[11,11,.17,.3],[27,27,.14,.45],[64,64,.11,.5],[128,128,.08,.5]],even:[.3,.3],much:.8},
  {size:STREAKS,eddies:[[6,2,.04,.1],[13,5,.042,.12],[21,13,.045,.2],[47,40,.055,.3],[107,114,.05,.4]],even:[.3,2],much:.85}
]
// How steep the noise is that they are made of, each way, root mean square, to a cell.
const STEEP=.938
const num=v=>v.toFixed(5)
const carried=({size,eddies},kind)=>eddies.map(([nx,nz,far,round],k)=>{
  const x=size[0]/nx,z=size[1]/nz,s=far*Math.sqrt(x*z)/(STEEP*Math.sqrt(.5*(x**-2+z**-2)))*WEB,seed=211*(2*k+10*kind)
  return `  d += vec2f(${num(s/size[0]/x)}, ${num(s/size[1]/z)}) * tiled_slope(uv, vec2f(${nx}.0, ${nz}.0), ${seed+1}.0)
    + vec2f(${num(s*round/size[0]/z)}, ${num(-s*round/size[1]/x)}) * tiled_slope(uv, vec2f(${nx}.0, ${nz}.0), ${seed+212}.0).yx;`
}).join('\n')
const wide=(k,axis)=>KINDS[k].even[axis]/(KINDS[k].size[axis]/WEB)

// The two of `erf` by which both ways are the same (Winitzki): what share lies under a
// normal number, and the number that a share lies under.
const normalWgsl=/* wgsl */`
fn web_below(x: f32) -> f32 {
  let u = 0.5 * x * x;
  return 0.5 + 0.5 * sign(x) * sqrt(1.0 - exp(-u * (1.27324 + 0.147 * u) / (1.0 + 0.147 * u)));
}
fn web_normal(share: f32) -> f32 {
  let s = clamp(share, 0.0001, 0.9999);
  let l = log(4.0 * s * (1.0 - s));
  let a = 4.33075 + 0.5 * l;
  return sign(s - 0.5) * sqrt(2.0 * max(sqrt(max(a * a - 6.802721 * l, 0.0)) - a, 0.0));
}
`
export const webBakeWgsl=/* wgsl */`
@group(0) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var<storage, read_write> pile: array<atomic<u32>>;
@group(0) @binding(2) var<storage, read_write> dense: array<f32>;
@group(0) @binding(3) var<storage, read_write> broad: array<f32>;
@group(0) @binding(4) var<storage, read_write> counts: array<atomic<u32>>;
@group(0) @binding(5) var finer: texture_2d<f32>;
${noiseWgsl}
${tiledWgsl}
${normalWgsl}
const N = ${WEB};
const STEPS = ${STEPS}u;
fn at(kind: u32, i: vec2i) -> u32 { return kind * ${WEB*WEB}u + u32(((i.y % N) + N) % N * N + ((i.x % N) + N) % N); }
// How \`tiled\` changes to the right and down, to a cell.
fn tiled_slope(uv: vec2f, n: vec2f, seed: f32) -> vec2f {
  let p = uv * n;
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let ga = noise_grad(wrapped(i, n) + seed);
  let gb = noise_grad(wrapped(i + vec2f(1.0, 0.0), n) + seed);
  let gc = noise_grad(wrapped(i + vec2f(0.0, 1.0), n) + seed);
  let gd = noise_grad(wrapped(i + vec2f(1.0, 1.0), n) + seed);
  let a = dot(ga, f);
  let b = dot(gb, f - vec2f(1.0, 0.0));
  let c = dot(gc, f - vec2f(0.0, 1.0));
  let d = dot(gd, f - vec2f(1.0, 1.0));
  return 1.5 * (mix(mix(ga, gb, u.x), mix(gc, gd, u.x), u.y) + du * vec2f(mix(b - a, d - c, u.y), mix(c - a, d - b, u.x)));
}
// How many texels a grain is carried that lies at uv.
fn lace_way(uv: vec2f) -> vec2f {
  var d = vec2f(0.0);
${carried(KINDS[0],0)}
  return d;
}
fn streak_way(uv: vec2f) -> vec2f {
  var d = vec2f(0.0);
${carried(KINDS[1],1)}
  return d;
}
@compute @workgroup_size(8, 8)
fn carry(@builtin(global_invocation_id) id: vec3u) {
  let a = (vec2f(id.xy) + 0.5) / ${OVER}.0;
  var way: vec2f;
  if (id.z == 0u) { way = lace_way(a / f32(N)); } else { way = streak_way(a / f32(N)); }
  let to = a + way - 0.5;
  let i = vec2i(floor(to));
  let f = to - floor(to);
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    atomicAdd(&pile[at(id.z, i + o)], u32(round(${UNIT}.0 * w)));
  }
}
@compute @workgroup_size(8, 8)
fn soften(@builtin(global_invocation_id) id: vec3u) {
  var sum = 0.0;
  var all_ = 0.0;
  for (var k = 0; k < 25; k++) {
    let o = vec2i(k % 5, k / 5) - 2;
    let w = exp(-0.78 * f32(o.x * o.x + o.y * o.y));
    sum += w * f32(atomicLoad(&pile[at(id.z, vec2i(id.xy) + o)]));
    all_ += w;
  }
  dense[at(id.z, vec2i(id.xy))] = sum / (all_ * ${UNIT*OVER*OVER}.0);
}
@compute @workgroup_size(8, 8)
fn across(@builtin(global_invocation_id) id: vec3u) {
  let far = select(${num(wide(0,0))}, ${num(wide(1,0))}, id.z == 1u);
  let reach = i32(ceil(2.6 * far));
  var sum = vec2f(0.0);
  for (var k = -reach; k <= reach; k++) {
    let w = exp(-0.5 * f32(k * k) / (far * far));
    sum += w * vec2f(dense[at(id.z, vec2i(id.xy) + vec2i(k, 0))], 1.0);
  }
  broad[at(id.z, vec2i(id.xy))] = sum.x / sum.y;
}
fn step_of(v: f32) -> u32 { return u32(clamp((log2(max(v, 1e-6)) - ${LOWEST}.0) * ${num(STEPS/OCTAVES)}, 0.0, ${STEPS-1}.0)); }
@compute @workgroup_size(8, 8)
fn weigh(@builtin(global_invocation_id) id: vec3u) {
  let far = select(${num(wide(0,1))}, ${num(wide(1,1))}, id.z == 1u);
  let reach = i32(ceil(2.6 * far));
  var sum = vec2f(0.0);
  for (var k = -reach; k <= reach; k++) {
    let w = exp(-0.5 * f32(k * k) / (far * far));
    sum += w * vec2f(broad[at(id.z, vec2i(id.xy) + vec2i(0, k))], 1.0);
  }
  let here = at(id.z, vec2i(id.xy));
  let v = dense[here] / pow(sum.x / sum.y + 0.12, select(${num(KINDS[0].much)}, ${num(KINDS[1].much)}, id.z == 1u));
  dense[here] = v;
  atomicAdd(&counts[id.z * STEPS + step_of(v)], 1u);
}
// (For each step twice how many have more, and once more how many are in it.)
@compute @workgroup_size(1)
fn sum(@builtin(global_invocation_id) id: vec3u) {
  var more = 0u;
  for (var k = STEPS; k > 0u; k--) {
    let own = atomicLoad(&counts[id.x * STEPS + k - 1u]);
    atomicStore(&counts[id.x * STEPS + k - 1u], 2u * more + own);
    more += own;
  }
}
fn number_of(kind: u32, i: vec2i) -> f32 { return web_normal(f32(atomicLoad(&counts[kind * STEPS + step_of(dense[at(kind, i)])])) / ${2*WEB*WEB}.0); }
@compute @workgroup_size(8, 8)
fn draw(@builtin(global_invocation_id) id: vec3u) {
  let i = vec2i(id.xy);
  let uv = (vec2f(id.xy) + 0.5) / f32(N);
  let lumps = 0.82 * tiled(uv, vec2f(16.0, 13.0), 3001.0) + 0.57 * tiled(uv, vec2f(43.0, 36.0), 3307.0);
  let paces = 0.82 * tiled(uv, vec2f(6.0, 4.0), 3607.0) + 0.57 * tiled(uv, vec2f(13.0, 9.0), 3911.0);
  textureStore(dst, id.xy, 0.5 + vec4f(number_of(0u, i), number_of(1u, i), lumps / 0.33, paces / 0.33) / 6.0);
}
@compute @workgroup_size(8, 8)
fn mip(@builtin(global_invocation_id) id: vec3u) {
  let a = vec2i(id.xy) * 2;
  if (any(vec2i(id.xy) >= vec2i(textureDimensions(dst)))) { return; }
  textureStore(dst, id.xy, 0.25 * (textureLoad(finer, a, 0) + textureLoad(finer, a + vec2i(1, 0), 0) + textureLoad(finer, a + vec2i(0, 1), 0) + textureLoad(finer, a + vec2i(1, 1), 0)));
}
`

// What reads it (after windShareWgsl and pickWgsl). binding: that of the picture; `smp` is a
// sampler that repeats.
export const webWgsl=binding=>/* wgsl */`
@group(0) @binding(${binding}) var web: texture_2d<f32>;
const web_LACE = vec2f(${LACE.map(num).join(', ')});
const web_STREAKS = vec2f(${STREAKS.map(num).join(', ')});
${normalWgsl}
// The four numbers of a place: metres across the wind and along it. dx, dy: what a pixel
// covers of that. No two places look alike (\`ww_patches\`).
fn web_at(at: vec2f, dx: vec2f, dy: vec2f, size: vec2f) -> vec4f {
  let q = at / size;
  let u = ww_patches(q);
  var s = vec4f(0.0);
  for (var k = 0; k < 3; k++) {
    let w = pick3(u.share, k);
    if (w > 0.0) { s += w * (textureSampleGrad(web, smp, q + ww_shift(u, k), dx / size, dy / size) - 0.5); }
  }
  return 6.0 * s;
}
// The same without that, for finer copies of it: nobody sees those by themselves.
fn web_plain(at: vec2f, dx: vec2f, dy: vec2f, size: vec2f) -> vec4f { return 6.0 * (textureSampleGrad(web, smp, at / size, dx / size, dy / size) - 0.5); }
// How much of what it varies such a pixel does not see: of lace, of streaks and of lumps.
fn web_hidden(dx: vec2f, dy: vec2f, size: vec2f) -> vec3f {
  let a = ${WEB}.0 * length(dx / size) / vec3f(12.3, 11.1, 18.0);
  let b = ${WEB}.0 * length(dy / size) / vec3f(12.3, 11.1, 18.0);
  return 1.0 - inverseSqrt((1.0 + pow(a, vec3f(1.65, 1.76, 1.75))) * (1.0 + pow(b, vec3f(1.65, 1.76, 1.75))));
}
// How much of a pixel is white where a \`share\` of the water around it is, whose number here
// is n. soft: how soft its edges are, against how much it varies.
fn web_cover(share: f32, n: f32, hidden: f32, soft: f32) -> f32 {
  if (share < 0.0003) { return 0.0; }
  return web_below((web_normal(share) * sqrt(1.0 + soft * soft) - n) / sqrt(hidden + soft * soft));
}
`
