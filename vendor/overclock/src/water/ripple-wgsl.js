// The small waves of the water near the eye, 14 cm to more than a metre
// long: what a current draws over a rough bed, the bow wave of a stone, the
// rings of a drop, the wake of a foot. The live window (flow-wgsl.js) solves
// for water that is shallow against the length of its waves, where all
// waves run at one speed; these do not. Their speed grows with their length
// (c = sqrt(g / k)), so a current of 1 m/s holds waves of 64 cm in place
// and one of half that speed waves of 16 cm.
//
// Four bands of wavelength, one a channel, each a wave equation in water
// that moves. The spacing of a band's Laplacian is about .4 of its
// wavelength: at that spacing the grid's own dispersion makes energy run at
// half the speed of the crests, as it does in deep water, for eight samples
// (and four of the cells beside it, see rippleBand in ripples.js).
//
// What raises them, in linear theory: water that passes over a bump of
// height b is pushed up at (U k)^2 b / cosh(k h). A riffle over stones is
// rough and a deep pool with the same stones is glass, by themselves. A deep
// river that runs fast is not: its own eddies, up to as large as it is deep,
// push the surface up with a pressure that goes with the drag of its bed.
import {windShareWgsl} from './wind-waves-wgsl.js'
import {pickWgsl} from './pick-wgsl.js'
import {keptWgsl} from './flow-wgsl.js'
export const RIPPLE_BANDS=4

// Reading what drifts, and random bumps: also for the longer waves of a
// current (train-wgsl.js).
export const bandWgsl=/* wgsl */`
// Catmull-Rom in five taps: what drifts for seconds must not be blurred away
// by the way it is read. (Nor grow by it: see sample_sharp in surf-wgsl.js.)
fn cubic(t: texture_2d<f32>, uv: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(t));
  let p = uv * size;
  let c = floor(p - 0.5) + 0.5;
  let f = p - c;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let a = (c - 1.0) / size;
  let b = (c + w2 / w12) / size;
  let d = (c + 2.0) / size;
  return textureSampleLevel(t, smp, vec2f(b.x, a.y), 0.0) * w0.y
       + textureSampleLevel(t, smp, vec2f(a.x, b.y), 0.0) * w0.x
       + textureSampleLevel(t, smp, b, 0.0) * (1.0 - w0.x - w0.y - w3.x - w3.y)
       + textureSampleLevel(t, smp, vec2f(d.x, b.y), 0.0) * w3.x
       + textureSampleLevel(t, smp, vec2f(b.x, d.y), 0.0) * w3.y;
}
fn pcg(v: vec3u) -> vec3u {
  var q = v * 1664525u + 1013904223u;
  q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y;
  q ^= q >> vec3u(16u);
  q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y;
  return q;
}
fn chance(c: vec2i, salt: u32) -> vec3f { return vec3f(pcg(vec3u(bitcast<vec2u>(c), salt)) >> vec3u(8u)) / 16777216.0; }
// Smooth random bumps, -1 to 1, one a cell of the lattice.
fn bumps(p: vec2f, salt: u32) -> f32 {
  let i = vec2i(floor(p));
  let f = p - floor(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(chance(i, salt).x, chance(i + vec2i(1, 0), salt).x, u.x);
  let b = mix(chance(i + vec2i(0, 1), salt).x, chance(i + vec2i(1, 1), salt).x, u.x);
  return 2.0 * mix(a, b, u.y) - 1.0;
}
`

export const RIPPLE_FIELDS={
  origin:'vec2i',before:'vec2i',offset:'vec2i',n:'i32',reset:'u32',
  dx:'f32',dt:'f32',time:'f32',g:'f32',turn:'f32',
  stones:'f32',liveliness:'f32',reach:'f32',eddies:'f32',
  live:'vec4f',
  bodies:'u32',impulses:'u32',windX:'f32',windZ:'f32',seaLevel:'f32',seaHigh:'f32',inland:'vec4f',
  bands:'array<vec4f, 4>',close:'vec4f',calm:'vec4f',
  tiles:'vec4f',rough:'vec4f',gust:'vec4f',blur:'mat4x4f',
  finer:'i32',weight:'f32',shelter:'f32',eye:'vec2f',spans:'f32',
  planes:'array<vec4f, 6>',datum:'f32',all:'u32'
}
// The part of the reach of the square in which it gives way to what lies around.
const fadeWgsl=/* wgsl */`
fn water_within(p: vec2f, eye: vec2f, reach: f32) -> f32 {
  let q = abs(p - eye);
  return 1.0 - smoothstep(0.76 * reach, 0.99 * reach, max(q.x, q.y));
}
`

