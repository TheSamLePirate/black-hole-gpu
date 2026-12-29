// A launch's fire, smoke, steam and water (docs/PLAN-NAVETTE-HELICOPTERES.md N6c, N6d; src/launch/fx.ts: what there is; src/launch/
// fx-renderer.ts: the passes). In the pad's frame: x east, y north, z up [m].
//
//   noiseMain   once: a 64³ tile of billows (r: Perlin and Worley, g: Worley, b: finer Worley, a: smooth)
//   splatVs/Fs  the puffs into the volume's slices, laid out as an atlas, added up
//   resolveMain the atlas into two 3D textures: the density, its heat, its whiteness — the velocity
//   lightMain   half as fine: the smoke's depth towards the Sun and towards the sky, the flames' light
//   marchMain   at half the image's resolution: each ray through the volume, the trail, the flames, the water, front to back
//   historyMain the image kept from frame to frame, moved with the camera
//   farMain     as fine: the flames' light on what is far off, in the mean of the pixels about
//   litVs, compFs over the scene: its colour, its shade and the flames' light on what stands there
//   seaFs       the flames mirrored in the water
//   sparkVs/Fs  the sparklers' streaks, the ice

struct U {
  cam: vec4f,      // the eye; w: the clock [s]
  right: vec4f,    // the camera's axes; w: tan of the half field, across
  up: vec4f,       // w: up
  fwd: vec4f,      // w: the pre-exposure
  size: vec4f,     // the march's image, the depth's [px]
  box: vec4f,      // the volume's low corner; w: a voxel's width
  dims: vec4f,     // its voxels; w: a voxel's height
  probeX: vec4f,   // the pad's axes on the light probe's; w: metres in a unit of depth
  probeY: vec4f,   // w: a candela a square metre in the image's units
  probeZ: vec4f,   // w: the frame's number
  sun: vec4f,      // towards the key light; w: the volume there (1)
  counts: vec4f,   // the items, the tiles across, down; w: the history's weight (0: none)
  wind: vec4f,     // at the pad; w: the ground's level about it
  pCam: vec4f,     // the last frame's eye and axes, as above; w: the sea's height
  pRight: vec4f,
  pUp: vec4f,
  pFwd: vec4f,     // w: the pad's floodlights on it [lux]
  glow: vec4f,     // the flames' lights: how many; nothing nearer than this [m] (the cabin about the eye); the shown image's size [px]
  lights: array<vec4f, 8>, // each: where it is, w: its intensity [cd]
  tint: vec4f,     // its colour; w: 1: the pad lit pixel by pixel — thin steel by the light about it, nothing painted over its own colours
  spark: vec4f,    // the sparklers: from, to (clock), the ice: from; w: the craft's foot's height
  sparkAt: array<vec4f, 4>,
  own: vec4f,      // the box of what was lit as it was drawn [px]: x, y, width, height (0: none)
};
@group(0) @binding(0) var<uniform> u: U;

const PI = 3.14159265;

// ------------------------------------------------------------------------------------------ the noise
@group(0) @binding(1) var noiseOut: texture_storage_3d<rgba8unorm, write>;
const NOISE = 64u;
fn hash3(p: vec3u) -> vec3f {
  var v = p * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v & vec3u(0xffffu)) / 65535.0;
}
fn wrap(c: vec3i, n: i32) -> vec3u { return vec3u(((c % n) + n) % n); }
fn worley(p: vec3f, n: i32, salt: u32) -> f32 {
  let q = p * f32(n);
  let c = vec3i(floor(q));
  let f = fract(q);
  var d = 9.0;
  for (var k = 0; k < 27; k++) {
    let o = vec3i(k % 3, (k / 3) % 3, k / 9) - 1;
    let h = hash3(wrap(c + o, n) + salt);
    let e = vec3f(o) + h - f;
    d = min(d, dot(e, e));
  }
  return 1.0 - clamp(sqrt(d), 0.0, 1.0);
}
fn perlin(p: vec3f, n: i32, salt: u32) -> f32 {
  let q = p * f32(n);
  let c = vec3i(floor(q));
  let f = fract(q);
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var v = array<f32, 8>();
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    let g = hash3(wrap(c + o, n) + salt) * 2.0 - 1.0;
    v[k] = dot(g, f - vec3f(o));
  }
  return mix(mix(mix(v[0], v[1], w.x), mix(v[2], v[3], w.x), w.y), mix(mix(v[4], v[5], w.x), mix(v[6], v[7], w.x), w.y), w.z);
}
@compute @workgroup_size(4, 4, 4)
fn noiseMain(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / f32(NOISE);
  let w1 = worley(p, 4, 7u) * 0.6 + worley(p, 8, 31u) * 0.28 + worley(p, 16, 77u) * 0.12;
  let w2 = worley(p, 8, 131u) * 0.62 + worley(p, 16, 231u) * 0.38;
  let pf = perlin(p, 4, 3u) + 0.5 * perlin(p, 8, 5u) + 0.25 * perlin(p, 16, 9u);
  let sm = clamp(0.5 + 0.55 * pf, 0.0, 1.0);
  // (the billows of a cloud: the smooth noise cut by the cells)
  let pw = clamp((sm - (w1 - 1.0)) / (2.0 - w1), 0.0, 1.0);
  textureStore(noiseOut, id, vec4f(mix(w1, pw, 0.35), w1, w2, sm));
}

// ------------------------------------------------------------------------------------------ the puffs into the volume
struct Puff {
  a: vec4f, // where it is; its radius
  b: vec4f, // its velocity; its extinction [1/m]
  c: vec4f, // its heat, its whiteness, its seed; its age's swell
};
@group(0) @binding(2) var<storage, read> puffs: array<Puff>;
/** the slices to draw: the puff's number × 256 + the slice's */
@group(0) @binding(3) var<storage, read> cuts: array<u32>;
@group(0) @binding(4) var noiseTex: texture_3d<f32>;
@group(0) @binding(5) var noiseSamp: sampler;

