// What shines about the eye by night, mirrored by the sea (MP13, Sam 29 Dec 2026: « les lumieres de la ville sur l'eau la nuit »;
// src/world/shore-lights/lights.ts, its reference on the CPU for the table): the finished image is read — every lamp, window, quay that
// stands over the sea and shines —, gathered by its direction round the eye (a ring of BINS, in two depths), and each pixel of the sea
// takes what its waves send it of the lights that way: Cox and Munk's slopes, Schlick's Fresnel, Smith's shadowing — the lighthouses'
// own sums (lighthouse-glints.wgsl). The ring is kept: a light that leaves the image by its top still lies on the water below.
struct U {
  // xy the half-view's tangents, zw the image's size
  proj: vec4f,
  // xy the depth's size, z metres a unit of depth, w the image's units a cd/m²
  depth: vec4f,
  // the sea's way up on the camera's axes, w the eye over it [m]
  up: vec4f,
  // the north there; w the sea's radius [m]
  north: vec4f,
  // the east there; w the slopes' variance
  east: vec4f,
  // x how much of the light is mirrored (0 … 1: dusk, height), y the haze's extinction [1/m], z the lamps told (the ships'), w the frame
  misc: vec4f,
}
@group(0) @binding(0) var<uniform> P: U;
@group(0) @binding(1) var image: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> depth: array<f32>;
@group(0) @binding(3) var<storage, read> marks: array<vec2f>;
// (a bin's eight counts: the light's red, green, blue, its weight; the weight times its height, its distance, its place in the bin; seen)
@group(0) @binding(4) var<storage, read_write> sums: array<atomic<u32>>;
struct Kept { light: vec4f, where_: vec4f }
@group(0) @binding(5) var<storage, read_write> ring: array<Kept>;
@group(0) @binding(6) var<storage, read> ringIn: array<Kept>;
struct Lamp { at: vec4f, rgb: vec4f }
@group(0) @binding(7) var<storage, read> told: array<Lamp>;

const PI: f32 = 3.14159265;
const BINS: u32 = 4096u;
const LEVELS: u32 = 7u;
/** between the two depths [m] */
const PARTED: f32 = 700.0;
/** the light's unit in the sums [cd/m² × a pixel's], its weight's */
const LIGHT: f32 = 256.0;
const WEIGHT: f32 = 8.0;
const SKY: f32 = 60000.0;
/** the log of the farthest distance over 10 m: a bin keeps the mean of the distances' logs */
const FARTHEST: f32 = 8.7;

fn dirAt(px: vec2f) -> vec3f {
  return normalize(vec3f((px.x / P.proj.z * 2.0 - 1.0) * P.proj.x, (1.0 - px.y / P.proj.w * 2.0) * P.proj.y, 1.0));
}
fn pixelSr() -> f32 { return 4.0 * P.proj.x * P.proj.y / (P.proj.z * P.proj.w); }
fn turnOf(d: vec3f) -> f32 { return fract(atan2(dot(d, P.east.xyz), dot(d, P.north.xyz)) / (2.0 * PI) + 1.0) * f32(BINS); }
fn put(turn: f32, far: bool, nits: vec3f, height: f32, away: f32) {
  let b = u32(turn) % BINS;
  let i = 8u * (b + select(0u, BINS, far));
  let l = min(nits, vec3f(20000.0));
  // (a whole number, the one its products are made of: cut short of it — 0 for a wall just lit —, a bin of such pixels lay at nineteen times
  // the farthest distance, its light came out undefined, a black column on the sea before Nice at the blue hour, 30 Dec 2026)
  let w = max(ceil(dot(l, vec3f(0.2126, 0.7152, 0.0722)) * WEIGHT), 1.0);
  atomicAdd(&sums[i], u32(l.r * LIGHT));
  atomicAdd(&sums[i + 1u], u32(l.g * LIGHT));
  atomicAdd(&sums[i + 2u], u32(l.b * LIGHT));
  atomicAdd(&sums[i + 3u], u32(w));
  atomicAdd(&sums[i + 4u], u32(w * clamp((height + 0.3) / 0.6, 0.0, 1.0) * 255.0));
  atomicAdd(&sums[i + 5u], u32(w * clamp(log(away / 10.0) / FARTHEST, 0.0, 1.0) * 1023.0));
  atomicAdd(&sums[i + 6u], u32(w * fract(turn) * 255.0));
}

