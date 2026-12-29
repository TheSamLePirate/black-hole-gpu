// The near sea's way in and out of the frame (src/sea/near-sea.ts, docs/PLAN-MER-PROCHE-AAA.md): the game's finished opaque image handed
// to it, its image laid back; the sky it mirrors, turned to its axes.
struct NearSeaU {
  // xy the image's size, z metres a unit of the scene's depths, w the light that counts as 1 in the near sea (the image's units)
  size: vec4f,
  // x its share of the image (0: the game's own sea … 1), y z the distances it gives way over [m], w 1 where the lens is under water
  fade: vec4f,
  // the probe's axes (right, up, ahead) on the near sea's (x east, y up, z south), w of the first: the probe's scale
  px: vec4f,
  // (w: 1 the tide off its mean level, its shore lies on any ground — a marsh, a road, a flat —: the game's own, no beach of ours)
  py: vec4f,
  pz: vec4f,
  // the camera's axes (right, up, ahead) on the near sea's, the first two times the half-view's tangents; w: its place
  right: vec4f,
  up: vec4f,
  ahead: vec4f,
  // the frame before's: its place from this one's [m] in w, its axes over the same tangents
  wasRight: vec4f,
  wasUp: vec4f,
  wasAhead: vec4f,
  // xy the frame's shift of a part of a pixel [px], zw the shore map's corner [m]
  jitter: vec4f,
}
fn way(p: vec2f) -> vec3f {
  let q = p / N.size.xy * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  return normalize(N.ahead.xyz + N.right.xyz * q.x + N.up.xyz * q.y);
}
@group(0) @binding(0) var<uniform> N: NearSeaU;
@group(0) @binding(1) var img: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> marks: array<vec2f>;
@group(0) @binding(3) var<storage, read> depthIn: array<f32>;
@group(0) @binding(4) var sceneOut: texture_storage_2d<rgba32float, write>;
// the way to the shore over cells of 4 m (near-coast.ts signed) [m]: over nothing at sea, under it on land; y how much of a rock's it is
@group(0) @binding(13) var shore: texture_2d<f32>;
const SHORE_CELL = 4.0;
/** the game's sand gives way to the near sea's between these [m to the shore] */
const STRAND = vec2f(-9.0, -3.0);
fn toShore(p: vec2f) -> vec2f {
  let side = vec2i(textureDimensions(shore));
  let u = clamp((p - N.jitter.zw) / SHORE_CELL - 0.5, vec2f(0.0), vec2f(side) - 1.001);
  let i = vec2i(u);
  let f = u - vec2f(i);
  let a = mix(textureLoad(shore, i, 0).rg, textureLoad(shore, i + vec2i(1, 0), 0).rg, f.x);
  let s = mix(a, mix(textureLoad(shore, i + vec2i(0, 1), 0).rg, textureLoad(shore, i + vec2i(1, 1), 0).rg, f.x), f.y);
  return vec2f(s.x, max(s.y, N.py.w));
}