const ATLAS = 8u; // (slices a row)
struct SOut {
  @builtin(position) clip: vec4f,
  @location(0) q: vec3f, // from its middle, over its radius
  @location(1) @interpolate(flat) i: u32,
  @location(2) @interpolate(flat) lo: vec4f, // its slice's place in the atlas [px]
};
@vertex
fn splatVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SOut {
  let cut = cuts[ii];
  let i = cut >> 8u;
  let k = cut & 255u;
  let P = puffs[i];
  let corner = vec2f(select(-1.0, 1.0, (vi & 1u) != 0u), select(-1.0, 1.0, (vi & 2u) != 0u));
  let z = u.box.z + (f32(k) + 0.5) * u.dims.w;
  let q = vec3f(corner, (z - P.a.z) / P.a.w);
  let g = (P.a.xy + corner * P.a.w - u.box.xy) / u.box.w; // [voxels]
  let cell = vec2f(f32(k % ATLAS), f32(k / ATLAS)) * u.dims.xy;
  let rows = ceil(u.dims.z / f32(ATLAS));
  let px = cell + g;
  let full = vec2f(f32(ATLAS), rows) * u.dims.xy;
  var o: SOut;
  o.clip = vec4f(px.x / full.x * 2.0 - 1.0, 1.0 - px.y / full.y * 2.0, 0.0, 1.0);
  o.q = q;
  o.i = i;
  o.lo = vec4f(cell, cell + u.dims.xy);
  return o;
}
struct Splat { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment
fn splatFs(in: SOut) -> Splat {
  if (any(in.clip.xy < in.lo.xy) || any(in.clip.xy >= in.lo.zw)) { discard; }
  let P = puffs[in.i];
  let d2 = dot(in.q, in.q);
  if (d2 >= 1.0) { discard; }
  // (its own billows, turning slowly as it swells: they go where it goes)
  let s = P.c.z * 97.0;
  let turn = P.c.w;
  let c = cos(turn); let n = sin(turn);
  let q = vec3f(in.q.x * c - in.q.y * n, in.q.x * n + in.q.y * c, in.q.z);
  let w = textureSampleLevel(noiseTex, noiseSamp, q * 0.34 + vec3f(s, s * 1.7, s * 2.3), 0.0);
  let edge = 1.0 - d2;
  let d = clamp(edge * 1.9 - (1.0 - w.r) * 1.15, 0.0, 1.0) * P.b.w;
  if (d <= 0.0) { discard; }
  return Splat(vec4f(d, d * P.c.x, d * P.c.y, 0.0), vec4f(d * P.b.xyz, 0.0));
}

@group(0) @binding(6) var atlasA: texture_2d<f32>;
@group(0) @binding(7) var atlasB: texture_2d<f32>;
@group(0) @binding(8) var volA: texture_storage_3d<rgba16float, write>;
@group(0) @binding(9) var volB: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(8, 8, 4)
fn resolveMain(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3u(u.dims.xyz);
  if (any(id >= n)) { return; }
  let at = vec2i(vec2u((id.z % ATLAS) * n.x + id.x, (id.z / ATLAS) * n.y + id.y));
  let a = textureLoad(atlasA, at, 0);
  let b = textureLoad(atlasB, at, 0);
  let k = 1.0 / max(a.x, 1e-6);
  // (a crowd of puffs is no denser than smoke gets)
  let d = 0.5 * (1.0 - exp(-a.x / 0.5));
  textureStore(volA, id, vec4f(d, a.y * k, a.z * k, 0.0));
  textureStore(volB, id, vec4f(b.xyz * k, 0.0));
}

// ------------------------------------------------------------------------------------------ the light in the volume
@group(0) @binding(10) var texA: texture_3d<f32>;
@group(0) @binding(11) var texB: texture_3d<f32>;
@group(0) @binding(12) var lightOut: texture_storage_3d<rgba16float, write>;
@group(0) @binding(13) var linSamp: sampler;
fn boxSize() -> vec3f { return u.dims.xyz * vec3f(u.box.w, u.box.w, u.dims.w); }
fn inBox(p: vec3f) -> vec3f { return (p - u.box.xyz) / boxSize(); }
fn densAt(p: vec3f) -> f32 {
  let q = inBox(p);
  if (any(q < vec3f(0.0)) || any(q > vec3f(1.0))) { return 0.0; }
  return textureSampleLevel(texA, linSamp, q, 0.0).x;
}
fn depthTo(p: vec3f, d: vec3f, reach: f32, n: i32) -> f32 {
  // (steps longer and longer: near by, the billow's own shade; far, the cloud's)
  var tau = 0.0;
  var t0 = 0.0;
  for (var i = 1; i <= n; i++) {
    let x = f32(i) / f32(n);
    let t1 = reach * x * x;
    tau += densAt(p + d * (0.5 * (t0 + t1))) * (t1 - t0);
    t0 = t1;
  }
  return tau;
}
@compute @workgroup_size(4, 4, 4)
fn lightMain(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(lightOut);
  if (any(id >= n)) { return; }
  let p = u.box.xyz + (vec3f(id) + 0.5) / vec3f(n) * boxSize();
  let sun = depthTo(p, u.sun.xyz, 420.0, 9);
  // (the sky: straight up, and four ways aslant)
  var sky = exp(-0.6 * depthTo(p, vec3f(0.0, 0.0, 1.0), 260.0, 4)) * 0.4;
  for (var k = 0; k < 4; k++) {
    let a = f32(k) * 1.5708 + 0.6;
    sky += 0.15 * exp(-0.6 * depthTo(p, vec3f(0.8 * cos(a), 0.8 * sin(a), 0.6), 200.0, 3));
  }
  // (the flames': the inverse square, through the smoke — it scatters on: a third of its depth counts)
  var fire = 0.0;
  for (var k = 0; k < i32(u.glow.x); k++) {
    let L = u.lights[k];
    let v = L.xyz - p;
    let r2 = dot(v, v);
    let r = sqrt(r2);
    if (L.w <= 0.0) { continue; }
    let tau = depthTo(p, v / max(r, 0.1), r, 5);
    // (a thick white cloud lets light through as one over its depth, not as its exponential: it scatters, it hardly takes)
    fire += L.w / max(r2, 60.0) * (0.35 * exp(-0.5 * tau) + 0.65 / (1.0 + 0.16 * min(tau, 45.0)));
  }
  textureStore(lightOut, id, vec4f(sun, sky, min(fire * 1e-6, 60000.0), 0.0));
}

// ------------------------------------------------------------------------------------------ the march
struct Item {
  a: vec4f,  // its start; its radius there
  b: vec4f,  // its end; its radius
  na: vec4f, // the plane that cuts it at its start; its extinction there
  nb: vec4f, // at its end
  k: vec4f,  // what it is (0 the trail, 1 a booster's flame, 2 a main engine's, 3 water); the arc's length at both ends; its level
  m: vec4f,  // its age (or its exit's radius); its seed; the air's pressure; 1 for a lone puff of the trail's kind (srb: soot)
};
@group(0) @binding(14) var<storage, read> items: array<Item>;
/** for each tile: where its list starts, how long; then the lists */
@group(0) @binding(15) var<storage, read> tiles: array<u32>;
@group(0) @binding(16) var<storage, read> sh: array<vec4f>;
@group(0) @binding(17) var<storage, read> depth: array<f32>;
@group(0) @binding(18) var lightTex: texture_3d<f32>;
@group(0) @binding(19) var colorOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(20) var distOut: texture_storage_2d<rg32float, write>;

fn toProbe(v: vec3f) -> vec3f { return v.x * u.probeX.xyz + v.y * u.probeY.xyz + v.z * u.probeZ.xyz; }
fn irradiance(n: vec3f) -> vec3f {
  let d = toProbe(n);
  let b = array<f32, 9>(0.282095, 0.488603 * d.y, 0.488603 * d.z, 0.488603 * d.x, 1.092548 * d.x * d.y, 1.092548 * d.y * d.z,
    0.315392 * (3.0 * d.z * d.z - 1.0), 1.092548 * d.x * d.z, 0.546274 * (d.x * d.x - d.y * d.y));
  let A = array<f32, 9>(PI, 2.094395, 2.094395, 2.094395, 0.785398, 0.785398, 0.785398, 0.785398, 0.785398);
  var e = vec3f(0.0);
  for (var k = 0u; k < 9u; k++) { e += A[k] * b[k] * sh[k].rgb; }
  return max(e, vec3f(0.0));
}
fn keyLight() -> vec3f {
  return select(irradiance(u.sun.xyz) * sh[9].w * 2.0, sh[11].rgb, sh[11].w > 0.5);
}
fn phase(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (4.0 * PI * pow(max(1.0 + g * g - 2.0 * g * c, 1e-4), 1.5)); }
// (the light scattered many times in a thick cloud: three octaves, each less dimmed, less forward — Wrenninge 2013)
fn sunIn(tau: f32, c: f32) -> f32 {
  var s = 0.0;
  var a = 1.0; var b = 1.0; var g = 0.62;
  for (var k = 0; k < 3; k++) {
    s += a * exp(-tau * b) * mix(phase(c, g), phase(c, -0.25 * g), 0.28);
    a *= 0.58; b *= 0.22; g *= 0.5;
  }
  return s;
}
fn depthAt(q: vec2i) -> f32 {
  let s = vec2i(u.size.zw);
  let c = clamp(q, vec2i(0), s - 1);
  let z = depth[u32(c.y * s.x + c.x)] * u.probeX.w;
  return select(1e6, z, z > 0.0);
}
fn rayOf(px: vec2f, size: vec2f) -> vec3f {
  let n = vec2f(px.x / size.x * 2.0 - 1.0, 1.0 - px.y / size.y * 2.0);
  return normalize(u.fwd.xyz + u.right.xyz * (n.x * u.right.w) + u.up.xyz * (n.y * u.up.w));
}

var<private> trans: f32;
var<private> lit: vec3f;
var<private> front: vec2f;
var<private> eKey: vec3f;
var<private> eSky: vec3f;
var<private> eGround: vec3f;
var<private> cosSun: f32;
// (the light that leaves a thick white cloud over what three octaves of scattering give: a sunlit one is nearly a white wall)
const THICK = 2.7;

fn put(sigma: f32, dt: f32, rad: vec3f, t: f32) {
  let a = 1.0 - exp(-sigma * dt);
  lit += trans * a * rad;
  front += vec2f(trans * a * t, trans * a);
  trans *= 1.0 - a;
}

var<private> steps: i32;
var<private> inside: bool;
fn volumeTo(tv: ptr<function, f32>, until: f32, dt0: f32, ro: vec3f, rd: vec3f) {
  while (*tv < until && trans > 0.012 && steps < 130) {
    steps++;
    let t = *tv;
    let p = ro + rd * t;
    let q = inBox(p);
    let A = textureSampleLevel(texA, linSamp, q, 0.0);
    // (nothing there: on, by long steps; the smoke's edge met: back, and by short ones)
    let fine0 = max(max(0.42 * u.dims.w, 1.1), 0.0028 * t);
    if (A.x < 0.0025) { inside = false; *tv = t + dt0; continue; }
    if (!inside) { inside = true; if (dt0 > 1.6 * fine0) { *tv = max(t - dt0, 0.0) + fine0 * (0.3 + 0.7 * fract(t * 7.13)); continue; } }
    // the billows finer than a voxel, carried along: two of them, each taking over as the other starts afresh
    let v = textureSampleLevel(texB, linSamp, q, 0.0).xyz;
    let far = smoothstep(2500.0, 600.0, t);
    let T = 1.6;
    let f1 = fract(u.cam.w / T);
    let f2 = fract(u.cam.w / T + 0.5);
    let w1 = 1.0 - abs(2.0 * f1 - 1.0);
    let e1 = (p - v * ((f1 - 0.5) * T)) / 74.0;
    let e2 = (p - v * ((f2 - 0.5) * T)) / 74.0 + 0.37;
    let N = mix(textureSampleLevel(noiseTex, noiseSamp, e2, 0.0), textureSampleLevel(noiseTex, noiseSamp, e1, 0.0), w1);
    let F = textureSampleLevel(noiseTex, noiseSamp, e1 * 3.7, 0.0);
    let body = clamp(A.x / 0.12, 0.0, 1.0);
    let bite = (1.0 - N.g) * 1.05 + (1.0 - F.b) * 0.55 * far;
    let d = clamp((body - bite * (1.0 - 0.6 * body)) * 3.6, 0.0, 1.0) * max(A.x, 0.03) * 2.4;
    let step = fine0 * mix(1.3, 1.0, body);
    if (d > 0.0004) {
      let L = textureSampleLevel(lightTex, linSamp, q, 0.0);
      // (a billow's own shade: the noise a little towards the Sun, over the noise here; the crevices, darker)
      let side = textureSampleLevel(noiseTex, noiseSamp, e1 + u.sun.xyz * 0.11, 0.0).g;
      let side2 = textureSampleLevel(noiseTex, noiseSamp, e1 * 3.7 + u.sun.xyz * 0.13, 0.0).b;
      let own = max(side - N.g + 0.08, 0.0) * 5.2 + max(side2 - F.b, 0.0) * 1.7 * far;
      let cre = clamp(0.3 + 0.9 * N.g, 0.0, 1.0) * mix(1.0, 0.62 + 0.55 * F.b, far);
      let alb = mix(vec3f(0.9, 0.88, 0.855), vec3f(0.98, 0.98, 0.98), A.z);
      let up = 0.5 + 0.5 * clamp((p.z - u.wind.w) / 160.0, 0.0, 1.0);
      var rad = eKey * (THICK * sunIn(L.x * 0.62 + own, cosSun)) + (eSky * L.y * cre * 1.25 + eGround * (1.0 - up) * 0.45) / PI;
      rad += u.tint.xyz * (L.z * 1e6 * u.probeY.w / (4.0 * PI)) * (0.6 + 0.4 * cre);
      // (over the pad, its floodlights)
      let lamp = u.pFwd.w / pow(1.0 + dot(p.xy, p.xy) / 9000.0 + p.z * max(p.z, 0.0) / 6000.0, 2.0);
      rad += vec3f(1.0, 0.94, 0.84) * (lamp * u.probeY.w / PI) * (0.25 + 0.75 * L.y) * cre;
      rad *= alb;
      // (still hot from the flame: it glows through)
      rad += u.tint.xyz * vec3f(1.0, 0.8, 0.6) * (A.y * A.y * 160000.0 * u.probeY.w * (0.35 + N.a));
      put(d, step, rad, t);
    }
    *tv = t + step;
  }
}

/** the stretch of a ray inside an item: a cone cut by its two planes */
fn itemSpan(I: Item, ro: vec3f, rd: vec3f, tMax: f32) -> vec2f {
  let ax = I.b.xyz - I.a.xyz;
  let L = max(length(ax), 1e-3);
  let d = ax / L;
  let r = max(I.a.w, I.b.w);
  let oc = ro - I.a.xyz;
  let m = oc - d * dot(oc, d);
  let n = rd - d * dot(rd, d);
  let A = dot(n, n);
  let B = dot(m, n);
  let C = dot(m, m) - r * r;
  var t0 = u.glow.y;
  var t1 = tMax;
  if (A > 1e-7) {
    let q = B * B - A * C;
    if (q <= 0.0) { return vec2f(1.0, 0.0); }
    let s = sqrt(q);
    t0 = max(t0, (-B - s) / A);
    t1 = min(t1, (-B + s) / A);
  } else if (C > 0.0) { return vec2f(1.0, 0.0); }
  // (between the planes)
  let da = dot(I.na.xyz, rd); let ha = dot(I.na.xyz, I.a.xyz - ro);
  let db = dot(I.nb.xyz, rd); let hb = dot(I.nb.xyz, I.b.xyz - ro);
  if (abs(da) > 1e-6) { if (da > 0.0) { t0 = max(t0, ha / da); } else { t1 = min(t1, ha / da); } } else if (ha > 0.0) { return vec2f(1.0, 0.0); }
  if (abs(db) > 1e-6) { if (db > 0.0) { t1 = min(t1, hb / db); } else { t0 = max(t0, hb / db); } } else if (hb < 0.0) { return vec2f(1.0, 0.0); }
  return vec2f(t0, t1);
}

fn fireOn(p: vec3f) -> f32 {
  var e = 0.0;
  for (var k = 0; k < i32(u.glow.x); k++) {
    let v = u.lights[k].xyz - p;
    e += u.lights[k].w / max(dot(v, v), 60.0);
  }
  return e;
}

fn trailMarch(I: Item, s: vec2f, ro: vec3f, rd: vec3f, jit: f32) {
  let ax = I.b.xyz - I.a.xyz;
  let L = max(length(ax), 1e-3);
  let d = ax / L;
  let rm = 0.5 * (I.a.w + I.b.w);
  let n = clamp(i32(ceil((s.y - s.x) / (0.24 * rm))), 1, 9);
  let dt = (s.y - s.x) / f32(n);
  // (the billows' size with the trail's, two sizes blended: they grow, they do not slide)
  let oct = log2(max(rm, 4.0) / 8.0);
  let o0 = floor(oct);
  let mixo = oct - o0;
  let s0 = 1.0 / (34.0 * exp2(o0));
  let lsun = u.sun.xyz - d * dot(u.sun.xyz, d);
  let ls = dot(lsun, lsun);
  for (var i = 0; i < n && trans > 0.012; i++) {
    let t = s.x + (f32(i) + jit) * dt;
    let p = ro + rd * t;
    let oc = p - I.a.xyz;
    let h = clamp(dot(oc, d) / L, 0.0, 1.0);
    let r = mix(I.a.w, I.b.w, h);
    let off = oc - d * dot(oc, d);
    let q2 = dot(off, off) / (r * r);
    if (q2 >= 1.0) { continue; }
    let drift = vec3f(0.0, 0.0, -0.35 * u.cam.w) + u.wind.xyz * (-u.cam.w * 0.9);
    let c0 = (p + drift) * s0;
    let N0 = textureSampleLevel(noiseTex, noiseSamp, c0, 0.0);
    let N1 = textureSampleLevel(noiseTex, noiseSamp, c0 * 0.5, 0.0);
    let N = mix(N0, N1, mixo);
    let fine = textureSampleLevel(noiseTex, noiseSamp, c0 * 3.3, 0.0).b;
    let body = 1.0 - q2;
    let bite = (1.0 - N.g) * 1.05 + (1.0 - fine) * 0.3;
    let e = clamp((body * 1.6 - bite) * 3.4, 0.0, 1.0);
    if (e <= 0.0) { continue; }
    // (a lone puff — a separation motor's —: thinned at its start too, or the plane that cuts it shows, a flat face in the open)
    let ext = mix(I.na.w, I.nb.w, h) * select(1.0, smoothstep(0.0, 0.6, h), I.m.w > 0.5);
    let sig = ext * e * 1.6;
    // (towards the Sun: out of the tube, then a neighbour of the noise — each billow its own shade)
    var tau = 0.0;
    if (ls > 1e-3) {
      let b = dot(off, lsun);
      let out = (-b + sqrt(max(b * b + ls * (r * r - dot(off, off)), 0.0))) / ls;
      tau = out * ext * 0.62;
    } else { tau = 3.0; }
    let side = textureSampleLevel(noiseTex, noiseSamp, c0 + u.sun.xyz * (0.3 * r * s0), 0.0).g;
    tau = tau * 0.45 + max(side - N.g + 0.12, 0.0) * 3.6;
    let cre = clamp(0.3 + 0.95 * N.g, 0.0, 1.0);
    let ao = mix(0.35, 1.0, sqrt(q2));
    var rad = eKey * (THICK * sunIn(tau, cosSun)) + (eSky * ao * cre * 1.25 + eGround * 0.3) / PI;
    rad += u.tint.xyz * (fireOn(p) * 0.35 * u.probeY.w / (4.0 * PI));
    put(sig, dt, rad * vec3f(0.92, 0.905, 0.885), t);
  }
}

// (a solid booster's flame: opaque, near white, an orange fringe torn by its turbulence, swallowed by its smoke; wide and thin in thin air)
fn srbMarch(I: Item, s: vec2f, ro: vec3f, rd: vec3f, jit: f32) {
  let ax = I.b.xyz - I.a.xyz;
  let L = max(length(ax), 1e-3);
  let d = ax / L;
  let n = 16;
  let dt = (s.y - s.x) / f32(n);
  let u1 = normalize(cross(d, select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(d.z) > 0.9)));
  let u2 = cross(d, u1);
  let lv = I.k.w;
  let air = I.m.z;
  for (var i = 0; i < n && trans > 0.012; i++) {
    let t = s.x + (f32(i) + jit) * dt;
    let oc = ro + rd * t - I.a.xyz;
    let z = dot(oc, d);
    let h = z / L;
    if (h < 0.0 || h > 1.0) { continue; }
    let x = vec2f(dot(oc, u1), dot(oc, u2));
    let r0 = I.m.x;
    // (the mixing layer: from the lip on, the flame fattens, then thins as it burns out)
    let rad = mix(I.a.w, I.b.w, h) / 1.3;
    let c = vec3f(x / (rad * 1.9), z / (rad * 4.6) - u.cam.w * (9.0 + 2.0 * I.m.y)) * 0.5 + I.m.y * 7.0;
    let N = textureSampleLevel(noiseTex, noiseSamp, c, 0.0);
    let F = textureSampleLevel(noiseTex, noiseSamp, c * 2.9, 0.0);
    let q = length(x) / rad;
    let rag = mix(0.18, 0.75, smoothstep(0.0, 0.35, h));
    let body = 1.0 - q + (N.g - 0.5) * rag + (F.b - 0.5) * 0.4 * rag;
    let core = smoothstep(0.0, 0.55, body);
    if (core <= 0.0) { continue; }
    let burn = 1.0 - smoothstep(0.3, 0.95, h + (0.5 - N.a) * 0.45 + 0.12 * q);
    if (burn <= 0.0) { continue; }
    let hot = core * core * burn;
    var col = mix(vec3f(1.0, 0.3, 0.06), mix(vec3f(1.0, 0.62, 0.26), vec3f(1.0, 0.88, 0.66), smoothstep(0.35, 0.95, hot)), smoothstep(0.02, 0.4, hot));
    // (kerosene's: its soot yellower and less bright; dim at the lip, where the turbines' unburnt gas wraps it; torn and red as the air thins)
    let kero = I.m.w;
    col = mix(col, mix(vec3f(1.0, 0.26, 0.04), vec3f(1.0, 0.7, 0.32), smoothstep(0.05, 0.75, hot)), kero);
    let sooty = mix(1.0, 0.42 * mix(0.35, 1.0, smoothstep(0.0, 5.0 * r0, z)), kero);
    // [cd/m²]: the core some thirty times a sunlit cloud — the real one's a hundred: the image keeps its fringe
    let e = mix(0.35, 1.0, sqrt(air)) * (30000.0 + 1100000.0 * hot * hot + 140000.0 * hot);
    // (it thins as it burns out: its smoke takes over, no soot)
    // (kerosene's soot still shows where the air is gone)
    let dens = core * max(mix(0.02, 0.55, air), 0.075 * kero) * burn * sqrt(burn) * lv;
    let near = exp(-z / (6.0 * r0));
    put(dens * (1.0 + near) * mix(1.0, 0.75, kero), dt, col * (e * sooty * (1.0 + 0.8 * near * (1.0 - kero)) * u.probeY.w), t);
  }
}

