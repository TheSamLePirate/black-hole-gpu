// The passes that bake the foam textures once at start-up (foam-bake.js).
//
// From Swash by Zicore (src/render/foam/foamBake.wgsl), MIT, Copyright (c)
// 2026 Zicore, all but how the lace comes about ('eddies', 'raster_lace');
// the licence text is in LICENSES.md here.
export const foamBakeWgsl=/* wgsl */`
// Start-up bake for the foam look. Every entry point writes tileable data.
//
//   seed -> relax (n times)   packs discs of many sizes the way bubbles pack on water
//   raster_raft               dense small bubbles
//   raster_dome               sparse large bubbles as exact distance data
//   eddies, raster_lace       foam as it gathers on water that wells up and sinks
//   histogram -> cdf          turns any raw field into ranks, so "threshold" means "share of area"
//   rank_lace                 the same for the lace, and steepens it in the direction of the run-up
//   finish_raft, finish_lace  final channels
//   mip                       box filter, all channels are linear quantities
//
// \`P\` (struct FoamBake) is generated from TypeScript and prepended to this file.

@group(0) @binding(0) var<uniform> P: FoamBake;
@group(0) @binding(1) var<storage, read> discsIn: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> discsOut: array<vec4f>;
@group(0) @binding(3) var raw: texture_2d<f32>;
@group(0) @binding(4) var rawOut: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var<storage, read_write> bins: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> cdfOut: array<f32>;
@group(0) @binding(7) var<storage, read> cdf: array<f32>;
@group(0) @binding(8) var dst: texture_storage_2d<OUT_FORMAT, write>;

const foam_BINS: u32 = 4096u;
/** How far thick foam runs ahead of thin foam, metres per unit of G. */
const foam_SKEW: f32 = 0.020;

// ------------------------------------------------------------------ random

fn foam_pcg(v: vec3u) -> vec3u {
  var x = v * 1664525u + 1013904223u;
  x.x += x.y * x.z; x.y += x.z * x.x; x.z += x.x * x.y;
  x ^= x >> vec3u(16u);
  x.x += x.y * x.z; x.y += x.z * x.x; x.z += x.x * x.y;
  return x;
}

fn foam_rand3(c: vec2u, key: u32) -> vec3f {
  return vec3f(foam_pcg(vec3u(c, key + P.salt * 7919u)) >> vec3u(8u)) / 16777216.0;
}

/** Gradient noise with an integer period, about -1..1. */
fn foam_noise(p: vec2f, period: u32, key: u32) -> f32 {
  let c = floor(p);
  let f = p - c;
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var s = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let o = vec2u(k & 1u, k >> 1u);
    let cell = vec2u((vec2i(c) + vec2i(o) + vec2i(i32(period) * 64)) % vec2i(i32(period)));
    let a = foam_rand3(cell, key).x * 6.2831853;
    let g = dot(vec2f(cos(a), sin(a)), f - vec2f(o));
    let u = mix(1.0 - w, w, vec2f(o));
    s += g * u.x * u.y;
  }
  return s * 1.55;
}

// ------------------------------------------------------------------ packing
// One disc per grid cell: xy = centre in cells, z = radius in cells (0 = empty), w = random.

fn foam_index(c: vec2i) -> u32 {
  let g = i32(P.grid);
  let w = ((c % vec2i(g)) + vec2i(g)) % vec2i(g);
  return u32(w.y * g + w.x);
}

/** Shift that brings a disc fetched through the wrapped index next to the unwrapped cell c. */
fn foam_shift(c: vec2i) -> vec2f {
  let g = f32(P.grid);
  return floor(vec2f(c) / g) * g;
}

@compute @workgroup_size(8, 8) fn seed(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(P.grid))) { return; }
  let a = foam_rand3(id.xy, 11u);
  let b = foam_rand3(id.xy, 23u);
  // Clustered survival: neighbours in a lucky area tend to live together.
  let cl = 0.5 + 0.5 * foam_noise((vec2f(id.xy) + 0.5) * P.clusterFreq / f32(P.grid), u32(P.clusterFreq), 5u);
  let alive = b.x < P.keep * mix(1.0, 2.0 * cl * cl * 1.6, P.cluster);
  let r = P.rMin + (P.rMax - P.rMin) * pow(a.z, P.rPow);
  discsOut[id.y * P.grid + id.x] = vec4f(vec2f(id.xy) + 0.5 + (a.xy - 0.5) * 0.95, select(0.0, r, alive), b.y);
}

@compute @workgroup_size(8, 8) fn relax(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(P.grid))) { return; }
  let i = id.y * P.grid + id.x;
  let me = discsIn[i];
  if (me.z <= 0.0) { discsOut[i] = me; return; }
  var push = vec2f(0.0);
  for (var y = -3; y <= 3; y++) {
    for (var x = -3; x <= 3; x++) {
      if (x == 0 && y == 0) { continue; }
      let c = vec2i(id.xy) + vec2i(x, y);
      let o = discsIn[foam_index(c)];
      if (o.z <= 0.0) { continue; }
      let d = me.xy - (o.xy + foam_shift(c));
      let l = max(length(d), 1e-4);
      let touch = (me.z + o.z) * P.contact;
      let share = o.z * o.z / (me.z * me.z + o.z * o.z);
      if (l < touch) {
        push += d / l * (touch - l) * share;
      } else if (l < touch + P.reach) {
        push -= d / l * P.attract * min(l - touch, 0.15) * share;
      }
    }
  }
  let home = vec2f(id.xy) + 0.5;
  let p = me.xy + clamp(push * 0.55, vec2f(-0.25), vec2f(0.25));
  discsOut[i] = vec4f(home + clamp(p - home, vec2f(-P.roam), vec2f(P.roam)), me.zw);
}

/** Removes the last overlaps: of two discs that still touch too much, the smaller one gives way. */
@compute @workgroup_size(8, 8) fn separate(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(P.grid))) { return; }
  let i = id.y * P.grid + id.x;
  var me = discsIn[i];
  if (me.z > 0.0) {
    for (var y = -3; y <= 3; y++) {
      for (var x = -3; x <= 3; x++) {
        let c = vec2i(id.xy) + vec2i(x, y);
        let k = foam_index(c);
        let o = discsIn[k];
        if (o.z <= 0.0 || k == i || o.z < discsIn[i].z || (o.z == discsIn[i].z && k < i)) { continue; }
        me.z = min(me.z, length(me.xy - o.xy - foam_shift(c)) * 0.985 - o.z);
      }
    }
    if (me.z < P.rMin * 0.7) { me.z = 0.0; }
  }
  discsOut[i] = me;
}

// ------------------------------------------------------------------ raft: dense small bubbles
// raw = height 0..1, disc coordinate xy (unit circle = bubble edge), pop order (not yet ranked)

@compute @workgroup_size(8, 8) fn raster_raft(@builtin(global_invocation_id) id: vec3u) {
  let g = f32(P.grid);
  let p = (vec2f(id.xy) + 0.5) / f32(P.size) * g;
  let cell = vec2i(floor(p));
  var best = -1e9;
  var bd = vec2f(0.0);
  var br = 1.0;
  var bc = vec2f(0.0);
  var bw = 0.0;
  for (var y = -3; y <= 3; y++) {
    for (var x = -3; x <= 3; x++) {
      let c = cell + vec2i(x, y);
      let o = discsIn[foam_index(c)];
      if (o.z <= 0.0) { continue; }
      let ctr = o.xy + foam_shift(c);
      let d = p - ctr;
      let q = o.z * o.z - dot(d, d);
      if (q > best) { best = q; bd = d; br = o.z; bc = ctr; bw = o.w; }
    }
  }
  var rho = length(bd) / br;
  var n = bd / br;
  if (rho > 1.0) { n = n / rho; rho = 1.0; }
  // Spherical cap that stands 0.62 radii above its contact circle.
  let R = 1.116;
  let cap = (sqrt(max(R * R - rho * rho, 0.0)) - (R - 0.62)) / 0.62;
  let h = max(cap, 0.0) * br / P.rMax;
  // Bubbles pop in patches: neighbours share part of their luck, at two scales.
  let uv = bc / g;
  let patchy = foam_noise(uv * 26.0, 26u, 31u) + foam_noise(uv * 71.0, 71u, 37u) * 0.8;
  // Small ones go first: pressure drives their gas into larger neighbours.
  let order = bw + patchy * 0.62 - (br - P.rMin) / (P.rMax - P.rMin) * 0.45;
  textureStore(rawOut, id.xy, vec4f(h, n, order * 0.26 + 0.37));
}

// ------------------------------------------------------------------ domes: sparse large bubbles
// Offset from the centre and distance to the edge interpolate exactly, so the edge stays
// sharp however close the camera gets. dst = offset xy (mm), edge distance (mm, > 0 inside), pop order.

@compute @workgroup_size(8, 8) fn raster_dome(@builtin(global_invocation_id) id: vec3u) {
  let g = f32(P.grid);
  let p = (vec2f(id.xy) + 0.5) / f32(P.size) * g;
  let cell = vec2i(floor(p));
  let mm = P.tile / g * 1000.0;
  var best = -1e9;
  var bd = vec2f(0.0);
  var bc = vec2f(0.0);
  var bw = 0.0;
  for (var y = -3; y <= 3; y++) {
    for (var x = -3; x <= 3; x++) {
      let c = cell + vec2i(x, y);
      let o = discsIn[foam_index(c)];
      if (o.z <= 0.0) { continue; }
      let d = p - o.xy - foam_shift(c);
      // The shader picks a different subset per tile; a bubble on the border would be cut in half.
      let at = fract(o.xy / g) * g;
      if (any(at < vec2f(o.z * 1.1)) || any(at > vec2f(g - o.z * 1.1))) { continue; }
      let q = o.z - length(d);
      if (q > best) { best = q; bd = d; bw = o.w; bc = o.xy; }
    }
  }
  // Neighbours share most of their luck, so pairs and short chains appear and vanish together.
  let luck = fract(foam_noise(fract(bc / g) * 17.0, 17u, 29u) * 1.7 + bw * 0.28);
  textureStore(dst, id.xy, vec4f(bd * mm, max(best, -1.0) * mm, luck));
}

// ------------------------------------------------------------------ lace
// Foam floats. Eddies carry it round, and where water wells up between them it is pushed
// aside, where water sinks it gathers: so it opens in holes of every size, from a finger to an
// arm's length, and what is left between them is drawn out into sheets, fans and threads.
// That is what is done here. The motion is made of eddies of several sizes, and each place
// is followed back through it to where its water was when the foam was spread evenly: how
// much that water has drawn together since then is how thick the foam lies there now. In its
// sheets the bubbles leave small round holes besides ('foam_holes').

/** How many of the largest eddies fit across the tile. */
const foam_EDDIES: u32 = 5u;
/** Sizes of them, each half of the one before. */
const foam_SIZES: u32 = 4u;
/** Their speed goes by this power of their size. */
const foam_SPEED: f32 = 0.42;
/** Share of the motion that wells up and sinks; the rest turns. */
const foam_WELLING: f32 = 0.46;
/** How long the foam has drifted: in the time the largest eddy needs to go as far as it is wide. */
const foam_DRIFTED: f32 = 0.3;
const foam_STEPS: u32 = 40u;
/** How much the small holes count beside it. */
const foam_HOLES: f32 = 0.22;
@group(0) @binding(11) var eddiesOut: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(12) var eddiesIn: texture_2d_array<f32>;
@group(0) @binding(13) var smp: sampler;

/** Two layers for each size, which take turns: xy = velocity, about 1; z = how fast it spreads, per size of an eddy. */
@compute @workgroup_size(8, 8) fn eddies(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(eddiesOut).xy;
  if (any(id.xy >= size)) { return; }
  let n = foam_EDDIES << (id.z >> 1u);
  let d = f32(n) / f32(size.x);
  let p = (vec2f(id.xy) + 0.5) * d;
  let x = vec2f(d, 0.0);
  let z = vec2f(0.0, d);
  let turn = 201u + id.z;
  let well = 301u + id.z;
  let round_ = vec2f(foam_noise(p + z, n, turn) - foam_noise(p - z, n, turn), foam_noise(p - x, n, turn) - foam_noise(p + x, n, turn)) / (2.0 * d);
  let e = foam_noise(p + x, n, well);
  let w = foam_noise(p - x, n, well);
  let s = foam_noise(p + z, n, well);
  let o = foam_noise(p - z, n, well);
  let up = vec2f(e - w, s - o) / (2.0 * d);
  let spreads = (e + w + s + o - 4.0 * foam_noise(p, n, well)) / (d * d);
  textureStore(eddiesOut, id.xy, id.z, vec4f(sqrt(1.0 - foam_WELLING) * round_ + sqrt(foam_WELLING) * up, sqrt(foam_WELLING) * spreads, 0.0) / 1.34);
}

/** 0 half-way between two holes, less the nearer the middle of one. (After raster_lace of Swash.) */
fn foam_holes(uv: vec2f) -> f32 {
  let g = f32(P.grid);
  var p = uv * g;
  // Turbulence bends the outlines. Frequencies are whole numbers per tile to stay tileable.
  let f0 = round(g * 0.42);
  let f1 = round(g * 0.95);
  p += vec2f(foam_noise(uv * f0, u32(f0), 41u), foam_noise(uv * f0, u32(f0), 43u)) * 0.62;
  p += vec2f(foam_noise(uv * f1, u32(f1), 47u), foam_noise(uv * f1, u32(f1), 53u)) * 0.34;
  let cell = vec2i(floor(p));
  var first = 9.0;
  var second = 9.0;
  for (var y = -3; y <= 3; y++) {
    for (var x = -3; x <= 3; x++) {
      let c = cell + vec2i(x, y);
      let k = foam_index(c);
      let o = discsIn[k];
      if (o.z <= 0.0) { continue; }
      let shape = foam_rand3(vec2u(k, 97u), 83u);
      var d = p - o.xy - foam_shift(c);
      // Elongated along a random direction.
      let a = shape.x * 3.14159265;
      let e = vec2f(cos(a), sin(a));
      d += e * dot(d, e) * (1.0 / (1.0 + 0.6 * shape.y) - 1.0);
      let s = (length(d) - o.z) / (0.55 + 0.45 * o.z);
      if (s < first) { second = first; first = s; } else if (s < second) { second = s; }
    }
  }
  return first - second;
}

@compute @workgroup_size(8, 8) fn raster_lace(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / f32(P.size);
  var p = uv;
  let dt = foam_DRIFTED / f32(foam_STEPS);
  var gathered = 0.0;
  for (var k = 0u; k < foam_STEPS; k++) {
    var way = vec2f(0.0);
    for (var b = 0u; b < foam_SIZES; b++) {
      let small = exp2(-f32(b));
      let fast = pow(small, foam_SPEED);
      let turn = 1.5 * f32(k) * dt * fast / small;
      let v = cos(turn) * textureSampleLevel(eddiesIn, smp, p, 2u * b, 0.0).xyz + sin(turn) * textureSampleLevel(eddiesIn, smp, p, 2u * b + 1u, 0.0).xyz;
      way += fast * v.xy;
      gathered -= fast / small * v.z * dt;
    }
    p -= way * dt / f32(foam_EDDIES);
  }
  // (Only the order counts: it is ranked next. Low is thick.)
  let thick = gathered / (5.0 + abs(gathered)) + foam_HOLES * foam_holes(uv);
  textureStore(rawOut, id.xy, vec4f(0.0, 0.0, 0.0, 0.4 - 0.4 * thick));
}

// ------------------------------------------------------------------ ranking

@compute @workgroup_size(8, 8) fn histogram(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(P.size))) { return; }
  let t = textureLoad(raw, id.xy, 0);
  if (P.solidOnly > 0.5 && t.x <= 0.0) { return; }
  atomicAdd(&bins[u32(clamp(t.w, 0.0, 0.99999) * f32(foam_BINS))], 1u);
}

@compute @workgroup_size(1) fn cumulate() {
  var total = 0u;
  for (var i = 0u; i < foam_BINS; i++) { total += atomicLoad(&bins[i]); }
  var run = 0u;
  for (var i = 0u; i < foam_BINS; i++) {
    run += atomicLoad(&bins[i]);
    atomicStore(&bins[i], run);
  }
  // Average over neighbouring bins: counting noise in the curve would show up as contour lines in the relief.
  let w = 48;
  for (var i = 0; i <= i32(foam_BINS); i++) {
    var sum = 0.0;
    for (var k = -w; k <= w; k++) {
      let j = i + k - 1;
      sum += select(f32(atomicLoad(&bins[clamp(j, 0, i32(foam_BINS) - 1)])), 0.0, j < 0);
    }
    cdfOut[i] = sum / f32(2 * w + 1) / f32(max(total, 1u));
  }
}

fn foam_rank(v: f32) -> f32 {
  let x = clamp(v, 0.0, 0.99999) * f32(foam_BINS);
  let i = u32(x);
  return mix(cdf[i], cdf[i + 1u], x - f32(i));
}

/** Inverse normal distribution (Acklam style rational fit, enough for a texture). */
fn foam_probit(u: f32) -> f32 {
  let p = clamp(u, 0.0005, 0.9995);
  let q = min(p, 1.0 - p);
  let t = sqrt(-2.0 * log(q));
  let z = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1.0 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t);
  return select(z, -z, p < 0.5);
}

@compute @workgroup_size(8, 8) fn finish_raft(@builtin(global_invocation_id) id: vec3u) {
  let t = textureLoad(raw, id.xy, 0);
  textureStore(dst, id.xy, vec4f(t.x, t.yz * 0.5 + 0.5, foam_rank(t.w)));
}

fn foam_lace_rank(p: vec2f) -> f32 {
  let n = vec2i(i32(P.size));
  let c = vec2i(floor(p));
  let a = textureLoad(raw, (c + n) % n, 0).w;
  let b = textureLoad(raw, (c + vec2i(0, 1) + n) % n, 0).w;
  return foam_probit(foam_rank(mix(a, b, fract(p.y))));
}

/**
 * Gaussian rank of the lace field, steepened towards the beach (+z) the way a wave steepens: thick
 * foam is pushed ahead. Ridges get a crisp leading edge and fade into a veil behind it.
 */
@compute @workgroup_size(8, 8) fn rank_lace(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2f(id.xy);
  let reach = foam_SKEW * f32(P.size) / P.tile;
  var G = foam_lace_rank(p);
  // Low G = thick foam = carried farther. Damped fixed point of G = field(y + reach * G).
  for (var k = 0; k < 6; k++) { G = mix(G, foam_lace_rank(vec2f(p.x, p.y + reach * clamp(G, -2.5, 2.5))), 0.7); }
  textureStore(rawOut, id.xy, vec4f(G));
}

fn foam_lace_at(c: vec2i) -> f32 {
  let n = vec2i(i32(P.size));
  return textureLoad(raw, (c + n) % n, 0).x;
}

/** dst = gaussian rank G (mean 0, deviation 1), gradient of G per metre, G squared. */
@compute @workgroup_size(8, 8) fn finish_lace(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  let k = f32(P.size) / P.tile;
  var mean = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) { mean += foam_lace_at(c + vec2i(i, j)) * f32((2 - abs(i)) * (2 - abs(j))) / 16.0; }
  }
  // The gradient comes from a wider window (gaussian, about 2.6 cm): mounds are smooth although their outline is ragged.
  var g = vec2f(0.0);
  let spread = 0.026 * k / 2.0;
  let step = max(1, i32(round(spread * 0.5)));
  var norm = 0.0;
  for (var j = -5; j <= 5; j++) {
    for (var i = -5; i <= 5; i++) {
      let d = vec2f(f32(i), f32(j)) * f32(step);
      let w = exp(-0.5 * dot(d, d) / (spread * spread));
      g += foam_lace_at(c + vec2i(i, j) * step) * d * w;
      norm += 0.5 * dot(d, d) * w;
    }
  }
  textureStore(dst, id.xy, vec4f(mean, g / norm * k, mean * mean));
}

@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy) * 2;
  var s = vec4f(0.0);
  for (var k = 0; k < 4; k++) { s += textureLoad(raw, c + vec2i(k & 1, k >> 1), 0); }
  textureStore(dst, id.xy, s * 0.25);
}

// ------------------------------------------------------------------ response
// What the bubbles add up to once they are smaller than a pixel: average of the run-time
// function over the real raft, for every thickness (x) and spread of thickness (y).
// The library foam.wgsl is prepended for this entry point.

@group(0) @binding(9) var<storage, read_write> curveOut: array<vec4f>;
@group(0) @binding(10) var<storage, read> curve: array<vec4f>;

@compute @workgroup_size(8, 8) fn respond(@builtin(global_invocation_id) id: vec3u) {
  // One row of invocations per thickness, each averages its own share of the raft.
  let T = mix(foam_T_MIN, foam_T_MAX, f32(id.y) / 63.0);
  let soft = 0.03;
  let alive = foam_alive(T, 0.36);
  var sum = vec4f(0.0);
  let n = 1024u;
  let dim = textureDimensions(raw);
  for (var k = 0u; k < n; k++) {
    let r = foam_pcg(vec3u(k, id.x, 5u)) % vec3u(dim, 7u);
    let t = textureLoad(raw, r.xy, 0);
    let m = t.yz * 2.0 - 1.0;
    let e = smoothstep(-soft, soft, alive * (1.0 + 2.0 * soft) - soft - t.w);
    let top = t.x / max(foam_cap(length(m)), 0.08) * e;
    // Arcs and shaded sides depend on the direction of the sun; a typical low one stands for all.
    let o = foam_micro(t.x * e, top, T, m.x / max(length(m), 0.05) * 0.92, t.w, 0.0, 0.25);
    sum += vec4f(o.white, o.film, o.pit, o.dim);
  }
  curveOut[id.y * 64u + id.x] = sum / f32(n);
}

fn foam_curve_at(T: f32) -> vec4f {
  let x = clamp((T - foam_T_MIN) / (foam_T_MAX - foam_T_MIN), 0.0, 1.0) * 63.0;
  let i = min(u32(x), 62u);
  var a = vec4f(0.0);
  var b = vec4f(0.0);
  for (var k = 0u; k < 64u; k++) { a += curve[i * 64u + k]; b += curve[(i + 1u) * 64u + k]; }
  return mix(a, b, x - f32(i)) / 64.0;
}

@compute @workgroup_size(4, 4) fn respond_table(@builtin(global_invocation_id) id: vec3u) {
  let T = mix(foam_T_MIN, foam_T_MAX, f32(id.x) / 63.0);
  let spread = foam_SPREAD_MAX * f32(id.y) / 15.0;
  var sum = vec4f(0.0);
  var total = 0.0;
  for (var k = -8; k <= 8; k++) {
    let z = f32(k) * 0.3;
    let w = exp(-0.5 * z * z);
    sum += foam_curve_at(T + z * spread) * w;
    total += w;
  }
  textureStore(dst, id.xy, sum / total);
}
`
