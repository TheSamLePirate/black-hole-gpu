// The xenon lights behind the landing Space Shuttle (docs/PLAN-NAVETTE-HELICOPTERES.md N18; src/shuttle/runway-lights.ts, xenon-renderer.ts):
// by the image's depths, the runway, its paint and the grass they light, the craft's long shadow down it, and their beams in the night's
// haze. Added to the image. On the camera's axes [m]; the runway's frame: along it from the threshold, across to the right, up.

struct U {
  size: vec4f,  // the depth's [px]; the field: tan of its half, across, up
  at: vec4f,    // the threshold from the eye; w: metres in a unit of depth
  along: vec4f, // w: the runway's length [m]
  right: vec4f, // w: half its width [m]
  up: vec4f,    // w: a display-referred light in the image's units, as lit as the lamps are
  lamps: array<vec4f, 2>, // from the eye; [0].w: how far their light holds [m]; [1].w: what the air scatters [1/m]
  // the craft's shadow: its middle from the eye (w: 1 there, 0 none), its left, its top, its nose
  hull: array<vec4f, 4>,
  k: vec4f,     // y, z: the beam's edges, cosines from the runway's direction
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> depth: array<f32>;

const XENON = vec3f(0.94, 0.98, 1.08);
/** the haze looked through no farther than this [m] */
const HAZE_FAR = 5000.0;
const STEPS = 9;

struct VO { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex
fn vs(@builtin(vertex_index) i: u32) -> VO {
  let c = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return VO(vec4f(c * 2.0 - 1.0, 0.0, 1.0), vec2f(c.x, 1.0 - c.y));
}

fn hash(p: vec2f) -> f32 {
  let q = fract(vec3f(p.xyx) * 0.1031);
  let r = q + dot(q, q.yzx + 33.33);
  return fract((r.x + r.y) * r.z);
}
fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2f(1.0, 0.0)), w.x), mix(hash(i + vec2f(0.0, 1.0)), hash(i + 1.0), w.x), w.y);
}
/** a noise of this grain [m], its mean where a pixel is wider */
fn grain(p: vec2f, size: f32, px: f32) -> f32 { return mix(noise(p / size), 0.5, smoothstep(0.25, 1.0, px / size)); }
/** how much of a pixel `f` wide at x lies between a and b (trace.wgsl bandCover) */
fn band(x: f32, a: f32, b: f32, f: f32) -> f32 {
  let w = max(f, 1e-3);
  return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0);
}
/** stripes `w` wide every `s`, by their mean where a pixel is wider */
fn stripes(x: f32, s: f32, w: f32, f: f32) -> f32 {
  let m = x - s * floor(x / s);
  return mix(max(band(m, 0.0, w, f), band(m, s, s + w, f)), w / s, smoothstep(0.4, 1.0, f / s));
}

/** a lamp's light over the way from it to p, before what faces it: its beam, its fall */
fn lampAt(i: i32, p: vec3f) -> f32 {
  let d = p - u.lamps[i].xyz;
  let r2 = dot(d, d);
  let R2 = u.lamps[0].w * u.lamps[0].w;
  return smoothstep(u.k.y, u.k.z, dot(d, u.along.xyz) * inverseSqrt(max(r2, 1.0))) * R2 / (r2 + R2);
}
/** how near the way from p (in the hull's frame) along d comes to an ellipsoid, 1 on its skin; past it or behind: far */
fn past(p: vec3f, d: vec3f, c: vec3f, r: vec3f) -> f32 {
  let o = (p - c) / r;
  let e = d / r;
  let t = max(-dot(o, e) / max(dot(e, e), 1e-9), 0.0);
  let q = o + e * t;
  return dot(q, q);
}
/** the light that passes the craft on its way from lamp i to p, 0 … 1 */
fn unshaded(i: i32, p: vec3f) -> f32 {
  if (u.hull[0].w < 0.5) { return 1.0; }
  // (its shadow lies ahead of it, in the strip its span has as the beams open)
  let o = p - u.hull[0].xyz;
  let ahead = dot(o, u.along.xyz);
  if (ahead < -30.0 || abs(dot(o, u.right.xyz)) > 30.0 + 0.3 * ahead) { return 1.0; }
  let m = mat3x3f(u.hull[1].xyz, u.hull[2].xyz, u.hull[3].xyz);
  let q = (p - u.hull[0].xyz) * m;
  let d = (u.lamps[i].xyz - p) * m;
  // (its fuselage, its wing, its fin)
  let f = past(q, d, vec3f(0.0, 3.1, -1.0), vec3f(2.9, 2.9, 18.0));
  let w = past(q, d, vec3f(0.0, 1.1, -8.0), vec3f(11.8, 0.55, 6.5));
  let v = past(q, d, vec3f(0.0, 9.0, -14.5), vec3f(0.5, 5.2, 3.6));
  return smoothstep(0.75, 1.3, min(f, min(w, v)));
}

