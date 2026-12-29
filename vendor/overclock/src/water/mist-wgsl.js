// The air over the live window, per block of 4 x 4 cells (half a metre):
// mist where water comes down hard, blown about and thinning out; how the
// falling water drives the surface away from where it lands; how high the
// shadow of the ground reaches over each block, and how much sun trees and
// all else that casts a shadow leave above that.
//
// veil:  x mist per metre just over the water, y x * its foot above the
//        datum, z x * how high it stands, w potential of the outflow (its
//        fall is the speed the surface has away from the landing, m2/s)
// shade: x height above the datum from which the sun is seen, y how much
//        of the sky is seen from the ground, z height of the ground, w how
//        much of the sun reaches the air above x
import {commonWgsl,noiseWgsl} from './flow-wgsl.js'
import {sunMapWgsl} from './sun-map.js'

// The falls that a plan knows (waterfalls.js) hang in mist beyond the live
// window too: each a cloud of its own along its foot, as large and as thick
// as that of the live window comes to be after a while. A small picture says
// what there is, one line for each:
//   0  x z of one end of the foot, x z of the other
//   1  height of the foot, how wide and how high the cloud is, what it takes
//      of light in a metre just over the water
//   2  how much of the sun gets to it at .3, .9, 1.8 and 3 times its height
//   3  (in the first line) how many there are
export const PUFFS=8
// How high mist stands over falling water that lands with so much power: at
// this height a third of it is left. A low fall throws up drops, which come
// down again; a high one brings its own wind, which carries fine ones.
// (Skogafoss, 60 m, stands in mist to a third of its height and more.)
export const mistTall=(power,fallen)=>{
  const t=Math.min(1,Math.max(0,(.6*power-10)/290))
  return Math.min(80,Math.max(.3,.28*Math.sqrt(power),fallen*(.16+.2*t*t*(3-2*t))))
}
const tallWgsl=/* wgsl */`
// (As mistTall in mist-wgsl.js. power: of a square metre and not of a metre of the lip.)
fn mist_tall(power: f32, fallen: f32) -> f32 { return clamp(max(0.30 * sqrt(power), fallen * (0.16 + 0.2 * smoothstep(10.0, 300.0, power))), 0.3, 80.0); }
`
// Two things about its light. Drops show a bow where the sun stands behind the eye: red 42.4 degrees from
// the point opposite the sun, blue inside of it at 40.7; a second one outside,
// weaker and the other way round; and the air within is brighter. And what
// stands under much of it (deep: how much, straight up) still gets the
// sun's light, from all sides: thick mist is as white as a cloud.
export const bowWgsl=/* wgsl */`
fn mist_sun(thrown: vec3f, deep: f32, high: f32) -> vec3f {
  let way = deep / max(high, 0.15);
  return thrown * exp(-0.6 * way) + 0.25 * (1.0 - exp(-0.7 * deep)) * exp(-0.12 * way);
}
fn mist_bow(c: f32) -> vec3f {
  let first = (vec3f(0.7390, 0.7480, 0.7590) + c) * vec3f(105.0, 105.0, 95.0);
  let second = (vec3f(0.6374, 0.6211, 0.5990) + c) * 60.0;
  return exp(-first * first) + 0.22 * exp(-second * second) + 0.14 * smoothstep(0.745, 0.80, -c);
}
`
export const PUFF_FIELDS={list:`array<vec4f,${2*PUFFS}>`,some:'vec4f'}
export const puffWgsl=/* wgsl */`
fn puff_thick(line: vec4f, what: vec4f, p: vec2f) -> f32 {
  let on = line.zw - line.xy;
  let d = distance(p, line.xy + on * clamp(dot(p - line.xy, on) / max(dot(on, on), 1e-4), 0.0, 1.0)) / what.y;
  return what.w * exp(-d * d);
}
`