// (a main engine's: hydrogen and oxygen, a clear blue flame, its shock diamonds; orange as it lights)
fn ssmeMarch(I: Item, s: vec2f, ro: vec3f, rd: vec3f, jit: f32) {
  let ax = I.b.xyz - I.a.xyz;
  let L = max(length(ax), 1e-3);
  let d = ax / L;
  let n = 14;
  let dt = (s.y - s.x) / f32(n);
  let r0 = I.m.x;
  let air = I.m.z;
  let start = I.nb.w; // (1 as it lights, 0 once steady)
  for (var i = 0; i < n; i++) {
    let t = s.x + (f32(i) + jit) * dt;
    let oc = ro + rd * t - I.a.xyz;
    let z = dot(oc, d);
    if (z < 0.0 || z > L) { continue; }
    let off = oc - d * z;
    let N = textureSampleLevel(noiseTex, noiseSamp, vec3f(off.xy + off.z, z * 0.5 - u.cam.w * 60.0) / 9.0 + I.m.y, 0.0);
    // (over-expanded at the sea: the jet pinches, crosses, pinches again)
    let cell = 2.9 * r0;
    let ph = z / cell;
    let pinch = 0.82 + 0.13 * cos(2.0 * PI * ph) * exp(-z / (6.0 * cell)) * air;
    let rad = mix(r0 * pinch, mix(I.a.w, I.b.w, z / L) / 1.15, mix(1.0, smoothstep(3.0 * cell, L, z), air));
    let q = length(off) / rad;
    let body = clamp(1.15 - q + (N.g - 0.5) * 0.35 * smoothstep(0.0, L, z), 0.0, 1.0);
    if (body <= 0.0) { continue; }
    let fall = exp(-z / (0.34 * L)) * (1.0 - z / L);
    let disk = pow(0.5 + 0.5 * cos(2.0 * PI * (ph - 0.52)), 10.0) * exp(-z / (0.7 * cell)) * smoothstep(0.7, 0.0, q) * air * (0.6 + 0.8 * N.a);
    let shell = exp(-pow((q - 0.86) / 0.16, 2.0)) * exp(-z / (2.2 * cell));
    var e = vec3f(0.35, 0.52, 1.0) * (body * fall * mix(1500.0, 16000.0, air)) + vec3f(0.62, 0.74, 1.0) * (shell * 9000.0 * air) + vec3f(1.0, 0.93, 0.86) * (disk * 420000.0);
    e += vec3f(1.0, 0.45, 0.14) * (start * body * (0.4 + N.a) * 60000.0 * fall);
    put(0.012 * body * air + 0.12 * start * body, dt, vec3f(0.0), t);
    lit += trans * e * (dt * 0.42 * I.k.w * u.probeY.w);
  }
}

