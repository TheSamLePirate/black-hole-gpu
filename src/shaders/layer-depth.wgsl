// One depth for the raster layers drawn after the scene's occlusion depth (PLAN-EDMUNDS-AAA E1, 21 Dec 2026).
//
// Edmunds' decors (meshbox), forest (its own log depth) and Brand's camp (meshbox) are each drawn against `sceneDepth` — the
// ground's distance, made by post.wgsl `occlusion` —, then the astronaut and the living ground (character.wgsl) against it too.
// None saw the others: a tree behind a strider covered it, the grass covered the trunks and the striders' legs standing in it
// (the film's sous-bois, 21 Dec 2026). Each opaque layer now writes its own distance into `sceneDepth` once drawn, the nearer
// kept: the layers after it, the walker, the grass, the craft in the scene and the readers of the finished frame (`surfaceAt`,
// the scanner) see it. One invocation per pixel: no two write the same word.
//
// `sceneDepth` is in M (× mPerM → metres); ≤ 0 is nothing there (the sky, a traced world without depth).

struct U {
  a: vec4u, // the image's width, height (sceneDepth's); the region's corner in it (x0, y0)
  b: vec4f, // mPerM; tan(fov/2)·aspect, tan(fov/2) (mergeLog); 0
  c: vec4f, // mergeLog: the log depth's near [m], log2(far / near); 0, 0
};

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> sceneDepth: array<f32>;
// mergeBox: a meshbox's resolved distance [m] (r, over its coverage g — MSAA resolved: r / g where g > 0.5)
@group(0) @binding(2) var boxDepth: texture_2d<f32>;
// mergeLog: a depth target written as clipDepth(z) = log2(z / near) / log2(far / near) over the view's z (edmunds-forest.wgsl)
@group(0) @binding(3) var logDepth: texture_depth_2d;

fn put(idx: u32, d: f32) {
  let cur = sceneDepth[idx];
  if (!(cur > 0.0) || d < cur) { sceneDepth[idx] = d; }
}

@compute @workgroup_size(8, 8)
fn mergeBox(@builtin(global_invocation_id) gid: vec3u) {
  let dims = textureDimensions(boxDepth);
  if (gid.x >= dims.x || gid.y >= dims.y) { return; }
  let x = u.a.z + gid.x;
  let y = u.a.w + gid.y;
  if (x >= u.a.x || y >= u.a.y) { return; }
  let s = textureLoad(boxDepth, vec2i(gid.xy), 0);
  if (s.g <= 0.5) { return; }
  put(y * u.a.x + x, (s.r / s.g) / u.b.x);
}

@compute @workgroup_size(8, 8)
fn mergeLog(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= u.a.x || gid.y >= u.a.y) { return; }
  let dims = textureDimensions(logDepth);
  if (gid.x >= dims.x || gid.y >= dims.y) { return; }
  let d = textureLoad(logDepth, vec2i(gid.xy), 0);
  if (d >= 1.0) { return; } // cleared: nothing drawn there
  let z = u.c.x * exp2(d * u.c.y);
  let ndc = vec2f((f32(gid.x) + 0.5) / f32(u.a.x) * 2.0 - 1.0, 1.0 - (f32(gid.y) + 0.5) / f32(u.a.y) * 2.0);
  let ray = vec3f(ndc.x * u.b.y, ndc.y * u.b.z, 1.0);
  put(gid.y * u.a.x + gid.x, (z * length(ray)) / u.b.x);
}