export const MIST_FIELDS={wind:'vec2f',shift:'f32',life:'f32',sun:'vec3f',sunny:'f32',gain:'f32',carry:'f32',how:'i32',bias:'f32',texels:'vec2f',pad:'vec2f',map:'mat4x4f'}
export const mistWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var<uniform> M: Mist;
@group(0) @binding(2) var S: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@group(0) @binding(4) var raftIn: texture_2d<f32>;
@group(0) @binding(5) var veilIn: texture_2d<f32>;
@group(0) @binding(6) var veilOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var shadeOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(8) var<storage, read_write> found: array<atomic<i32>, 8>;
@group(0) @binding(9) var<storage, read_write> bounds: array<vec4f, 2>;
@group(0) @binding(10) var sunDepth: texture_depth_2d;
@group(0) @binding(11) var puffs: texture_2d<f32>;
@group(0) @binding(12) var<uniform> F: Puffs;
@group(0) @binding(13) var puffsOut: texture_storage_2d<rgba32float, write>;
@group(0) @binding(14) var<storage, read_write> landed: array<atomic<u32>>;
@group(0) @binding(15) var flowIn: texture_2d<f32>;
${puffWgsl}
${tallWgsl}
${commonWgsl}
${noiseWgsl}
${sunMapWgsl}
const SIDE = 4;
// Block b (in the order of the texture): its cell in the middle.
fn middle(b: vec2i) -> vec2i { return window(b * SIDE) + SIDE / 2; }
fn still_block(b: vec2i, blocks: vec2i) -> vec4f { return textureLoad(veilIn, wrap(b, blocks), 0); }
// How strong the push is next to a block (o: on which side, c: the water in it), for the push
// itself (x), which stays on the water, and for the air (y), which does not. Neither goes up over
// the edge of a fall.
fn pushed(b: vec2i, i: vec2i, o: vec2i, own: f32, c: vec4f, blocks: vec2i) -> vec2f {
  let s = textureLoad(S, texel(i + o * SIDE), 0);
  let there = mix(own, still_block(b + o, blocks).w, select(1.0, one_water(vec2f(s.x + s.w - c.x - c.w, s.w - c.w)), min(s.x, c.x) > 0.004));
  return vec2f(select(own, there, s.x > 0.02 && !fresh(window(wrap(b + o, blocks) * SIDE))), there);
}
@compute @workgroup_size(8, 8)
fn veil(@builtin(global_invocation_id) gid: vec3u) {
  let b = vec2i(gid.xy);
  let blocks = P.cells / SIDE;
  let i = middle(b);
  let span = P.dx * f32(SIDE);
  let p = place(i);
  let c = textureLoad(S, texel(i), 0);
  let raft = textureLoad(raftIn, b, 0);
  let clean = fresh(window(b * SIDE));
  let power = select(raft.w, 0.0, clean);
  let fallen = f32(atomicExchange(&landed[u32(b.x + (b.y + blocks.y) * blocks.x)], 0u)) / 64.0;

  // The push. It starts from where the water lands and spreads through the
  // water around, never over dry ground.
  let own = select(still_block(b, blocks), vec4f(0.0), clean);
  let e = pushed(b, i, vec2i(1, 0), own.w, c, blocks);
  let w = pushed(b, i, vec2i(-1, 0), own.w, c, blocks);
  let s = pushed(b, i, vec2i(0, 1), own.w, c, blocks);
  let n = pushed(b, i, vec2i(0, -1), own.w, c, blocks);
  let around = 0.25 * (e.x + w.x + s.x + n.x);
  let beat = 0.8 + 0.45 * gnoise(p * 0.45 + vec2f(P.time * 1.1, -P.time * 0.7)) + 0.35 * gnoise(p * 1.1 - vec2f(P.time * 2.3, P.time * 1.4));
  let start = 1.7 * pow(max(power, 0.0), 0.3333) * max(beat, 0.0) * smoothstep(0.02, 0.2, c.x);
  let push = select(max(start, around * 0.9955), 0.0, c.x < 0.004);

  // The mist rides on the wind and on the air the falling water drags along.
  let g = vec2f(e.y - w.y, s.y - n.y) / (2.0 * span);
  let air = M.wind - M.carry * g * step(0.004, c.x);
  let uv = (vec2f(b) + 0.5 - air * P.frameDt / span) / vec2f(blocks);
  // (What stands higher spreads farther and is longer in the air.)
  let was = textureSampleLevel(veilIn, smp, uv, 0.0).xyz;
  let tall = was.z / max(was.x, 1e-4);
  let o = 0.8 * clamp(tall / 1.6, 1.0, 6.0) / vec2f(blocks);
  var m = 0.5 * textureSampleLevel(veilIn, smp, uv, 0.0).xyz + 0.125 * (textureSampleLevel(veilIn, smp, uv + vec2f(o.x, 0.0), 0.0).xyz
    + textureSampleLevel(veilIn, smp, uv - vec2f(o.x, 0.0), 0.0).xyz + textureSampleLevel(veilIn, smp, uv + vec2f(0.0, o.y), 0.0).xyz + textureSampleLevel(veilIn, smp, uv - vec2f(0.0, o.y), 0.0).xyz);
  // (The blur is a spread of so much per second, whatever the frame rate.)
  let spreading = min(1.0, P.frameDt * 7.0);
  m = mix(was, m, spreading);
  if (clean || inset(window(b * SIDE)) < span) { m = vec3f(0.0); }
  m.y += m.x * M.shift;
  m *= exp(-P.frameDt / (M.life * max(pow(tall / 2.5, 0.7), 1.0)));
  // (New ground comes with what has long been hanging there.)
  if (clean) {
    for (var k = 0; k < i32(textureLoad(puffs, vec2i(3, 0), 0).x); k++) {
      let what = textureLoad(puffs, vec2i(1, k), 0);
      let thick = puff_thick(textureLoad(puffs, vec2i(0, k), 0), what, p);
      if (thick > 0.004) { m += thick * vec3f(1.0, what.x - P.datum, what.z); }
    }
  }
  // (A torrent throws up some of it too, all along its way.)
  let run = length(c.yz);
  let torn = select(0.0, 0.004 * run * run * run / pow(max(c.x, 0.05), 0.3333) * smoothstep(0.05, 0.2, c.x), !clean && P.sea == 0u);
  // (And where a wave strikes a rock, for as long as it does.)
  var strikes = 0.0;
  for (var k = 0; k < 4; k++) { strikes = max(strikes, textureLoad(flowIn, b * SIDE + vec2i(k & 1, k >> 1u) * 2 + 1, 0).w - 1.0); }
  let dashed = select(6.0 * pow(max(strikes - 1.8, 0.0), 3.5), 0.0, clean);
  let thrown = max(max(power, torn), dashed);
  if (thrown > 0.2) {
    let gust = 0.6 + 0.8 * smoothstep(-0.5, 0.6, gnoise(p * 0.7 + vec2f(P.time * 1.9, P.time * 0.6)));
    // (The same power throws up as much water however high that goes; but what
    // comes from high above comes fast, and shatters finer.)
    let falls = power >= thrown;
    let high = select(select(mist_tall(thrown, 0.0), 0.09 * strikes * strikes, dashed >= thrown), mist_tall(thrown, fallen), falls);
    let finer = select(1.0, max(1.0, pow(fallen / 8.0, 0.6)), falls);
    let more = M.gain * 0.0135 * finer * thrown / max(high, 0.30 * sqrt(thrown)) * gust * P.frameDt;
    m += more * vec3f(1.0, c.x + c.w - P.datum, high);
  }
  if (m.x < 1e-4) { m = vec3f(0.0); }
  textureStore(veilOut, b, halves_kept(vec4f(m, push), by_chance(window(b * SIDE), P.time)));
  if (m.x > 0.003) {
    let q = window(b * SIDE) / SIDE;
    atomicMin(&found[0], q.x);
    atomicMin(&found[1], q.y);
    atomicMax(&found[2], q.x);
    atomicMax(&found[3], q.y);
    atomicMin(&found[4], i32(floor(8.0 * (m.y / m.x - 0.6))));
    atomicMax(&found[5], i32(ceil(8.0 * (m.y / m.x + 3.5 * m.z / m.x))));
  }
}
// The box around all mist, in metres, and empty the counters.
@compute @workgroup_size(1)
fn box() {
  let span = P.dx * f32(SIDE);
  let lo = vec2f(f32(atomicLoad(&found[0])), f32(atomicLoad(&found[1])));
  let hi = vec2f(f32(atomicLoad(&found[2])), f32(atomicLoad(&found[3])));
  let some = hi.x >= lo.x;
  let corner = vec2f(P.origin) * P.dx;
  bounds[0] = vec4f(corner.x + (lo.x - 1.0) * span, f32(atomicLoad(&found[4])) / 8.0 + P.datum, corner.y + (lo.y - 1.0) * span, select(0.0, 1.0, some));
  bounds[1] = vec4f(corner.x + (hi.x + 2.0) * span, f32(atomicLoad(&found[5])) / 8.0 + P.datum, corner.y + (hi.y + 2.0) * span, 0.0);
  atomicStore(&found[0], 100000);
  atomicStore(&found[1], 100000);
  atomicStore(&found[2], -100000);
  atomicStore(&found[3], -100000);
  atomicStore(&found[4], 100000);
  atomicStore(&found[5], -100000);
}
// What the falls of the plan hang in, and how the sun gets to it.
@compute @workgroup_size(${PUFFS})
fn puff(@builtin(global_invocation_id) id: vec3u) {
  let k = i32(id.x);
  textureStore(puffsOut, vec2i(3, k), F.some);
  if (k >= i32(F.some.x)) { return; }
  let line = F.list[2 * k];
  let what = F.list[2 * k + 1];
  let high = vec4f(0.3, 0.9, 1.8, 3.0) * what.z + what.x;
  var open = vec4f(0.0);
  for (var n = 0; n < 3; n++) {
    let q = mix(line.xy, line.zw, 0.5 * f32(n));
    let reach = max(M.texels * 0.4 * what.y, vec2f(1.0));
    open += vec4f(sun_open(sunDepth, M.map, M.how, M.bias, vec3f(q.x, high.x, q.y), reach), sun_open(sunDepth, M.map, M.how, M.bias, vec3f(q.x, high.y, q.y), reach),
      sun_open(sunDepth, M.map, M.how, M.bias, vec3f(q.x, high.z, q.y), reach), sun_open(sunDepth, M.map, M.how, M.bias, vec3f(q.x, high.w, q.y), reach)) / 3.0;
  }
  textureStore(puffsOut, vec2i(0, k), line);
  textureStore(puffsOut, vec2i(1, k), what);
  textureStore(puffsOut, vec2i(2, k), open * f32(M.sunny > 0.0));
}
fn top(i: vec2i, else_: f32) -> f32 {
  if (any(i < vec2i(0)) || any(i >= P.cells)) { return else_; }
  let s = textureLoad(S, texel(i), 0);
  return select(else_, s.w + s.x, s.w > -8e4);
}
// How high the shadow of cliffs and banks stands, and how much sky they leave.
@compute @workgroup_size(8, 8)
fn shade(@builtin(global_invocation_id) gid: vec3u) {
  let b = vec2i(gid.xy);
  let i = middle(b);
  let here = top(i, P.datum);
  var high = -1e3;
  let level = max(length(M.sun.xz), 1e-3);
  let to = M.sun.xz / level;
  let rise = M.sun.y / level;
  if (M.sunny > 0.0) {
    var s = 0.6;
    for (var k = 0; k < 28; k++) {
      let q = i + vec2i(round(to * s / P.dx));
      high = max(high, top(q, -1e3) - s * rise);
      s *= 1.17;
    }
  } else { high = 1e3; }
  var shut = 0.0;
  for (var d = 0; d < 8; d++) {
    let a = f32(d) * 0.7854 + 0.3;
    let dir = vec2f(cos(a), sin(a));
    var horizon = 0.0;
    var s = 1.0;
    for (var k = 0; k < 8; k++) {
      horizon = max(horizon, (top(i + vec2i(round(dir * s / P.dx)), -1e3) - here - 0.5) / s);
      s *= 1.6;
    }
    shut += horizon / sqrt(1.0 + horizon * horizon);
  }
  // What stands on the ground shades the air as well: a wood in the evening.
  var open = 1.0;
  if (M.sunny > 0.0 && M.how != 0) {
    let foot = max(here, high);
    let c = place(i);
    open = 0.0;
    var up = 0.35;
    for (var k = 0; k < 4; k++) {
      open += 0.25 * sun_open(sunDepth, M.map, M.how, M.bias, vec3f(c.x, foot + up, c.y), max(M.texels * P.dx * 1.5, vec2f(1.0)));
      up = up * 1.7 + 0.45;
    }
  }
  textureStore(shadeOut, b, vec4f(clamp(high - P.datum, -900.0, 900.0), 1.0 - shut / 8.0, here - P.datum, open));
}
`

// How much of the mist at a place is that of the live window: all of it but
// at the window's rim. live: its corner, its width and what its square is (2:
// live).
export const mistOwnWgsl=/* wgsl */`
fn mist_own(p: vec2f, live: vec4f) -> f32 {
  let q = p - live.xy;
  return select(0.0, smoothstep(1.0, 5.0, min(min(q.x, q.y), live.z - max(q.x, q.y))), live.w > 1.5);
}
`

// One ray through the clouds of the falls beyond the live window. Gives
// premultiplied light and how much is covered.
export const mistFarWgsl=/* wgsl */`
fn mist_far(puffs: texture_2d<f32>, glow: texture_2d<f32>, noise: texture_3d<f32>, round_: sampler, eye: vec3f, ray: vec3f, far: f32, live: vec4f, time: f32, gone: vec2f, sun: vec3f, light: vec3f, fill: vec3f) -> vec4f {
  var through = 1.0;
  var sum = vec3f(0.0);
  let inv = 1.0 / select(ray, vec3f(1e-5), abs(ray) < vec3f(1e-5));
  let some = i32(textureLoad(puffs, vec2i(3, 0), 0).x);
  for (var k = 0; k < some; k++) {
    let line = textureLoad(puffs, vec2i(0, k), 0);
    let what = textureLoad(puffs, vec2i(1, k), 0);
    let lo = vec3f(min(line.x, line.z) - 2.2 * what.y, what.x - 0.3, min(line.y, line.w) - 2.2 * what.y);
    let hi = vec3f(max(line.x, line.z) + 2.2 * what.y, what.x + 4.5 * what.z, max(line.y, line.w) + 2.2 * what.y);
    let a = (lo - eye) * inv;
    let b = (hi - eye) * inv;
    let near3 = min(a, b);
    let far3 = max(a, b);
    let t0 = max(max(max(near3.x, near3.y), near3.z), 0.0);
    let t1 = min(min(min(far3.x, far3.y), far3.z), far);
    if (t1 <= t0) { continue; }
    if (min(mist_own(lo.xz, live), mist_own(hi.xz, live)) >= 1.0) { continue; }
    let open = textureLoad(puffs, vec2i(2, k), 0);
    let c = dot(ray, sun);
    let thrown = 0.0796 * (0.55 * 0.6975 / pow(1.3025 - 1.1 * c, 1.5) + 1.1);
    let bow = 0.0796 * 2.0 * mist_bow(c);
    let sky = textureLoad(glow, vec2i(0), 0).rgb + fill;
    let on = line.zw - line.xy;
    let dt = (t1 - t0) / 12.0;
    let up = 0.5 * ray.y * dt / what.z;
    let layer = select(sinh(clamp(up, -8.0, 8.0)) / up, 1.0, abs(up) < 0.02);
    let grain = pow(2.0 / max(what.y, 2.0), 0.6);
    for (var s = 0; s < 12; s++) {
      let p = eye + ray * (t0 + (f32(s) + 0.5) * dt);
      let h = p.y - what.x;
      let d = distance(p.xz, line.xy + on * clamp(dot(p.xz - line.xy, on) / max(dot(on, on), 1e-4), 0.0, 1.0)) / what.y;
      let w = (p - vec3f(gone.x, 0.25 * time, gone.y)) * grain;
      let n = textureSampleLevel(noise, round_, w * vec3f(0.17, 0.13, 0.17), 0.0).r + 0.5 * textureSampleLevel(noise, round_, w * vec3f(0.47, 0.39, 0.47) + vec3f(0.0, -time * 0.11, 0.0), 0.0).r - 0.75;
      let high = max(h, 0.0) / what.z;
      let billow = max(0.9 + 3.4 * n + 0.45 * exp(-2.0 * high), 0.02);
      let thick = (1.0 - mist_own(p.xz, live)) * what.w * exp(-d * d) * exp(-clamp(h / what.z, -0.5, 60.0)) * layer * smoothstep(-0.35, 0.1, h + 0.5 * abs(ray.y) * dt) * billow;
      if (thick < 0.0004) { continue; }
      let lit = mix(mix(mix(open.x, open.y, smoothstep(0.3, 0.9, high)), open.z, smoothstep(0.9, 1.8, high)), open.w, smoothstep(1.8, 3.0, high));
      let cover = 1.0 - exp(-thick * dt);
      sum += through * cover * (light * lit * mist_sun(thrown + bow * exp(-high), what.w * what.z * exp(-high), sun.y) + sky * mix(0.7, 1.0, clamp(h * 0.1, 0.0, 1.0)) * 0.72);
      through *= 1.0 - cover;
    }
  }
  return vec4f(sum, 1.0 - through);
}
`

// One ray through the mist, for half-resolution air. 'far' is where the
// ray meets the scene. Gives premultiplied light and how much is covered.
export const mistMarchWgsl=/* wgsl */`
fn mist_march(veil: texture_2d<f32>, shade: texture_2d<f32>, glow: texture_2d<f32>, noise: texture_3d<f32>, smp: sampler, round_: sampler,
              eye: vec3f, ray: vec3f, far: f32, lo: vec4f, hi: vec4f, span: f32, datum: f32, time: f32, gone: vec2f, sun: vec3f, light: vec3f, fill: vec3f, pixel: vec2f, phase: f32, live: vec4f) -> vec4f {
  if (lo.w <= 0.0) { return vec4f(0.0); }
  let inv = 1.0 / select(ray, vec3f(1e-5), abs(ray) < vec3f(1e-5));
  let a = (lo.xyz - eye) * inv;
  let b = (hi.xyz - eye) * inv;
  let near3 = min(a, b);
  let far3 = max(a, b);
  let t0 = max(max(max(near3.x, near3.y), near3.z), 0.0);
  let t1 = min(min(min(far3.x, far3.y), far3.z), far);
  if (t1 <= t0) { return vec4f(0.0); }
  let steps = i32(clamp(ceil((t1 - t0) * 2.2), 6.0, 36.0));
  let dt = (t1 - t0) / f32(steps);
  // (Another start every frame: the temporal filter averages them.)
  let j = fract(52.9829189 * fract(dot(floor(pixel), vec2f(0.06711056, 0.00583715))) + 0.6180340 * phase);
  let c = dot(ray, sun);
  // Fine drops throw the light on, and pass some of it around to all sides.
  let thrown = 0.0796 * (0.55 * 0.6975 / pow(1.3025 - 1.1 * c, 1.5) + 1.1);
  let bow = 0.0796 * 2.0 * mist_bow(c);
  let sky = textureLoad(glow, vec2i(0), 0).rgb + fill;
  var through = 1.0;
  var sum = vec3f(0.0);
  for (var k = 0; k < steps; k++) {
    let p = eye + ray * (t0 + (f32(k) + 0.2 + 0.6 * j) * dt);
    let uv = fract(p.xz / span);
    let v = textureSampleLevel(veil, smp, uv, 0.0);
    if (v.x < 0.001) { continue; }
    let foot = v.y / v.x + datum;
    let tall = max(v.z / v.x, 0.1);
    let h = p.y - foot;
    // What stands over the water thins out evenly with height: this step's
    // share of it exactly, or a thin layer would be hit or missed by chance.
    let up = 0.5 * ray.y * dt / tall;
    let mean = exp(-clamp(h / tall, -0.5, 60.0)) * select(sinh(clamp(up, -8.0, 8.0)) / up, 1.0, abs(up) < 0.02);
    let q = p - vec3f(gone.x, 0.25 * time, gone.y);
    var n = textureSampleLevel(noise, round_, q * vec3f(0.17, 0.13, 0.17), 0.0).r + 0.5 * textureSampleLevel(noise, round_, q * vec3f(0.47, 0.39, 0.47) + vec3f(0.0, -time * 0.11, 0.0), 0.0).r - 0.75;
    // (High mist rolls in larger billows.)
    if (tall > 3.0) { n = mix(n, 0.6 * n + textureSampleLevel(noise, round_, q * vec3f(0.055, 0.043, 0.055) + 0.37, 0.0).r - 0.5, smoothstep(3.0, 8.0, tall)); }
    let billow = max(0.9 + 3.4 * n + 0.45 * exp(-2.0 * max(h, 0.0) / tall), 0.02);
    let d = v.x * mist_own(p.xz, live) * mean * smoothstep(-0.35, 0.1, h + 0.5 * abs(ray.y) * dt) * billow;
    if (d < 0.0004) { continue; }
    let s = textureSampleLevel(shade, smp, uv, 0.0);
    let lit = smoothstep(-0.5, 0.5, p.y - s.x - datum) * s.w;
    let thin = exp(-max(h, 0.0) / tall);
    let l = light * lit * mist_sun(thrown + bow * thin, v.x * tall * thin, sun.y) + sky * mix(s.y, 1.0, clamp((p.y - s.z - datum) * 0.12, 0.0, 1.0)) * 0.72;
    let cover = 1.0 - exp(-d * dt);
    sum += through * cover * l;
    through *= 1.0 - cover;
    if (through < 0.02) { break; }
  }
  return vec4f(sum, 1.0 - through);
}
`