fn waterMarch(I: Item, s: vec2f, ro: vec3f, rd: vec3f, jit: f32) {
  let ax = I.b.xyz - I.a.xyz;
  let L = max(length(ax), 1e-3);
  let d = ax / L;
  let n = 4;
  let dt = (s.y - s.x) / f32(n);
  for (var i = 0; i < n && trans > 0.012; i++) {
    let t = s.x + (f32(i) + jit) * dt;
    let p = ro + rd * t;
    let oc = p - I.a.xyz;
    let z = dot(oc, d);
    let off = oc - d * z;
    let r = mix(I.a.w, I.b.w, clamp(z / L, 0.0, 1.0));
    let q2 = dot(off, off) / (r * r);
    if (q2 >= 1.0) { continue; }
    // (streaks along the stream, running with it)
    let run = (mix(I.k.y, I.k.z, z / L) - u.cam.w * 15.0) / 16.0;
    let N = textureSampleLevel(noiseTex, noiseSamp, off / (r * 3.0) + d * run + I.m.y, 0.0);
    let e = clamp((1.0 - q2) * 1.9 - (1.0 - N.b) * 1.2, 0.0, 1.0);
    if (e <= 0.0) { continue; }
    var rad = eKey * (THICK * sunIn(0.4 + q2, cosSun)) + eSky / PI;
    rad += u.tint.xyz * (fireOn(p) * 0.4 * u.probeY.w / (4.0 * PI));
    put(mix(I.na.w, I.nb.w, z / L) * e, dt, rad, t);
  }
}