export const rippleWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> R: Ripples;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var rise0: texture_2d<f32>;
@group(0) @binding(3) var pace0: texture_2d<f32>;
@group(0) @binding(4) var rise1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var pace1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var surf: texture_2d<f32>;
@group(0) @binding(7) var flow: texture_2d<f32>;
@group(0) @binding(8) var foam: texture_2d<f32>;
@group(0) @binding(9) var<uniform> V: Events;
@group(0) @binding(10) var shapeOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(11) var mipIn: texture_2d<f32>;
@group(0) @binding(12) var mipOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(13) var drift: texture_2d<f32>;
@group(0) @binding(14) var waves: texture_2d_array<f32>;
@group(0) @binding(15) var labels: texture_2d<f32>;
${pickWgsl}${keptWgsl}${windShareWgsl}${fadeWgsl}
fn wrapped(i: vec2i) -> vec2i { return ((i % R.n) + R.n) % R.n; }
fn window(t: vec2i) -> vec2i { return wrapped(t - R.offset); }
fn fresh(i: vec2i) -> bool {
  if (R.reset != 0u) { return true; }
  let was = i + R.origin - R.before;
  return any(was < vec2i(0)) || any(was >= vec2i(R.n));
}
${bandWgsl}// A soft disc of a radius: 1 inside, falling off over 'soft'.
fn disc(r: f32, radius: f32, soft: f32) -> f32 { return 1.0 - smoothstep(radius - soft, radius + soft, r); }

