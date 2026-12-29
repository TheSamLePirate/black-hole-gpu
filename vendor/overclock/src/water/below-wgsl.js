// Shaders of the view from below (below.js): water as a medium that light
// falls into, the pattern of light in it, and the line where the surface
// crosses the lens.
//
// Optics, the facets of the rough surface, the glitter of the sun through
// it and the meniscus follow Swash by Zicore (src/render/underwater/
// optics.wgsl, surface.wgsl, waterline.wgsl and medium.wgsl), MIT, Copyright
// (c) 2026 Zicore; the licence text is in LICENSES.md here. The shafts of
// light are done another way: see `sweep`.
import {sunMapWgsl} from './sun-map.js'
import {DRIFT_PERIOD} from './fields.js'
import {noiseWgsl} from './flow-wgsl.js'

// Metres, coefficients per metre, light as the scene has it. `dir` points
// away from the eye.
export const opticsWgsl=/* wgsl */`
const under_PI = 3.14159265359;
const under_IOR = 1.333;
struct under_Medium {
  absorb: vec3f,
  scatter: vec3f,
  back: vec3f,    // the part of it that turns back
  sun: vec3f,     // towards the sun, as seen from below the surface
  beam: vec3f,    // sunlight just below the surface, across its rays
  sky: vec3f,     // skylight just below the surface, on a level plane
  bed: vec3f,     // reflectance of the ground, lights the water from below
}
struct under_Haze {
  light: vec3f,   // scattered into the ray
  keep: vec3f,    // of what lies behind
}
// Share mirrored: from air into water, for the cosine in air.
fn under_fresnelDown(cosine: f32) -> f32 {
  let c = clamp(cosine, 0.0, 1.0);
  let g = sqrt(under_IOR * under_IOR - 1.0 + c * c);
  let a = (g - c) / (g + c);
  let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + b * b);
}
// From water into air, for the cosine in water: all of it beyond the critical angle.
fn under_fresnelUp(cosine: f32) -> f32 {
  let c = clamp(cosine, 0.0, 1.0);
  let out = 1.0 - under_IOR * under_IOR * (1.0 - c * c);
  if (out <= 0.0) { return 1.0; }
  let t = sqrt(out);
  let s = (under_IOR * c - t) / (under_IOR * c + t);
  let p = (c - under_IOR * t) / (c + under_IOR * t);
  return 0.5 * (s * s + p * p);
}
fn under_sunBelow(sun: vec3f) -> vec3f {
  let h = sun.xz / under_IOR;
  return vec3f(h.x, sqrt(max(1.0 - dot(h, h), 0.0)), h.y);
}
// The looks (looks.js) give the light that water sends back. That is a small
// part of what it scatters: most goes on nearly the way it came. From above
// one cannot tell; from inside it is the haze that hides what is far away.
// onward: how many times as much it is.
// sunlight: across the rays; skylight: on a level plane; both in air.
fn under_medium(absorb: vec3f, back: vec3f, onward: f32, bed: vec3f, sun: vec3f, sunlight: vec3f, skylight: vec3f) -> under_Medium {
  let below = under_sunBelow(sun);
  let into = max(sun.y, 0.0) * (1.0 - under_fresnelDown(sun.y)) / below.y;
  return under_Medium(absorb, back * onward, back, below, sunlight * into, skylight * 0.934, bed);
}
// What light loses on its way down: what scatters forward is not lost.
fn under_fade(m: under_Medium) -> vec3f { return m.absorb + m.back; }
// What an image loses on its way to the eye: a quarter of what is scattered
// stays so close to its way that it still belongs to the image.
fn under_loss(m: under_Medium) -> vec3f { return m.absorb + 0.75 * m.scatter; }
// Red, green and blue are broad bands that overlap. What is left of one after
// some metres is not as pure as three single numbers make it.
fn under_mixed(c: vec3f) -> vec3f { return mix(c, vec3f(dot(c, vec3f(0.3, 0.5, 0.2))), 0.08); }
// What gets through so many metres of it.
fn under_keep(m: under_Medium, reach: f32) -> vec3f { return under_mixed(exp(-under_loss(m) * reach)); }
// Light that is scattered again and again: more of it the less is swallowed, against what
// is scattered once. (Most of it still goes down, the way it came: half as much as if it
// went every way comes to an eye that looks level through the water.)
fn under_again(m: under_Medium) -> vec3f { return 0.5 / (1.0 - 0.75 * m.scatter / (m.absorb + m.scatter)) - 0.5; }
fn under_sunAt(m: under_Medium, depth: f32) -> vec3f { return m.beam * exp(-under_fade(m) * (max(depth, 0.0) / m.sun.y)); }
fn under_skyAt(m: under_Medium, depth: f32) -> vec3f { return m.sky * exp(-under_fade(m) * (1.25 * max(depth, 0.0))); }
fn under_henyey(cosine: f32, g: f32) -> f32 {
  let d = max(1.0 + g * g - 2.0 * g * cosine, 1e-4);
  return (1.0 - g * g) / (4.0 * under_PI * d * sqrt(d));
}
// Sunlight scattered towards the eye per metre; cosine 1: looking into the
// sun. The broad lobe carries the colour of the water, the narrow ones are
// the glow around the sun.
fn under_glow(scatter: vec3f, cosine: f32) -> vec3f {
  let grey = (scatter.r + scatter.g + scatter.b) / 3.0;
  return scatter * (0.66 * under_henyey(cosine, 0.22)) + grey * (0.26 * under_henyey(cosine, 0.74) + 0.14 * under_henyey(cosine, 0.93));
}
fn under_skyPhase(up: f32) -> f32 {
  let s = 0.5 + 0.5 * up;
  return (0.35 + 1.95 * s * s) / (4.0 * under_PI);
}
// Extinction per metre of the silt that is stirred up from the bed and stays near it.
fn under_sand(silt: f32, above: f32) -> f32 {
  return silt * 1.6 * exp(-max(above, 0.0) / (0.04 + 0.28 * smoothstep(0.05, 0.6, silt)));
}
// The air that breaking water drives in hangs under the surface in heaps upon heaps, like a
// thundercloud upside down, and its rim is sharp. air: how much of it there is around a
// place, deep: how far down it reaches there, depth: of the place. More than nothing inside
// of the cloud, were it even: \`under_heaps\` gives it its shape.
const under_HEAPED = 0.75;
const under_LEAST = 0.32;
fn under_cloud(air: f32, deep: f32, depth: f32) -> f32 { return air * clamp(1.0 - max(depth, 0.0) / (2.4 * max(deep, 0.02)), -1.0, 1.0) - under_LEAST; }
// Heaps of 80, 40 and 20 centimetres, and a third of that near the eye and in small clouds
// (fine). They rise, and are carried along with the water in two copies by turns, as foam is
// (drift: how far it has come, clock: of the fields, fields.js), but slower than its surface.
fn under_heaps(heaps: texture_3d<f32>, round_: sampler, p: vec3f, drift: vec4f, clock: vec4f, big: f32, fine: f32) -> f32 {
  var sum = 0.0;
  for (var k = 0; k < 2; k++) {
    let w = select(1.0 - clock.x, clock.x, k == 1);
    if (w < 0.06) { continue; }
    let turn = floor(clock.w / ${DRIFT_PERIOD.toFixed(2)} + 0.5 * f32(k)) + 0.37 * f32(k);
    let q = (p - vec3f(0.0, 0.12 * clock.w, 0.0)) / 3.2 + fract(turn * vec3f(0.618034, 0.414214, 0.732051)) - select(vec3f(drift.x, 0.0, drift.y), vec3f(drift.z, 0.0, drift.w), k == 1) * (0.65 / 3.2);
    var h = 0.0;
    if (big > 0.0) { h += big * (textureSampleLevel(heaps, round_, q, 0.0).r - 0.5); }
    if (fine > 0.0) { h += fine * (textureSampleLevel(heaps, round_, 3.1 * q + 0.23, 0.0).r - 0.5); }
    sum += w * h;
  }
  return under_HEAPED * sum / sqrt(clock.x * clock.x + (1.0 - clock.x) * (1.0 - clock.x));
}
// How bright and of which colour a place in a cloud is that stands out of it so far (open, 0..1).
// A hollow is not grey: light gets there too, from bubble to bubble, and has gone through metres
// of water by then (a longer way the larger the cloud is: deep).
fn under_tone(open: f32, deep: f32, absorb: vec3f) -> vec3f { return (0.7 + 0.35 * open) * exp(-min(0.8 + 5.0 * deep, 3.7) * (1.0 - open) * absorb); }
// White water on the surface is no flat skin from below: the same heaps hang from it.
fn under_hangs(heaps: texture_3d<f32>, round_: sampler, p: vec3f, slope: vec2f, drift: vec4f, clock: vec4f, sun: vec3f, thickness: f32, absorb: vec3f) -> vec3f {
  let much = smoothstep(0.45, 1.1, thickness);
  if (much <= 0.0) { return vec3f(1.0); }
  let here = under_heaps(heaps, round_, p, drift, clock, 1.0, 0.35);
  // (A step towards the sun, along the surface.)
  let to = vec2f(sun.x, sun.z);
  let there = under_heaps(heaps, round_, p + 0.12 * vec3f(to.x, dot(slope, to), to.y), drift, clock, 1.0, 0.35);
  return mix(vec3f(1.0), under_tone(clamp(0.6 + 1.1 * here / under_HEAPED + 0.5 * clamp((here - there) / 0.12, -1.0, 1.0), 0.0, 1.0), 0.6, absorb), much);
}
// Mean of what goes from 0 to 1 while x goes from 0 to \`soft\`, for x from a to b.
fn under_ramp(x: f32, soft: f32) -> f32 { return select(select(x - 0.5 * soft, x * x / (2.0 * soft), x < soft), 0.0, x <= 0.0); }
fn under_filled(a: f32, b: f32, soft: f32) -> f32 {
  return select((under_ramp(b, soft) - under_ramp(a, soft)) / (b - a), clamp(b / soft, 0.0, 1.0), abs(b - a) < 1e-3);
}
// The picture of the bubbles and the silt reaches twice as far as the one
// of the light: place q (0..1) of the light's window in it.
fn under_wide(q: vec2f) -> vec2f { return 0.25 + 0.5 * q; }
// The eye gets used to the colour of the water: what lies far off, whose red the
// water has taken, looks less green to it. But nothing gets redder by that than it
// is, or foam a metre away would be pink, and what is white stays a little blue-green.
fn under_used(c: vec3f, adapt: vec3f) -> vec3f {
  let to = c * adapt;
  return vec3f(min(to.r, max(c.r * adapt.g, 0.86 * to.g)), to.g, to.b);
}
// Mean of exp(-x / scale) for x between a and b, where there is nothing below 0.
fn under_column(a: f32, b: f32, scale: f32) -> f32 {
  let lo = max(a, 0.0);
  let hi = max(b, 0.0);
  let x = (hi - lo) / scale;
  let mean = exp(-lo / scale) * select((1.0 - exp(-x)) / max(x, 1e-6), 1.0 - 0.5 * x, x < 0.01);
  return mean * clamp((hi - lo + 1e-3) / (b - a + 1e-3), 0.0, 1.0);
}
// Integral of exp(-rate t) over 0..reach.
fn under_path(rate: vec3f, reach: f32) -> vec3f {
  let x = rate * reach;
  let series = reach * (1.0 - 0.5 * x * (1.0 - x / 3.0));
  return select((1.0 - exp(-x)) / rate, series, abs(x) < vec3f(0.02));
}
// The even water between the eye, 'depth' metres down, and what it sees.
// open: share of the sun that gets into it.
fn under_haze(m: under_Medium, dir: vec3f, depth: f32, reach: f32, open: f32) -> under_Haze {
  let loss = under_loss(m);
  let fade = under_fade(m);
  let d = max(depth, 0.0);
  let sunRate = fade / m.sun.y;
  let skyRate = fade * 1.25;
  let sunward = exp(-sunRate * d) * under_path(loss - sunRate * dir.y, reach);
  let diffuse = exp(-skyRate * d) * under_path(loss - skyRate * dir.y, reach);
  let bounce = m.bed * (m.beam * m.sun.y * open + m.sky) * under_skyPhase(-dir.y);
  let light = m.beam * under_glow(m.scatter, dot(dir, m.sun)) * sunward * open + m.scatter * (m.sky * under_skyPhase(dir.y) + bounce + under_again(m) * (m.beam * m.sun.y * open + m.sky) / (4.0 * under_PI)) * diffuse;
  return under_Haze(under_mixed(light), under_mixed(exp(-loss * reach)));
}
`