// (the collar a vehicle gathers at the speed of sound: a thin cone of cloud, hollow, torn and flickering, fading backwards)
fn collarMarch(I: Item, s: vec2f, ro: vec3f, rd: vec3f, jit: f32) {
  let ax = I.b.xyz - I.a.xyz;
  let L = max(length(ax), 1e-3);
  let d = ax / L;
  let n = 14;
  let dt = (s.y - s.x) / f32(n);
  let beat = 0.62 + 0.38 * sin(u.cam.w * 23.0 + 2.0 * sin(u.cam.w * 9.7) + I.m.x);
  for (var i = 0; i < n && trans > 0.012; i++) {
    let p = ro + rd * (s.x + (f32(i) + jit) * dt);
    let oc = p - I.a.xyz;
    let z = dot(oc, d);
    let h = z / L;
    if (h < 0.0 || h > 1.0) { continue; }
    let off = oc - d * z;
    // (it opens fast, then runs along the flow)
    let rad = mix(I.m.x, I.m.y, pow(h, 0.7));
    let N = textureSampleLevel(noiseTex, noiseSamp, off / 26.0 + d * (z / 40.0 - u.cam.w * 3.1), 0.0);
    let F = textureSampleLevel(noiseTex, noiseSamp, off / 9.0 + d * (z / 16.0 - u.cam.w * 5.3), 0.0);
    let q = length(off) / rad + (N.g - 0.5) * 0.24;
    // (a sheet at the front, a haze inside it)
    let sheet = exp(-pow((q - 0.94) / 0.075, 2.0));
    let haze = 0.16 * smoothstep(1.0, 0.75, q);
    let e = (sheet + haze) * smoothstep(0.0, 0.08, h) * pow(1.0 - h, 2.0) * (0.35 + 1.1 * F.b) * beat;
    if (e <= 0.002) { continue; }
    var rad3 = eKey * (THICK * sunIn(0.25 + 0.4 * q, cosSun)) + (eSky * 1.1 + eGround * 0.3) / PI;
    rad3 += u.tint.xyz * (fireOn(p) * 0.5 * u.probeY.w / (4.0 * PI));
    put(0.42 * e * I.k.w, dt, rad3, s.x + (f32(i) + jit) * dt);
  }
}

@compute @workgroup_size(8, 8)
fn marchMain(@builtin(global_invocation_id) id: vec3u) {
  let size = u.size.xy;
  if (f32(id.x) >= size.x || f32(id.y) >= size.y) { return; }
  // (a noise turned from frame to frame: the history evens it)
  let jit = fract(52.9829189 * fract(dot(vec2f(id.xy) + 5.588238 * (u.probeZ.w % 64.0), vec2f(0.06711056, 0.00583715))));
  let px = vec2f(id.xy) + 0.5;
  let rd = rayOf(px, size);
  let ro = u.cam.xyz;
  let tMax = depthAt(vec2i(px / size * u.size.zw));
  trans = 1.0;
  lit = vec3f(0.0);
  front = vec2f(0.0);
  eKey = keyLight() * u.fwd.w;
  eSky = 0.5 * (irradiance(vec3f(0.0, 0.0, 1.0)) + 0.5 * (irradiance(u.right.xyz) + irradiance(-u.right.xyz))) * u.fwd.w;
  eGround = irradiance(vec3f(0.0, 0.0, -1.0)) * u.fwd.w;
  cosSun = dot(rd, u.sun.xyz);
  // the volume's stretch
  var v0 = 1.0;
  var v1 = 0.0;
  if (u.sun.w > 0.5) {
    let inv = 1.0 / select(rd, vec3f(1e-6), abs(rd) < vec3f(1e-6));
    let a = (u.box.xyz - ro) * inv;
    let b = (u.box.xyz + boxSize() - ro) * inv;
    let lo = min(a, b); let hi = max(a, b);
    v0 = max(max(lo.x, max(lo.y, lo.z)), u.glow.y);
    v1 = min(min(hi.x, min(hi.y, hi.z)), tMax);
  }
  let vdt = max(max(0.9 * u.dims.w, (v1 - v0) / 46.0), 0.006 * v0);
  steps = 0;
  inside = false;
  var tv = v0 + jit * vdt;
  let tile = (id.y / 8u) * u32(u.counts.y) + id.x / 8u;
  let start = tiles[2u * tile];
  let n = tiles[2u * tile + 1u];
  for (var i = 0u; i < n && trans > 0.012; i++) {
    let I = items[tiles[start + i]];
    let s = itemSpan(I, ro, rd, tMax);
    if (s.y <= s.x) { continue; }
    if (v1 > v0) { volumeTo(&tv, min(s.x, v1), vdt, ro, rd); }
    let kind = u32(I.k.x + 0.5);
    if (kind == 0u) { trailMarch(I, s, ro, rd, jit); }
    else if (kind == 1u) { srbMarch(I, s, ro, rd, jit); }
    else if (kind == 2u) { ssmeMarch(I, s, ro, rd, jit); }
    else if (kind == 3u) { waterMarch(I, s, ro, rd, jit); }
    else { collarMarch(I, s, ro, rd, jit); }
  }
  if (v1 > v0 && trans > 0.012) { volumeTo(&tv, v1, vdt, ro, rd); }
  if (trans <= 0.012) { trans = 0.0; }
  let dist = select(tMax, front.x / max(front.y, 1e-5), front.y > 1e-4);
  textureStore(colorOut, id.xy, vec4f(min(lit, vec3f(30000.0)), trans));
  textureStore(distOut, id.xy, vec4f(dist, tMax, 0.0, 0.0));
}

// ------------------------------------------------------------------------------------------ the history
@group(0) @binding(21) var nowTex: texture_2d<f32>;
@group(0) @binding(22) var distTex: texture_2d<f32>;
@group(0) @binding(23) var oldTex: texture_2d<f32>;
@compute @workgroup_size(8, 8)
fn historyMain(@builtin(global_invocation_id) id: vec3u) {
  let size = u.size.xy;
  if (f32(id.x) >= size.x || f32(id.y) >= size.y) { return; }
  let at = vec2i(id.xy);
  let hi2 = vec2i(size) - 1;
  let c = textureLoad(nowTex, at, 0);
  var lo = c; var hi = c; var sum = c; var sq = c * c;
  for (var k = 0; k < 8; k++) {
    let o = vec2i(array<i32, 8>(-1, 0, 1, -1, 1, -1, 0, 1)[k], array<i32, 8>(-1, -1, -1, 0, 0, 1, 1, 1)[k]);
    let s = textureLoad(nowTex, clamp(at + o, vec2i(0), hi2), 0);
    lo = min(lo, s); hi = max(hi, s); sum += s; sq += s * s;
  }
  let mean = sum / 9.0;
  let dev = sqrt(max(sq / 9.0 - mean * mean, vec4f(0.0)));
  var out = c;
  if (u.counts.w > 0.0) {
    let t = textureLoad(distTex, at, 0).x;
    let p = u.cam.xyz + rayOf(vec2f(id.xy) + 0.5, size) * t - u.pCam.xyz;
    let z = dot(p, u.pFwd.xyz);
    if (z > 0.0) {
      let uv = vec2f(0.5 + 0.5 * dot(p, u.pRight.xyz) / (z * u.pRight.w), 0.5 - 0.5 * dot(p, u.pUp.xyz) / (z * u.pUp.w));
      if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0))) {
        let old = textureSampleLevel(oldTex, linSamp, uv, 0.0);
        let h = clamp(old, max(lo, mean - 1.6 * dev), min(hi, mean + 1.6 * dev));
        out = mix(c, h, u.counts.w);
      }
    }
  }
  textureStore(colorOut, id.xy, out);
}

