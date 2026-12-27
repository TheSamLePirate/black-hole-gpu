// A launch pad's floodlights on the land about it (docs/PLAN-NAVETTE-HELICOPTERES.md N16; src/launch/flood-renderer.ts): the grass, the
// service roads and the scrub past the mound's foot, by the image's depths — the pad's own parts and the vehicle are lit as they are drawn
// (ship.wgsl padFlood: the same lamps, the same fall). On the camera's axes [m].

struct U {
  size: vec4f,  // the depth's [px]; the field: tan of its half, across, up
  up: vec4f,    // the pad's up; w: how high the eye is over the land about it [m]
  east: vec4f,  // the pad's east; w: metres in a unit of depth
  north: vec4f, // its north; w: a display-referred light in the image's units, as lit as the lamps are

  at: vec4f,    // the pad's middle from the eye; w: how many lamps
  lamps: array<vec4f, 7>,
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> depth: array<f32>;


/** nothing lit farther from the pad's middle than this [m] */
const REACH = 900.0;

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

@fragment
fn fs(in: VO) -> @location(0) vec4f {
  let px = vec2i(min(in.uv * u.size.xy, u.size.xy - 1.0));
  let z = depth[u32(px.y) * u32(u.size.x) + u32(px.x)] * u.east.w;
  if (z <= 0.0) { discard; }
  let n = vec2f(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0);
  let rd = normalize(vec3f(n * u.size.zw, 1.0));
  let p = rd * z;
  let q = p - u.at.xyz;
  if (dot(q, q) > REACH * REACH) { discard; }

  // (its height over the land: the grass flat, what grows higher seen from its side)
  let h = dot(p, u.up.xyz) + u.up.w;
  let tall = smoothstep(1.2, 3.0, h);
  var e = 0.0;
  for (var i = 0; i < i32(u.at.w); i++) {
    let L = u.lamps[i].xyz - p;
    let d2 = dot(L, L);
    let l = L * inverseSqrt(max(d2, 1e-4));
    let c = mix(max(dot(u.up.xyz, l), 0.0), max(0.45 - 0.55 * dot(l, rd), 0.0), tall);
    e += (0.25 * (c + 0.15) + 0.75 * c) * 3600.0 / (d2 + 900.0);
  }
  e *= 1.0 - smoothstep(0.55 * REACH, REACH, length(q));
  let xy = vec2f(dot(q, u.east.xyz), dot(q, u.north.xyz));
  let wide = z * u.size.w * 2.0 / u.size.y / max(abs(dot(rd, u.up.xyz)), 0.08);
  // mown grass, drier in patches, the sand under it
  let dry = smoothstep(0.35, 0.75, 0.65 * grain(xy, 23.0, wide) + 0.35 * grain(xy, 5.0, wide));
  let blades = 0.62 + 0.5 * grain(xy, 0.35, wide) + 0.26 * grain(xy + 71.0, 1.3, wide);
  let grass = mix(vec3f(0.062, 0.078, 0.034), vec3f(0.15, 0.128, 0.075), dry) * blades;
  let albedo = mix(grass, vec3f(0.07, 0.078, 0.05), tall);
  // (as ship.wgsl's: display-referred, 0.26 × 2)
  return vec4f(albedo * vec3f(1.0, 0.94, 0.84) * (0.52 * e * u.north.w), 0.0);
}
