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
  // (w: the haze's and the fog's extinction [1/m])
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
  // white water as lit (near sea's units), w the clock [s]; the ships under way about it: xy their middle, zw their bow's way [the near
  // sea's x, z], then their speed [m/s], length and beam [m] (0: none)
  white: vec4f,
  ships: array<vec4f, 16>,
  // x how much of the sky is overcast (0 … 1), y the rain (0 … 1), z how steeply one of its pixels gives way to the next where its image is smaller
  // (1: as straight as they lie — a glint then spreads over two of them), w 1 where the game's sea is its flat ground, unmarked (sea/world.ts flat)
  cloud: vec4f,
  // xyz the way to the Sun, w 1 where some craft shade the sea; xyz the share of the light their shadow leaves it, w what a metre of the water keeps
  // of green light
  sun: vec4f,
  shade: vec4f,
  // x what gives the clouds' own image (skyClouds) its light in the near sea's units; 0: none
  deck: vec4f,
}
fn grain(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let q = vec4u(vec4i(vec2i(i), vec2i(i) + 1) + 65536);
  let h = fract(vec4f((vec4u(q.x, q.z, q.x, q.z) * 0x27d4eb2du) ^ (vec4u(q.y, q.y, q.w, q.w) * 0x165667b1u)) * vec4f(2.3283064e-10) * 977.0);
  return mix(mix(h.x, h.y, u.x), mix(h.z, h.w, u.x), u.y);
}
// The white water of the ships under way at a place: the bow's, along the hull, and the lane astern (trace.wgsl seaWake's figures: the
// game's own sea has them; the near sea's solver, 64 m about the eye, does not know of a ship farther off).
fn shipFoam(p: vec2f, foot: f32) -> f32 {
  var foam = 0.0;
  for (var i = 0u; i < 8u; i++) {
    let A = N.ships[2u * i];
    let B = N.ships[2u * i + 1u];
    if (B.y <= 0.0) { continue; }
    let L = B.y;
    let beam = B.z;
    let rel = p - (A.xy + A.zw * (0.5 * L));
    let x = -dot(rel, A.zw);
    let c = dot(rel, vec2f(-A.w, A.z));
    let y = abs(c);
    if (x < -0.05 * L || x > 5.0 * L + 200.0 || y > 0.3 * max(x, 0.0) + 2.0 * beam + 12.0) { continue; }
    let churn = smoothstep(1.0, 5.0, B.x) * (0.7 + 0.3 * smoothstep(15.0, 80.0, L));
    // (a lace that stands on the water, drawn out along the course; its mean where the pixel no longer has it)
    let q = vec2f(dot(p, A.zw), c);
    let lace = 0.6 * grain(q * vec2f(0.24, 0.8) + N.white.w * 0.05) + 0.4 * grain(q * vec2f(0.9, 2.3) - N.white.w * 0.11);
    let fine = smoothstep(1.6, 0.4, foot);
    // (the waterline: a hull fine at its bow, full from a fifth of its length)
    let hull = 0.5 * beam * smoothstep(-0.02, 0.22, x / L);
    let along = smoothstep(-0.01, 0.02, x / L) * smoothstep(1.02, 0.9, x / L);
    let out = 0.05 * x + 0.8 + 0.12 * B.x;
    let bow = along * smoothstep(hull + out, hull, y) * (0.35 + 0.65 * smoothstep(0.5 * L, 0.03 * L, x));
    // (the crest the bow throws, drawn away from the hull)
    let arm = 0.5 * beam * 0.35 + 0.24 * x;
    let crest = smoothstep(1.4 + 0.035 * x, 0.0, abs(y - arm)) * smoothstep(0.0, 0.05 * L, x) * smoothstep(1.1 * L, 0.2 * L, x);
    let xs = x - 0.96 * L;
    let xw = max(xs, 0.0);
    let w = 0.55 * beam * sqrt(1.0 + xw / (4.0 * beam));
    let lane = smoothstep(-2.0, 3.0, xs) * smoothstep(w, 0.4 * w, y) * exp(-xw / (3.0 * L + 80.0));
    let much = churn * max(max(0.95 * bow, 0.55 * crest), 0.9 * lane);
    foam = max(foam, mix(0.7 * much, smoothstep(0.98 - 0.85 * much, 1.2 - 0.6 * much, lace), fine) * smoothstep(0.0, 0.08, much));
  }
  return clamp(foam, 0.0, 1.0);
}
fn way(p: vec2f) -> vec3f {
  let q = p / N.size.xy * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  return normalize(N.ahead.xyz + N.right.xyz * q.x + N.up.xyz * q.y);
}
@group(0) @binding(0) var<uniform> N: NearSeaU;
// (the scene as the near sea has it where it works on a smaller image than the game's: sceneSmall)
@group(0) @binding(16) var small: texture_2d<f32>;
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
const CABIN = 0.02;
@compute @workgroup_size(8, 8)
fn sceneIn(@builtin(global_invocation_id) g: vec3u) {
  let W = u32(N.size.x);
  if (g.x >= W || g.y >= u32(N.size.y)) { return; }
  // (the first row and the first column take their neighbour's distance: the game reads its own at a point jittered by up to half a pixel,
  // and a read at −1 gives the last row's — 30 Dec 2026: open sea 190 m off said 29 m there, the water mirrored a cliff over the image's
  // upper edge, a striped slab one image in four)
  let e = max(g.xy, vec2u(1u));
  let i = e.y * W + e.x;
  let m = marks[i].x;
  let d = depthIn[i] * N.size.z;
  // (a vessel drawn over the game's sea keeps the sea's mark: its own depth, nearer than the sea's, tells)
  var marked = m > 3.5e30 || (m <= -5.0 && m > -8.0);
  let w = way(vec2f(e) + 0.5 + N.jitter.xy);
  let y = N.up.w + d * w.y + d * d / 1.2742e7;
  // (the ground itself, nothing drawn before it: its own depth — or, far off at a grazing eye, the row's below, metres nearer: the two are
  // not read at the same point of the pixel, and a far beach was hatched)
  let own = min(marks[i].y, select(marks[i].y, marks[min(i + W, arrayLength(&marks) - 1u)].y, d > 60.0));
  let bare = depthIn[i] >= own * 0.999;
  if (N.cloud.w > 0.5) { marked = bare && d > 0.0 && abs(y) < 0.3 + 0.001 * d; }
  // (a lake's, a river's behind the shore: the game's)
  let s = toShore(vec2f(N.right.w, N.ahead.w) + d * w.xz);
  // (and what the game left to it unshaded, black, a puddle some way up the shore: its bed there)
  let left = marked && bare && all(textureLoad(img, vec2i(g.xy), 0).rgb == vec3f(0.0));
  // (far off the game's own mark is enough; a world without one has only its flat ground there, a beach's as well as the sea's, and the height read
  // that far trembles by half a metre: pools of sand came and went on Edmunds' beach, image after image — Sam, 30 Dec 2026. There the shore says)
  let sea = marked && abs(y) < 4.0 && bare && (s.x > STRAND.x || (d > 900.0 && N.cloud.w < 0.5) || left);
  // (from under the water the game's flat sea is a lid: whatever lies at its level gives way too)
  // (and all the game drew of the Earth itself, whose ground ends at the sea's level: only what was drawn over it stays, a hull, a diver)
  let lid = N.fade.w > 0.5 && (y > -0.6 || bare);
  // (the game's ground beyond the shore, flat at the sea's level: the bed lies under it; from STRAND on land to the water the two sands
  // pass into one another — sceneOutMain)
  // (a rock's: the game's own, down to the water; only its flat sheet at the sea's level gives way)
  let strand = d < 900.0 && y < mix(3.0, 0.25, s.y) && bare && s.x > mix(STRAND.x, -2.0, s.y);
  // (the inside of the craft one sits in, at the eye — ship.wgsl CABIN_AT —: never water)
  let far = select(d, -1.0, (sea || lid || strand || !(d > 0.0) || d > 2.0e5) && !(d > 0.0 && d < CABIN));
  let c = textureLoad(img, vec2i(g.xy), 0).rgb / N.size.w;
  textureStore(sceneOut, g.xy, vec4f(clamp(c, vec3f(0.0), vec3f(6.0e4)), far));
}