@compute @workgroup_size(8, 8)
fn step(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  let i = window(t);
  let p = (vec2f(i + R.origin) + 0.5) * R.dx;
  let at = fract(p / R.live.z);
  let here = textureSampleLevel(surf, smp, at, 0.0);
  let h = here.y;
  if (fresh(i) || h <= 0.0011) {
    textureStore(rise1, t, vec4f(0.0));
    textureStore(pace1, t, vec4f(0.0));
    return;
  }
  let F = textureSampleLevel(flow, smp, at, 0.0);
  let U = F.xy;
  let stirred = textureSampleLevel(foam, smp, at, 0.0).w;
  let span = f32(R.n) * R.dx;
  let uv = (vec2f(t) + 0.5) / f32(R.n) - U * R.dt / span;
  var e = cubic(rise0, uv);
  var w = cubic(pace0, uv);
  let u2 = dot(U, U);
  let one = 1.0 / f32(R.n);
  let beside = textureSampleLevel(rise0, smp, uv + vec2f(one, 0.0), 0.0) + textureSampleLevel(rise0, smp, uv - vec2f(one, 0.0), 0.0)
             + textureSampleLevel(rise0, smp, uv + vec2f(0.0, one), 0.0) + textureSampleLevel(rise0, smp, uv - vec2f(0.0, one), 0.0);
  let air = 0.115 * sqrt(length(vec2f(R.windX, R.windZ)));
  // (Its shear velocity, over a bed of the usual roughness. Slow eddies the
  // weight of the surface holds down.)
  let drag = 0.14 * length(U) / pow(max(h, 0.05), 1.0 / 6.0);
  let press = R.eddies * max(drag * drag - 0.006, 0.0);
  var force = vec4f(0.0);
  var hold = vec4f(0.0);
  for (var b = 0; b < 4; b++) {
    let k = R.bands[b].x;
    let step = R.bands[b].z;
    let d = step / span;
    let own = only(b);
    let side = dot(own, textureSampleLevel(rise0, smp, uv + vec2f(d, 0.0), 0.0) + textureSampleLevel(rise0, smp, uv - vec2f(d, 0.0), 0.0)
                      + textureSampleLevel(rise0, smp, uv + vec2f(0.0, d), 0.0) + textureSampleLevel(rise0, smp, uv - vec2f(0.0, d), 0.0));
    let corner = dot(own, textureSampleLevel(rise0, smp, uv + vec2f(d, d), 0.0) + textureSampleLevel(rise0, smp, uv + vec2f(-d, d), 0.0)
                        + textureSampleLevel(rise0, smp, uv + vec2f(d, -d), 0.0) + textureSampleLevel(rise0, smp, uv - vec2f(d, d), 0.0));
    // tanh is already 1 at 20 in f32. Large arguments can give NaN on Apple GPUs.
    let deep = tanh(min(k * h, 20.0));
    let stands = dot(own, e);
    var push = ((4.0 * side + corner - 20.0 * stands) * R.bands[b].y + (dot(own, beside) - 4.0 * stands) * dot(own, R.close)) * deep;
    // The bed, as far as the grid knows it (a stone that breaks the surface
    // is a bump as high as the water is deep) and the gravel it does not.
    let o = 2.331 / (k * R.live.z);
    let round = 0.25 * (textureSampleLevel(surf, smp, at + vec2f(o, 0.0), 0.0).y + textureSampleLevel(surf, smp, at - vec2f(o, 0.0), 0.0).y
                      + textureSampleLevel(surf, smp, at + vec2f(0.0, o), 0.0).y + textureSampleLevel(surf, smp, at - vec2f(0.0, o), 0.0).y);
    let lattice = 0.42 * 6.2832 / k;
    let gravel = R.stones * min(1.0, 14.0 / k) * bumps(p / lattice + f32(b) * 17.3, 91u + u32(b));
    let bump = clamp(round - h, -0.5 * h, h) * 0.5 + gravel;
    let near = 1.0 / cosh(min(k * h, 20.0));
    push -= 0.5 * u2 * k * k * near * bump;
    // What the eddies of stirred water push up from below.
    let boil = bumps((p - U * R.time) / (1.7 * lattice) + vec2f(R.time * 0.9, -R.time * 0.7), 191u + u32(b)) * bumps(p / (2.3 * lattice) - vec2f(R.time * 1.3, R.time * 0.6), 291u + u32(b));
    let large = 6.2832 / (k * h);
    push += boil * (stirred * stirred * 9.0 / sqrt(k) + press * k * min(pow(large, 0.667), 1.0 / (large * large)));
    // Wind: gusts a wave long that run with it, faster than the waves.
    let gust = bumps((p - vec2f(R.windX, R.windZ) * R.time * 0.35) / lattice, 391u + u32(b)) + bumps((p + vec2f(R.windZ, -R.windX) * R.time * 0.21) / (0.7 * lattice) + 7.7, 491u + u32(b));
    push += air * gust * sqrt(k) * deep;
    force += own * push;
    hold += own * R.bands[b].w * (1.0 + 1.5 * stirred);
  }
  // Drops, feet, splashes: a hollow the size of what fell, once.
  for (var q = 0u; q < R.impulses; q++) {
    let a = V.push[q * 2u];
    let c = V.push[q * 2u + 1u];
    let r = length(p - a.xy);
    if (r > 4.0 * a.z + 1.5) { continue; }
    for (var b = 0; b < 4; b++) {
      let lambda = 6.2832 / R.bands[b].x;
      let fit = log2(lambda / max(3.2 * a.z, 0.02));
      let s = max(a.z, 0.22 * lambda);
      let x = r * r / (s * s);
      w -= only(b) * exp(-0.8 * fit * fit) * (1.0 - x) * exp(-x) * (a.w + 0.6 * length(c.xy) * c.z) * sqrt(R.g * R.bands[b].x);
    }
  }
  // Things that move against the water push it aside.
  for (var q = 0u; q < R.bodies; q++) {
    let a = V.body[q * 3u];
    let c = V.body[q * 3u + 1u];
    let o = V.body[q * 3u + 2u];
    let away = p - a.xy;
    let size = max(c.z, c.w);
    if (dot(away, away) > (size + 1.5) * (size + 1.5)) { continue; }
    let along = vec2f(dot(away, o.xy), dot(away, vec2f(-o.y, o.x))) / max(c.zw, vec2f(0.02));
    let r = length(along) * min(c.z, c.w);
    let run = c.xy - U;
    let draught = clamp(here.x - a.z, 0.0, 0.35);
    for (var b = 0; b < 4; b++) {
      let k = R.bands[b].x;
      let soft = 1.6 / k;
      let bump = disc(r, min(c.z, c.w), soft) - 0.55 * disc(r, min(c.z, c.w) + 2.0 * soft, 2.0 * soft);
      force -= only(b) * 0.5 * min(dot(run, run), 9.0) * k * k * bump * draught * 0.35 / (1.0 + k * min(c.z, c.w) * 0.25);
    }
  }
  w = (w + force * R.dt * R.liveliness) * exp(-hold * R.dt);
  e = (mix(0.25 * beside, e, exp(-R.calm * R.dt)) + w * R.dt) * exp(-0.3 * hold * R.dt);
  // A wave steeper than about one in three topples and loses its height, and
  // so does one that is high against the water it runs in.
  let k4 = max(vec4f(R.bands[0].x, R.bands[1].x, R.bands[2].x, R.bands[3].x), vec4f(0.7 / max(h, 0.02)));
  let steep = abs(e) * k4;
  let topple = 1.0 / (1.0 + 10.0 * R.dt * max(steep - 0.22, vec4f(0.0)) * 4.0);
  e *= topple;
  w *= topple;
  // (By the second: so much is left after a thirtieth of one.)
  let keep = pow(max(smoothstep(0.0, 0.03, h) * mix(0.9, 1.0, water_within(p, R.eye, R.reach)), 0.0001), 30.0 * R.dt);
  textureStore(rise1, t, halves_kept(clamp(e * keep, vec4f(-0.5), vec4f(0.5)), R.turn));
  textureStore(pace1, t, halves_kept(clamp(w * keep, vec4f(-6.0), vec4f(6.0)), R.turn));
}

