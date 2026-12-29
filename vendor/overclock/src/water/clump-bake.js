// One clump of white water: what comes up where air has been beaten into it, by
// itself, in pictures made once on the graphics card at start-up. A real one is a
// great many drops thrown out in short jets from a few places close together, bent
// and torn by the eddies they leave with. Just that is done here: drops are thrown
// into a small cube, then light is let through it from six sides and what comes
// out at the front is kept, as the smoke of films is. So a clump can be lit from
// anywhere, and turned about the look like one pleases.
//
//   sides   how much light from the right, the left, above and below reaches what
//           one sees there
//   fronts  the same from in front and from behind; how far in front of its middle
//           it lies (0: at its back, 1: at its front), and how much it covers
//
// All of it is already as much less as it covers of what is behind it. There are
// SHAPES of them, one under the other, each at AGES ages, side by side: it leaves
// as one piece, bursts, and is strings and drops at the end.
import {shaderModule,kernel,gpuTexture,uniformBlock,blockText,once} from './gpu-kit.js'

export const CLUMPS={size:128,across:8,shapes:16,ages:4}
const N=CLUMPS.size,DROPS=1<<19,num=v=>{const t=(+v).toFixed(5);return t.includes('.')?t:t+'.0'}
const FIELDS={at:'vec2u',shape:'u32',age:'f32'}
// What they are like (tools/water-lab-breaker.js tries others).
// (Two numbers: some of them are like the first, some like the second, others
// between them.)
export const CLUMP={parts:17,apart:.44,jets:600,least:.045,most:.41,tail:7,thick:.018,soft:[.018,.008],bend:[.28,.18,.09,.04],bends:[.85,1.15],cells:[3,7,15,31],dense:[.06,.10],torn:.95,clots:36,deep:.30,cover:1.1,wide:.92}

