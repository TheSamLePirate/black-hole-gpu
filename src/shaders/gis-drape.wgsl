// The GIS drape (docs/PLAN-GIS-VIEWER-AAA.md G2, §5 révisé; src/gis/drape-pass.ts): the player's layers laid on the ground of the
// finished image, after the temporal reconstruction — sharp at any shading rate, never in a history —, as a map is: not lit.
// Per output pixel: the ground's distance (the Earth's visibility, r) along the pixel's ray, hidden where the scene's depth is
// nearer (a building, a tree, an aircraft); its point's longitude and latitude found as differences from the camera's — floats
// keep the centimetre so (src/gis/drape-math.ts pixelGeo, the reference of this code) —; the atlas's level whose texel is the
// pixel's footprint, sampled there. Nothing runs while no GIS layer is shown (the pass is not encoded).
// (G5, 4th lot) Each pixel classified by what the raster drew there (the visibility's a: its code — terrain-raster-hint.ts
// RASTER_CODE): the ground (its levels' codes, a tree's, a cloud's: its r the ground's) takes the ground's layers; a building's
// triangles (its r their distance) the roofs' where their face turns up — its normal from the neighbouring texels' points —,
// nothing on its walls; a bridge's triangles the decks' likewise; a bridge's box (its deck traced, its r the ground under it)
// the decks' where the scene is nearer than the ground, the ground's elsewhere; a turbine, a pylon nothing.

struct U {
  /** the camera's right, up, forward in Earth-fixed axes (xyz) */
  r0: vec4f,
  r1: vec4f,
  r2: vec4f,
  /** tan of the half fields (x, y), the output's size */
  proj: vec4f,
  /** the scene depth's size, the visibility's size (0: none, the scene's depth used alone) */
  img: vec4f,
  /** cos λ_C, sin λ_C, cos φ_C, sin φ_C */
  g0: vec4f,
  /** p_C, N_C + h_C, z_c'(φ_C), metres per unit of the scene's depth */
  g1: vec4f,
  /** x the levels, y 1 for a linear (HDR) output, z the far fade's start [m], w its end [m] */
  misc: vec4f,
  /** xy the raster's sub-pixel jitter this frame in NDC (its rays': 0 unjittered), z the body's equatorial radius [m] (LM2), w polar sign (+1 N, -1 S, 0 Mercator — LM6) */
  jit: vec4f,
  /** each level: the camera's texture coordinates, the scale of Δλ / −Δψ, the targets whose picture is in (bits: 1 the ground's,
   *  2 the roofs', 4 the decks') */
  lv: array<vec4f, 9>,
  /** (V1) the flown craft's box in the depth's pixels (x, y, w, h; w 0: none) — its image composited after the history there */
  craft: vec4f,
}

const CODE_SCALE = 262144.0;
const CODE_TURBINE = 57.0;
const CODE_PYLON = 58.0;
const CODE_BRIDGE_MARK = 61.0;
const CODE_MESH = 62.0;
const CODE_BRIDGE_MESH = 63.0;
/** a face turned up: its normal's cosine with the vertical over this (a roof up to ~66°; a wall 0) */
const FACE_UP = 0.4;

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> depth: array<f32>;
@group(0) @binding(2) var vis: texture_2d<f32>;
@group(0) @binding(3) var atlas: texture_2d_array<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var atlasRoofs: texture_2d_array<f32>;
@group(0) @binding(6) var atlasDecks: texture_2d_array<f32>;
/** (V1) the flown craft's image for the display (ship.ts `resolved`): its alpha keeps the drape off it */
@group(0) @binding(7) var craftImg: texture_2d<f32>;
/** (V1) its pixels composed into the scene (ship.ts `scene`, r 1) — from inside, the cabin's, whose depth is 0 */
@group(0) @binding(8) var craftIn: texture_2d<f32>;

struct FullOut {
  @builtin(position) pos: vec4f,
}

@vertex fn vs(@builtin(vertex_index) i: u32) -> FullOut {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: FullOut;
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  return o;
}

/** A screen point's ray (f: 0…1 over the image), in the camera's axes, unit length. */
fn rayAt(f: vec2f) -> vec3f {
  let ndc = vec2f(f.x * 2.0 - 1.0, 1.0 - f.y * 2.0);
  return normalize(vec3f(ndc.x * u.proj.x, ndc.y * u.proj.y, 1.0));
}