// Height, slope and squared slope of everything small and near, in cells
// finer than the ones the bands are solved in: the bands, and of the wind's
// waves (wind-waves-wgsl.js) the two tiles below the longest. So there is one
// surface near the eye: what glitters above and what bends the light below.
fn bands_at(uv: vec2f) -> f32 { return dot(textureSampleLevel(rise0, smp, uv, 0.0), vec4f(1.0)); }
// Smooth where the cells of a tile are wider than ours (lod < 0).
fn waves_in(at: vec2f, k: i32, lod: f32) -> vec3f {
  if (lod >= 0.0) { return textureSampleLevel(waves, smp, at, k, lod).xyz; }
  let q = at * 256.0;
  let c = floor(q) + 0.5;
  let f = q - c;
  let a = 0.5 - f;
  let b = 0.5 + f;
  let lo = (c - 0.5 * a) / 256.0;
  let hi = (c + 0.5 * b) / 256.0;
  return ((textureSampleLevel(waves, smp, lo, k, 0.0) * a.x + textureSampleLevel(waves, smp, vec2f(hi.x, lo.y), k, 0.0) * b.x) * a.y
        + (textureSampleLevel(waves, smp, vec2f(lo.x, hi.y), k, 0.0) * a.x + textureSampleLevel(waves, smp, hi, k, 0.0) * b.x) * b.y).xyz;
}
fn waves_at(p: vec2f, k: i32, lod: f32) -> vec3f {
  let q = p / R.tiles[k];
  let u = ww_patches(q);
  var s = vec3f(0.0);
  for (var j = 0; j < 3; j++) { let w = pick3(u.share, j); if (w > 0.0) { s += w * waves_in(q + ww_shift(u, j), k, lod); } }
  return s;
}
@compute @workgroup_size(8, 8)
fn shape(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  let m = R.n * R.finer;
  let i = (((t - R.offset * R.finer) % m) + m) % m;
  let dx = R.dx / f32(R.finer);
  let p = (vec2f(i) + 0.5) * dx + vec2f(R.origin) * R.dx;
  let fade = water_within(p, R.eye, R.reach);
  let at = fract(p / R.live.z);
  let here = textureSampleLevel(surf, smp, at, 0.0);
  let depth = here.y;
  if (fade <= 0.0 || depth <= 0.0) { textureStore(shapeOut, t, vec4f(0.0)); return; }
  // (All of this is made anew from what \`step\` keeps: where nobody looks it can wait until
  // somebody does. From a little way beside the view the light still gets to the bed in it.)
  if (R.all == 0u) {
    let reach = 3.0 + min(depth, 6.0);
    for (var f = 0; f < 6; f++) {
      if (dot(R.planes[f].xyz, vec3f(p.x, R.datum + here.x, p.y)) + R.planes[f].w < -reach) { return; }
    }
  }
  // The bands: a quadratic spline in four taps, with its slope.
  let n = f32(R.n);
  let q = (vec2f(t) + 0.5) / f32(R.finer);
  let c = floor(q) + 0.5;
  let f = q - c;
  let a = 0.5 - f;
  let b = 0.5 + f;
  let lo = (c - 0.5 * a) / n;
  let hi = (c + 0.5 * b) / n;
  let t00 = bands_at(lo);
  let t10 = bands_at(vec2f(hi.x, lo.y));
  let t01 = bands_at(vec2f(lo.x, hi.y));
  let t11 = bands_at(hi);
  let x0 = t00 * a.y + t01 * b.y;
  let x1 = t10 * a.y + t11 * b.y;
  var s = vec3f(x0 * a.x + x1 * b.x, 2.0 * (x1 - x0) / R.dx, 2.0 * ((t01 - t00) * a.x + (t11 - t10) * b.x) / R.dx);
  // The wind's waves, carried with the water in the two phases of the foam.
  // (Of those a current stirs up by itself the bands hold most.)
  let speed = water_runs(length(textureSampleLevel(flow, smp, at, 0.0).xy), depth, here.x, vec2f(R.seaLevel, R.seaHigh));
  let gain = water_waves_gain(depth, depth, speed, textureSampleLevel(foam, smp, at, 0.0).w, vec2f(0.92, 0.55), R.shelter * water_gust(p, R.gust), R.rough, water_blown(R.blur, here.x, vec2f(R.seaLevel, R.seaHigh), R.inland));
  let D = textureSampleLevel(drift, smp, at, 0.0);
  // (Out at sea the long waves carry the water to and fro, and these with it: sea-wgsl.js.)
  let label = textureSampleLevel(labels, smp, fract(p / R.spans), 0.0).xyz;
  let own = p + label.xy;
  let wb = R.weight;
  let wa = 1.0 - wb;
  let apart = length(D.xy - D.zw);
  let both = sqrt(wa * wa + wb * wb);
  if (gain.y > 0.0) { s += gain.y * (waves_at(own - D.xy, 1, -1.0) * wa + waves_at(own - D.zw, 1, -1.0) * wb) / mix(1.0, both, smoothstep(0.004, 0.03, apart / R.tiles.y)); }
  if (gain.z > 0.0) {
    // Where the current draws the pattern out a cell covers more of it.
    let e = 1.0 / f32(textureDimensions(drift).x);
    let dX = (textureSampleLevel(drift, smp, at + vec2f(e, 0.0), 0.0) - D) / (e * R.live.z);
    let dZ = (textureSampleLevel(drift, smp, at + vec2f(0.0, e), 0.0) - D) / (e * R.live.z);
    let texels = dx * 256.0 / R.tiles.z;
    let la = log2(max(texels * max(length(vec2f(1.0, 0.0) - dX.xy), length(vec2f(0.0, 1.0) - dZ.xy)), 1.0));
    let lb = log2(max(texels * max(length(vec2f(1.0, 0.0) - dX.zw), length(vec2f(0.0, 1.0) - dZ.zw)), 1.0));
    s += gain.z * (waves_at(own - D.xy, 2, la) * wa + waves_at(own - D.zw, 2, lb) * wb) / mix(1.0, both, smoothstep(0.004, 0.03, apart / R.tiles.z));
  }
  s *= fade;
  // Where the water is a sheet, no trough goes down to the bed.
  let room = 0.55 * depth;
  let low = room / (room + abs(s.x));
  s *= vec3f(low, low * low, low * low);
  textureStore(shapeOut, t, vec4f(s, dot(s.yz, s.yz)));
}
@compute @workgroup_size(8, 8)
fn reduce(@builtin(global_invocation_id) gid: vec3u) {
  let o = vec2i(gid.xy);
  if (any(o >= vec2i(textureDimensions(mipOut)))) { return; }
  let i = o * 2;
  textureStore(mipOut, o, 0.25 * (textureLoad(mipIn, i, 0) + textureLoad(mipIn, i + vec2i(1, 0), 0) + textureLoad(mipIn, i + vec2i(0, 1), 0) + textureLoad(mipIn, i + vec2i(1, 1), 0)));
}
`

// Material side: height, slope and the variance of the slope that a pixel
// covers; 'water_near' says how much of the small waves this window holds
// at a place (0 outside it), the rest is for the tiles of wind-waves-wgsl.js.
export const readRippleWgsl=fadeWgsl+/* wgsl */`
fn water_near(p: vec2f, grid: vec4f) -> f32 {
  if (grid.w <= 0.0) { return 0.0; }
  return water_within(p, grid.xy, grid.w);
}
fn water_ripple_height(ripples: texture_2d<f32>, smp: sampler, p: vec2f, quad: f32, grid: vec4f) -> f32 {
  if (water_near(p, grid) <= 0.0) { return 0.0; }
  return textureSampleLevel(ripples, smp, fract(p / grid.z), log2(max(quad * f32(textureDimensions(ripples).x) / grid.z, 1.0))).x;
}
fn water_ripple(ripples: texture_2d<f32>, smp: sampler, p: vec2f, dx: vec2f, dy: vec2f, grid: vec4f) -> vec4f {
  if (water_near(p, grid) <= 0.0) { return vec4f(0.0); }
  let foot = min(length(dx), length(dy));
  let n = f32(textureDimensions(ripples).x);
  let uv = fract(p / grid.z);
  let lod = log2(max(foot * n / grid.z, 1e-3));
  var s: vec4f;
  if (lod < 0.0) {
    let t = uv * n;
    let c = floor(t) + 0.5;
    let f = t - c;
    let a = 0.5 - f;
    let b = 0.5 + f;
    let lo = (c - 0.5 * a) / n;
    let hi = (c + 0.5 * b) / n;
    s = (textureSampleLevel(ripples, smp, lo, 0.0) * a.x + textureSampleLevel(ripples, smp, vec2f(hi.x, lo.y), 0.0) * b.x) * a.y
      + (textureSampleLevel(ripples, smp, vec2f(lo.x, hi.y), 0.0) * a.x + textureSampleLevel(ripples, smp, hi, 0.0) * b.x) * b.y;
  } else {
    s = textureSampleGrad(ripples, smp, uv, dx / grid.z, dy / grid.z);
  }
  // (The map has the mean of the squares too: what that is more than the
  // square of the mean is the waves too small for this pixel. Closer than its
  // cells there are none such: only the filter then takes in cells that the
  // pixel does not, and that would blur the sun in calm water.)
  return vec4f(s.xyz, max(s.w - dot(s.yz, s.yz), 0.0) * clamp(0.5 + 0.5 * lod, 0.0, 1.0));
}