export const clumpBakeWgsl=(K=CLUMP)=>blockText('Bake',FIELDS)+/* wgsl */`
@group(0) @binding(0) var<uniform> B: Bake;
@group(0) @binding(1) var<storage, read_write> lies: array<atomic<u32>>;
@group(0) @binding(2) var<storage, read_write> before: array<vec2f>;
@group(0) @binding(3) var sides: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(4) var fronts: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(5) var finer: texture_2d<f32>;
@group(0) @binding(6) var coarser: texture_storage_2d<rgba8unorm, write>;
const N = ${N};
fn cube(p: vec3i) -> u32 { return u32((p.z * N + p.y) * N + p.x); }
fn many(p: vec4u) -> vec4u {
  var v = p * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v = v ^ (v >> vec4u(16u));
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return v;
}
fn four(a: u32, b: u32) -> vec4f { return (vec4f(many(vec4u(a, b, 77u, B.shape)) >> vec4u(8u)) + 0.5) / 16777216.0; }
fn between(a: f32, b: f32) -> f32 { return mix(a, b, four(3u, 9u).x); }
fn spread(r: vec4f) -> vec3f {
  let a = sqrt(-2.0 * log(r.x));
  let b = sqrt(-2.0 * log(r.z));
  return vec3f(a * cos(6.2832 * r.y), a * sin(6.2832 * r.y), b * cos(6.2832 * r.w));
}
// How an eddy so large carries a place away (n: which of them).
fn eddies(p: vec3f, cells: f32, n: u32) -> vec3f {
  let q = (p + 2.0) * 0.5 * cells + 3.0;
  let i = vec3u(floor(q));
  let f = fract(q);
  let u = f * f * (3.0 - 2.0 * f);
  var sum = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let c = vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u);
    let w = mix(1.0 - u, u, vec3f(c));
    let r = many(vec4u(i + c, 1000u * n + B.shape));
    sum += w.x * w.y * w.z * (vec3f(r.xyz >> vec3u(8u)) / 8388608.0 - 1.0);
  }
  return sum;
}
@compute @workgroup_size(64)
fn clear_all(@builtin(global_invocation_id) id: vec3u) { atomicStore(&lies[id.x + id.y * 65536u], 0u); }
@compute @workgroup_size(64)
fn throw_all(@builtin(global_invocation_id) id: vec3u) {
  let a = four(id.x, 1u);
  let part = u32(a.x * ${num(K.parts)});
  let jet = part * 65536u + u32(a.y * ${num(K.jets)});
  // Where its burst is, which way its jet goes and how far, and how far it is in it.
  let p0 = four(part, 2u);
  let away = normalize(spread(four(part, 3u))) * ${num(K.apart)} * pow(p0.x, 0.45);
  let large = mix(0.62, 1.3, p0.y);
  let j = four(jet, 4u);
  let way = normalize(spread(four(jet, 5u)));
  let long = (${num(K.least)} + ${num(K.most-K.least)} * pow(j.x, ${num(K.tail)})) * large;
  let r = pow(a.z, 0.72);
  // It flies apart and slows down, and is torn, from its tip on.
  let grown = 1.0 - exp(-2.6 * B.age);
  let clot = four(jet * 128u + u32(r * ${num(K.clots)} * mix(0.4, 1.6, j.z) + j.w), 6u).x;
  let holds = select(0.04, 1.0, clot > ${num(K.torn)} * pow(B.age, 0.7) * clamp(1.7 * r - 0.25, 0.0, 1.0));
  let beside = spread(four(id.x, 7u)) * ${num(K.thick)} * mix(0.35, 1.5, j.y * j.y) * (1.2 - 0.8 * r) * sqrt(long / 0.25) + spread(four(id.x, 8u)) * between(${K.soft.map(num)});
  let p = away * (0.7 + 0.45 * grown) + way * r * long * (0.45 + 0.62 * grown) * 1.25 + beside;
  let far = length(p);
  let loose = (0.35 + 0.75 * grown) * (0.45 + 1.4 * far) * between(${K.bends.map(num)});
  var x = p;
  ${K.bend.map((b,k)=>`x += ${num(b)} * loose * eddies(p, ${num(K.cells[k])}, ${k+1}u);`).join('\n  ')}
  let much = 256.0 * holds * pow(long / 0.2, 1.4);
  let q = (x * ${num(K.wide)} + 1.0) * 0.5 * f32(N) - 0.5;
  let i = vec3i(floor(q));
  let f = fract(q);
  for (var k = 0; k < 8; k++) {
    let c = vec3i(k & 1, (k >> 1u) & 1, k >> 2u);
    let to = i + c;
    if (any(to < vec3i(1)) || any(to >= vec3i(N - 1))) { continue; }
    let w = mix(1.0 - f, f, vec3f(c));
    atomicAdd(&lies[cube(to)], u32(much * w.x * w.y * w.z + 0.5));
  }
}
fn dense(p: vec3i) -> f32 { return min(f32(atomicLoad(&lies[cube(p)])) * between(${K.dense.map(v=>num(v*1.6*700000/DROPS/256))}) * (1.25 - 0.55 * B.age), 2.5); }
// How much lies before each place, from the left (x) and from below (y).
@compute @workgroup_size(64)
fn along_x(@builtin(global_invocation_id) id: vec3u) {
  var sum = 0.0;
  for (var x = 0; x < N; x++) { let p = vec3i(x, vec2i(id.xy)); let d = dense(p); before[cube(p)].x = sum + 0.5 * d; sum += d; }
}
@compute @workgroup_size(64)
fn along_y(@builtin(global_invocation_id) id: vec3u) {
  var sum = 0.0;
  for (var y = 0; y < N; y++) { let p = vec3i(i32(id.x), y, i32(id.y)); let d = dense(p); before[cube(p)].y = sum + 0.5 * d; sum += d; }
}
// What is left of light on its way in: scattered many times, it reaches deeper.
fn through(t: vec4f) -> vec4f { let s = ${num(K.deep)} * t; return 0.45 * exp(-s) + 0.33 * exp(-0.3 * s) + 0.22 * exp(-0.07 * s); }
@compute @workgroup_size(8, 8)
fn look(@builtin(global_invocation_id) id: vec3u) {
  let at = vec2i(id.xy);
  var all = 0.0;
  for (var z = 0; z < N; z++) { all += dense(vec3i(at, z)); }
  var past = 0.0;
  var left = 1.0;
  var side = vec4f(0.0);
  var front = vec4f(0.0);
  for (var z = N - 1; z >= 0; z--) {
    let p = vec3i(at, z);
    let d = dense(p);
    if (d <= 0.0) { continue; }
    let w = left * (1.0 - exp(-${num(K.cover)} * d));
    let here = before[cube(p)];
    let whole = vec2f(before[cube(vec3i(N - 1, at.y, z))].x, before[cube(vec3i(at.x, N - 1, z))].y);
    past += d;
    side += w * through(vec4f(whole.x - here.x, here.x, whole.y - here.y, here.y));
    front += w * vec4f(through(vec4f(past - 0.5 * d, all - past + 0.5 * d, 0.0, 0.0)).xy, (f32(z) + 0.5) / f32(N), 1.0);
    left -= w;
    if (left < 0.002) { break; }
  }
  textureStore(sides, B.at + id.xy, side);
  textureStore(fronts, B.at + id.xy, front);
}
@compute @workgroup_size(8, 8)
fn mip(@builtin(global_invocation_id) id: vec3u) {
  let a = vec2i(id.xy) * 2;
  textureStore(coarser, id.xy, 0.25 * (textureLoad(finer, a, 0) + textureLoad(finer, a + vec2i(1, 0), 0) + textureLoad(finer, a + vec2i(0, 1), 0) + textureLoad(finer, a + vec2i(1, 1), 0)));
}
`