// The scene for the near sea: its light, and how far it lies [m] — −1 where the game drew its own water at the sea's level (trace.wgsl
// rasterMark: 4 × RASTER_MARK and over once shaded; RASTER_WATER, −8 to −5, before) or nothing.
@compute @workgroup_size(8, 8)
fn sceneIn(@builtin(global_invocation_id) g: vec3u) {
  let W = u32(N.size.x);
  if (g.x >= W || g.y >= u32(N.size.y)) { return; }
  let i = g.y * W + g.x;
  let m = marks[i].x;
  let d = depthIn[i] * N.size.z;
  // (a vessel drawn over the game's sea keeps the sea's mark: its own depth, nearer than the sea's, tells)
  let marked = m > 3.5e30 || (m <= -5.0 && m > -8.0);
  let w = way(vec2f(g.xy) + 0.5 + N.jitter.xy);
  let y = N.up.w + d * w.y + d * d / 1.2742e7;
  // (the ground itself, nothing drawn before it: its own depth — or, far off at a grazing eye, the row's below, metres nearer: the two are
  // not read at the same point of the pixel, and a far beach was hatched)
  let own = min(marks[i].y, select(marks[i].y, marks[min(i + W, arrayLength(&marks) - 1u)].y, d > 60.0));
  let bare = depthIn[i] >= own * 0.999;
  // (a lake's, a river's behind the shore: the game's)
  let s = toShore(vec2f(N.right.w, N.ahead.w) + d * w.xz);
  // (and what the game left to it unshaded, black, a puddle some way up the shore: its bed there)
  let left = marked && bare && all(textureLoad(img, vec2i(g.xy), 0).rgb == vec3f(0.0));
  let sea = marked && abs(y) < 4.0 && bare && (s.x > STRAND.x || d > 900.0 || left);
  // (from under the water the game's flat sea is a lid: whatever lies at its level gives way too)
  // (and all the game drew of the Earth itself, whose ground ends at the sea's level: only what was drawn over it stays, a hull, a diver)
  let lid = N.fade.w > 0.5 && (y > -0.6 || bare);
  // (the game's ground beyond the shore, flat at the sea's level: the bed lies under it; from STRAND on land to the water the two sands
  // pass into one another — sceneOutMain)
  // (a rock's: the game's own, down to the water; only its flat sheet at the sea's level gives way)
  let strand = d < 900.0 && y < mix(3.0, 0.25, s.y) && bare && s.x > mix(STRAND.x, -2.0, s.y);
  let far = select(d, -1.0, sea || lid || strand || !(d > 0.0) || d > 2.0e5);
  let c = textureLoad(img, vec2i(g.xy), 0).rgb / N.size.w;
  textureStore(sceneOut, g.xy, vec4f(clamp(c, vec3f(0.0), vec3f(6.0e4)), far));
}

@group(0) @binding(5) var near: texture_2d<f32>;
@group(0) @binding(6) var was: texture_2d<f32>;
@group(0) @binding(7) var imgOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(8) var<storage, read_write> depthOut: array<f32>;
@group(0) @binding(12) var motionOut: texture_storage_2d<rgba16float, write>;

// Its image over the game's: whole near the eye, the game's own sea past `fade`; the scene's depths follow the water.
@compute @workgroup_size(8, 8)
fn sceneOutMain(@builtin(global_invocation_id) g: vec3u) {
  let W = u32(N.size.x);
  if (g.x >= W || g.y >= u32(N.size.y)) { return; }
  let i = g.y * W + g.x;
  let a = textureLoad(was, vec2i(g.xy), 0);
  let b = textureLoad(near, vec2i(g.xy), 0);
  let under = N.fade.w > 0.5;
  // (nothing there: the open sky, seen through its spray — the game's own light when none)
  let far = select(smoothstep(N.fade.y, N.fade.z, b.w), 0.0, b.w <= 0.0 || under);
  var k = N.fade.x * (1.0 - far);
  if (!under && b.w > 0.0 && b.w < 900.0) {
    let w = way(vec2f(g.xy) + 0.5 + N.jitter.xy);
    let s = toShore(vec2f(N.right.w, N.ahead.w) + b.w * w.xz);
    let left = a.w < 0.0 && all(a.rgb == vec3f(0.0));
    k *= select(max(smoothstep(STRAND.x, STRAND.y, s.x), s.y), 1.0, left);
  }
  let bad = any((bitcast<vec4u>(b) & vec4u(0x7f800000u)) == vec4u(0x7f800000u));
  if (bad) { k = 0.0; }
  textureStore(imgOut, g.xy, vec4f(min(mix(a.rgb, b.rgb, k) * N.size.w, vec3f(6.0e4)), 1.0));
  // The water moves: its pixels taken whole, some of a frame before under them where that place was (post.wgsl meshMotion: z a moving
  // surface's, w its share of this frame — craftAlpha), or the histories would draw its foam out into smears.
  let water = k > 0.02 && (a.w < 0.0 || under || b.w < a.w * 0.998 - 0.02);
  if (water) {
    let there = way(vec2f(g.xy) + 0.5 + N.jitter.xy) * select(2.0e4, b.w, b.w > 0.0) + vec3f(N.wasRight.w, N.wasUp.w, N.wasAhead.w);
    let z = max(dot(there, N.wasAhead.xyz), 1.0e-3);
    let q = vec2f(dot(there, N.wasRight.xyz), dot(there, N.wasUp.xyz)) / z;
    let before = (q * vec2f(0.5, -0.5) + 0.5) * N.size.xy;
    textureStore(motionOut, g.xy, vec4f(vec2f(g.xy) + 0.5 + N.jitter.xy - before, 1.0, 0.65));
  }
  if (k > 0.5 && b.w > 0.0) {
    let d = b.w / N.size.z;
    if (a.w < 0.0 || d < depthOut[i]) { depthOut[i] = d; }
  }
}

