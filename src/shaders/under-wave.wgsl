// Under Miller's giant wave (src/sea/under-wave.ts): the water between the eye and what it sees, the surface from below, the line where it
// cuts the lens. Drawn over the finished image, only while water stands over the free camera there. In two steps: the water itself once, in an
// image half as wide and half as high (waterFs — it has nothing finer than the surface's ripples), then laid over the picture with the line on
// the lens, whole (fs). Measured on 1 Jan 2027, drawn whole in both images with its trains in an array: 14.6 ms.
//
// The optics are the near sea's (vendor/overclock/src/water/below-wgsl.js, themselves after Swash by Zicore, MIT, Copyright (c) 2026 Zicore:
// the licence's text in vendor/overclock), so that the two seas are one: the same medium, loss, haze and window. What differs: the surface
// here is a plane as steep as the wave is there — theirs is level —, its ripples a few trains of sines, its sky the planet's light probe.
// The water's axes: x and z along the surface, y out of it; lengths in metres from the eye.
struct U {
  // the camera's axes on the water's, right and up over the half-view's tangents; w: metres of water over the eye, along y (under 0: over it)
  right: vec4f,
  up: vec4f,
  // w: the clock [s]
  ahead: vec4f,
  // the vertical on the water's axes; w: metres of water over the eye along it
  zenith: vec4f,
  // towards the light in the air, on the water's axes; w: how wide its glow is [cosine]
  sun: vec4f,
  // the light across its rays, that of the sky on a level plane [the image's units]
  beam: vec4f,
  // (w: the angle of a pixel of the water's own image)
  sky: vec4f,
  // the water: what it absorbs, what it sends back [1/m]; w: how many times as much it scatters onward
  absorb: vec4f,
  back: vec4f,
  // the eye's place along x and z, within a whole number of the ripples' lengths [m]; z a pixel's angle; w the near plane that is cut [m]
  place: vec4f,
  // the sky's harmonics on the water's axes (planet-probe.ts sh), 9 × rgb
  sh: array<vec4f, 9>,
  // how far the eye has got used to the water (under-wave.ts usedTo)
  used: vec4f,
}
@group(0) @binding(0) var<uniform> u: U;
// high: how high the ripples stand over the eye [m], once an image: the lens is a hand wide, they are metres long
struct V { @builtin(position) at: vec4f, @location(0) ndc: vec2f, @location(1) @interpolate(flat) high: f32 }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return V(vec4f(p, 0.0, 1.0), p, ripples(u.place.xy, 0.0).z);
}
const PI = 3.14159265359;
const IOR = 1.333;
fn fresnelDown(cosine: f32) -> f32 {
  let c = clamp(cosine, 0.0, 1.0);
  let g = sqrt(IOR * IOR - 1.0 + c * c);
  let a = (g - c) / (g + c);
  let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + b * b);
}
fn fresnelUp(cosine: f32) -> f32 {
  let c = clamp(cosine, 0.0, 1.0);
  let out = 1.0 - IOR * IOR * (1.0 - c * c);
  if (out <= 0.0) { return 1.0; }
  let t = sqrt(out);
  let s = (IOR * c - t) / (IOR * c + t);
  let p = (c - IOR * t) / (c + IOR * t);
  return 0.5 * (s * s + p * p);
}
fn mixed(c: vec3f) -> vec3f { return mix(c, vec3f(dot(c, vec3f(0.3, 0.5, 0.2))), 0.08); }
fn henyey(cosine: f32, g: f32) -> f32 {
  let d = max(1.0 + g * g - 2.0 * g * cosine, 1e-4);
  return (1.0 - g * g) / (4.0 * PI * d * sqrt(d));
}
fn glow(scatter: vec3f, cosine: f32) -> vec3f {
  let grey = (scatter.r + scatter.g + scatter.b) / 3.0;
  return scatter * (0.66 * henyey(cosine, 0.22)) + grey * (0.26 * henyey(cosine, 0.74) + 0.14 * henyey(cosine, 0.93));
}
fn skyPhase(up: f32) -> f32 {
  let s = 0.5 + 0.5 * up;
  return (0.35 + 1.95 * s * s) / (4.0 * PI);
}
// The integral of exp(−rate t) over 0 … reach.
fn path(rate: vec3f, reach: f32) -> vec3f {
  let x = rate * reach;
  let series = reach * (1.0 - 0.5 * x * (1.0 - x / 3.0));
  return select((1.0 - exp(-x)) / rate, series, abs(x) < vec3f(0.02));
}
const HIGH = 0.3;
// how much of the net's contrast the shafts keep
const SHAFTS = 9.0;
// how fine the waves that draw them are: the blur of their light [m]
const SHAFT_BLUR = 0.2;
struct Water { sun: vec3f, beam: vec3f, sky: vec3f, scatter: vec3f, loss: vec3f, fade: vec3f }
fn water() -> Water {
  let h = u.sun.xz / IOR;
  let sun = vec3f(h.x, sqrt(max(1.0 - dot(h, h), 0.05)), h.y);
  let scatter = u.back.rgb * u.back.w;
  // (Gargantua's disc is no point: it stands from the horizon to high over its middle — its light comes in where that middle would not)
  let high = max(u.sun.y, HIGH);
  let into = high * (1.0 - fresnelDown(high)) / sun.y;
  return Water(sun, u.beam.rgb * into, u.sky.rgb * 0.934, scatter, u.absorb.rgb + 0.75 * scatter, u.absorb.rgb + u.back.rgb);
}
struct Haze { light: vec3f, keep: vec3f }
// The even water between the eye, `depth` metres down, and what it sees along `dir`.
fn haze(w: Water, dir: vec3f, depth: f32, reach: f32, open: f32) -> Haze {
  let sunRate = w.fade / w.sun.y;
  let skyRate = w.fade * 1.25;
  let sunward = exp(-sunRate * depth) * path(w.loss - sunRate * dir.y, reach);
  let diffuse = exp(-skyRate * depth) * path(w.loss - skyRate * dir.y, reach);
  let again = 0.5 / (1.0 - 0.75 * w.scatter / (u.absorb.rgb + w.scatter)) - 0.5;
  let light = w.beam * glow(w.scatter, dot(dir, w.sun)) * sunward * open
    + w.scatter * (w.sky * skyPhase(dir.y) + again * (w.beam * w.sun.y + w.sky) / (4.0 * PI)) * diffuse;
  return Haze(mixed(light), mixed(exp(-w.loss * reach)));
}
// The ripples: trains whose lengths divide 1024 m, so that the eye's place may be wrapped there. x y the surface's slope, z its height [m],
// w the variance of the slopes a pixel `foot` metres wide does not show.
// (written out: an array read by a loop's number costs several times as much)
fn train(t: vec4f, p: vec2f, foot2: f32) -> vec4f {
  let k = t.xy * (2.0 * PI / 1024.0);
  let amp = 1.6 * t.z;
  let k2 = dot(k, k);
  let seen = exp(-0.5 * k2 * foot2);
  let ph = dot(k, p) - t.w * u.ahead.w;
  return vec4f(k * (amp * cos(ph) * seen), amp * sin(ph) * seen, 0.5 * k2 * amp * amp * (1.0 - seen * seen));
}
// waves over 1024 m along x and z, height [m], pulsation [rad/s]
const T0 = vec4f(61.0, 34.0, 0.11, 2.1);
const T1 = vec4f(97.0, -52.0, 0.075, 2.7);
const T2 = vec4f(38.0, 143.0, 0.055, 3.2);
const T3 = vec4f(211.0, 88.0, 0.034, 4.0);
const T4 = vec4f(-163.0, 274.0, 0.026, 4.8);
const T5 = vec4f(402.0, -231.0, 0.016, 6.0);
const T6 = vec4f(349.0, 571.0, 0.011, 7.2);
const T7 = vec4f(-887.0, 412.0, 0.0075, 8.7);
const T8 = vec4f(1103.0, 941.0, 0.005, 10.6);
fn ripples(p: vec2f, foot: f32) -> vec4f {
  let f = foot * foot;
  return train(T0, p, f) + train(T1, p, f) + train(T2, p, f) + train(T3, p, f) + train(T4, p, f) + train(T5, p, f) + train(T6, p, f)
    + train(T7, p, f) + train(T8, p, f);
}
fn skyAt(d: vec3f) -> vec3f {
  let c = 0.282095 * u.sh[0].rgb + 0.488603 * (d.y * u.sh[1].rgb + d.z * u.sh[2].rgb + d.x * u.sh[3].rgb)
    + 1.092548 * (d.x * d.y * u.sh[4].rgb + d.y * d.z * u.sh[5].rgb + d.x * d.z * u.sh[7].rgb)
    + 0.315392 * (3.0 * d.z * d.z - 1.0) * u.sh[6].rgb + 0.546274 * (d.x * d.x - d.y * d.y) * u.sh[8].rgb;
  // (the brightest of it — Gargantua's disc —, which nine harmonics spread over half the sky, drawn back together)
  let near = max(dot(d, u.sun.xyz), 0.0);
  let wide = 1.0 - u.sun.w;
  return max(c, vec3f(0.0)) + u.beam.rgb * 0.35 / (2.0 * PI * wide) * exp(-(1.0 - near) / wide);
}
// The surface from below, along `dir` (up), a place `p` on it.
fn underside(w: Water, dir: vec3f, p: vec2f, foot: f32) -> vec3f {
  let r = ripples(p, foot);
  let n = normalize(vec3f(-r.x, 1.0, -r.y));
  // (facets finer than a pixel, and the chop these trains have not: the window's edge spread by them, twelve of them read, the middle ones
  // weighing most — two alone drew it twice, six drawn apart from one pixel to the next made dots of it in an image half as fine)
  let spread = sqrt(r.w) + 0.03;
  // (the water it mirrors, even all round: read once, by the middle one)
  let level = dir - 2.0 * max(dot(dir, n), 0.002) * n;
  let mirrored = haze(w, normalize(vec3f(level.x, -abs(level.y) - 0.01, level.z)), 0.0, 400.0, 1.0).light;
  let along = spread * normalize(vec3f(dir.x, 0.0, dir.z) + vec3f(1e-4, 0.0, 0.0));
  var c = vec3f(0.0);
  for (var k = 0; k < 12; k++) {
    let off = (f32(k) + 0.5) / 6.0 - 1.0;
    let m = normalize(n + 1.25 * off * along);
    let cosine = max(dot(dir, m), 0.002);
    let mirror = fresnelUp(cosine);
    let bent = sqrt(max(1.0 - IOR * IOR * (1.0 - cosine * cosine), 0.0));
    let t = IOR * dir + (bent - IOR * cosine) * m;
    // (the light of the sky squeezed into a smaller cone)
    // (the weights, 1 − off², add up to 8.0278)
    c += ((1.0 - off * off) / 8.0278) * (IOR * IOR * (1.0 - mirror) * skyAt(normalize(vec3f(t.x, abs(t.y) + 0.02, t.z)))
      + mirror * mirrored);
  }
  return c;
}
// The net of light: how much of it the ripples gather at a place under the surface (1: as much as falls), followed back along the sunlight
// to where it came in. Seen along that light the net stands still: that is what draws shafts (the near sea's own, below-wgsl.js sweep; its
// table needs its simulated surface, here the trains are known: their curvature is written down, one reading a place).
fn bend(t: vec4f, p: vec2f, foot2: f32) -> vec3f {
  let k = t.xy * (2.0 * PI / 1024.0);
  return vec3f(k * k, k.x * k.y) * (-1.6 * t.z * exp(-0.5 * dot(k, k) * foot2) * sin(dot(k, p) - t.w * u.ahead.w));
}
fn gathered(w: Water, q: vec3f, depth: f32, foot: f32) -> f32 {
  let p = u.place.xy + q.xz + w.sun.xz * (depth / w.sun.y);
  let f2 = foot * foot;
  let h = bend(T0, p, f2) + bend(T1, p, f2) + bend(T2, p, f2) + bend(T3, p, f2) + bend(T4, p, f2) + bend(T5, p, f2) + bend(T6, p, f2);
  // (a facet turns the light by a quarter of its slope: 1 − 1/n; the net forms on the way down, and blurs past some metres: no point, the disc)
  let f = 0.25 * min(depth, 5.0);
  let squeezed = (1.0 - f * h.x) * (1.0 - f * h.y) - f * f * h.z * h.z;
  return 1.0 / max(abs(squeezed), 0.3);
}
// What drifts in the water before the eye (the near sea's, vendor/overclock/src/water/specks.js, after Swash by Zicore, MIT, Copyright (c)
// 2026 Zicore): a speck is a function of its number and the clock, in boxes around the eye that repeat and stay with the water. None is
// drawn finer than a pixel: it is widened to it, and fainter by as much.
const SPANS = vec3f(1.28, 3.2, 8.0);
struct Speck { @builtin(position) at: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) light: vec3f, @location(2) @interpolate(flat) soft: f32 }
fn drawn(a: u32, b: u32) -> vec4f {
  var v = vec4u(a, b, a ^ 0x9e3779b9u, b + 0x7f4a7c15u) * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> vec4u(16u);
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return vec4f(v >> vec4u(8u)) * 5.9604645e-8;
}
@vertex fn speckVs(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Speck {
  let none = Speck(vec4f(2.0, 2.0, 2.0, 1.0), vec2f(0.0), vec3f(0.0), 0.0);
  let r = drawn(n, 77u);
  let s = drawn(n, 991u);
  let box = max(i32(n & 3u) - 1, 0);
  let span = SPANS[box];
  // many fine specks, few flakes
  let radius = mix(0.00006, 0.00055, pow(r.w, 5.0)) * vec3f(0.9, 1.5, 2.6)[box];
  let t = u.ahead.w;
  let a = s * 6.2831853;
  // (its place in the water: the eye's own taken off; down from the surface, so that it goes up and down with it)
  let eye = vec3f(u.place.x, -u.right.w, u.place.y);
  var to = (fract(r.xyz - eye / span) - 0.5) * span;
  to += 0.045 * vec3f(sin(0.31 * t + a.x) + cos(0.23 * t + a.y), 0.6 * (sin(0.27 * t + a.z) + cos(0.19 * t + a.x)), sin(0.29 * t + a.w) + cos(0.21 * t + a.z));
  let z = dot(to, u.ahead.xyz);
  let depth = u.right.w - to.y;
  if (z < 0.06 || depth < 0.03) { return none; }
  let sharp = radius / z / u.place.z;
  let blur = 0.0006 * abs(1.0 / z - 1.0 / 1.5) / u.place.z;
  let px = sqrt(sharp * sharp + blur * blur + 0.5);
  let edge = max(max(abs(to.x), abs(to.y)), abs(to.z)) / span;
  let cover = 0.85 * min(sharp * sharp / (px * px), 1.0) * smoothstep(0.5, 0.4, edge) * smoothstep(0.06, 0.12, z) * smoothstep(0.03, 0.15, depth);
  if (cover < 0.0015) { return none; }
  let w = water();
  let far = length(to);
  // (they scatter mostly forwards: they glitter against the light, and as they cross a shaft)
  let phase = 0.30 + 2.6 * henyey(dot(to / far, w.sun), 0.45) * PI;
  let net = gathered(w, to, depth, 0.35);
  let light = (w.beam * exp(-w.fade * depth / w.sun.y) * (net * phase) + w.sky * exp(-1.25 * w.fade * depth) * 0.8) * exp(-w.loss * max(far - 1.0, 0.0));
  let corner = vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0;
  let wide = (px * 1.6 + 0.7) * u.place.z * z;
  let at = vec2f(dot(to, u.right.xyz) / dot(u.right.xyz, u.right.xyz), dot(to, u.up.xyz) / dot(u.up.xyz, u.up.xyz)) / z
    + corner * wide / z / vec2f(length(u.right.xyz), length(u.up.xyz));
  return Speck(vec4f(at, 0.5, 1.0), corner, light * u.used.rgb * (1.5 * mix(0.8, 0.95, s.z) / PI * cover), clamp(px / 14.0, 0.0, 1.0));
}
@fragment fn speckFs(v: Speck) -> @location(0) vec4f {
  let r = length(v.q) * 1.6;
  return vec4f(v.light * mix(1.3 * exp(-1.3 * r * r), 1.0 - smoothstep(0.72, 1.12, r), v.soft), 0.0);
}
// How far under the water this way through the lens is [m]: the water's height where it crosses the near plane, the ripples' with it.
fn overLens(ray: vec3f, high: f32) -> f32 {
  let lens = ray * u.place.w;
  // (deep enough, the line is nowhere on it)
  if (u.right.w + high > 0.4) { return u.right.w + high - lens.y; }
  return u.right.w + ripples(u.place.xy + lens.xz, 0.0).z - lens.y;
}
@fragment fn waterFs(v: V) -> @location(0) vec4f {
  let ray = u.ahead.xyz + u.right.xyz * v.ndc.x + u.up.xyz * v.ndc.y;
  let dir = normalize(ray);
  let over = overLens(ray, v.high);
  // (well out of it: nothing of this is laid)
  if (over < -0.05) { return vec4f(0.0); }
  let w = water();
  let depth = max(over, 0.0);
  var reach = 400.0;
  var behind = vec3f(0.0);
  if (dir.y > 1e-3) {
    reach = min(depth / dir.y, 400.0);
    if (reach < 400.0) {
      behind = underside(w, dir, u.place.xy + dir.xz * reach, reach * u.sky.w / max(dir.y, 0.05));
    }
  }
  // (the shafts: eight steps of the first metres, closer together near the eye, each as blurred as it is long: no step shows)
  var open = 0.0;
  let near = min(reach, 14.0);
  let scale = near / (exp(1.7) - 1.0);
  var from_ = 0.0;
  for (var i = 1; i <= 8; i++) {
    let to = scale * (exp(1.7 * f32(i) / 8.0) - 1.0);
    let s = 0.5 * (from_ + to);
    let q = dir * s;
    open += (to - from_) * (gathered(w, q, max(depth - q.y, 0.0), max(SHAFT_BLUR, 0.3 * (to - from_))) - 1.0);
    from_ = to;
  }
  // (the mean of them evens them: their contrast given back)
  // (beams in the water, not pillars of shade: what they lack is shown by less than what they gather)
  let more = SHAFTS * open / max(near, 1.0);
  let lit = clamp(1.0 + select(more, 0.4 * more, more < 0.0), 0.5, 3.0);
  let h = haze(w, dir, depth, reach, lit);
  // (the light scattered again and again keeps a part of them: seen level, it is most of what the water sends)
  var c = h.light * mix(1.0, lit, 0.35) + h.keep * behind;
  // (used to the water's colour; nothing redder by that than it is, or what is white a metre away would be pink — below-wgsl.js under_used)
  let to = c * u.used.rgb;
  c = vec3f(min(to.r, max(c.r * u.used.g, 0.86 * to.g)), to.g, to.b);
  return vec4f(c, 1.0);
}
@group(0) @binding(1) var waterImage: texture_2d<f32>;
@group(0) @binding(2) var waterSmp: sampler;
@fragment fn fs(v: V) -> @location(0) vec4f {
  let over = overLens(u.ahead.xyz + u.right.xyz * v.ndc.x + u.up.xyz * v.ndc.y, v.high);
  // (a film of water a few millimetres thick along the line)
  let edge = smoothstep(-0.004, 0.004, over);
  if (edge <= 0.0) { discard; }
  let c = textureSampleLevel(waterImage, waterSmp, vec2f(0.5 + 0.5 * v.ndc.x, 0.5 - 0.5 * v.ndc.y), 0.0).rgb;
  // (the meniscus: the water drawn up the glass bends the light out of the eye)
  return vec4f(c * (1.0 - 0.55 * exp(-pow(over / 0.008, 2.0))), edge);
}