/**
 * The ground's distance along this pixel's ray (`dir`, at `f`), from the visibility drawn at its own resolution: its four
 * nearest texels' depths along the axis (distance × their own ray's forward part, the jitter counted), their inverses
 * interpolated — exact on a plane, where the ray's distance is not linear on screen —, back along this ray. Across an edge
 * (a ridge before a valley, the sky: depths apart by over 2 %) the nearest texel's, as before. Read at the nearest only, a
 * slope seen obliquely put the point tens of metres along the ray: a line's colour scattered round it.
 */
fn groundAlong(f: vec2f, dir: vec3f) -> f32 {
  let size = max(u.img.zw, vec2f(1.0));
  let jit = vec2f(u.jit.x, -u.jit.y) * 0.5;
  let tc = (f - jit) * size - 0.5;
  let i0 = vec2i(floor(tc));
  let w = tc - floor(tc);
  let hi = vec2i(size) - 1;
  var z: array<f32, 4>;
  var lo = 1e30;
  var top = 0.0;
  for (var k = 0; k < 4; k++) {
    let t = clamp(i0 + vec2i(k & 1, k >> 1), vec2i(0), hi);
    let dt = textureLoad(vis, t, 0).r;
    let ft = (vec2f(t) + 0.5) / size + jit;
    z[k] = dt * rayAt(ft).z;
    lo = min(lo, z[k]);
    top = max(top, z[k]);
  }
  if (lo <= 0.0 || top > lo * 1.02) {
    let n = clamp(vec2i(floor(tc + 0.5)), vec2i(0), hi);
    return textureLoad(vis, n, 0).r;
  }
  let inv = mix(mix(1.0 / z[0], 1.0 / z[1], w.x), mix(1.0 / z[2], 1.0 / z[3], w.x), w.y);
  return 1.0 / (inv * dir.z);
}

/** A visibility texel's point in the camera's axes [m] (its own ray, the jitter counted), and its distance. */
fn texelPoint(t: vec2i, size: vec2f, jit: vec2f) -> vec4f {
  let r = textureLoad(vis, t, 0).r;
  return vec4f(rayAt((vec2f(t) + 0.5) / size + jit) * r, r);
}

/**
 * The surface's normal at a visibility texel, in the camera's axes: from its points' differences with a neighbour along each
 * axis — the side whose distance is nearest its own (not across an edge).
 */
fn texelNormal(n: vec2i, size: vec2f, jit: vec2f) -> vec3f {
  let hi = vec2i(size) - 1;
  let p = texelPoint(n, size, jit);
  let xa = texelPoint(clamp(n + vec2i(1, 0), vec2i(0), hi), size, jit);
  let xb = texelPoint(clamp(n - vec2i(1, 0), vec2i(0), hi), size, jit);
  let ya = texelPoint(clamp(n + vec2i(0, 1), vec2i(0), hi), size, jit);
  let yb = texelPoint(clamp(n - vec2i(0, 1), vec2i(0), hi), size, jit);
  let dx = select(p.xyz - xb.xyz, xa.xyz - p.xyz, abs(xa.w - p.w) <= abs(xb.w - p.w));
  let dy = select(p.xyz - yb.xyz, ya.xyz - p.xyz, abs(ya.w - p.w) <= abs(yb.w - p.w));
  let c = cross(dx, dy);
  return c / max(length(c), 1e-12);
}

/** A target's atlas sampled (0 the ground's, 1 the roofs', 2 the decks'). */
fn sampleTarget(t: i32, uv: vec2f, k: i32) -> vec4f {
  if (t == 1) {
    return textureSampleLevel(atlasRoofs, samp, uv, k, 0.0);
  }
  if (t == 2) {
    return textureSampleLevel(atlasDecks, samp, uv, k, 0.0);
  }
  return textureSampleLevel(atlas, samp, uv, k, 0.0);
}

fn toLinear(c: vec3f) -> vec3f {
  return select(c / 12.92, pow((c + 0.055) / 1.055, vec3f(2.4)), c > vec3f(0.04045));
}