@compute @workgroup_size(64)
fn clear(@builtin(global_invocation_id) g: vec3u) {
  if (g.x < 16u * BINS) { atomicStore(&sums[g.x], 0u); }
}

@compute @workgroup_size(8, 8)
fn gather(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= P.proj.z || f32(g.y) >= P.proj.w) { return; }
  let px = vec2f(g.xy) + 0.5;
  let d = dirAt(px);
  let s = dot(d, P.up.xyz);
  // (what stands on the shore lies along the horizon: to 17° over it, and under it as far as a quay below the eye)
  if (abs(s) > 0.3) { return; }
  let q = vec2u(px / P.proj.zw * P.depth.xy);
  let n = q.y * u32(P.depth.x) + q.x;
  let z = depth[n] * P.depth.z;
  let turn = turnOf(d);
  // (the craft's own frame, its screens, its nose: no part of the shore, and what they hide is not seen)
  if (z > 0.0 && z < 25.0 && s > -0.02) { return; }
  if (abs(s) < 0.008) {
    atomicStore(&sums[8u * (u32(turn) % BINS) + 7u], 1u);
  }
  if (!(z > 25.0) || z > SKY) { return; }
  let over = P.up.w + z * s + z * z / (2.0 * P.north.w);
  let m = marks[n].x;
  let sea = m > 3.5e30 || (m <= -5.0 && m > -8.0);
  if (over < select(0.3, 3.0, sea)) { return; }
  let nits = textureLoad(image, vec2i(g.xy), 0).rgb / P.depth.w;
  // (what shines, not what is lit by the Moon)
  let l = dot(nits, vec3f(0.2126, 0.7152, 0.0722));
  let share = smoothstep(0.25, 0.8, l) * d.z * d.z * d.z * smoothstep(25.0, 60.0, z);
  if (!(share > 0.0)) { return; }
  put(turn, z > PARTED, max(nits, vec3f(0.0)) * share, s, z);
}

// (the lamps that are drawn over the image, not in it: the ships')
@compute @workgroup_size(1)
fn tell() {
  for (var i = 0u; i < u32(P.misc.z); i++) {
    let l = told[i];
    let away = length(l.at.xyz);
    if (away < 10.0 || away > SKY) { continue; }
    let d = l.at.xyz / away;
    let s = dot(d, P.up.xyz);
    if (abs(s) > 0.3) { continue; }
    // (a lamp behind its own hull — a side light of the other side —, behind a cape: not seen, not mirrored)
    if (l.at.z > 1.0) {
      let px = (vec2f(l.at.x / P.proj.x, -l.at.y / P.proj.y) / l.at.z * 0.5 + 0.5) * P.depth.xy;
      if (all(px >= vec2f(0.0)) && all(px < P.depth.xy)) {
        let z = depth[u32(px.y) * u32(P.depth.x) + u32(px.x)] * P.depth.z;
        if (z > 0.0 && z < away - max(1.5, 0.01 * away)) { continue; }
      }
    }
    put(turnOf(d), away > PARTED, l.rgb.rgb * (l.at.w * exp(-P.misc.y * away) / (away * away * pixelSr())), s, away);
  }
}

// The bins that were seen take what they show, eased over some images — a lamp under a pixel comes and goes —; the others keep theirs, a
// minute or so. The light [lux], its weight times where it lies: their sums add up.
@compute @workgroup_size(64)
fn keep(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= 2u * BINS) { return; }
  let was = ring[i];
  if (atomicLoad(&sums[8u * (i % BINS) + 7u]) == 0u) {
    ring[i] = Kept(was.light * 0.999, was.where_ * 0.999);
    return;
  }
  var c: array<f32, 7>;
  for (var k = 0u; k < 7u; k++) { c[k] = f32(atomicLoad(&sums[8u * i + k])); }
  let sr = pixelSr();
  let w = c[3] / WEIGHT * sr;
  let per = 1.0 / max(c[3], 1.0);
  // (each a share: past 1 a sum has run over its 32 bits)
  let lies = min(vec3f(c[4], c[5], c[6]) * per / vec3f(255.0, 1023.0, 255.0), vec3f(1.0));
  let now = Kept(vec4f(vec3f(c[0], c[1], c[2]) * (sr / LIGHT), w), vec4f(lies.x * 0.6 - 0.3, lies.y, lies.z, 0.0) * w);
  ring[i] = Kept(mix(was.light, now.light, 0.2), mix(was.where_, now.where_, 0.2));
}