@group(0) @binding(15) var sky: texture_2d<f32>;
// the sky as the near sea has it (skyIn), towards a direction of its axes
fn skySeen(d: vec3f) -> vec3f {
  let size = vec2f(textureDimensions(sky));
  let uv = vec2f(atan2(d.z, d.x) / 6.28318530718 + 0.5, asin(clamp(normalize(d).y, -1.0, 1.0)) / 3.14159265359 + 0.5);
  // (between its texels, 3° wide: read whole they stood as upright bands in the fog; it closes on itself round the horizon)
  let q = uv * size - 0.5;
  let i = vec2i(floor(q));
  let f = q - floor(q);
  let W = i32(size.x);
  let x0 = (i.x + W) % W;
  let x1 = (i.x + 1 + W) % W;
  let y0 = clamp(i.y, 0, i32(size.y) - 1);
  let y1 = clamp(i.y + 1, 0, i32(size.y) - 1);
  let low = mix(textureLoad(sky, vec2i(x0, y0), 0).rgb, textureLoad(sky, vec2i(x1, y0), 0).rgb, f.x);
  let high = mix(textureLoad(sky, vec2i(x0, y1), 0).rgb, textureLoad(sky, vec2i(x1, y1), 0).rgb, f.x);
  return mix(low, high, f.y);
}
@group(0) @binding(5) var near: texture_2d<f32>;
@group(0) @binding(6) var was: texture_2d<f32>;
@group(0) @binding(7) var imgOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(8) var<storage, read_write> depthOut: array<f32>;
@group(0) @binding(12) var motionOut: texture_storage_2d<rgba16float, write>;