// The underside of the surface.
export const undersideWgsl=/* wgsl */`
struct under_Rays { skyA: vec4f, skyB: vec4f, bedA: vec4f, bedB: vec4f }
// Facets seen at a slant: those turned towards the eye cover more of the
// picture. x: visible area, y: their mean extra tilt towards the eye, z: the
// spread of it, w: spread of all facets.
fn under_visible(dir: vec3f, slope: vec2f, variance: vec3f) -> vec4f {
  let across = max(length(dir.xz), 1e-4);
  let h = dir.xz / across;
  let sigma = sqrt(max(h.x * h.x * variance.x + h.y * h.y * variance.y + 2.0 * h.x * h.y * variance.z, 1e-9));
  let facing = dir.y - dot(dir.xz, slope);
  let raw = facing / (across * sigma);
  let t = clamp(raw, -2.0, 12.0);
  let density = 0.39894228 * exp(-0.5 * t * t);
  let below = 1.0 / (1.0 + exp(-t * (1.5976 + 0.070566 * t * t)));
  let area = t * below + density;
  let mean = below / area;
  let spread = sqrt(max((t * below + 2.0 * density) / area - mean * mean, 0.0));
  return vec4f(max(across * sigma * area, max(facing, 1e-3)), sigma * (mean + max(t - raw, 0.0) * step(raw, -2.0)), sigma * spread, sigma);
}
struct under_Facet { sky: vec3f, bed: vec3f, mirror: f32 }
fn under_facet(dir: vec3f, slope: vec2f) -> under_Facet {
  let n = normalize(vec3f(-slope.x, 1.0, -slope.y));
  let c = max(dot(dir, n), 0.002);
  var f: under_Facet;
  f.mirror = under_fresnelUp(c);
  let bent = sqrt(max(1.0 - under_IOR * under_IOR * (1.0 - c * c), 0.0));
  // Rays that leave towards a neighbouring wave mostly end up in the sky or the water after all.
  var t = under_IOR * dir + (bent - under_IOR * c) * n;
  t.y = sqrt(t.y * t.y + 0.0006);
  f.sky = normalize(t);
  var r = dir - 2.0 * c * n;
  r.y = -sqrt(r.y * r.y + 0.0002);
  f.bed = normalize(r);
  return f;
}
var<private> ur_rays: under_Rays;
// Two facets, one from each half of those that show: what they see of the
// sky and of the bed. w: the share of the light from there.
fn under_rays(dir: vec3f, slope: vec2f, variance: vec3f, noise: f32) -> vec4f {
  let seen = under_visible(dir, slope, variance);
  let h = dir.xz / max(length(dir.xz), 1e-4);
  let turn = -vec2f(variance.x * h.x + variance.z * h.y, variance.z * h.x + variance.y * h.y) / (seen.w * seen.w);
  let u = vec2f(0.5 * mix(0.04, 0.96, noise), 0.5 + 0.5 * mix(0.04, 0.96, noise));
  let q = log(u / (1.0 - u)) / 1.65;
  let centre = slope + turn * seen.y;
  let a = under_facet(dir, centre + turn * (seen.z * q.x));
  let b = under_facet(dir, centre + turn * (seen.z * q.y));
  let gain = 0.5 * under_IOR * under_IOR; // the light of the sky is squeezed into a smaller cone
  ur_rays = under_Rays(vec4f(a.sky, gain * (1.0 - a.mirror)), vec4f(b.sky, gain * (1.0 - b.mirror)), vec4f(a.bed, 0.5 * a.mirror), vec4f(b.bed, 0.5 * b.mirror));
  let m = under_facet(dir, centre);
  return vec4f(m.sky, m.mirror);
}
fn under_ray(after: f32, k: i32) -> vec4f {
  if (k == 0) { return ur_rays.skyA; }
  if (k == 1) { return ur_rays.skyB; }
  if (k == 2) { return ur_rays.bedA; }
  return ur_rays.bedB;
}
// The sun through the rough surface: light towards the eye over light of the
// sun (transmission of facets after Walter et al. 2007, normal slopes),
// widened by the disc of the sun.
fn under_glitter(dir: vec3f, sun: vec3f, slope: vec2f, variance: vec3f) -> f32 {
  let h = under_IOR * dir - sun;
  let hl = length(h);
  if (h.y < 0.02 || sun.y < -0.02) { return 0.0; }
  let n = h / hl;
  let inWater = dot(dir, n);
  let inAir = dot(sun, n);
  if (inWater <= 0.0 || inAir <= 0.0) { return 0.0; }
  let disc = 5.4e-6 / (h.y * h.y) + 2.0e-5;
  let xx = variance.x + disc;
  let zz = variance.y + disc;
  let xz = variance.z;
  let det = max(xx * zz - xz * xz, 1e-11);
  let d = -h.xz / h.y - slope;
  let q = (zz * d.x * d.x - 2.0 * xz * d.x * d.y + xx * d.y * d.y) / det;
  if (q > 60.0) { return 0.0; }
  let density = exp(-0.5 * q) / (2.0 * under_PI * sqrt(det));
  let seen = under_visible(dir, slope, vec3f(xx, zz, xz)).x;
  let cut = 1.0 - under_fresnelUp(inWater);
  let up = n.y * n.y;
  return min(smoothstep(-0.02, 0.01, sun.y) * under_IOR * under_IOR * cut * inAir * inWater * density / (up * up * seen * hl * hl), 2.0e3);
}
// Height of a point over the bed, from the level and depth of the fields.
fn under_gap(surfaces: texture_2d_array<f32>, smp: sampler, grids: mat4x4f, datum: f32, q: vec3f) -> f32 {
  let c = max(water_layer(q.xz, grids), 0);
  let s = textureSampleLevel(surfaces, smp, q.xz / pick_column(grids, c).z, c, 0.0);
  return q.y - (s.x - s.y) - datum;
}
// Where a ray that falls meets the bed: xyz, w metres along it.
fn under_bedHit(surfaces: texture_2d_array<f32>, smp: sampler, grids: mat4x4f, datum: f32, p: vec3f, dir: vec3f, farthest: f32) -> vec4f {
  let fall = max(-dir.y, 0.01);
  var ga = under_gap(surfaces, smp, grids, datum, p);
  let reach = min(1.5 * clamp(ga / fall, 0.0, farthest) + 0.5, farthest);
  var a = 0.0;
  var b = -1.0;
  var gb = 0.0;
  for (var i = 1; i <= 6; i++) {
    let t = reach * f32(i) / 6.0;
    let g = under_gap(surfaces, smp, grids, datum, p + dir * t);
    if (g <= 0.0) { b = t; gb = g; break; }
    a = t;
    ga = g;
  }
  if (b < 0.0) { return vec4f(p + dir * reach, reach); }
  let t = mix(a, b, clamp(ga / max(ga - gb, 1e-6), 0.0, 1.0));
  return vec4f(p + dir * t, t);
}
`