fn levelAt(l: u32) -> u32 { return 2u * (2u * BINS - ((2u * BINS) >> l)); }
/** each level half as fine as the one before: two bins' sums, their places in the wider one */
fn halved(i: u32, l: u32) {
  let n = BINS >> l;
  if (i >= 2u * n) { return; }
  let from_ = levelAt(l - 1u) + 2u * i;
  let a = ring[from_];
  let b = ring[from_ + 1u];
  var w = a.where_ + b.where_;
  w.z = 0.5 * (a.where_.z + b.where_.z + b.light.w);
  ring[levelAt(l) + i] = Kept(a.light + b.light, w);
}
@compute @workgroup_size(64) fn half1(@builtin(global_invocation_id) g: vec3u) { halved(g.x, 1u); }
@compute @workgroup_size(64) fn half2(@builtin(global_invocation_id) g: vec3u) { halved(g.x, 2u); }
@compute @workgroup_size(64) fn half3(@builtin(global_invocation_id) g: vec3u) { halved(g.x, 3u); }
@compute @workgroup_size(64) fn half4(@builtin(global_invocation_id) g: vec3u) { halved(g.x, 4u); }
@compute @workgroup_size(64) fn half5(@builtin(global_invocation_id) g: vec3u) { halved(g.x, 5u); }
@compute @workgroup_size(64) fn half6(@builtin(global_invocation_id) g: vec3u) { halved(g.x, 6u); }