// The scene for a near sea drawn smaller than the image: of each of its pixels the game's nearest one, not a mean (a distance is one thing's).
@compute @workgroup_size(8, 8)
fn sceneSmall(@builtin(global_invocation_id) g: vec3u) {
  let L = textureDimensions(sceneOut);
  if (any(g.xy >= L)) { return; }
  textureStore(sceneOut, g.xy, textureLoad(was, vec2i((vec2f(g.xy) + 0.5) * N.size.xy / vec2f(L)), 0));
}
fn alike(a: f32, b: f32) -> f32 {
  if ((a <= 0.0) != (b <= 0.0)) { return 0.0; }
  let off = (a - b) / (0.03 * max(a, b) + 0.12);
  return 1.0 / (1.0 + off * off);
}
// The near sea at a pixel of the image. Smaller than it: between its four pixels about, those that saw the same thing of the scene as this
// one does — the water's edge on a hull or a rock stays the game's —, and of them those at the distance of the nearest. Where nothing lies
// before the scene, the scene's own fineness goes back on (what the four have of it is taken off, what the spray veils stays).
fn nearAt(g: vec2u, a: vec4f) -> vec4f {
  let L = textureDimensions(near);
  if (L.x == u32(N.size.x)) { return textureLoad(near, vec2i(g), 0); }
  let p = (vec2f(g) + 0.5) * vec2f(L) / N.size.xy - 0.5;
  let f = clamp((fract(p) - 0.5) * max(N.cloud.z, 1.0) + 0.5, vec2f(0.0), vec2f(1.0));
  var b: array<vec4f, 4>;
  var s: array<vec4f, 4>;
  var w: array<f32, 4>;
  var best = 0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let q = clamp(vec2i(floor(p)) + o, vec2i(0), vec2i(L) - 1);
    b[k] = textureLoad(near, q, 0);
    s[k] = textureLoad(small, q, 0);
    let share = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    w[k] = (share + 1.0e-3) * (alike(a.w, s[k].w) + 1.0e-4);
    if (w[k] > w[best]) { best = k; }
  }
  var sum = vec4f(0.0);
  var scene = vec3f(0.0);
  var all = 0.0;
  for (var k = 0; k < 4; k++) {
    let v = w[k] * (alike(b[best].w, b[k].w) + 1.0e-4);
    sum += v * b[k];
    scene += v * s[k].rgb;
    all += v;
  }
  sum /= all;
  let far = select(sum.w, b[best].w, b[best].w <= 0.0);
  if (far <= 0.0 || (a.w > 0.0 && far >= a.w * 0.97 - 0.05)) { return vec4f(max(sum.rgb + a.rgb - scene / all, vec3f(0.0)), a.w); }
  return vec4f(sum.rgb, far);
}