export async function bakeClumps(device,like=CLUMP){
  const code=clumpBakeWgsl(like),module=await shaderModule(device,'water clumps',code),{across,shapes,ages}=CLUMPS,wide=N*across,mips=1+Math.log2(N/8),B=GPUBufferUsage
  const names={clear_all:'lies',throw_all:'B lies',along_x:'B lies before',along_y:'B lies before',look:'B lies before sides fronts',mip:'finer coarser'}
  const K=Object.fromEntries(await Promise.all(Object.entries(names).map(async([entry,list])=>[entry,await kernel(device,{module,code,entry,names:list.split(' '),label:'water clumps '+entry})])))
  const [sides,fronts]=['sides','fronts'].map(name=>gpuTexture(device,{label:'water clumps '+name,size:wide,format:'rgba8unorm',mips}))
  const lies=device.createBuffer({label:'water clumps, one of them',size:N**3*4,usage:B.STORAGE}),before=device.createBuffer({label:'water clumps, what lies before',size:N**3*8,usage:B.STORAGE}),used=[lies,before]
  for(let shape=0;shape<shapes;shape++){
    // (One shape at a time: the graphics card has other work to do meanwhile.)
    const e=device.createCommandEncoder({label:'water clumps'}),pass=e.beginComputePass({label:'water clumps'})
    for(let age=0;age<ages;age++){
      const n=shape*ages+age,b=uniformBlock(device,'Bake',FIELDS,'water clumps').set({at:[n%across*N,Math.floor(n/across)*N],shape,age:(age+1)/ages});b.flush();used.push(b)
      const all={B:b.buffer,lies,before,sides:sides.mip(0),fronts:fronts.mip(0)}
      K.clear_all.run(pass,K.clear_all.group(all),65536/64,Math.ceil(N**3/65536))
      K.throw_all.run(pass,K.throw_all.group(all),DROPS/64)
      K.along_x.run(pass,K.along_x.group(all),N/64*1,N,1)
      K.along_y.run(pass,K.along_y.group(all),N/64*1,N,1)
      K.look.run(pass,K.look.group(all),N/8,N/8)
    }
    pass.end();device.queue.submit([e.finish()])
  }
  const e=device.createCommandEncoder({label:'water clumps'}),pass=e.beginComputePass({label:'water clumps'})
  for(const t of [sides,fronts])for(let m=1;m<mips;m++)K.mip.run(pass,K.mip.group({finer:t.mip(m-1),coarser:t.mip(m)}),(wide>>m)/8,(wide>>m)/8)
  pass.end();device.queue.submit([e.finish()])
  for(const b of used)b.destroy()
  return {sides:sides.texture.createView(),fronts:fronts.texture.createView(),textures:[sides.texture,fronts.texture],bytes:sides.bytes+fronts.bytes}
}
export const clumpPictures=device=>once(device,'water clumps',()=>bakeClumps(device))