@fragment fn fs(i: FullOut) -> @location(0) vec4f {
  let f = i.pos.xy / u.proj.zw;
  // the scene's depth [m] and the ground's (the visibility's r) under this pixel
  let q = min(vec2u(f * u.img.xy), vec2u(u.img.xy) - 1u);
  let imgW = u32(u.img.x);
  let imgH = u32(u.img.y);
  var scene = depth[q.y * imgW + q.x] * u.g1.w;
  let hasVis = u.img.z > 0.0;
  // (LM2) on a traced world without a raster visibility texture, interleaved shading can leave untraced/sky
  // gaps in sceneDepth on the first frames; fill from valid 3x3 neighbours only when >= 2 agree (no sky leak)
  if (!hasVis && (scene <= 0.0 || scene > 1e8)) {
    var sum = 0.0;
    var cnt = 0u;
    let qi = vec2i(q);
    let hi = vec2i(i32(imgW) - 1, i32(imgH) - 1);
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        if (dx == 0 && dy == 0) { continue; }
        let n = clamp(qi + vec2i(dx, dy), vec2i(0), hi);
        let nd = depth[u32(n.y) * imgW + u32(n.x)] * u.g1.w;
        if (nd > 0.0 && nd < 1e8) {
          sum += nd;
          cnt += 1u;
        }
      }
    }
    if (cnt >= 2u) {
      scene = sum / f32(cnt);
    }
  }
  // the ray, its ground point's offset from the camera (Earth-fixed axes)
  let dir = rayAt(f);
  var ground = 0.0;
  // (the surface's target: 0 the ground, 1 a roof, 2 a deck, −1 none — a wall, a turbine)
  var aim = 0;
  let cl = u.g0.x;
  let sl = u.g0.y;
  let cp = u.g0.z;
  let sp = u.g0.w;
  let up = vec3f(cp * cl, cp * sl, sp);
  var deckTraced = false;
  if (hasVis) {
    ground = groundAlong(f, dir);
    let size = max(u.img.zw, vec2f(1.0));
    let jit = vec2f(u.jit.x, -u.jit.y) * 0.5;
    let n = clamp(vec2i(floor((f - jit) * size)), vec2i(0), vec2i(size) - 1);
    let code = floor(textureLoad(vis, n, 0).a / CODE_SCALE);
    if (code == CODE_MESH || code == CODE_BRIDGE_MESH) {
      let nc = texelNormal(n, size, jit);
      let nw = u.r0.xyz * nc.x + u.r1.xyz * nc.y + u.r2.xyz * nc.z;
      aim = select(-1, select(1, 2, code == CODE_BRIDGE_MESH), abs(dot(nw, up)) >= FACE_UP);
    } else if (code == CODE_TURBINE || code == CODE_PYLON) {
      aim = -1;
    } else if (code == CODE_BRIDGE_MARK) {
      deckTraced = true;
    }
  }
  // (a nearer surface in front of the ground: a building, a tree, a vehicle — Earth only: on Moon/Mars
  // bodyRaster runs at rasterRate=4 so sceneDepth takes the 2x2 block min and falsely self-occludes slopes)
  let earth = u.jit.z > 6e6;
  let nearer = hasVis && earth && scene > 0.0 && scene < ground - max(0.5, 0.003 * ground);
  if (deckTraced && nearer) {
    aim = 2;
  }
  let covered = nearer && !(deckTraced && aim == 2);
  let dist = select(scene, select(ground, scene, aim == 2 && deckTraced), hasVis);
  let d = (u.r0.xyz * dir.x + u.r1.xyz * dir.y + u.r2.xyz * dir.z) * max(dist, 0.0);
  // Δλ, Δφ, Δψ from the camera's (drape-math.ts pixelGeo)
  let pC = u.g1.x;
  let a = d.x * cl + d.y * sl;
  let b = d.y * cl - d.x * sl;
  let c = d.z;
  let dLon = atan2(b, pC + a);
  let r = sqrt((pC + a) * (pC + a) + b * b);
  let dp = (2.0 * pC * a + a * a + b * b) / (r + pC);
  let A0 = u.g1.y + cp * dp + sp * c;
  let B0 = -sp * dp + cp * c;
  var dLat = atan2(B0, A0);
  for (var k = 0; k < 2; k++) {
    let dzc = u.g1.z * dLat;
    dLat = atan2(B0 - cp * dzc, A0 - sp * dzc);
  }
  let phiC = asin(sp);
  let s1 = sin(phiC + dLat);
  let num = 2.0 * cos(phiC + 0.5 * dLat) * sin(0.5 * dLat);
  let x = clamp(num / max(1.0 - s1 * sp, 1e-6), -0.999999, 0.999999);
  let dPsi = 0.5 * log((1.0 + x) / (1.0 - x));
  // the level whose texel is this pixel's footprint: the finest's coordinates' derivatives (all pixels reach here), held
  // to four times the footprint worked out from the distance and the incidence — across a silhouette (a ridge before a far
  // valley) the derivatives jump by the distance between them and asked for a coarse level, its colour spread round the
  // line: the e2e's leaks along the ridges of Chamonix
  // (LM6) polar azimuthal equidistant above ±80° (Moon South Pole / Artemis III, Mars polar caps): no Mercator singularity
  let polar = u.jit.w;
  let rPol = max(0.0, 1.5707963268 - polar * (phiC + dLat));
  let cd = cos(dLon);
  let sd = sin(dLon);
  let polP = vec2f(rPol * (sl * cd + cl * sd), -polar * rPol * (cl * cd - sl * sd));
  let uv0 = select(
    vec2f(u.lv[0].x + dLon * u.lv[0].z, u.lv[0].y - dPsi * u.lv[0].z),
    vec2f(u.lv[0].x + polP.x * u.lv[0].z, u.lv[0].y + polP.y * u.lv[0].z),
    polar != 0.0,
  );
  let derived = max(length(dpdx(uv0)), length(dpdy(uv0))) * 1024.0;
  let wdir = u.r0.xyz * dir.x + u.r1.xyz * dir.y + u.r2.xyz * dir.z;
  let incidence = max(abs(dot(wdir, up)), 0.05);
  let footprint = max(dist, 0.0) * 2.0 * u.proj.y / max(u.proj.w, 1.0) / incidence;
  // (a level 0 texel [m]: the body's radius · cos φ over its texels a radian; 1.0 in polar azimuthal equidistant)
  let scaleCos = select(max(cos(phiC + dLat), 1e-3), 1.0, polar != 0.0);
  let texel0 = max(u.jit.z, 1.0) * scaleCos / max(1024.0 * u.lv[0].z, 1e-6);
  let texels = min(derived, 4.0 * footprint / texel0);
  let levels = i32(u.misc.x);
  let want = clamp(i32(ceil(log2(max(texels, 1e-6)) - 0.25)), 0, max(levels - 1, 0));
  if (dist <= 0.0 || covered || levels == 0 || aim < 0) {
    discard;
  }
  var col = vec4f(0.0);
  var found = false;
  let bit = 1u << u32(aim);
  for (var k = want; k < levels; k++) {
    let L = u.lv[k];
    if ((u32(L.w) & bit) == 0u) {
      continue;
    }
    let uv = select(
      vec2f(L.x + dLon * L.z, L.y - dPsi * L.z),
      vec2f(L.x + polP.x * L.z, L.y + polP.y * L.z),
      polar != 0.0,
    );
    if (all(uv > vec2f(0.004)) && all(uv < vec2f(0.996))) {
      col = sampleTarget(aim, uv, k);
      found = true;
      break;
    }
  }
  if (!found || col.a <= 0.002) {
    discard;
  }
  // (faded out far off: the coarsest levels' last kilometres; the atlas premultiplied — its edges filtered without a dark fringe)
  let fade = 1.0 - smoothstep(u.misc.z, u.misc.w, dist);
  let straight = col.rgb / col.a;
  let rgb = select(straight, toLinear(straight), u.misc.y > 0.5);
  // (V1: the flown craft drawn over the scene after its history — a chase view's, its glass, its edges —: the drape under it)
  var keep = 1.0;
  let cr = u.craft;
  let qf = vec2f(q);
  if (cr.z > 0.0 && all(qf >= cr.xy) && all(qf < cr.xy + cr.zw)) {
    let inScene = textureLoad(craftIn, vec2i(q), 0).r > 0.5;
    keep = select(1.0 - clamp(textureLoad(craftImg, vec2i(q), 0).a, 0.0, 1.0), 0.0, inScene);
  }
  if (keep <= 0.002) {
    discard;
  }
  return vec4f(rgb * col.a * fade * keep, col.a * fade * keep);
}