// ------------------------------------------------------------------------------------------ over the scene
@group(0) @binding(24) var smokeTex: texture_2d<f32>;
// (the sky's clouds as the cloud pass marched them, at half the size: their light and cover, their distances)
@group(0) @binding(25) var cloudA: texture_2d<f32>;
@group(0) @binding(26) var cloudB: texture_2d<f32>;
struct COut { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
/** The flames' light on a cloud of the sky at `t` metres along the ray, the cover `c`: a thick white scatterer, lit from below or within. */
fn cloudGlow(rd: vec3f, t: f32, c: f32) -> vec3f {
  let p = u.cam.xyz + rd * t;
  var e = 0.0;
  for (var k = 0; k < i32(u.glow.x); k++) {
    let v = u.lights[k].xyz - p;
    let r2 = dot(v, v);
    // (what the cloud between takes: its face away from the flame gets less; forward, a halo about it)
    let face = 0.35 + 0.65 * phase(dot(normalize(v), -rd), 0.35) / phase(1.0, 0.35);
    e += u.lights[k].w / max(r2, 2.0e4) * mix(1.0, face, 0.6);
  }
  return u.tint.xyz * vec3f(1.0, 0.94, 0.86) * (0.5 / PI * e * u.probeY.w * c);
}
// (the water as drawn — trace.wgsl seaShade, inlandWater —: its facet's slopes and the variance of those under its pixel, in the last
// texture's w of its record — seaFacet there; under 4: no water)
@group(0) @binding(27) var waterRec: texture_2d<f32>;
struct Facet { n: vec3f, m2: f32 };
/** the lit smoke about a flame: so wide [m] */
const CLOUD_R = 55.0;
fn facetAt(px: vec2i) -> Facet {
  let q = clamp(px, vec2i(0), vec2i(textureDimensions(waterRec)) - 1);
  let c = u32(max(textureLoad(waterRec, q, 0).w, 0.0));
  if (c < 4u) { return Facet(vec3f(0.0), 0.0); }
  let s = (vec2f(f32((c >> 2u) & 511u), f32((c >> 11u) & 511u)) - 255.0) / 425.0;
  return Facet(normalize(vec3f(s, 1.0)), exp2(f32((c >> 20u) & 15u) * 0.5333 - 11.0));
}
fn smithL(c: f32, m2: f32) -> f32 {
  let a = c / (sqrt(max(1.0 - c * c, 1e-6)) * sqrt(m2));
  return select((1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a), 0.0, a > 1.6);
}
/** The flames mirrored by the water at `p`, seen along `rd` [cd/m²]: each one's light as the Sun's is (seaShade's glint) on the very
 *  facets drawn there — the four pixels about it, for an image shown larger —, `clear`: what the smoke lets through of each; then the lit
 *  cloud, one wide source at `cloud`, `glow` [cd]. */
fn flamesOnWater(p: vec3f, rd: vec3f, px: vec2f, clear: array<f32, 8>, cloud: vec4f, glow: f32) -> f32 {
  var F4: array<Facet, 4>;
  var w4: array<f32, 4>;
  var any = 0.0;
  let g = px - 0.5;
  let b = vec2i(floor(g + 1e-3));
  let f = max(g - vec2f(b), vec2f(0.0));
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    w4[k] = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    if (w4[k] < 0.01) { continue; }
    F4[k] = facetAt(b + o);
    any += F4[k].m2;
  }
  if (any <= 0.0) { return 0.0; }
  var out = 0.0;
  let n = i32(u.glow.x);
  for (var k = 0; k <= n; k++) {
    var I = glow;
    var at = cloud.xyz;
    if (k < n) {
      I = u.lights[k].w * clear[k];
      at = u.lights[k].xyz;
    }
    if (I <= 0.0) { continue; }
    let v = at - p;
    let r2 = max(dot(v, v), 25.0);
    let l = v / sqrt(r2);
    let h = normalize(l - rd);
    // (the cloud's width, as slopes: half its angle)
    let wide = select(0.0, 0.5 * cloud.w * cloud.w / r2, k == n);
    var s = 0.0;
    for (var j = 0; j < 4; j++) {
      let m2 = F4[j].m2 + wide;
      let hz = dot(F4[j].n, h);
      if (F4[j].m2 <= 0.0 || hz < 0.2) { continue; }
      let c2 = hz * hz;
      let D = exp(-(1.0 - c2) / (c2 * m2)) / (PI * m2 * c2 * c2);
      let nv = max(dot(F4[j].n, -rd), 0.02);
      let nl = max(dot(F4[j].n, l), 1e-3);
      s += w4[j] * min(D / ((1.0 + smithL(nv, m2) + smithL(nl, m2)) * 4.0 * nv), 40.0);
    }
    if (s < 1e-3) { continue; }
    let F = 0.02 + 0.98 * pow(1.0 - max(dot(h, l), 0.0), 5.0);
    out += I / r2 * s * F;
  }
  return out;
}
/** The smoke's shade on a place (x), and what it lets through of the flames' light over what would reach it without it (y). */
fn shadeAt(p: vec3f) -> vec2f {
  if (u.sun.w < 0.5) { return vec2f(1.0); }
  let q = inBox(p + vec3f(0.0, 0.0, 1.0));
  let e = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y));
  if (e <= 0.0 || q.z >= 1.0) { return vec2f(1.0); }
  let L = textureSampleLevel(lightTex, linSamp, vec3f(q.xy, max(q.z, 0.01)), 0.0);
  return mix(vec2f(1.0), vec2f(mix(0.3, 1.0, exp(-0.8 * L.x)), clamp(L.z * 1e6 / max(fireOn(p), 1.0), 0.0, 1.0)), smoothstep(0.0, 0.05, e));
}
/** Water there: as drawn; without its record, what lies at the sea's level, outside the pad's own fence — dry ground there as low. */
fn wetAt(px: vec2i, p: vec3f) -> f32 {
  if (textureDimensions(waterRec).x > 1u) { return step(1e-9, facetAt(px).m2); }
  let low = p.z - u.pCam.w + dot(p.xy, p.xy) * 7.8e-8; // (the Earth's roundness under the pad's plane)
  return smoothstep(0.25, 0.08, low) * smoothstep(550.0, 650.0, length(p.xy));
}
/** The day's light on the ground, in the image's units. */
fn dayOn() -> f32 {
  return max(dot(keyLight() + irradiance(vec3f(0.0, 0.0, 1.0)), vec3f(0.2126, 0.7152, 0.0722)) * u.fwd.w, 1e-9);
}
/** A surface lit by the flames, E [lux]: its own colour is what the scene shows under the light it has, brightened by as much (y); and a grey
 *  for what the day left dark (x). (On the pad its lamps have a share of it: held.) */
fn litBy(E0: f32, onPad: f32, wet: f32, day: f32) -> vec2f {
  let E = E0 * u.probeY.w;
  return vec2f(min(mix(0.075, 0.006, wet) / PI * E, 40.0), min(0.6 * E / (day + onPad * u.pFwd.w * u.probeY.w), 60.0));
}

// ------------------------------------------------------------------------------------------ the far ground's light
@group(0) @binding(28) var farOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(29) var farTex: texture_2d<f32>;
@group(0) @binding(30) var litTex: texture_2d<f32>;
@compute @workgroup_size(8, 8)
fn farMain(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(farOut))) { return; }
  let c = vec2i(id.xy) * 2;
  // (nine pixels, two apart: the ground among them, its share, its middle)
  var n = 0.0;
  var near = 0.0;
  var mid = vec3f(0.0);
  if (min(depthAt(c), depthAt(c + vec2i(0, 2))) < 9000.0) {
    for (var k = 0; k < 9; k++) {
      let q = clamp(c + 2 * vec2i(k % 3 - 1, k / 3 - 1), vec2i(0), vec2i(u.size.zw) - 1);
      let d = depthAt(q);
      near += step(d, 450.0);
      let w = step(450.0, d) * step(d, 9000.0);
      n += w;
      mid += w * d * rayOf(vec2f(q) + 0.5, u.size.zw);
    }
  }
  if (n < 0.5) {
    textureStore(farOut, id.xy, vec4f(0.0, 0.0, 1.0, 0.0));
    return;
  }
  let share = n / (9.0 - near);
  mid = u.cam.xyz + mid / n;
  let q = shadeAt(mid);
  let L = litBy(0.28 * fireOn(mid) * q.y * q.y, step(max(abs(mid.x), abs(mid.y)), 260.0), wetAt(c, mid), dayOn());
  // (an outline against the sky: the sky's own colour not brightened as a tree's)
  textureStore(farOut, id.xy, vec4f(L.x * share, L.y * smoothstep(0.8, 1.0, share), mix(1.0, q.x, share), 0.0));
}

// ------------------------------------------------------------------------------------------ the flames in the water
struct LOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) day: f32 };
@vertex
fn litVs(@builtin(vertex_index) vi: u32) -> LOut {
  let c = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  return LOut(vec4f(c * 2.0 - 1.0, 0.0, 1.0), vec2f(c.x, 1.0 - c.y), dayOn());
}
/** the lit cloud: its middle, its width; its light [cd]; what the smoke lets through of each flame */
struct SeaOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) cloud: vec4f,
  @location(2) @interpolate(flat) glow: f32, @location(3) @interpolate(flat) a: vec4f, @location(4) @interpolate(flat) b: vec4f };
