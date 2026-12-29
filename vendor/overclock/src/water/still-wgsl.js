// A square of resting water, from its base (flow-wgsl.js `refill`) to what
// materials read. Runs only when the square moves or the water changes.
import {commonWgsl,mudWgsl,noiseWgsl} from './flow-wgsl.js'

export const stillWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var base: texture_2d<f32>;
@group(0) @binding(2) var surfOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var foamOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var flowOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var mipIn: texture_2d<f32>;
@group(0) @binding(6) var mipOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var<uniform> T: Turns;
${noiseWgsl}${commonWgsl}${mudWgsl}
// (What is half-way down a fall is not there: the falling water shows it.)
fn rest(i: vec2i) -> vec4f {
  let r = textureLoad(base, texel(i), 0);
  return vec4f(r.x, select(r.y, 1.1 * NOWHERE, rest_falls(r.w)), r.zw);
}
// Two cells whose levels are farther apart than this have a fall between them.
fn apart() -> f32 { return 1.3 * P.dx + 0.3; }
// Level and depth of a cell; a cell beside water carries its level on (beside
// a fall that of the water at its foot). Without the waves of a sea: how they
// lean, and how deep they make it, each pixel works out (far-sea-wgsl.js).
fn column(i: vec2i) -> vec2f {
  let r = rest(i);
  if (r.y > NOWHERE) { return vec2f(r.y, max(r.y - r.x, 0.001)); }
  var z = 0.0;
  var w = 0.0;
  var low = 1e9;
  var high = -1e9;
  for (var k = 0; k < 9; k++) {
    let q = rest(i + vec2i(k % 3, k / 3) - 1);
    if (q.y > NOWHERE) { z += q.y; w += 1.0; low = min(low, q.y); high = max(high, q.y); }
  }
  if (high - low > apart()) {
    z = 0.0;
    w = 0.0;
    for (var k = 0; k < 9; k++) {
      let q = rest(i + vec2i(k % 3, k / 3) - 1);
      if (q.y > NOWHERE && q.y - low < apart()) { z += q.y; w += 1.0; }
    }
  }
  if (w > 0.0) { return vec2f(z / w, 0.001); }
  return vec2f(r.x, 0.0);
}
// How muddy it is around here: where a river runs into a lake one shades over
// into the other.
fn mud_around(i: vec2i, here: vec4f) -> f32 {
  if (T.any == 0u) { return 0.0; }
  let far = max(i32(round(3.0 / P.dx)), 1);
  var sum = 0.0;
  var all = 0.0;
  for (var k = 0; k < 9; k++) {
    let o = i + far * vec2i(k % 3 - 1, k / 3 - 1);
    let q = select(rest(o), here, k == 4);
    let w = select(0.0, 1.0, rest_body(q.w) > 0u);
    sum += w * mud_here(q, place(o));
    all += w;
  }
  return sum / max(all, 1.0);
}
// The level of the water in q as c sees it: its own where there is none, or
// where a fall lies between them.
fn beside(c: vec2f, q: vec2f) -> f32 { return select(c.x, q.x, q.y > 0.0 && abs(q.x - c.x) < apart()); }
@compute @workgroup_size(8, 8)
fn settle(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  let i = window(t);
  let c = column(i);
  let e = column(i + vec2i(1, 0));
  let west = column(i + vec2i(-1, 0));
  let s = column(i + vec2i(0, 1));
  let n = column(i + vec2i(0, -1));
  let k = 0.5 / P.dx;
  let slope = vec2f(beside(c, e) - beside(c, west), beside(c, s) - beside(c, n)) * k;
  let r = rest(i);
  // (For the mesh; and how hard they break there.)
  let wave = swell_at(t, i);
  let foam = rest_foam(r.w);
  let sea = r.y > NOWHERE && P.sea > 0u && rest_body(r.w) == P.sea;
  textureStore(surfOut, t, vec4f(c.x + wave.x - P.datum, c.y, clamp(slope, vec2f(-1.0), vec2f(1.0))));
  textureStore(foamOut, t, vec4f(foam, 0.5 * foam, stirred_in(select(0.0, surf_silt(wave.w, c.y), sea), mud_around(i, r)),
    // (Below nothing: the water has gone from here, and left it wet.)
    select(0.5 * foam, -1.0, rest_dried(r.w))));
  // (Third: that the waves of a sea run here, for the pixels to add.)
  textureStore(flowOut, t, vec4f(unpack_flow(r.z), select(0.0, 1.0, sea), 0.0));
}
@compute @workgroup_size(8, 8)
fn reduce(@builtin(global_invocation_id) gid: vec3u) {
  let o = vec2i(gid.xy);
  if (any(o >= vec2i(textureDimensions(mipOut)))) { return; }
  var sum = vec4f(0.0);
  var dry = vec4f(0.0);
  var depth = 0.0;
  var weight = 0.0;
  // (Nor does the water above a fall count beside that at its foot.)
  let far = 1.3 * P.dx * f32(P.cells.x) / f32(textureDimensions(mipIn).x) + select(0.3, 1.3, P.sea > 0u);
  var low = 1e9;
  for (var k = 0; k < 4; k++) {
    let q = textureLoad(mipIn, o * 2 + vec2i(k & 1, k >> 1), 0);
    if (q.y > 0.08) { low = min(low, q.x); }
  }
  for (var k = 0; k < 4; k++) {
    let q = textureLoad(mipIn, o * 2 + vec2i(k & 1, k >> 1), 0);
    let w = select(0.0, 1.0, q.y > 0.0 && q.x - low < far);
    sum += q * w;
    dry += 0.25 * q;
    depth += 0.25 * q.y;
    weight += w;
  }
  // (Only where there is no water at all does the ground count.)
  sum = select(dry, sum / max(weight, 1e-3), weight > 0.0);
  textureStore(mipOut, o, vec4f(sum.x, depth, sum.zw));
}
`