// What falls into the water around the eye.
//   light: over the square of the ripples (caustics.js), as seen on the bed:
//     x sunlight against an even, open surface, y the same without the net,
//     z shade of the foam alone, w depth of the water
//   murk: x air in the water, y silt, z how deep the air reaches down,
//     w level above the datum; over twice the square, for they show from afar
//   rays: the shafts. Every line of sight crosses the pattern of the light,
//     seen along the sun, on a straight line that starts at the same point:
//     where the eye itself is. So the light along all of them is one table:
//     one row a direction, added up outwards. What a pixel shows is the
//     difference of a few entries. No noise, no blur, and 1/30 of the reads
//     that marching half the picture would take.
export const MURK=256
export const LIGHT_FIELDS={ripples:'vec4f',grids:'mat4x4f',shadow:'mat4x4f',eye:'vec4f',sun:'vec3f',datum:'f32',shear:'vec2f',cells:'i32',shadows:'i32',bias:'f32',netted:'f32',blur:'vec2f',square:'vec4f',carried:'vec4f'}
export const SWEEP={steps:256,rays:1536,reach:9.6}
// How much of the pattern a place still has: none at the rim of its square,
// by the eye, for the square itself moves in steps.
const nearWgsl=/* wgsl */`
fn below_near(p: vec2f, eye: vec2f, span: f32) -> f32 {
  let q = abs(p - eye) / span;
  return 1.0 - smoothstep(0.41, 0.49, max(q.x, q.y));
}
`
// (The light has gone through ripples: its shadows have soft edges.)
export const lightWgsl=nearWgsl+sunMapWgsl+noiseWgsl+/* wgsl */`
@group(0) @binding(0) var<uniform> L: Light;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var surf: texture_2d<f32>;
@group(0) @binding(3) var foam: texture_2d<f32>;
@group(0) @binding(4) var net: texture_2d<f32>;
@group(0) @binding(5) var shadowMap: texture_depth_2d;
@group(0) @binding(6) var lightOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var lightIn: texture_2d<f32>;
@group(0) @binding(8) var raysOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var flat_: sampler;
@group(0) @binding(10) var veil: texture_2d<f32>;
@group(0) @binding(11) var murkOut: texture_storage_2d<rgba16float, write>;
// (Of the open sea: what crests that broke have left, whitecaps-wgsl.js, and which water is where, sea-wgsl.js.)
@group(0) @binding(12) var froth: texture_2d_array<f32>;
@group(0) @binding(13) var labels: texture_2d<f32>;

fn lit(p: vec3f) -> f32 { return sun_open(shadowMap, L.shadow, L.shadows, L.bias, p, L.blur); }

@compute @workgroup_size(8, 8)
fn light(@builtin(global_invocation_id) id: vec3u) {
  let i = vec2i(id.xy);
  let n = L.cells;
  if (any(i >= vec2i(n))) { return; }
  let b = L.ripples.xy + (vec2f(i) + 0.5) * L.ripples.z / f32(n);
  let g = L.grids[0];
  // (Without a live square there is one of water at rest, or none.)
  if (g.w <= 0.0) { textureStore(lightOut, i, vec4f(1.0, 1.0, 1.0, 0.0)); return; }
  let s = textureSampleLevel(surf, smp, b / g.z, 0.0);
  let h = max(s.y, 0.0);
  let open = lit(vec3f(b.x, s.x + L.datum - h, b.y));
  let from_ = textureSampleLevel(foam, smp, (b + L.shear * h) / g.z, 0.0);
  let shade = 1.0 - 0.8 * smoothstep(0.35, 1.1, from_.x);
  var bright = 1.0;
  // (The net has cells of its own over the same square, mostly finer ones.)
  if (L.netted > 0.0) { bright = textureSampleLevel(net, smp, (vec2f(i) + 0.5) / f32(n), max(log2(f32(textureDimensions(net).x) / f32(n)), 0.0)).x; }
  let even = open * shade;
  textureStore(lightOut, i, vec4f(even * min(bright, 12.0), even, shade, h));
}
@compute @workgroup_size(8, 8)
fn murk(@builtin(global_invocation_id) id: vec3u) {
  let i = vec2i(id.xy);
  if (any(i >= vec2i(${MURK}))) { return; }
  let u = (vec2f(i) + 0.5) / ${MURK}.0;
  let b = L.ripples.xy + (2.0 * u - 0.5) * L.ripples.z;
  let g = L.grids[0];
  if (g.w <= 0.0) { textureStore(murkOut, i, vec4f(0.0)); return; }
  let s = textureSampleLevel(surf, smp, b / g.z, 0.0);
  let f = textureSampleLevel(foam, smp, b / g.z, 0.0);
  // Under a roller the air stays near the surface. Where water falls in
  // from high up it is driven down metres (mist-wgsl.js knows how hard).
  let hard = textureSampleLevel(veil, smp, b / g.z, 0.0).w;
  let stir = smoothstep(0.05, 0.6, f.y);
  // And it goes deeper here than there, some metres on: seen from the side it would end in a line.
  let more = clamp(1.0 + 1.5 * gnoise(b / 2.7 + vec2f(0.0, 0.13 * L.eye.z)) + 0.8 * gnoise(b / 1.1 - vec2f(0.21 * L.eye.z, 0.0)), 0.3, 2.0);
  var air = f.y;
  var driven = 0.0;
  if (L.carried.w > 0.0) {
    let q = b + textureSampleLevel(labels, smp, b / L.carried.z, 0.0).xy - L.carried.xy;
    let v = textureSampleLevel(froth, smp, q * L.square.w, 0, 0.0);
    // (What a crest is throwing about right now, and the bubbles that are left for some seconds.)
    air = max(air, 1.1 * v.x + 0.6 * v.z * (1.0 - v.x));
    driven = 0.55 * v.x + 0.5 * v.z;
  }
  let deep = 0.06 + more * (0.29 * stir + 0.25 * smoothstep(0.55, 1.1, f.y) * smoothstep(0.5, 1.4, s.y) + 0.55 * hard * smoothstep(0.35, 1.2, f.y) + driven);
  // Nothing may end at a straight edge.
  let kept = 1.0 - smoothstep(0.35, 0.49, max(abs(u.x - 0.5), abs(u.y - 0.5)));
  textureStore(murkOut, i, vec4f(air * kept, clamp(f.z, 0.0, 1.0) * kept, min(deep, 0.6 * max(s.y, 0.1)), s.x));
}
@compute @workgroup_size(8, 8)
fn halve(@builtin(global_invocation_id) id: vec3u) {
  let o = vec2i(id.xy);
  if (any(o >= vec2i(textureDimensions(lightOut)))) { return; }
  var sum = vec4f(0.0);
  for (var k = 0; k < 4; k++) { sum += textureLoad(lightIn, 2 * o + vec2i(k & 1, k >> 1), 0); }
  textureStore(lightOut, o, 0.25 * sum);
}
@compute @workgroup_size(64)
fn sweep(@builtin(global_invocation_id) id: vec3u) {
  let row = i32(id.x);
  if (row >= ${SWEEP.rays}) { return; }
  let turn = 6.28318530718 * (f32(row) + 0.5) / ${SWEEP.rays}.0;
  let way = vec2f(cos(turn), sin(turn));
  let cell = L.ripples.z / f32(L.cells);
  var sum = vec2f(0.0);
  var from_ = 0.0;
  textureStore(raysOut, vec2i(0, row), vec4f(0.0));
  // The depth under the eye to begin with; along the ray it hardly jumps.
  var h = textureSampleLevel(lightIn, flat_, (L.eye.xy - L.ripples.xy) / L.ripples.z, 2.0).w;
  for (var k = 1; k < ${SWEEP.steps}; k++) {
    let u = f32(k) / ${SWEEP.steps-1}.0;
    let to = ${SWEEP.reach} * u * u;
    let size = to - from_;
    let q = L.eye.xy + way * (0.5 * (from_ + to));
    from_ = to;
    let lod = log2(max(max(size, 0.5 * (from_ + to) * 6.2832 / ${SWEEP.rays}.0) / cell, 1.0));
    // Light that came in at q reaches the bed a little farther from the sun.
    var at = (q - L.shear * h - L.ripples.xy) / L.ripples.z;
    h = mix(h, textureSampleLevel(lightIn, flat_, at, lod + 1.0).w, 0.7);
    at = (q - L.shear * h - L.ripples.xy) / L.ripples.z;
    let there = below_near(q - L.shear * h, L.eye.xy, L.ripples.z);
    let m = textureSampleLevel(lightIn, flat_, at, lod);
    sum += there * size * vec2f(m.x - m.y, m.y - 1.0);
    textureStore(raysOut, vec2i(k, row), vec4f(sum, 0.0, 0.0));
  }
}
`