@fragment
fn fs(in: VO) -> @location(0) vec4f {
  let px = vec2i(min(in.uv * u.size.xy, u.size.xy - 1.0));
  let z = depth[u32(px.y) * u32(u.size.x) + u32(px.x)] * u.at.w;
  let n = vec2f(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0);
  let rd = normalize(vec3f(n * u.size.zw, 1.0));
  var o = vec3f(0.0);

  // ---- what they light: the runway, the land about it
  if (z > 0.0 && z < 9000.0) {
    let p = rd * z;
    let q = p - u.at.xyz;
    let a = dot(q, u.along.xyz);
    let c = dot(q, u.right.xyz);
    if (a > -40.0 && a < 4500.0 && abs(c) < 0.75 * (a + 200.0)) {
      // (the Earth falls away under its frame's plane)
      let h = dot(q, u.up.xyz) + (a * a + c * c) / 1.2742e7;
      let tall = smoothstep(1.2, 3.0, h);
      var e = 0.0;
      for (var i = 0; i < 2; i++) {
        let b = lampAt(i, p);
        if (b < 0.002) { continue; }
        let l = normalize(u.lamps[i].xyz - p);
        // (they stand low: flat ground takes little of them, its roughness more; what stands up to them most)
        let k = mix(0.3 + 0.7 * max(dot(u.up.xyz, l), 0.0), max(0.5 - 0.5 * dot(l, rd), 0.0), tall);
        e += b * k * unshaded(i, p);
      }
      if (e > 0.0) {
        let xy = vec2f(a, c);
        let wide = z * u.size.w * 2.0 / u.size.y;
        let graze = max(abs(dot(rd, u.up.xyz)), 0.004);
        let fA = wide * mix(1.0, 1.0 / graze, abs(dot(rd, u.along.xyz)));
        let fC = wide * mix(1.0, 1.0 / graze, abs(dot(rd, u.right.xyz)));
        let dry = smoothstep(0.35, 0.75, 0.65 * grain(xy, 23.0, fA) + 0.35 * grain(xy, 5.0, fA));
        let blades = 0.62 + 0.5 * grain(xy, 0.35, fA) + 0.26 * grain(xy + 71.0, 1.3, fA);
        var alb = mix(vec3f(0.062, 0.078, 0.034), vec3f(0.15, 0.128, 0.075), dry) * blades;
        // (what grows: its leaves in clumps, dark between them, by its height as by its place)
        let up = vec2f(a + c, 1.7 * h);
        let leaf = 0.25 + 1.1 * grain(up, 2.6, wide) * grain(up + 37.0, 0.7, wide) + 0.25 * grain(up * 0.31, 2.6, wide);
        alb = mix(alb, vec3f(0.05, 0.062, 0.032) * leaf, tall);
        // (the strip and its paint where trace.wgsl runwayShade has them)
        let hw = u.right.w;
        let L = u.along.w;
        let ac = abs(c);
        let am = min(a, L - a);
        let paved = band(a, -60.0, L + 60.0, fA) * band(ac, -1.0, hw + 7.5, fC) * (1.0 - tall);
        var strip = mix(vec3f(0.16), vec3f(0.085), band(ac, -1.0, hw, fC)) * (0.86 + 0.28 * grain(vec2f(a * 0.12, c), 1.6, fC));
        strip *= 1.0 - 0.3 * band(am, 150.0, 1300.0, fA) * band(ac, 2.5, 7.0, fC);
        var m = stripes(ac - 1.8, 3.6, 1.8, fC) * band(ac, 1.8, hw - 3.0, fC) * band(am, 6.0, 36.0, fA);
        m = max(m, stripes(a - 80.0, 60.0, 36.0, fA) * band(c, -0.45, 0.45, fC) * band(a, 80.0, L - 80.0, fA));
        m = max(m, band(ac, hw - 1.4, hw - 0.5, fC) * band(a, 0.0, L, fA));
        m = max(m, band(am, 300.0, 345.0, fA) * band(ac, 6.0, 15.0, fC));
        strip = mix(strip, vec3f(0.72, 0.72, 0.7), m);
        o += mix(alb, strip, paved) * e;
      }
    }
  }

  // ---- their beams in the haze: each by samples spread evenly in angle as its lamp sees the view's way
  let far = select(min(z, HAZE_FAR), HAZE_FAR, z <= 0.0);

  var g = 0.0;
  for (var i = 0; i < 2; i++) {
    let L = u.lamps[i].xyz;
    let t0 = dot(L, rd);
    let D = max(sqrt(max(dot(L, L) - t0 * t0, 0.0)), 8.0);
    let a0 = atan(-t0 / D);
    let a1 = atan((far - t0) / D);
    for (var s = 0; s < STEPS; s++) {
      let th = mix(a0, a1, (f32(s) + 0.5) / f32(STEPS));
      let t = t0 + D * tan(th);
      let p = rd * t;
      let b = lampAt(i, p);
      if (b < 0.002) { continue; }
      // (its way in the frame of the ground: none under it)
      let mu = dot(normalize(p - L), -rd);
      let w = 1.0 + 0.36 - 1.2 * mu;
      let phase = 0.64 / (w * sqrt(w));
      g += b * phase * unshaded(i, p) * (D * D + (t - t0) * (t - t0)) / D * (a1 - a0) / f32(STEPS);
    }
  }
  o += vec3f(0.22 * g * u.lamps[1].w);
  return vec4f(o * XENON * u.up.w, 0.0);
}