@vertex
fn seaVs(@builtin(vertex_index) vi: u32) -> SeaOut {
  let c = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  let n = i32(u.glow.x);
  var m = vec4f(0.0);
  for (var k = 0; k < n; k++) { m += vec4f(u.lights[k].xyz, 1.0) * u.lights[k].w; }
  var at = m.xyz / max(m.w, 1.0);
  // (what the smoke takes of a flame, on its way to the water between it and the eye; none passes of one still down in its trench, behind
  // its mound; and what it takes it gives back all round, white: some of it up, or kept)
  var clear = array<f32, 8>();
  var glow = 0.0;
  var r = CLOUD_R;
  for (var k = 0; k < n; k++) {
    let L = u.lights[k];
    var pass1 = smoothstep(4.0, 40.0, L.z);
    if (u.sun.w > 0.5 && pass1 > 0.0) {
      // (the mirror's own place: as far down the way as their heights share it)
      let sea = u.pCam.w;
      let to = mix(L.xyz, u.cam.xyz, clamp((L.z - sea) / max(L.z + u.cam.z - 2.0 * sea, 1.0), 0.2, 1.0));
      let v = vec3f(to.xy, sea) - L.xyz;
      pass1 *= exp(-depthTo(L.xyz, normalize(v), min(length(v), 500.0), 12));
    }
    clear[k] = pass1;
    if (u.sun.w > 0.5) { glow += 0.3 * (1.0 - pass1) * L.w; }
    r = max(r, distance(L.xy, at.xy));
  }
  at.z = max(at.z, CLOUD_R);
  return SeaOut(vec4f(c * 2.0 - 1.0, 0.0, 1.0), vec2f(c.x, 1.0 - c.y), vec4f(at, r), glow, vec4f(clear[0], clear[1], clear[2], clear[3]),
    vec4f(clear[4], clear[5], clear[6], clear[7]));
}
@fragment
fn seaFs(in: SeaOut) -> @location(0) vec4f {
  let px = in.uv * u.size.zw;
  let rd = rayOf(px, u.size.zw);
  // (over the horizon; or aside from the path: no slope of these waves there turns to the flames — left before anything is read)
  if (rd.z > -1e-4) { return vec4f(0.0); }
  let v = in.cloud.xyz - (u.cam.xyz - rd * max(u.cam.z - u.pCam.w, 0.0) / rd.z);
  let far = length(v);
  let h = normalize(v / far - rd);
  let off = dot(h.xy, h.xy) / ((0.9 + 3.0 * in.cloud.w / far) * max(h.z * h.z, 1e-6));
  if (off > 1.0) { return vec4f(0.0); }
  let z = depthAt(vec2i(px));
  if (z <= max(u.glow.y, 1.0) || z > 30000.0) { return vec4f(0.0); }
  let clear = array<f32, 8>(in.a.x, in.a.y, in.a.z, in.a.w, in.b.x, in.b.y, in.b.z, in.b.w);
  let G = flamesOnWater(u.cam.xyz + rd * z, rd, px, clear, in.cloud, in.glow) * smoothstep(1.0, 0.6, off);
  if (G <= 0.0) { return vec4f(0.0); }
  // (through the smoke and the clouds before it)
  var seen = textureSampleLevel(smokeTex, linSamp, in.uv, 0.0).a;
  let q = vec2i(in.uv * vec2f(textureDimensions(cloudA)));
  let d = textureLoad(cloudB, q, 0).z * u.probeX.w;
  if (d > 0.0 && d < z) { seen *= 1.0 - clamp(textureLoad(cloudA, q, 0).a, 0.0, 1.0); }
  return vec4f(u.tint.xyz * min(G * u.probeY.w, 40.0) * seen, 0.0);
}
@vertex
fn compVs(@builtin(vertex_index) vi: u32) -> COut {
  let c = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  return COut(vec4f(c * 2.0 - 1.0, 0.0, 1.0), vec2f(c.x, 1.0 - c.y));
}
@fragment
fn compFs(in: LOut) -> @location(0) vec4f {
  // (the four marched pixels about this one, those at its own depth: no halo along the tower's beams)
  let z = depthAt(vec2i(in.uv * u.size.zw));
  let f = in.uv * u.size.xy - 0.5;
  let i = vec2i(floor(f));
  let w = f - floor(f);
  let hi = vec2i(u.size.xy) - 1;
  // (far off, trees against the ground or the sky a pixel or two wide: the depth is this frame's, the image many frames' — trusted pixel by
  // pixel, it drew a dotted line along the horizon —; the vehicle and its tower keep their outline before the smoke)
  let rd = rayOf(in.uv * u.size.xy, u.size.xy);
  let brush = z > 500.0 && z < 9000.0 && u.cam.z + rd.z * z < u.wind.w + 25.0;
  var sum = vec4f(0.0);
  var tot = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let q = clamp(i + o, vec2i(0), hi);
    let b = select(1.0 - w.x, w.x, o.x == 1) * select(1.0 - w.y, w.y, o.y == 1);
    let D = textureLoad(distTex, q, 0);
    // (what matters is whether the smoke's own depth is on the same side of both)
    let same = abs(min(D.y, D.x * 1.5) - min(z, D.x * 1.5)) / max(min(z, D.y), 1.0);
    let g = (b + 0.01) * exp(select(-24.0, 0.0, brush) * same) + 1e-5;
    sum += textureLoad(smokeTex, q, 0) * g;
    tot += g;
  }
  let s = sum / tot;
  var keep = s.a;
  var add = s.rgb;
  // what stands there: in the smoke's shade, lit by the flames
  var cover = 0.0;
  var far = 0.0;
  if (u.glow.x > 0.5) {
    // (four texels, so its edge is the cloud's own)
    let n = vec2f(textureDimensions(cloudA));
    let g = in.uv * n - 0.5;
    let b = vec2i(floor(g));
    let m = g - floor(g);
    var zw = 0.0;
    // (seen, or hidden by what stands before it: the scene's depth is that of one of these texels where a cloud is the nearest)
    var seen = 0.0;
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1);
      let q = clamp(b + o, vec2i(0), vec2i(n) - 1);
      let wt = select(1.0 - m.x, m.x, o.x == 1) * select(1.0 - m.y, m.y, o.y == 1);
      let a = clamp(textureLoad(cloudA, q, 0).a, 0.0, 1.0);
      let d = textureLoad(cloudB, q, 0).z * u.probeX.w;
      if (d > 0.0 && a > 0.004) {
        cover += wt * a;
        zw += wt * a * d;
        if (z > d * 0.96) { seen = 1.0; }
      }
    }
    if (cover > 0.004) {
      far = zw / cover;
      cover *= seen * step(u.glow.y, far);
      add += s.a * cloudGlow(rayOf(in.uv * u.size.xy, u.size.xy), far, cover);
    }
  }
  // (through a cloud: its scattering takes the picture of what is behind sooner than its cover says)
  let clear = smoothstep(0.3, 1.0, 1.0 - min(cover, 1.0));
  // what is lit: far off, in the mean of the pixels about (farMain); near, each by its own face
  // (what took the flames' light as it was drawn: the smoke's shade alone)
  var own = false;
  if (u.own.z > 0.0) {
    let b = vec2i(in.uv * u.size.zw - u.own.xy);
    own = all(b >= vec2i(0)) && all(b < vec2i(u.own.zw)) && textureLoad(litTex, b, 0).y > 0.02;
  }
  let crowd = select(smoothstep(500.0, 800.0, z), 0.0, own);
  let o = select(vec4f(0.0, 0.0, 1.0, 0.0), textureSampleLevel(farTex, linSamp, in.uv, 0.0), crowd > 0.0);
  var lit = o.x;
  var more = o.y;
  var shade = o.z;
  if (crowd < 1.0 && z > u.glow.y && clear > 0.02) {
    let p = u.cam.xyz + rd * z;
    let q = shadeAt(p);
    shade = mix(q.x, shade, crowd);
    if (u.glow.x > 0.5 && !own) {
      // (its normal, from the depths about it: the nearer neighbour each way)
      let px = in.uv * u.size.zw;
      let at = vec2i(px);
      let dx1 = depthAt(at + vec2i(1, 0)); let dx0 = depthAt(at - vec2i(1, 0));
      let dy1 = depthAt(at + vec2i(0, 1)); let dy0 = depthAt(at - vec2i(0, 1));
      let sx = select(-1.0, 1.0, abs(dx1 - z) < abs(dx0 - z));
      let sy = select(-1.0, 1.0, abs(dy1 - z) < abs(dy0 - z));
      let px1 = u.cam.xyz + rayOf(px + vec2f(sx, 0.0), u.size.zw) * select(dx0, dx1, sx > 0.0);
      let py1 = u.cam.xyz + rayOf(px + vec2f(0.0, sy), u.size.zw) * select(dy0, dy1, sy > 0.0);
      let pc = u.cam.xyz + rayOf(px, u.size.zw) * z;
      var n = cross(px1 - pc, py1 - pc);
      let nl = length(n);
      n = select(vec3f(0.0, 0.0, 1.0), n / nl, nl > 1e-9);
      if (dot(n, rd) > 0.0) { n = -n; }
      // (the ground: flat — seen aslant, its depth's own steps would speckle it)
      if (pc.z - u.wind.w < 2.5 || (n.z > 0.6 && z > 60.0)) { n = vec3f(0.0, 0.0, 1.0); }
      var E = 0.0;
      for (var k = 0; k < i32(u.glow.x); k++) {
        let v = u.lights[k].xyz - pc;
        let r2 = max(dot(v, v), 25.0);
        E += u.lights[k].w / r2 * max(dot(n, v) / sqrt(r2) * 0.85 + 0.15, 0.0);
      }
      // (a beam a pixel wide: no face to be read in the depths about it — lit as something round)
      if (u.tint.w > 0.0) {
        let thin = smoothstep(0.25, 0.6, max(min(abs(dx1 - z), abs(dx0 - z)), min(abs(dy1 - z), abs(dy0 - z))));
        E = mix(E, 0.4 * fireOn(pc), thin * u.tint.w);
      }
      var L = litBy(E * q.y * q.y, step(max(abs(pc.x), abs(pc.y)), 260.0), wetAt(at, pc), in.day);
      if (pc.z > u.wind.w + 1.0) { L.x *= 1.0 - 0.9 * u.tint.w; }
      lit = mix(L.x, lit, crowd);
      more = mix(L.y, more, crowd);
    }
  }
  keep *= shade + more * clear;
  add += s.a * clear * u.tint.xyz * lit;
  return vec4f(add, keep);
}