// The line where the water touches the glass. line: how high points of the
// near plane stand above the water, on a coarse grid with one row of nodes
// outside the picture; its last row holds what the eye itself needs.
export const LINE=[64,36]
export const waterlineWgsl=/* wgsl */`
const under_LINE = vec2f(${LINE[0]}.0, ${LINE[1]}.0);
struct under_Edge {
  x: f32,       // from the level of the water in pixels, positive in air
  top: f32,     // height of the meniscus in pixels: water pulled up by the glass
  out: vec2f,   // in the picture, out of the water
  along: f32,   // along the line, metres
}
// Cubic B-spline: the grid must not show in the curve.
fn under_line(line: texture_2d<f32>, uv: vec2f) -> f32 {
  let p = uv * (under_LINE - 3.0) + 1.0;
  let i = floor(p);
  let f = p - i;
  let f2 = f * f;
  let f3 = f2 * f;
  let w = mat4x2f((1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0, f3 / 6.0);
  let across = vec4f(w[0].x, w[1].x, w[2].x, w[3].x);
  let along = vec4f(w[0].y, w[1].y, w[2].y, w[3].y);
  var sum = 0.0;
  for (var y = 0; y < 4; y++) {
    var row = 0.0;
    for (var x = 0; x < 4; x++) {
      row += pick4(across, x) * textureLoad(line, clamp(vec2i(i) + vec2i(x - 1, y - 1), vec2i(0), vec2i(under_LINE) - 1), 0).x;
    }
    sum += pick4(along, y) * row;
  }
  return sum;
}
fn under_hash(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn under_noise(x: f32) -> f32 { let i = floor(x); let f = x - i; return mix(under_hash(i), under_hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
`