@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let c = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3))[vi];
  return vec4f(c, 0, 1);
}
fn depthAt(q: vec2i) -> f32 {
  let c = clamp(q, vec2i(0), vec2i(P.depth.xy) - 1);
  let z = depth[u32(c.y) * u32(P.depth.x) + u32(c.x)] * P.depth.z;
  return select(SKY, z, z > 0.0);
}
fn smithLambda(mu: f32, m2: f32) -> f32 {
  let a = mu / sqrt(m2 * max(1.0 - mu * mu, 1e-9));
  return select((1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a), 0.0, a >= 1.6);
}
// the way the water goes along one side of the texels, two of them each way; one way alone at a crest that stands before the water behind it
fn slope(here: vec3f, at: vec2f, i: vec2i, by: vec2i, step: vec2f, most: f32) -> vec3f {
  let far = length(here);
  let q = 2.0 * vec2f(by) * step;
  let a = depthAt(i + 2 * by);
  let b = depthAt(i - 2 * by);
  let on = select(vec3f(0.0), dirAt(at + q) * a - here, abs(a - far) < 1.5 * most);
  let back = select(vec3f(0.0), here - dirAt(at - q) * b, abs(b - far) < 1.5 * most);
  // (a crest: the side whose depth goes on, the other being the water seen past it)
  if (abs(a - far) > 3.0 * abs(b - far) + 0.05 * far) { return back; }
  if (abs(b - far) > 3.0 * abs(a - far) + 0.05 * far) { return on; }
  return on + back;
}
// The water's own face near the eye, from the scene's depths (lighthouse-glints.wgsl waveAt), over five texels each way: its mesh is flat
// between its corners, a metre apart at 30 m, and a ship's lamp drew every facet (29 Dec 2026). w how much of it is taken: sooner none than
// the lighthouses' — along the horizon the depths' rows cut the town's wide light in black dashes —, none across an outline.
fn waveAt(px: vec2f, up: vec3f) -> vec4f {
  let step = P.proj.zw / P.depth.xy;
  let i = vec2i(floor(px / step));
  let a = depthAt(i);
  if (a > 300.0) { return vec4f(up, 0.0); }
  let at = (vec2f(i) + 0.5) * step;
  let here = dirAt(at) * a;
  let side = slope(here, at, i, vec2i(1, 0), step, 0.16 * a);
  let down = slope(here, at, i, vec2i(0, 1), step, 0.24 * a + 1.0);
  var n = cross(down, side);
  if (dot(n, n) <= 0.0) { return vec4f(up, 0.0); }
  n = normalize(n);
  if (dot(n, up) < 0.0) { n = -n; }
  if (dot(n, up) < 0.7) { return vec4f(up, 0.0); }
  return vec4f(n, 0.85 * (1.0 - smoothstep(60.0, 300.0, a)));
}

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let px = pos.xy;
  let d = dirAt(px);
  let up = P.up.xyz;
  let h = P.up.w;
  let R = P.north.w;
  let b = (R + h) * dot(d, up);
  let c = 2.0 * R * h + h * h;
  let disc = b * b - c;
  if (b >= 0.0 || disc < 0.0) { return vec4f(0.0); }
  let t = c / (-b + sqrt(disc));
  let q = vec2u(px / P.proj.zw * P.depth.xy);
  let i = q.y * u32(P.depth.x) + q.x;
  let m = marks[i].x;
  // (the game's sea, its near one drawn over it; not the sand, not a lake)
  if (!(m > 3.5e30 || (m <= -5.0 && m > -8.0))) { return vec4f(0.0); }
  let z = depthAt(vec2i(q));
  if (z < t && h + dot(d, up) * z + z * z / (2.0 * R) > 3.0 + 0.003 * z) { return vec4f(0.0); }
  let at = t * d;
  let flat = normalize(up + (at + up * h) / R);
  let wave = waveAt(px, flat);
  let n = normalize(mix(flat, wave.xyz, wave.w));
  let m2 = P.east.w * mix(1.0, 0.5, wave.w);
  let v = -d;
  let mv = dot(v, n);
  if (mv <= 0.0) { return vec4f(0.0); }
  let lv = smithLambda(mv, m2);
  // (the way the mean wave sends the eye, and how far to its sides the ripples do: half a dozen bins each way, as wide as that asks for)
  let r = reflect(d, n);
  let turn = turnOf(r);
  let spread = sqrt(m2) * (mv + max(dot(r, flat), 0.0) + 0.004) / 3.0 * f32(BINS) / (2.0 * PI);
  let level = u32(clamp(round(log2(max(spread, 1.0))), 0.0, f32(LEVELS - 1u)));
  let N = BINS >> level;
  let mid = i32(floor(turn / f32(1u << level)));
  var sum = vec3f(0.0);
  for (var far = 0u; far < 2u; far++) {
    // (nothing shines that way — most of the sea —: the ring's widest bins say so, 5.6° each, the spread at most three of them)
    let wide = levelAt(LEVELS - 1u) + far * (BINS >> (LEVELS - 1u));
    let W = i32(BINS >> (LEVELS - 1u));
    let o = i32(floor(turn / f32(1u << (LEVELS - 1u))));
    let about = select(1, 6, level >= LEVELS - 2u);
    var any_ = 0.0;
    for (var k = -about; k <= about; k++) { any_ += ringIn[wide + u32((o + k + W) % W)].light.w; }
    if (!(any_ > 1e-10)) { continue; }
    let base = levelAt(level) + far * N;
    for (var k = -6; k <= 6; k++) {
      let bin = u32(mid + k + i32(N)) % N;
      let e = ringIn[base + bin];
      if (!(e.light.w > 1e-10)) { continue; }
      let is = e.where_ / e.light.w;
      let away = 10.0 * exp(is.y * FARTHEST);
      let a = (f32(bin) + is.z) / f32(N) * 2.0 * PI;
      let level_ = sqrt(max(1.0 - is.x * is.x, 0.0));
      let Lv = away * (level_ * (cos(a) * P.north.xyz + sin(a) * P.east.xyz) + is.x * up) - at;
      // (a light's own size and the bin's depth: no point to come near to)
      let R2 = dot(Lv, Lv) + 9.0;
      let l = Lv / sqrt(R2);
      let ml = dot(l, n);
      if (ml <= 0.0) { continue; }
      let hh = normalize(v + l);
      let cb = dot(hh, n);
      if (cb <= 0.0) { continue; }
      let cb2 = cb * cb;
      let p = exp(-(1.0 - cb2) / (cb2 * m2)) / (PI * m2);
      let rho = 0.02 + 0.98 * pow(1.0 - max(dot(v, hh), 0.0), 5.0);
      let G = 1.0 / (1.0 + lv + smithLambda(ml, m2));
      // (its light at the eye came through the haze already, about as far as by the water)
      sum += e.light.rgb * (away * away / R2 * rho * p * G / (4.0 * mv * cb2 * cb2));
    }
  }
  return vec4f(sum * (P.misc.x * P.depth.w), 0.0);
}