@group(0) @binding(17) var shadows: texture_2d<f32>;
// How much of the Sun a craft keeps from the water at a place [m from the eye, y over the sea at rest]: its shadow on that sheet, read where the Sun's
// way through the wave meets it — so the shadow bends over the waves. Its edge a hand wide.
fn inShadow(p: vec3f, y: f32) -> f32 {
  let q = p - N.sun.xyz * (y / max(N.sun.y, 0.03));
  let z = dot(q, N.ahead.xyz);
  if (z < 0.1) { return 0.0; }
  let tans = vec2f(length(N.right.xyz), length(N.up.xyz));
  let size = vec2f(textureDimensions(shadows));
  let at = (vec2f(dot(q, N.right.xyz), dot(q, N.up.xyz)) / (tans * tans * z) * vec2f(0.5, -0.5) + 0.5) * size;
  let wide = clamp(0.07 * size.y / (2.0 * tans.y * z), 0.6, 8.0);
  var sum = 0.0;
  for (var k = 0; k < 8; k++) {
    let a = 2.399963 * (f32(k) + 0.5);
    let c = vec2i(floor(at + wide * sqrt((f32(k) + 0.5) / 8.0) * vec2f(cos(a), sin(a))));
    if (all(c >= vec2i(0)) && all(c < vec2i(size))) { sum += textureLoad(shadows, c, 0).r; }
  }
  return sum / 8.0;
}

@group(0) @binding(18) var looks: texture_2d<u32>;
// The metres of water at a pixel over what lies under it (vendor/overclock picture-wgsl.js pack_look); 0: none.
fn waterDepth(g: vec2u) -> f32 {
  let L = textureDimensions(looks);
  let q = textureLoad(looks, min(vec2u((vec2f(g) + 0.5) * vec2f(L) / N.size.xy), L - 1u), 0);
  return select(0.0, exp2(-10.0 + 18.0 * f32((q.y >> 8u) & 16383u) / 16383.0), q.w != 0u);
}
/** How far to its side a ray that comes in the way `h` (its level part) goes on under the water, for each metre down. */
fn bent(h: vec2f) -> vec2f {
  let k = h / 1.333;
  return k / sqrt(max(1.0 - dot(k, k), 0.05));
}