// Everything between the lens and what a pixel shows, for the half-size air
// of the frame: x y z light scattered into the ray, w how much of what lies
// behind is hidden by clouds of bubbles and sand. (What the water itself
// swallows depends on the colour: `below_over` takes that off.)
export const volumeWgsl=/* wgsl */`
fn below_ray(back: mat4x4f, eye: vec3f, uv: vec2f) -> vec3f {
  let far = back * vec4f(uv.x * 2.0 - 1.0, 1.0 - 2.0 * uv.y, 0.5, 1.0);
  return normalize(far.xyz / far.w - eye);
}
// How far a pixel sees in the water. Above the horizon it ends at the
// surface even where none was drawn.
fn below_reach(back: mat4x4f, eye: vec3f, uv: vec2f, z: f32, dir: vec3f, deep: f32) -> f32 {
  let at = back * vec4f(uv.x * 2.0 - 1.0, 1.0 - 2.0 * uv.y, z, 1.0);
  var reach = min(distance(at.xyz / at.w, eye), 400.0);
  if (dir.y > 0.0) { reach = min(reach, (deep + 0.4) / dir.y); }
  return reach;
}
// Pixels from the cut of the surface through the lens, positive in air.
fn below_cut(line: texture_2d<f32>, uv: vec2f, size: vec2f, ahead: vec4f, metres: f32) -> f32 {
  if (ahead.w > 1.5) { return -1e4; }
  let e = 2.0 / size.y;
  let v = under_line(line, uv);
  let g = vec2f(under_line(line, uv + vec2f(e, 0.0)) - v, under_line(line, uv + vec2f(0.0, e)) - v) / 2.0;
  // Looking straight up or down through the surface the whole lens crosses at once.
  return v / max(length(g), 0.15 * metres);
}
fn below_volume(light: texture_2d<f32>, rays: texture_2d<f32>, murk: texture_2d<f32>, glow: texture_2d<f32>, noise: texture_3d<f32>, heaps: texture_3d<f32>, round_: sampler, states: texture_2d_array<f32>, line: texture_2d<f32>, smp: sampler,
                live: vec4f, clock: vec4f, uv: vec2f, z: f32, back: mat4x4f, eye: vec4f, ahead: vec4f, absorb: vec3f, scatter: vec3f, onward: f32, silt: vec3f, bed: vec3f, sun: vec3f, sunlight: vec3f, fill: vec3f,
                window: vec4f, datum: f32, look: vec4f) -> vec4f {
  let deep = max(textureLoad(line, vec2i(0, ${LINE[1]}), 0).x, 0.0);
  let m = under_medium(absorb, scatter, onward, bed, sun, sunlight, under_PI * (textureLoad(glow, vec2i(0), 0).rgb + fill));
  let dir = below_ray(back, eye.xyz, uv);
  let reach = below_reach(back, eye.xyz, uv, z, dir, deep);
  let fade = under_fade(m);
  let loss = under_loss(m);
  let away = m.sun.xz / m.sun.y;

  // The shafts, and how much sun gets into the water at all: rings around
  // the eye, wider the farther they are.
  let drift = dir.xz - away * dir.y;
  let speed = max(length(drift), 0.02);
  let row = atan2(drift.y, drift.x) / 6.28318530718;
  let far = min(reach, 14.0);
  let steps = 8;
  let bend = 1.7;
  let scale = far / (exp(bend) - 1.0);
  let rate = loss - fade / m.sun.y * dir.y;
  let columns = ${SWEEP.steps}.0;
  var t0 = 0.0;
  var before = vec2f(0.0);
  var net = vec3f(0.0);
  var shade = vec3f(0.0);
  for (var k = 1; k <= steps; k++) {
    let t1 = scale * (exp(bend * f32(k) / f32(steps)) - 1.0);
    let u = sqrt(clamp(t1 * speed / ${SWEEP.reach}, 0.0, 1.0));
    let sum = textureSampleLevel(rays, smp, vec2f((u * (columns - 1.0) + 0.5) / columns, row), 0.0).xy / speed;
    let mid = 0.5 * (t0 + t1);
    let w = exp(-rate * mid);
    // Bundles of rays sharpen on their way down; at the surface there is no pattern yet.
    net += w * (sum.x - before.x) * clamp((deep - dir.y * mid) / look.z, 0.0, 1.0);
    shade += w * (sum.y - before.y);
    before = sum;
    t0 = t1;
  }
  if (reach > far) {
    // Farther out: as open as the last of what is known.
    let q = (eye.xyz + dir * far).xz - window.xy;
    let open = textureSampleLevel(light, smp, clamp(q / window.z, vec2f(0.03), vec2f(0.97)), 5.0).y;
    shade += exp(-rate * far) * under_path(rate, reach - far) * (open - 1.0);
  }
  let source = under_glow(m.scatter, dot(dir, m.sun)) * m.beam * exp(-fade * (deep / m.sun.y));
  let around = m.scatter * under_again(m) * m.beam * m.sun.y / (4.0 * under_PI) * exp(-1.25 * fade * deep);
  let even = under_haze(m, dir, deep, reach, 1.0);
  var sum = max(even.light + under_mixed((net + shade) * source + shade * around), vec3f(0.0));

  // Clouds of bubbles and of sand: long steps where there are none, short
  // ones in them. Where in a step the rim of a cloud lies follows from both its
  // ends, and what lies over one another at the bed is added up exactly, or a flat
  // layer would be hit or missed by chance.
  // (Farther than that the water hides them. And every pixel has steps enough to get there:
  // else a thin cloud near the eye would cut off the ones behind it, along a line.)
  let last = min(reach, clamp(3.2 / min(loss.g, loss.b), 4.0, 22.0));
  let white = (m.beam * m.sun.y + m.sky) * 0.78 / under_PI * exp(-0.7 * absorb);
  let sandy = silt / max(max(silt.r, silt.g), 1e-3);
  let whole = sum;
  let rest = exp(-loss * reach);
  var through = 1.0;
  var a = 0.0;
  var cloud = vec3f(0.0);
  // How far inside of a cloud of bubbles the last step ended.
  var was = -0.3;
  for (var k = 0; k < 56; k++) {
    if (a >= last || through < 0.02) { break; }
    let stride = 0.45 + 0.12 * a;
    let near = (eye.xz + dir.xz * (a + 0.5 * stride) - window.xy) / window.z;
    let wide = under_wide(near);
    let half_ = dir.xz * (0.15 * stride / window.z);
    if (any(wide < vec2f(0.0)) || any(wide > vec2f(1.0))) { a += stride; was = -0.3; continue; }
    // (The more of the step's two halves: a cloud may begin with a steep side.)
    let any_ = max(textureSampleLevel(murk, smp, wide - half_, log2(0.5 * stride * ${MURK}.0 / window.z)), textureSampleLevel(murk, smp, wide + half_, log2(0.5 * stride * ${MURK}.0 / window.z)));
    let ya = eye.y + dir.y * a;
    let yb = ya + dir.y * stride;
    let ground = textureSampleLevel(light, smp, clamp(near, vec2f(0.02), vec2f(0.98)), 3.0).w;
    let bubbly = 1.5 * under_cloud(any_.x, 1.3 * any_.z + 0.04, any_.w + datum - max(ya, yb)) + 0.5 * under_LEAST + 0.38 * under_HEAPED > 0.0;
    if (!bubbly && 3.0 * under_sand(any_.y, ground - (any_.w + datum - min(ya, yb))) * stride < 0.02) { a += stride; was = -0.3; continue; }
    let size = min(0.06 + 0.045 * a, last - a + 0.01);
    let s = eye.xyz + dir * (a + size);
    let q = (s.xz - window.xy) / window.z;
    let lod = clamp(log2(size * ${MURK / 2}.0 / window.z), 0.0, 4.0);
    // (The map says where there is a cloud and how deep, softly: its rim is made of heaps.)
    let w = textureSampleLevel(murk, smp, under_wide(q), max(lod, clamp(log2(2.2 * any_.z * ${MURK / 2}.0 / window.z), 0.0, 2.7)));
    let l = textureSampleLevel(light, smp, clamp(q, vec2f(0.02), vec2f(0.98)), lod + 2.0);
    let level = w.w + datum;
    let d = level - s.y;
    var thick = 0.0;
    var tone = vec3f(1.0);
    if (bubbly) {
      let even = under_cloud(w.x, w.z, d);
      var here = even - 0.3;
      if (even + 0.4 * under_HEAPED > 0.0) {
        let drift = textureSampleLevel(states, smp, s.xz / live.z, 4, 0.0);
        let big = smoothstep(0.08, 0.3, w.z);
        let fine = max(0.35 * clamp(1.5 - 0.25 * a, 0.0, 1.0), 1.0 - big);
        here = even + under_heaps(heaps, round_, s, drift, clock, big, fine);
        // (Close before the eye its rim is soft, or it looks like crumpled cloth.)
        thick = 35.0 * w.x * w.x / (0.25 + w.x) * under_filled(was, here, mix(0.24, 0.1, smoothstep(1.0, 6.0, a)));
        if (thick * size > 1e-3) {
          // Its rim, where this step goes through it.
          let whole_ = was > 0.0 || here <= 0.0;
          let r = s - dir * size * select(here / max(here - was, 1e-3), 0.0, whole_);
          let own = under_cloud(w.x, w.z, level - r.y);
          // What stands out of it is lit from all around, what lies between two heaps is not, and
          // the side of a heap that is turned to the sun is the bright one.
          let there = under_cloud(w.x, w.z, level - r.y - 0.12 * m.sun.y) + under_heaps(heaps, round_, r + 0.12 * m.sun, drift, clock, big, fine);
          let open = clamp(0.45 + 0.6 * clamp(0.5 - own / (0.7 * under_HEAPED), 0.0, 1.0) + 0.5 * clamp((select(0.0, here, whole_) - there) / 0.12, -1.0, 1.0), 0.0, 1.0);
          tone = under_tone(open, w.z, absorb);
        }
      }
      was = here;
    }
    var sand = 0.0;
    if (w.y > 0.01) {
      let da = level - (eye.y + dir.y * a);
      let r = s * vec3f(0.55, 0.46, 0.55) + vec3f(0.0, look.w * 0.15, 0.0);
      let n = textureSampleLevel(noise, round_, r * 0.43 + vec3f(0.0, look.w * 0.03, 0.31), 0.0).r + 0.75 * textureSampleLevel(noise, round_, r, 0.0).r / (1.0 + pow(size / 0.34, 4.0)) - 0.875;
      sand = 1.6 * w.y * under_column(l.w - max(da, d), l.w - min(da, d), 0.04 + 0.28 * smoothstep(0.05, 0.6, w.y)) * max(1.0 + 1.6 * n, 0.0);
    }
    let fog = vec2f(thick, sand);
    let t = a + 0.5 * size;
    a += size;
    let dense = (fog.x + fog.y) * size;
    if (dense < 1e-3) { continue; }
    let left = exp(-dense);
    // Less light the more of the cloud stands over a place, and what gets there has gone to and
    // fro between the bubbles: a way through the water several times as long as the straight one.
    let over_ = min(w.x, 1.0) * min(max(d, 0.0), w.z);
    let lit = exp(-1.25 * fade * max(d, 0.0) - 2.0 * over_ * absorb) * mix(0.5, 1.0, l.y) / (1.0 + 0.2 * over_);
    let hidden = through * (1.0 - left);
    cloud += hidden * exp(-loss * t) * lit * white * (tone * fog.x + sandy * 0.75 * fog.y) / max(fog.x + fog.y, 1e-4);
    // It hides the haze behind it.
    sum -= hidden * whole * max(exp(-loss * t) - rest, vec3f(0.0)) / max(vec3f(1.0) - rest, vec3f(1e-3));
    through *= left;
  }
  return vec4f(max(sum, vec3f(0.0)) + cloud, 1.0 - through);
}
`

