// The near sea's way in and out of the frame (src/sea/near-sea.ts, docs/PLAN-MER-PROCHE-AAA.md): the game's finished opaque image handed
// to it, its image laid back; the sky it mirrors, turned to its axes.
struct NearSeaU {
  // xy the image's size, z metres a unit of the scene's depths, w the light that counts as 1 in the near sea (the image's units)
  size: vec4f,
  // x its share of the image (0: the game's own sea … 1), y z the distances it gives way over [m], w 1 where the lens is under water
  fade: vec4f,
  // the probe's axes (right, up, ahead) on the near sea's (x east, y up, z south), w of the first: the probe's scale
  px: vec4f,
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
  // xy the frame's shift of a part of a pixel [px]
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
  let y = N.up.w + d * way(vec2f(g.xy) + 0.5 + N.jitter.xy).y + d * d / 1.2742e7;
  let sea = marked && abs(y) < 4.0 && depthIn[i] >= marks[i].y * 0.999;
  // (from under the water the game's flat sea is a lid: whatever lies at its level gives way too)
  let lid = N.fade.w > 0.5 && y > -0.6;
  let far = select(d, -1.0, sea || lid || !(d > 0.0) || d > 2.0e5);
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
