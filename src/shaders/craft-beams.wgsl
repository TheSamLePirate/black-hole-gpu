// The flown craft's own beams on the world (docs/PLAN-NAVETTE-HELICOPTERES.md H5; src/craft-beams.ts): a helicopter's searchlight, any craft's
// landing and taxi lights, by night, on the ground, the trees, the buildings and in the air's haze — by the image's depths and the image itself,
// what each pixel reflects read from how it stands out of what is about it. Added to the image, before the craft is drawn into it. On the
// camera's axes [m].

struct Beam {
  p: vec4f, // the lamp from the eye; w: how far its light holds [m]
  d: vec4f, // its way; w: its cone's cosine
};
struct U {
  size: vec4f, // the depth's [px]; the field: tan of its half, across, up
  k: vec4f,    // metres in a unit of depth; a display-referred light in the image's units; how many beams; what the air scatters [1/m]
  up: vec4f,   // the way up there
  own: vec4f,  // the craft's own mask's box in the image [px]: x, y, width, height
  // the paved runway about (its published frame): its way and its right on the camera's axes, w: the eye's place along and across [m];
  // its length, half its width [m] (0: no runway), its designation, how dry it is (its beads under water send nothing back)
  along: vec4f,
  across: vec4f,
  rwy: vec4f,
  beams: array<Beam, 4>,
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> depth: array<f32>;
@group(0) @binding(2) var scene: texture_2d<f32>;
// the craft's own opaque parts as the frame before drew them (from its cockpit): nothing of the world is shaded behind them
@group(0) @binding(3) var own: texture_2d<f32>;

const LAMP = vec3f(1.02, 1.0, 0.95);
const LUMA = vec3f(0.2126, 0.7152, 0.0722);
const FAR = 2500.0;
const STEPS = 10;

struct VO { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex
fn vs(@builtin(vertex_index) i: u32) -> VO {
  let c = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return VO(vec4f(c * 2.0 - 1.0, 0.0, 1.0), vec2f(c.x, 1.0 - c.y));
}
fn depthAt(q: vec2i) -> f32 {
  let c = clamp(q, vec2i(0), vec2i(u.size.xy) - 1);
  return depth[u32(c.y) * u32(u.size.x) + u32(c.x)] * u.k.x;
}
fn rayAt(uv: vec2f) -> vec3f { return normalize(vec3f(vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) * u.size.zw, 1.0)); }
fn placeAt(q: vec2i) -> vec3f { return rayAt((vec2f(q) + 0.5) / u.size.xy) * depthAt(q); }

// BEGIN_RUNWAY_PAINT (craft-beams.ts takes the tracer's own, trace.wgsl runwayPaint: the markings drawn are those lit)
fn runwayPaint(a0: f32, c0: f32, L: f32, hw: f32, fw: vec2f, n0: u32) -> f32 { return 0.0; }
// END_RUNWAY_PAINT
/** What the glass beads in a runway's paint send back towards the lamp, seen `cosO` (cosine) off it: luminance over the light that
 *  falls square to the beam [cd/m²/lx]. New white marking: 0.225 at 1.05° (FAA P-620, the 30 m geometry of ASTM E1710); its fall with
 *  the angle — a third as much 1.6° further — is an estimate: brightest to the crew over the lamps, nothing to one who stands aside. */
fn beads(cosO: f32) -> f32 {
  let off = degrees(sqrt(max(2.0 - 2.0 * cosO, 0.0)));
  return 0.225 * exp((1.05 - off) / 1.5);
}

/** a beam's light at p, before what faces it: its cone — a bright middle, a soft edge —, its fall */
fn lit(b: Beam, p: vec3f) -> f32 {
  let d = p - b.p.xyz;
  let r2 = max(dot(d, d), 1.0);
  let c = dot(d, b.d.xyz) * inverseSqrt(r2);
  // (a reflector's: a hot middle, a fall to its edge, a faint spill past it)
  let edge = smoothstep(b.d.w, mix(b.d.w, 1.0, 0.7), c) + 0.035 * smoothstep(1.0 - 6.0 * (1.0 - b.d.w), b.d.w, c);
  let core = smoothstep(mix(b.d.w, 1.0, 0.5), 1.0, c);
  let R2 = b.p.w * b.p.w;
  return edge * (0.55 + 0.75 * core) * R2 / (r2 + R2);
}
/** whether something in the image stands between p and the lamp: a march over the first metres of the way */
fn open(p: vec3f, l: vec3f, far: f32, jit: f32) -> f32 {
  var o = 1.0;
  let reach = min(far, 40.0);
  for (var i = 0; i < 10; i++) {
    let t = reach * pow((f32(i) + jit) / 10.0, 1.6) + 0.15;
    let q = p + l * t;
    if (q.z < 0.3) { break; }
    let s = q.xy / (q.z * u.size.zw);
    if (max(abs(s.x), abs(s.y)) > 1.0) { break; }
    let z = depthAt(vec2i(vec2f(s.x * 0.5 + 0.5, 0.5 - s.y * 0.5) * u.size.xy));
    let r = length(q);
    if (z > 0.0 && z < r - 0.12 - 0.004 * r && z > r - 6.0) { o *= 0.45; }
  }
  return o;
}

@fragment
fn fs(in: VO) -> @location(0) vec4f {
  let px = vec2i(min(in.uv * u.size.xy, u.size.xy - 1.0));
  let q = px - vec2i(u.own.xy);
  if (all(q >= vec2i(0)) && all(q < vec2i(u.own.zw)) && textureLoad(own, q, 0).r > 0.5) { discard; }
  let z = depthAt(px);
  let rd = rayAt(in.uv);
  let n = i32(u.k.z);
  let jit = fract(52.9829189 * fract(dot(in.clip.xy, vec2f(0.06711056, 0.00583715))));
  var o = vec3f(0.0);

  if (z > 0.0 && z < FAR) {
    let p = rd * z;
    var e = 0.0;
    var some = false;
    var each = vec4f(0.0);
    for (var i = 0; i < n; i++) {
      each[i] = lit(u.beams[i], p);
      some = some || each[i] > 0.002;
    }
    if (some) {
      // (which way it faces, from its neighbours — the nearer of each pair: an edge is not a slope)
      let a = placeAt(px + vec2i(1, 0)) - p;
      let b = p - placeAt(px - vec2i(1, 0));
      let c = placeAt(px + vec2i(0, 1)) - p;
      let d = p - placeAt(px - vec2i(0, 1));
      let dx = select(b, a, dot(a, a) < dot(b, b));
      let dy = select(d, c, dot(c, c) < dot(d, d));
      var N = cross(dx, dy);
      N = select(u.up.xyz, normalize(N), dot(N, N) > 1e-12);
      if (dot(N, rd) > 0.0) { N = -N; }
      // (the runway's paint here: on its strip, on what lies flat — not on what stands on it)
      var paint = 0.0;
      if (u.rwy.y > 0.0 && dot(N, u.up.xyz) > 0.9) {
        let at = vec2f(dot(p, u.along.xyz) + u.along.w, dot(p, u.across.xyz) + u.across.w);
        if (at.x > 0.0 && at.x < u.rwy.x && abs(at.y) < u.rwy.y) {
          let fw = max(vec2f(max(abs(dot(dx, u.along.xyz)), abs(dot(dy, u.along.xyz))), max(abs(dot(dx, u.across.xyz)), abs(dot(dy, u.across.xyz)))), vec2f(0.02));
          paint = runwayPaint(at.x, at.y, u.rwy.x, u.rwy.y, fw, u32(u.rwy.z)) * u.rwy.w;
        }
      }
      var back = 0.0;
      for (var i = 0; i < n; i++) {
        if (each[i] <= 0.002) { continue; }
        let L = u.beams[i].p.xyz - p;
        let far = length(L);
        let l = L / far;
        let seen = each[i] * open(p, l, far, jit);
        e += seen * (0.18 + 0.82 * max(dot(N, l), 0.0));
        if (paint > 0.0) { back += seen * beads(dot(l, -rd)); }
      }
      // (what it reflects: the image's own light there against what is about it, its hue kept by half)
      let c0 = max(textureLoad(scene, px, 0).rgb, vec3f(0.0));
      var sum = c0;
      var w = 1.0;
      for (var i = 0; i < 12; i++) {
        let th = f32(i) * 2.39996 + jit * 6.2832;
        let q = px + vec2i(vec2f(cos(th), sin(th)) * (3.0 + 4.2 * f32(i)));
        let zq = depthAt(q);
        if (zq <= 0.0 || abs(zq - z) > 0.25 * z || any(q < vec2i(0)) || any(q >= vec2i(u.size.xy))) { continue; }
        sum += min(max(textureLoad(scene, q, 0).rgb, vec3f(0.0)), 12.0 * c0 + 1e-3);
        w += 1.0;
      }
      let mean = sum / w;
      let y0 = max(dot(c0, LUMA), 1e-7);
      let ym = max(dot(mean, LUMA), 1e-7);
      let hue = pow(clamp(c0 / y0, vec3f(0.35), vec3f(2.2)), vec3f(0.4)) * vec3f(1.03, 1.0, 0.9);
      let alb = 0.15 * clamp(pow(y0 / ym, 0.9), 0.22, 3.6);
      // (a matt white sends 1 / π of its light each way: the beads' share in the same units)
      o += hue * alb * 4.6 * e + vec3f(4.6 * 3.14159 * paint * back);
    }
  }

  // ---- their beams in the haze: samples spread evenly in angle as each lamp sees the view's way
  let stop = select(min(z, FAR), FAR, z <= 0.0);
  var g = 0.0;
  for (var i = 0; i < n; i++) {
    let L = u.beams[i].p.xyz;
    let t0 = dot(L, rd);
    let D = max(sqrt(max(dot(L, L) - t0 * t0, 0.0)), 0.6);
    let a0 = atan(-t0 / D);
    let a1 = atan((stop - t0) / D);
    for (var s = 0; s < STEPS; s++) {
      let t = t0 + D * tan(mix(a0, a1, (f32(s) + jit) / f32(STEPS)));
      let p = rd * t;
      let b = lit(u.beams[i], p);
      if (b < 0.002) { continue; }
      let mu = dot(normalize(p - L), -rd);
      let v = 1.0 + 0.36 - 1.2 * mu;
      // (near the lamp its light is not spread yet: no brighter than a few metres off)
      let near = min(length(p - L) / 6.0, 1.0);
      g += b * near * 0.64 / (v * sqrt(v)) * (D * D + (t - t0) * (t - t0)) / D * (a1 - a0) / f32(STEPS);
    }
  }
  o += vec3f(g * u.k.w);
  return vec4f(min(o, vec3f(3.0)) * LAMP * u.k.y, 0.0);
}