// The craft's and the pad's edges — where they cover a part of a pixel the display lays them over the finished image (ship.wgsl
// composeColor): dimmed there by the smoke before them.
@fragment
fn edgeFs(in: COut) -> @location(0) vec4f {
  let at = vec2i(in.uv * u.size.zw);
  var z = 1e6;
  for (var k = 0; k < 9; k++) { z = min(z, depthAt(at + vec2i(k % 3, k / 3) - 1)); }
  let q = clamp(vec2i(in.uv * u.size.xy), vec2i(0), vec2i(u.size.xy) - 1);
  let D = textureLoad(distTex, q, 0).x;
  let s = textureLoad(smokeTex, q, 0).a;
  return vec4f(0.0, 0.0, 0.0, mix(1.0, s, smoothstep(1.02, 0.94, D / z)));
}

// ------------------------------------------------------------------------------------------ the sparks, the ice
struct KOut { @builtin(position) clip: vec4f, @location(0) c: vec4f, @location(1) x: vec2f, @location(2) t: f32 };
const SPARKS = 900u;
@vertex
fn sparkVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> KOut {
  var o: KOut;
  o.clip = vec4f(0.0, 0.0, 2.0, 1.0);
  let h = hash3(vec3u(ii, ii * 7u + 3u, 11u));
  let g = hash3(vec3u(ii * 5u + 1u, ii, 29u));
  var p: vec3f; var v: vec3f; var wide: f32; var col: vec4f;
  if (ii < SPARKS) {
    // a sparkler's: thrown across the hole under the engines, white hot, reddening as it falls
    let life = 0.5 + 0.9 * h.x;
    let k = floor((u.cam.w - u.spark.x) / life + h.y);
    let a = (fract((u.cam.w - u.spark.x) / life + h.y)) * life;
    let born = u.cam.w - a;
    if (u.spark.x > 1e8 || born < u.spark.x || born > u.spark.y) { return o; }
    let r = hash3(vec3u(ii, u32(max(k, 0.0)) + 5u, 3u));
    let S = u.sparkAt[ii % 4u].xyz;
    let to = normalize(vec3f(-sign(S.x) * (0.8 + 0.5 * r.x), (r.y - 0.5) * 1.3, 0.75 * (r.z - 0.25)));
    let v0 = to * (10.0 + 13.0 * g.x);
    p = S + v0 * a - vec3f(0.0, 0.0, 4.9 * a * a);
    v = v0 - vec3f(0.0, 0.0, 9.8 * a);
    wide = 0.06;
    let f = a / life;
    col = vec4f(mix(vec3f(1.0, 0.66, 0.28), vec3f(1.0, 0.25, 0.03), f) * (330000.0 * (1.0 - f) * u.probeY.w), 0.0);
  } else {
    // ice shaken off the tank: white flakes, falling and turning
    if (u.spark.z > 1e8) { return o; }
    let born = u.spark.z + 9.0 * h.x * h.x + 0.2 * g.z;
    let a = u.cam.w - born;
    if (a < 0.0 || a > 4.6) { return o; }
    let ang = h.y * 6.283;
    // (its tank: the radius, the axis' place, from how high over the foot, over how much — the Shuttle's, or the pad's own)
    let own = vec4f(u.sparkAt[0].w, u.sparkAt[1].w, u.sparkAt[2].w, u.sparkAt[3].w);
    let ice = select(vec4f(4.4, 9.0, 8.0, 44.0), own, own.x > 0.0);
    let z0 = u.spark.w + ice.z + ice.w * h.z;
    let out = vec3f(cos(ang), sin(ang), 0.0);
    p = vec3f(out.xy * ice.x + vec2f(0.0, ice.y), z0) + out * (0.6 + 2.2 * g.x) * a - vec3f(0.0, 0.0, 4.4 * a * a);
    if (p.z < u.wind.w) { return o; }
    v = vec3f(0.0, 0.0, -9.0 * a - 0.5);
    wide = 0.05 + 0.11 * g.y * g.y;
    let E = (keyLight() * 0.35 + irradiance(vec3f(0.0, 0.0, 1.0)) * 0.5) * u.fwd.w / PI;
    col = vec4f(E * (0.6 + 0.8 * abs(sin(a * (9.0 + 20.0 * g.z)))), 1.0);
  }
  let c = p - u.cam.xyz;
  let z = dot(c, u.fwd.xyz);
  if (z < 0.5) { return o; }
  // (a streak as long as it goes in a sixtieth of a second, a pixel wide at least)
  let b = c - v * select(0.018, 0.05, ii < SPARKS);
  let pa = vec2f(dot(c, u.right.xyz) / u.right.w, dot(c, u.up.xyz) / u.up.w) / z;
  let zb = max(dot(b, u.fwd.xyz), 0.1);
  let pb = vec2f(dot(b, u.right.xyz) / u.right.w, dot(b, u.up.xyz) / u.up.w) / zb;
  let asp = u.right.w / u.up.w;
  var d = (pa - pb) * vec2f(asp, 1.0);
  let dl = length(d);
  d = select(vec2f(0.0, 1.0), d / dl, dl > 1e-6);
  let px = 1.0 / u.size.y;
  let w = max(wide / (z * u.up.w), 0.7 * px);
  let e = f32(vi & 1u); let sd = select(-1.0, 1.0, (vi & 2u) != 0u);
  let nrm = vec2f(-d.y, d.x);
  let q = mix(pb, pa, e) * vec2f(asp, 1.0) + nrm * (sd * w) + d * ((e * 2.0 - 1.0) * w);
  o.clip = vec4f(q.x / asp, q.y, 0.5, 1.0);
  // (thinner than a pixel: dimmer by as much)
  o.c = col * min(wide / (z * u.up.w) / (0.7 * px), 1.0);
  o.x = vec2f(sd, e * 2.0 - 1.0);
  o.t = length(c);
  return o;
}
@fragment
fn sparkFs(in: KOut) -> @location(0) vec4f {
  let uv = in.clip.xy / u.glow.zw;
  let z = depthAt(vec2i(uv * u.size.zw));
  if (in.t > z + 0.3) { discard; }
  let k = clamp(1.4 - length(in.x), 0.0, 1.0);
  // (behind the smoke: dimmed by it)
  let s = textureLoad(smokeTex, vec2i(clamp(uv, vec2f(0.0), vec2f(0.999)) * u.size.xy), 0);
  let d = textureLoad(distTex, vec2i(clamp(uv, vec2f(0.0), vec2f(0.999)) * u.size.xy), 0).x;
  let vis = select(1.0, s.a, d < in.t);
  return vec4f(in.c.rgb * (k * vis), 1.0 - in.c.a * k * vis);
}