// The whole picture: what the volume above does not hold, sharp.
export const mediumWgsl=nearWgsl+/* wgsl */`
fn below_over(line: texture_2d<f32>, light: texture_2d<f32>, net: texture_2d<f32>, surfaces: texture_2d_array<f32>, beauty: texture_2d<f32>, glow: texture_2d<f32>, air: texture_2d<f32>, depths: texture_depth_2d,
              smp: sampler, surface: vec3f, seen: vec3f, vapour: vec4f, uv: vec2f, back: mat4x4f, eye: vec4f, ahead: vec4f, clip: vec2f, size: vec2f,
              absorb: vec3f, scatter: vec3f, onward: f32, bed: vec3f, sun: vec3f, sunlight: vec3f, fill: vec3f, ripples: vec4f, grids: mat4x4f, datum: f32, beyond: vec2f, look: vec4f, adapt: vec3f, facing: f32) -> vec3f {
  let deep = max(textureLoad(line, vec2i(0, ${LINE[1]}), 0).x, 0.0);
  let unit = size.y / 1080.0;
  let m = under_medium(absorb, scatter, onward, bed, sun, sunlight, under_PI * (textureLoad(glow, vec2i(0), 0).rgb + fill));
  // What is seen through the water: its colour, where, the light on the way,
  // the specks before it, and how much the lens leaves of it.
  var what = surface;
  var at = uv;
  var veil = vapour;
  var specks = max(textureLoad(beauty, vec2i(uv * size), 0).a - 1.0, 0.0);
  var left = 1.0;
  var rim = vec4f(0.0);
  // ahead.w: 2 the whole lens is under water, 1 it may be cut.
  if (ahead.w < 1.5) {
    let x = below_cut(line, uv, size, ahead, eye.w * clip.y / size.y);
    if (x > look.x * 3.0 * unit) { return seen; }
    let e = 2.0 / size.y;
    let v = under_line(line, uv);
    let out = normalize(vec2f(under_line(line, uv + vec2f(e, 0.0)) - v, under_line(line, uv + vec2f(0.0, e)) - v) + vec2f(0.0, -1e-9));
    let r = below_ray(back, eye.xyz, uv);
    let near = eye.xyz + r * (eye.w / max(dot(r, ahead.xyz), 0.05));
    let along = near.x + near.z;
    let wave = 0.5 + 0.22 * sin(along * 251.0 + look.w * 9.2) + 0.28 * sin(along * 139.0 - look.w * 6.1 + 1.3) + 0.16 * sin(along * 487.0 - look.w * 13.0 + 4.0);
    let top = look.x * unit * (0.55 + 0.9 * max(wave, 0.0) + 0.35 * under_noise(along * 90.0 + look.w * 0.7));
    if (x > top + 2.0 * unit) { return seen; }
    // The band begins a little below the level: the drawn surface is a mesh.
    let lift = look.x * 0.8 * unit;
    let y = x + lift;
    if (y < 0.0) {
      // The surface seen from below darkens towards the edge, where it curves up.
      let edge = smoothstep(-0.9 * (top + lift) - 4.0 * unit, 0.0, y);
      left = mix(1.0, 0.42, edge * edge);
    } else {
      // The meniscus is a strong prism that folds the picture below the line over itself.
      let s = clamp(y / (top + lift), 0.0, 1.0);
      let reach = 1.5 * unit + y + (top + lift) * 1.5 * s * s * s;
      let wide = 1.0 + 4.5 * s * s;
      let pixel = uv * size;
      what = vec3f(0.0);
      for (var k = 0; k < 5; k++) {
        let to = clamp(pixel - out * (y + reach + (f32(k) - 2.0) * 0.45 * wide), vec2f(0.5), size - 0.5);
        what += textureLoad(beauty, vec2i(to), 0).rgb * 0.2;
      }
      at = clamp(pixel - out * (y + reach), vec2f(0.5), size - 0.5) / size;
      veil = textureSampleLevel(air, smp, at, 0.0);
      specks = 0.0;
      // Dark where the curved water sends the view to the underside of the surface.
      left = mix(0.42, 0.26, smoothstep(0.0, 0.5, s)) * (1.0 + 1.2 * smoothstep(0.55, 1.0, s));
      // The rim catches the sky and, against the light, the sun.
      let over = clamp(pixel + out * (top - x + 10.0 * unit), vec2f(0.5), size - 0.5);
      let sky = min(textureLoad(beauty, vec2i(over), 0).rgb, vec3f(6.0));
      let bright = exp(-pow((x - top + 0.8 * unit) / (1.1 * unit + 0.4), 2.0)) * (0.35 + 0.65 * under_noise(along * 170.0 + look.w * 1.3));
      let toSun = max(dot(r, sun), 0.0);
      rim = vec4f(bright * (0.70 * sky + 0.08 * m.sky + 0.10 * pow(toSun, 12.0) * sunlight), smoothstep(-0.8, 0.8, x - top));
    }
  }
  // (Called once: what a shader calls is written out in it at every call.)
  let c = under_used(below_things(light, net, surfaces, depths, smp, what, at, back, eye, clip, size, m, ripples, grids, datum, beyond, deep, look, facing, specks) * (1.0 - veil.a) + veil.rgb, adapt) * left;
  return mix(c, seen, rim.w) + rim.rgb;
}
// The same for the glow around bright things (bloom), which needs no more
// than what gets through.
fn below_dim(line: texture_2d<f32>, colour: vec3f, uv: vec2f, z: f32, back: mat4x4f, eye: vec4f, ahead: vec4f, clip: vec2f, size: vec2f, absorb: vec3f, scatter: vec3f, onward: f32, adapt: vec3f) -> vec3f {
  if (ahead.w < 1.5 && below_cut(line, uv, size, ahead, eye.w * clip.y / size.y) > 0.0) { return colour; }
  let deep = max(textureLoad(line, vec2i(0, ${LINE[1]}), 0).x, 0.0);
  let dir = below_ray(back, eye.xyz, uv);
  let m = under_medium(absorb, scatter, onward, vec3f(0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0), vec3f(0.0));
  return under_used(colour * under_keep(m, below_reach(back, eye.xyz, uv, z, dir, deep)), adapt);
}
// Level and depth of the water somewhere, from the four cells around it.
// Only wet ones count for the level: a dry one has the height of its ground.
fn below_water(surfaces: texture_2d_array<f32>, smp: sampler, p: vec2f, grids: mat4x4f, beyond: vec2f) -> vec2f {
  let c = water_layer(p, grids);
  if (c < 0) { return beyond; }
  let size = f32(textureDimensions(surfaces).x);
  let q = p * size / pick_column(grids, c).z - 0.5;
  let f = fract(q);
  let at = (floor(q) + 1.0) / size;
  let depth = textureGather(1, surfaces, smp, at, c);
  let share = vec4f((1.0 - f.x) * f.y, f.x * f.y, f.x * (1.0 - f.y), (1.0 - f.x) * (1.0 - f.y));
  let wet = select(vec4f(0.0), share + 1e-4, depth > vec4f(0.0));
  return vec2f(dot(wet, textureGather(0, surfaces, smp, at, c)) / max(dot(wet, vec4f(1.0)), 1e-6), dot(share, depth));
}
// The net of light on the bed, 0 on average. Its picture goes with the eye. Beyond that a place shows what
// falls on another one so many metres nearer, for the waves are of the same kind there: always the same
// one, until the eye comes closer. (It ended ten metres from the eye, like a carpet.)
fn below_net(net: texture_2d<f32>, smp: sampler, at: vec2f, eye: vec2f, ripples: vec4f, lod: f32) -> f32 {
  let wide = 0.7 * ripples.z;
  let t = (at - eye) / wide + 0.5;
  let c = floor(t);
  let f = t - c;
  // Near the border between two such parts both show.
  let low = 0.5 - 0.5 * smoothstep(vec2f(0.0), vec2f(0.06), f);
  let high = 0.5 * smoothstep(vec2f(0.94), vec2f(1.0), f);
  let next = max(low, high);
  let way = select(vec2f(1.0), vec2f(-1.0), low > high);
  var sum = 0.0;
  var many = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1u));
    let both = mix(1.0 - next, next, o);
    let w = both.x * both.y;
    if (w > 0.0) {
      sum += w * (min(water_net(net, smp, (at - (c + o * way) * wide - ripples.xy) / ripples.z, lod), 12.0) - 1.0);
      many += w * w;
    }
  }
  return sum / sqrt(many);
}
// Of what a pixel shows, what gets to the eye through the water; for solid
// things in it also the light they lost to it and the net of light on them.
fn below_things(light: texture_2d<f32>, net: texture_2d<f32>, surfaces: texture_2d_array<f32>, depths: texture_depth_2d, smp: sampler,
                surface: vec3f, uv: vec2f, back: mat4x4f, eye: vec4f, clip: vec2f, size: vec2f, m: under_Medium,
                ripples: vec4f, grids: mat4x4f, datum: f32, beyond: vec2f, deep: f32, look: vec4f, facing: f32, specks: f32) -> vec3f {
  let dir = below_ray(back, eye.xyz, uv);
  let z = textureLoad(depths, vec2i(uv * size), 0);
  let reach = below_reach(back, eye.xyz, uv, z, dir, deep);
  let p = eye.xyz + dir * reach;
  let fade = under_fade(m);
  var c = surface;
  let there = below_water(surfaces, smp, p.xz, grids, beyond);
  let h = there.x + datum - p.y;
  if (there.y > 0.0 && h > 0.0) {
    c *= exp(-1.15 * fade * h);
    let away = m.sun.xz / m.sun.y;
    // (Texels of the net a pixel covers; the sun is no point and softens it
    // with every metre.)
    let texels = max(reach * clip.y / size.y / max(abs(dir.y), 0.2), 0.012 * h) / ripples.z;
    let lod = log2(max(texels * f32(textureDimensions(light).x), 1.0));
    // ripples.w: whether there is a net.
    let share = smoothstep(0.0, 0.08, h) * exp(-0.2 * h) * facing * look.y * ripples.w;
    if (share > 0.0) {
      let under = textureSampleLevel(light, smp, clamp((p.xz - ripples.xy) / ripples.z, vec2f(0.002), vec2f(0.998)), lod).w;
      let on = p.xz - away * max(under - h, 0.0) * below_near(p.xz, eye.xz, ripples.z);
      let even = textureSampleLevel(light, smp, clamp((on - ripples.xy) / ripples.z, vec2f(0.002), vec2f(0.998)), lod).y;
      c *= max(1.0 + 0.82 * share * even * below_net(net, smp, on, eye.xz, ripples, log2(max(texels * f32(textureDimensions(net).x), 1e-3))), 0.0);
    }
  }
  // What drifts before it has left its light in the alpha of the picture
  // (specks.js); its colour is that of the light down here.
  let lamp = (under_sunAt(m, deep) + under_skyAt(m, deep)) * under_keep(m, 1.0);
  return c * under_keep(m, reach) + min(specks, 8.0) * lamp / max(dot(lamp, vec3f(0.3, 0.5, 0.2)), 1e-5);
}
`