// Rings of rain, how hard it rains 0..1: slope (x, z) and the variance of the
// slopes too fine for this pixel. A drop sends out two or three waves of 2 to
// 4 cm at a quarter of a metre a second. Three sizes of drops, each with one
// at most at a time in a square its ring just fits into.
fn rain_chance(c: vec2f, k: f32) -> vec4f {
  var q = fract(vec4f(c.xyx, k) * vec4f(0.1031, 0.1030, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
fn water_rain(p: vec2f, time: f32, rain: f32, foot: f32) -> vec3f {
  if (rain <= 0.0) { return vec3f(0.0); }
  var s = vec3f(0.0);
  for (var l = 0; l < 3; l++) {
    let size = vec3f(0.16, 0.24, 0.38)[l];
    let wave = 0.14 * size;
    let steep = vec3f(0.70, 0.58, 0.44)[l];
    let seen = smoothstep(0.55 * wave, 0.2 * wave, foot);
    s.z += (1.0 - seen * seen) * 0.02 * rain * steep * steep;
    if (seen <= 0.0) { continue; }
    let q = p / size + vec2f(0.37, 0.71) * f32(l);
    let c = floor(q);
    let pace = 0.62 / size;
    let beat = time * pace + 97.0 * rain_chance(c, f32(l)).x;
    let drop = rain_chance(c, f32(l) + 7.0 + floor(beat));
    if (drop.w > rain) { continue; }
    let age = fract(beat);
    let o = q - c - 0.4 - 0.2 * drop.xy;
    let r = length(o);
    let x = (r - 0.4 * age) * size;
    let train = sin(6.2832 * x / wave) * exp(-x * x / (wave * wave) * select(0.5, 2.2, x > 0.0));
    s += vec3f(o / max(r, 1e-3) * train * steep * (0.5 + drop.z) * exp(-2.8 * age) * smoothstep(0.4, 0.33, r) * seen, 0.0);
  }
  return s;
}
`