// Its image over the game's: whole near the eye, the game's own sea past `fade`; the scene's depths follow the water.
@compute @workgroup_size(8, 8)
fn sceneOutMain(@builtin(global_invocation_id) g: vec3u) {
  let W = u32(N.size.x);
  if (g.x >= W || g.y >= u32(N.size.y)) { return; }
  let i = g.y * W + g.x;
  let a = textureLoad(was, vec2i(g.xy), 0);
  // (the cabin's own light, distance and motion stay)
  if (a.w > 0.0 && a.w < CABIN) { return; }
  let b = nearAt(g.xy, a);
  let under = N.fade.w > 0.5;
  // (nothing there: the open sky, seen through its spray — the game's own light when none)
  let far = select(smoothstep(N.fade.y, N.fade.z, b.w), 0.0, b.w <= 0.0 || under);
  var k = N.fade.x * (1.0 - far);
  if (!under && b.w > 0.0 && b.w < 900.0) {
    let w = way(vec2f(g.xy) + 0.5 + N.jitter.xy);
    let s = toShore(vec2f(N.right.w, N.ahead.w) + b.w * w.xz);
    let left = a.w < 0.0 && all(a.rgb == vec3f(0.0));
    // (from where sceneIn leaves the strand to it: a beach a little steep, a fifth of a rock's, had a fifth of ours cut off along a line of 4 m
    // steps, 30 Dec 2026)
    let from_ = mix(STRAND.x, -2.0, s.y);
    k *= select(max(smoothstep(from_, from_ + mix(STRAND.y - STRAND.x, 0.5, s.y), s.x), smoothstep(0.55, 0.9, s.y)), 1.0, left);
  }
  var seen = b.rgb;
  if (N.ships[1].y > 0.0 && b.w > 0.0 && b.w < 1500.0 && !under && (a.w < 0.0 || b.w < a.w * 0.998 - 0.02)) {
    let w = way(vec2f(g.xy) + 0.5 + N.jitter.xy);
    let foot = b.w * length(N.up.xyz) * 2.0 / N.size.y;
    seen = mix(seen, N.white.rgb, 0.92 * shipFoam(vec2f(N.right.w, N.ahead.w) + b.w * w.xz, foot));
  }
  if (N.sun.w > 0.5 && b.w > 0.0 && b.w < 1500.0 && !under && (a.w < 0.0 || b.w < a.w * 0.998 - 0.02)) {
    let w = way(vec2f(g.xy) + 0.5 + N.jitter.xy);
    let y = N.up.w + b.w * w.y + b.w * b.w / 1.2742e7;
    // (the shadow lies where the light that is seen comes from: on the bed where that shows through — the eye's way bent down to it, the Sun's back
    // up from there —, on the surface in deep water and on foam, which is white where water this deep has no red left. One of them: the surface's
    // and the bed's laid over each other were two helicopters side by side — Sam, 30 Dec 2026)
    let deep = waterDepth(g.xy);
    let veiled = smoothstep(0.10, 0.34, seen.r / max(N.white.r, 1.0e-4)) * smoothstep(0.3, 1.0, deep);
    let over = deep * exp(-2.4 * N.shade.w * deep) * (1.0 - veiled) * (bent(w.xz) + bent(N.sun.xz));
    let dark = inShadow(b.w * w + vec3f(over.x, 0.0, over.y), y);
    if (dark > 0.0) {
      // (what it mirrors of the sky stays; the light from within it, its foam and the Sun's glints go)
      let sky_ = skySeen(vec3f(w.x, max(-w.y, 0.05), w.z)) * (0.02 + 0.98 * pow(1.0 - min(max(-w.y, 0.0) + 0.12, 1.0), 5.0));
      let own = min(max(seen - sky_, vec3f(0.0)), N.white.rgb) * N.shade.rgb;
      seen = mix(seen, min(seen, sky_) + own, dark);
    }
  }
  // (from under the water: the shadow on the bed, less of it through more water)
  if (N.sun.w > 0.5 && under && b.w > 0.0 && b.w < 300.0) {
    let w = way(vec2f(g.xy) + 0.5 + N.jitter.xy);
    let deep = -(N.up.w + b.w * w.y);
    if (deep > 0.3) {
      let over = deep * bent(N.sun.xz);
      let dark = inShadow(b.w * w + vec3f(over.x, deep, over.y), 0.0) * exp(-N.shade.w * b.w);
      seen *= mix(vec3f(1.0), N.shade.rgb, dark);
    }
  }
  // (the haze and the fog between: the horizon's own light, the way it is looked at)
  // (its water's alone: the scene's own pixels, clouds among them, have the game's air already)
  if (N.pz.w > 0.0 && b.w > 0.0 && !under && (a.w < 0.0 || b.w < a.w * 0.998 - 0.02)) {
    let w = way(vec2f(g.xy) + 0.5 + N.jitter.xy);
    // (the probe's texels are few and noisy: nine of them along the horizon, the middle ones the most)
    var hz = vec3f(0.0);
    for (var q = -4; q <= 4; q++) {
      let t = 0.25 * f32(q);
      hz += (5.0 - abs(f32(q))) / 25.0 * skySeen(vec3f(w.x * cos(t) - w.z * sin(t), 0.06, w.x * sin(t) + w.z * cos(t)));
    }
    seen = mix(hz, seen, exp(-N.pz.w * b.w));
  }
  let bad = any((bitcast<vec4u>(b) & vec4u(0x7f800000u)) == vec4u(0x7f800000u));
  if (bad) { k = 0.0; }
  textureStore(imgOut, g.xy, vec4f(min(mix(a.rgb, seen, k) * N.size.w, vec3f(6.0e4)), 1.0));
  // The water moves: its pixels taken whole, some of a frame before under them where that place was (post.wgsl meshMotion: z a moving
  // surface's, w its share of this frame — craftAlpha), or the histories would draw its foam out into smears.
  // (the open sky with none of its spray before it: the game's own, its history kept — the whole sky was told to move as the water does)
  let bare = b.w <= 0.0 && all(abs(seen - a.rgb) <= 0.02 * a.rgb + 1.0e-4);
  let water = k > 0.02 && !bare && (a.w < 0.0 || under || b.w < a.w * 0.998 - 0.02);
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
@group(0) @binding(14) var<storage, read_write> beach: array<vec4f, 4>;
@compute @workgroup_size(1)
fn beachIn() {
  let W = u32(N.size.x);
  let size = vec2u(N.size.xy);
  var sum = vec4f(0.0);
  var cliff = vec4f(0.0);
  var clouds = vec4f(0.0);
  // (640 pixels, others each time by the clock: 2 560 in a row, by one invocation, took 2.5 ms — 29 Dec 2026)
  let turn = u32(N.white.w * 1.4) % 4u;
  let off = vec2u(1u + 2u * (turn & 1u), 1u + 2u * (turn >> 1u));
  for (var j = 0u; j < 20u; j++) {
    for (var i = 0u; i < 32u; i++) {
      let p = ((4u * vec2u(i, j) + off) * size) / vec2u(128u, 80u);
      let n = p.y * W + p.x;
      let d = depthIn[n] * N.size.z;
      // (the sky as the game shows it, its clouds' own volume, and as the probe has it the same way)
      let up = way(vec2f(p) + 0.5);
      // (a low ceiling is a few hundred metres off: what stands 150 m over the sea, and not near, is the sky;
      // the rain writes its drops' own depth over it, so under it every pixel up there that is no ground counts. The higher, the more:
      // the light on the water comes from overhead, and a ceiling's rim is far darker)
      if (up.y > 0.1 && (N.cloud.y > 0.0 || !(d > 0.0) || d > 700.0 || (d > 250.0 && N.up.w + d * up.y > 150.0)) && marks[n].x < 1.0e29) {
        let shown = dot(min(textureLoad(img, p, 0).rgb / N.size.w, vec3f(8.0)), vec3f(0.2126, 0.7152, 0.0722));
        clouds += vec4f(vec2f(shown, dot(skySeen(up), vec3f(0.2126, 0.7152, 0.0722))) * up.y * up.y, 1.0, 0.0);
      }
      // (a world whose shore is a formula: its beaches lie centimetres over the sea — 13 cm, 26 m from it, at Edmunds' surf —, and nothing stands on
      // them: the way to the shore says enough, from as far as the strand is drawn)
      let exact = N.cloud.w > 0.5;
      if (!(d > 0.5) || d > select(160.0, 700.0, exact) || marks[n].x > 3.5e30 || depthIn[n] < marks[n].y * 0.999) { continue; }
      let w = way(vec2f(p) + 0.5);
      let y = N.up.w + d * w.y;
      let s = toShore(vec2f(N.right.w, N.ahead.w) + d * w.xz);
      let c = vec4f(min(textureLoad(img, p, 0).rgb / N.size.w, vec3f(8.0)), 1.0);
      if (s.y > 0.6 && N.py.w < 0.5 && y > 0.4 && y < 9.0 && s.x > -22.0) { cliff += c; }
      if (y < select(0.2, -0.5 - 0.002 * d, exact) || y > 5.0 || s.x > -8.0 || s.x < -26.0 || (s.y > 0.3 && N.py.w < 0.5)) { continue; }
      sum += c;
    }
  }
  var E = vec3f(0.0);
  for (var j = 8u; j < 16u; j++) {
    let lat = ((f32(j) + 0.5) / 16.0 - 0.5) * 3.14159265359;
    let a = sin(lat) * cos(lat) * (3.14159265359 / 16.0) * (6.28318530718 / 32.0);
    for (var i = 0u; i < 32u; i++) { E += textureLoad(sky, vec2u(i * 4u + 2u, j * 4u + 2u), 0).rgb * a; }
  }
  beach[0] = vec4f(sum.rgb / max(sum.w, 1.0), sum.w / 640.0);
  beach[1] = vec4f(E, 1.0);
  beach[3] = clouds / max(clouds.z, 1.0);
  beach[3].z = clouds.z / 640.0;
  beach[2] = vec4f(cliff.rgb / max(cliff.w, 1.0), cliff.w / 640.0);
}

@group(0) @binding(9) var probe: texture_2d<f32>;
@group(0) @binding(10) var probeSamp: sampler;
// the clouds in volume the probe has not, on the near sea's own axes, premultiplied (edmunds-clouds.wgsl skyCs)
@group(0) @binding(19) var skyClouds: texture_2d<f32>;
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
  // (the probe has the clouds flat and of one grey: an overcast sky is thrice as bright overhead as along the horizon — CIE's (1 + 2 sin h) / 3,
  // 1 at the 10° where the sky that is seen is compared; without it the water, lit by the ceiling, was black under a grey sky)
  let L = textureSampleLevel(probe, probeSamp, vec2f(u, v), 0.0).rgb / N.px.w * mix(1.0, (1.0 + 2.0 * max(d.y, 0.0)) / 1.35, N.cloud.x);
  var deck = vec4f(0.0);
  if (N.deck.x > 0.0) { deck = textureLoad(skyClouds, g.xy, 0); }
  textureStore(skyOut, g.xy, vec4f(clamp(L * (1.0 - deck.a) + deck.rgb * N.deck.x, vec3f(0.0), vec3f(400.0)), 1.0));
}