// What the near sea's own sand goes by: the game's beach beside the shore, as lit — its mean colour, the share of the samples that were
// beach —, the sky's light on level ground (both in the near sea's units), and the rocks' colour above the water, as the first.
@group(0) @binding(14) var<storage, read_write> beach: array<vec4f, 3>;
@group(0) @binding(15) var sky: texture_2d<f32>;
@compute @workgroup_size(1)
fn beachIn() {
  let W = u32(N.size.x);
  let size = vec2u(N.size.xy);
  var sum = vec4f(0.0);
  var cliff = vec4f(0.0);
  for (var j = 0u; j < 40u; j++) {
    for (var i = 0u; i < 64u; i++) {
      let p = (vec2u(2u * i + 1u, 2u * j + 1u) * size) / vec2u(128u, 80u);
      let n = p.y * W + p.x;
      let d = depthIn[n] * N.size.z;
      if (!(d > 0.5) || d > 160.0 || marks[n].x > 3.5e30 || depthIn[n] < marks[n].y * 0.999) { continue; }
      let w = way(vec2f(p) + 0.5);
      let y = N.up.w + d * w.y;
      let s = toShore(vec2f(N.right.w, N.ahead.w) + d * w.xz);
      let c = vec4f(min(textureLoad(img, p, 0).rgb / N.size.w, vec3f(8.0)), 1.0);
      if (s.y > 0.6 && N.py.w < 0.5 && y > 0.4 && y < 9.0 && s.x > -22.0) { cliff += c; }
      if (y < 0.2 || y > 5.0 || s.x > -8.0 || s.x < -26.0 || (s.y > 0.3 && N.py.w < 0.5)) { continue; }
      sum += c;
    }
  }
  var E = vec3f(0.0);
  for (var j = 8u; j < 16u; j++) {
    let lat = ((f32(j) + 0.5) / 16.0 - 0.5) * 3.14159265359;
    let a = sin(lat) * cos(lat) * (3.14159265359 / 16.0) * (6.28318530718 / 32.0);
    for (var i = 0u; i < 32u; i++) { E += textureLoad(sky, vec2u(i * 4u + 2u, j * 4u + 2u), 0).rgb * a; }
  }
  beach[0] = vec4f(sum.rgb / max(sum.w, 1.0), sum.w / 2560.0);
  beach[1] = vec4f(E, 1.0);
  beach[2] = vec4f(cliff.rgb / max(cliff.w, 1.0), cliff.w / 2560.0);
}

@group(0) @binding(9) var probe: texture_2d<f32>;
@group(0) @binding(10) var probeSamp: sampler;
@group(0) @binding(11) var skyOut: texture_storage_2d<rgba16float, write>;

// The light probe (the ship's envSpec: equirect on the probe's axes) on the near sea's axes, as Three reads an equirect image: the
// column from atan2(z, x), the zenith in its last row.
@compute @workgroup_size(8, 8)
fn skyIn(@builtin(global_invocation_id) g: vec3u) {
  let size = vec2f(textureDimensions(skyOut));
  if (any(vec2f(g.xy) >= size)) { return; }
  let uv = (vec2f(g.xy) + 0.5) / size;
  let lon = (uv.x - 0.5) * 6.28318530718;
  let lat = (uv.y - 0.5) * 3.14159265359;
  let d = vec3f(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  let c = vec3f(dot(d, N.px.xyz), dot(d, N.py.xyz), dot(d, N.pz.xyz));
  let u = atan2(c.x, c.z) / 6.28318530718 + 0.5;
  let v = acos(clamp(c.y, -1.0, 1.0)) / 3.14159265359;
  let L = textureSampleLevel(probe, probeSamp, vec2f(u, v), 0.0).rgb / N.px.w;
  textureStore(skyOut, g.xy, vec4f(clamp(L, vec3f(0.0), vec3f(400.0)), 1.0));
}
