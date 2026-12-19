// PLAN-SCANNER-AAA (SC1 → SC6) — the scanner: stage 0's grid made the game's instrument (⇧@ — scanner/state.ts). Appended to
// stage0.wgsl in one module, "scanner" (scanner/pass.ts): its camera's uniform S (the scanner's own copy, stage0Inputs), its helpers
// (lines, outlines, rasterNormalOf, isCraft, sceneryId, hash3, grainAt, CYAN) and its group 1 (the raster's lines, distances and
// identities, the Earth's coasts and borders, the finished image's copy as `under`). Laid over the finished image after the light
// meter — as stage 0 over (E20) —: the meter never reads it, no temporal history carries it.
//
// What it draws (§2–§3 of the plan): a pulse — a front running out over the world from the eye at R(k) [m] (scanner/pass.ts
// scanWaveRadius), what it passed revealed in the pulse's mode then fading —, the held scan — the mode laid over the whole view, eased
// in by a front of its own, dissolved out —, both in one of five modes: structure (the mesh, the edges, the graticule, the coasts),
// load (what is resident, coarse, pending, in flight — the load map, scanner/load-map.ts), topo (contours over the sea, slopes,
// terrain against the craft — TAWS —, flat ground), ident (each surface's class: ground, water, tree, building, bridge, turbine,
// pylon, cloud), space (the orbit, the sphere of influence, the prograde, the hole's photon ring and ISCO). The flown craft never
// covered.

struct Scan {
  wave: vec4f,   // x the front's radius R [m], y its width [m], z the pulse's k (0 … 1; < 0 none), w its mode (0 … 4; < 0 none)
  held: vec4f,   // x the held scan's presence (0 … 1), y its phase (0 none, 1 in, 2 on, 3 out), z its mode, w the intensity (0.2 … 1)
  eye: vec4f,    // x the eye's height [m] (over the sea on the Earth, over the body's sphere elsewhere), y the craft's (TAWS's reference),
                 // z the body's local radius of curvature [m], w the horizon's distance — the pulse's reach [m]
  up: vec4f,     // xyz the local up at the eye (camera frame), w the held scan's own front easing in [m] (scanner/pass.ts scanHeldRadius)
  dims: vec4f,   // x, y the depth's size (the live target's), z metres per depth unit, w flags (SF_*)
  load: vec4f,   // load map: x its levels (rows of loadMap, loadLevels' entries), y the tiles waiting, z in flight, w failed
  load2: vec4f,  // x the scene's kernel (0 its own, 1 a stand-in, 2 stage 0, 3 the waiting sky)
  ring: vec4f,   // space: the hole's (or body's) direction (camera frame); w the orbit's points (spacePts) drawn
  rings: vec4f,  // space: up to four rings' angular radii as sines round ring.xyz (0 none): photon sphere, ISCO, 10 M, 20 M
  marks: vec4f,  // space: the prograde's direction (camera frame); w the sphere of influence's angular radius as a sine (0 none)
  time: vec4f,   // x a clock [s] (mod 4096), y the frame, z the pulse's k, w the ground's height under the eye [m] (eye.x's datum)
  hole: vec4f,   // SC6 about the hole: x its spin a, y the camera's r [M], z the shadow's mean critical impact [M], w 1 (0: not about it)
  axis: vec4f,   // xyz the spin axis (camera frame)
}
@group(2) @binding(0) var<uniform> SC: Scan;
// (the scene's depth — post.wgsl writes it, moments.y in the tracer's unit: the raster's ground, the traced worlds, the clouds; 1e9 the
// sky — a value a pixel of the live target)
@group(2) @binding(1) var<storage, read> scanDepth: array<f32>;
// (SC3: the load map — scanner/load-map.ts: a row a tile level of the Earth (the relief's, the orthophotos', finest first in each
// kind), a texel a tile of its window, row by row: r its state × 32 (0 unknown, 1 none asked, 2 waiting, 3 in flight, 4 coarse, 5
// fine, 6 failed), g its freshness (1 just come in); loadLevels: two vec4 a level — z, x0, y0, w; h, n (2^z), kind, row)
@group(2) @binding(2) var loadMap: texture_2d<f32>;
// (SC6: the orbit's points — xyz their direction from the eye (camera frame), w 1 drawn to the next, 0 a break)
@group(2) @binding(3) var<storage, read> spacePts: array<vec4f>;
@group(2) @binding(4) var<storage, read> loadLevels: array<vec4f>;
// (the flown craft where it went into the scene this frame — ship.ts sceneMaskOf, r 1: the live target's size; 1 × 1 none)
@group(2) @binding(5) var craftMask: texture_2d<f32>;
// (SC2, SC4, SC5: the view's samples read back — scanner/samples.ts: a grid SCAN_GX × SCAN_GY at its cells' centres, then the screen's
// centre; two vec4 each: its height over the sea, its distance, its class, its identity's bits; its latitude, longitude, its relief's
// and its imagery's finest level there (z + state / 10))
@group(2) @binding(6) var<storage, read_write> scanSamples: array<vec4f>;
const SCAN_GX = 48u;
const SCAN_GY = 27u;

const SF_RASTER = 1u;   // the raster's distances and identities bound (the Earth near the ground)
const SF_WIRE = 2u;     // the mesh's lines bound this frame (structure, the raster drawn)
const SF_LOAD = 4u;     // the load map bound
const SF_OUTLINES = 8u; // the Earth's coasts and borders loaded, the near body the Earth
const SF_TAWS = 16u;    // the craft flies: the terrain against its height
const SF_BODY = 32u;    // a near body (its centre and axes in S)
const SF_SPACE = 64u;   // the space mode's data bound
const SF_EARTH = 128u;  // the near body is the Earth (water from the sea's level)
const SF_DEBUG = 256u;  // a lever of measure (renderer.scanDebug): each pixel coloured by where its distance came from

fn sflag(b: u32) -> bool { return (u32(SC.dims.w) & b) != 0u; }

const MODE_STRUCTURE = 0u;
const MODE_LOAD = 1u;
const MODE_TOPO = 2u;
const MODE_IDENT = 3u;
const MODE_SPACE = 4u;

// (the ray through a point of the image [px])
fn rayAt(p: vec2f) -> vec3f {
  let ndc = vec2f(p.x / S.res.x * 2.0 - 1.0, 1.0 - p.y / S.res.y * 2.0);
  return normalize(S.fwd.xyz + ndc.x * S.right.w * S.up.w * S.right.xyz + ndc.y * S.right.w * S.up.xyz);
}
fn rasterTc(p: vec2i) -> vec2i {
  let dims = vec2i(textureDimensions(wireDist));
  return clamp(vec2i(vec2f(p) * vec2f(dims) / S.res.xy), vec2i(0), dims - 1);
}

// (the scene's depth at a texel of the live target [m]; < 0 none — the sky's 1e9)
fn depthTexel(q: vec2i) -> f32 {
  let dw = i32(SC.dims.x);
  let dh = i32(SC.dims.y);
  let c = clamp(q, vec2i(0), vec2i(dw - 1, dh - 1));
  let sd = scanDepth[u32(c.y * dw + c.x)];
  return select(-1.0, sd * SC.dims.z, sd > 0.0 && sd < 1e8);
}
// (the scene's depth under an image point, between its four texels where they lie on one surface (within 4 %) — the interleaved
// trace's blocks smoothed: the contours and the graticule drawn from it do not step —, the nearest across an edge)
fn sceneDist(pf: vec2f) -> f32 {
  if (SC.dims.x < 1.0 || SC.dims.y < 1.0) { return -1.0; }
  let uv = pf * SC.dims.xy / S.res.xy - 0.5;
  let q0 = vec2i(floor(uv));
  let f = uv - floor(uv);
  let a = depthTexel(q0);
  let b = depthTexel(q0 + vec2i(1, 0));
  let c = depthTexel(q0 + vec2i(0, 1));
  let d = depthTexel(q0 + vec2i(1, 1));
  let lo = min(min(a, b), min(c, d));
  let hi = max(max(a, b), max(c, d));
  if (lo > 0.0 && hi < lo * 1.04) { return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
  return depthTexel(vec2i(round(uv)));
}
// (where a ray meets the ground's shell — a sphere of the local radius of curvature through the ground under the eye, 300 m under
// it —, along it [m]; < 0 it misses: above the horizon)
fn shellHit(rd: vec3f) -> f32 {
  let R = SC.eye.z;
  let top = SC.time.w - 300.0;
  let C = -SC.up.xyz * (R + SC.eye.x);
  let b = dot(rd, C);
  // (|C|² − (R + top)², as a product: no cancellation of two 4e13 in f32)
  let c = (SC.eye.x - top) * (2.0 * R + SC.eye.x + top);
  let disc = b * b - c;
  if (disc < 0.0 || b <= 0.0) { return -1.0; }
  return c / (b + sqrt(disc));
}

// (the distance to the surface under a pixel [m]; < 0 the sky:
// - the raster's nearest surface where it drew (the Earth near the ground) — its cloud layer is sky here;
// - else the scene's depth — but under an air the tracer's depth is where the air's transmittance falls to ½ (trace.wgsl o.depth):
//   a ray that misses the ground's shell is sky, one whose depth falls well short of the shell is the shell's (the far ground in haze))
fn distAt(p: vec2i) -> f32 {
  if (sflag(SF_RASTER)) {
    let v = textureLoad(wireDist, rasterTc(p), 0);
    if (v.b > 0.0) {
      if (abs(floor(v.a / 262144.0) - 59.0) < 0.5) { return -1.0; }
      return v.b;
    }
  }
  let pf = vec2f(p) + 0.5;
  var d = sceneDist(pf);
  if (sflag(SF_BODY) && S.centre.w > 0.5) {
    let ds = shellHit(rayAt(pf));
    if (ds < 0.0) { return -1.0; }
    // (a near surface — a slope ahead within 8 km — is its own, whatever the shell)
    if (d < 0.6 * ds && (d > 8000.0 || d < 0.0)) { d = ds; }
  }
  return d;
}

// (a pixel's surface: its distance, its normal (camera frame — the raster's own, else from the depth's slopes), its identity, its
// raster code, a tree)
struct Surf {
  d: f32,
  n: vec3f,
  id: u32,
  code: f32,
  leaf: f32,   // the visibility's g: a mesh's leaf (a building's, a barrier's 11 + material / 16, a pool's 12.25…12.75), a tree's cell
  tree: bool,
  raster: bool,
}
fn surfAt(p: vec2i, rd: vec3f) -> Surf {
  var s = Surf(distAt(p), vec3f(0.0), 0u, 0.0, 0.0, false, false);
  if (s.d <= 0.0) { return s; }
  if (sflag(SF_RASTER)) {
    let tc = rasterTc(p);
    let v = textureLoad(wireDist, tc, 0);
    if (v.b > 0.0) {
      s.raster = true;
      s.code = floor(v.a / 262144.0);
      s.id = textureLoad(wireId, tc, 0).r;
      s.leaf = v.g;
      s.tree = s.code < 0.5 && v.g > 0.5;
      let ne = rasterNormalOf(v.a);
      if (dot(ne, ne) > 0.5) { s.n = normalize(ne.x * S.ax0.xyz + ne.y * S.ax1.xyz + ne.z * S.ax2.xyz); }
    }
  }
  if (dot(s.n, s.n) < 0.5) {
    // (from the depth's slopes: the pixel's point and its right and lower neighbours' — the nearer side where one is off)
    let pc = vec2f(p) + 0.5;
    let p0 = rd * s.d;
    let dx1 = distAt(p + vec2i(1, 0));
    let dx0 = distAt(p - vec2i(1, 0));
    let dy1 = distAt(p + vec2i(0, 1));
    let dy0 = distAt(p - vec2i(0, 1));
    let ux = select(p0 - rayAt(pc - vec2f(1.0, 0.0)) * dx0, rayAt(pc + vec2f(1.0, 0.0)) * dx1 - p0, abs(dx1 - s.d) <= abs(dx0 - s.d) && dx1 > 0.0);
    let uy = select(p0 - rayAt(pc - vec2f(0.0, 1.0)) * dy0, rayAt(pc + vec2f(0.0, 1.0)) * dy1 - p0, abs(dy1 - s.d) <= abs(dy0 - s.d) && dy1 > 0.0);
    let c = cross(ux, uy);
    if (dot(c, c) > 0.0) {
      s.n = normalize(c);
      if (dot(s.n, rd) > 0.0) { s.n = -s.n; }
    } else {
      s.n = -rd;
    }
  }
  return s;
}

// (a point's height [m] — over the sea on the Earth, over the sphere elsewhere — from the eye's, the local up and the curvature: the
// drop s²/2R near (f32 keeps centimetres), the sphere's exact far)
// (under the Earth's air the rasters draw the ground lifted by the refraction — system/refraction-lift.ts, R4b: Λ ≈ k d²/2R, k ≈ 0.13,
// faded in from 0.1′ (≈ 3 km) —: taken off, the heights the ground's own, not its image's; ≈ — the air's own k varies with the
// weather, a few metres at 40 km)
const SCAN_LIFT_K = 0.13;
fn heightAt(rd: vec3f, d: f32) -> f32 {
  let v = dot(rd, SC.up.xyz) * d;
  let s2 = max(d * d - v * v, 0.0);
  let R = SC.eye.z;
  let lift = select(0.0, SCAN_LIFT_K * s2 / (2.0 * max(R, 1.0)) * smoothstep(2000.0, 4000.0, d), sflag(SF_EARTH) && S.centre.w > 0.5);
  if (d < 1e5) { return SC.eye.x + v + s2 / (2.0 * max(R + SC.eye.x + v, 1.0)) - lift; }
  return length(vec2f(sqrt(s2), R + SC.eye.x + v)) - R - lift;
}

// (the local up at a point d along rd: from the body's centre under the eye)
fn upAt(rd: vec3f, d: f32) -> vec3f {
  return normalize(rd * d + SC.up.xyz * (SC.eye.z + SC.eye.x));
}

// (the point's latitude and longitude on the near body [°] — its axes, its squash —: from S's centre in radii)
fn latLonAt(rd: vec3f, d: f32) -> vec2f {
  let ab = max(S.hole.w, 1.0);
  let tr = d / max(S.tint.w * S.anim.w, 1e-9);
  let pc = rd * tr - S.centre.xyz;
  let q = vec3f(dot(pc, S.ax0.xyz), dot(pc, S.ax1.xyz), dot(pc, S.ax2.xyz));
  return vec2f(degrees(atan2(q.z * ab * ab, length(q.xy))), degrees(atan2(q.y, q.x)));
}

// (an outline where the surface parts: its identity changes, its distance jumps, the sky begins — 0 … 1)
fn edgeAt(p: vec2i, s: Surf) -> f32 {
  var offs = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
  let id = sceneryId(s.id);
  var e = 0.0;
  for (var k = 0; k < 4; k++) {
    let q = p + offs[k];
    let db = distAt(q);
    if (db <= 0.0) { e = max(e, 0.8); continue; }
    if (abs(db - s.d) > 0.04 * s.d) { e = 1.0; }
    if (sflag(SF_RASTER)) {
      let ib = sceneryId(textureLoad(wireId, rasterTc(q), 0).r);
      if (ib != id) { e = 1.0; }
    }
  }
  return e;
}

// (what a mode lays over a pixel: light added, and a colour covering the image by `cover` — both under the gain G)
struct Ink {
  add: vec3f,
  col: vec3f,
  cover: f32,
}
fn inkNone() -> Ink { return Ink(vec3f(0.0), vec3f(0.0), 0.0); }
fn inkOver(a: Ink, b: Ink) -> Ink {
  return Ink(a.add + b.add, mix(a.col, b.col, select(0.0, b.cover / max(a.cover + b.cover, 1e-6), b.cover > 0.0)), max(a.cover, b.cover));
}

// (the context of a pixel shared by the modes)
struct Px {
  gid: vec2i,
  rd: vec3f,
  s: Surf,
  pos: vec3f,  // its point (camera frame, m)
  h: f32,      // its height [m]
  dh: f32,     // its height's change to the next pixel [m]
  edge: f32,
  fp: f32,     // its footprint [m]
}

// (a line every `s` metres of height — its coverage for a change of dh a pixel: one pixel and a half, faded in as its lines part)
fn contourLine(h: f32, s: f32, dh: f32) -> f32 {
  let parted = clamp((s / max(dh, 1e-4) - 5.0) / 10.0, 0.0, 1.0);
  if (parted <= 0.0) { return 0.0; }
  let a = abs(fract(h / s + 0.5) - 0.5) * s;
  return parted * clamp(1.25 - a / max(dh, 1e-4), 0.0, 1.0);
}

// (the hypsometric tints: the sea's blues, the lowlands' greens, the hills' ochres, the heights' browns, the snow)
fn hypso(h: f32) -> vec3f {
  if (h < 0.0) { return mix(vec3f(0.10, 0.32, 0.62), vec3f(0.02, 0.08, 0.30), clamp(-h / 3000.0, 0.0, 1.0)); }
  var k = array<vec3f, 6>(
    vec3f(0.18, 0.52, 0.30), vec3f(0.55, 0.66, 0.30), vec3f(0.78, 0.62, 0.32),
    vec3f(0.62, 0.40, 0.24), vec3f(0.50, 0.38, 0.34), vec3f(0.92, 0.94, 0.98));
  var at = array<f32, 6>(0.0, 300.0, 800.0, 1600.0, 2800.0, 4200.0);
  var c = k[5];
  for (var i = 0; i < 5; i++) {
    if (h < at[i + 1]) { c = mix(k[i], k[i + 1], smoothstep(at[i], at[i + 1], h)); break; }
  }
  return c;
}

// (a dot of a screen grid every `cell` px, its radius a share of the cell — TAWS's and the flat ground's patterns)
fn dots(p: vec2i, cell: f32, r: f32, shift: f32) -> f32 {
  let q = vec2f(p) + vec2f(shift * cell * 0.5, 0.0) * f32(i32(floor(f32(p.y) / cell)) & 1);
  let f = fract(q / cell) - 0.5;
  return 1.0 - smoothstep(r - 0.12, r, length(f));
}

// SC2 — structure: the mesh in lines where the raster drew, the surfaces' outlines, the graticule and the coasts on the body, the
// faces lit by their own normals
fn structureInk(x: Px) -> Ink {
  var o = inkNone();
  if (x.s.d <= 0.0) { return o; }
  let L = normalize(S.light.xyz);
  let lit = max(dot(x.s.n, L), 0.0);
  let haze = exp(-x.s.d / 60000.0);
  var line = 0.0;
  if (sflag(SF_WIRE) && x.s.raster) {
    let w = textureLoad(wireLines, rasterTc(x.gid), 0);
    let rank = round(w.g * 16.0);
    line = w.r * mix(1.0, 0.5, clamp(rank / 4.0, 0.0, 1.0)) * (0.3 + 0.7 * haze);
  }
  var grat = 0.0;
  var ol = vec2f(0.0);
  if (sflag(SF_BODY)) {
    let ll = latLonAt(x.rd, x.s.d);
    let fpd = max(degrees(x.fp / max(S.tint.w * S.anim.w, 1.0)) / max(abs(dot(x.s.n, x.rd)), 0.08), 1e-9);
    grat = max(grat, lines(ll.x, ll.y, 10.0, fpd));
    grat = max(grat, lines(ll.x, ll.y, 1.0, fpd) * 0.7);
    grat = max(grat, lines(ll.x, ll.y, 0.1, fpd) * 0.5);
    grat = max(grat, lines(ll.x, ll.y, 0.01, fpd) * 0.4);
    grat = max(grat, lines(ll.x, ll.y, 0.001, fpd) * 0.3);
    if (sflag(SF_OUTLINES)) { ol = outlines(ll.x, ll.y, fpd) * (0.5 + 0.5 * haze); }
  }
  let lineCol = mix(vec3f(0.15, 0.7, 0.9) * 0.7, vec3f(0.85, 0.97, 1.0), clamp(lit * 2.0 + 0.3, 0.0, 1.0));
  o.add = lineCol * max(line, grat * 0.8) + vec3f(1.0, 0.7, 0.3) * x.edge * (0.45 + 0.55 * haze);
  o.add += vec3f(1.0, 0.92, 0.7) * ol.r + vec3f(1.0, 0.62, 0.28) * 0.8 * ol.g;
  // (the faces: the image darkened under a cool wash lit by the surface's own normal — the « hologram »)
  o.col = vec3f(0.01, 0.025, 0.035) + vec3f(0.05, 0.16, 0.22) * lit;
  o.cover = 0.55;
  return o;
}

// SC3 — load: where each part of the view stands — its relief, its imagery, its buildings' cells (the load map), the scene's kernel
fn loadState(v: f32) -> u32 { return u32(round(v * 255.0 / 32.0)); }
fn loadColour(st: u32) -> vec4f {
  // (a colour, and how much it says: the resident fine quiet, the rest loud)
  switch (st) {
    case 1u: { return vec4f(0.55, 0.55, 0.6, 0.45); }   // none asked
    case 2u: { return vec4f(1.0, 0.72, 0.15, 0.75); }   // waiting
    case 3u: { return vec4f(1.0, 0.25, 0.85, 0.9); }    // in flight
    case 4u: { return vec4f(0.95, 0.9, 0.25, 0.6); }    // coarse (a parent stands in)
    case 5u: { return vec4f(0.2, 0.95, 0.55, 0.35); }   // fine
    case 6u: { return vec4f(1.0, 0.18, 0.12, 0.95); }   // failed
    default: { return vec4f(0.0); }
  }
}
// (a pixel's tile in a kind — 0 the relief, 1 the orthophotos —: the finest level holding it; its texel, its place in the tile (0 … 1),
// its level's z; x < 0 none)
struct LoadHit {
  texel: vec4f,
  f: vec2f,
  z: f32,
  found: bool,
}
fn loadAt(ll: vec2f, kind: f32) -> LoadHit {
  var h = LoadHit(vec4f(0.0), vec2f(0.0), 0.0, false);
  let n = u32(SC.load.x);
  let sl = sin(radians(clamp(ll.x, -85.05, 85.05)));
  let my = 0.5 - atanh(sl) / 6.283185307;
  let mx = (ll.y + 180.0) / 360.0;
  for (var i = 0u; i < n; i++) {
    let a = loadLevels[2u * i];
    let b = loadLevels[2u * i + 1u];
    if (abs(b.z - kind) > 0.5) { continue; }
    let N = b.y;
    let t = vec2f(mx * N, my * N);
    let tx = floor(t.x);
    let ty = floor(t.y);
    // (its column from the window's first, the longitude wrapped)
    let dx = tx - a.y - floor((tx - a.y) / N) * N;
    let dy = ty - a.z;
    if (dx < 0.0 || dx >= a.w || dy < 0.0 || dy >= b.x) { continue; }
    let col = u32(dy * a.w + dx);
    h.texel = textureLoad(loadMap, vec2u(col, u32(b.w)), 0);
    h.f = t - floor(t);
    h.z = a.x;
    h.found = true;
    return h;
  }
  return h;
}
// (the finest level of a kind at a place, and its tile's state: z + state / 10; -1 none)
fn loadZ(ll: vec2f, kind: f32) -> f32 {
  let h = loadAt(ll, kind);
  if (!h.found) { return -1.0; }
  return h.z + f32(loadState(h.texel.r)) * 0.1;
}
fn loadInk(x: Px) -> Ink {
  var o = inkNone();
  let t = SC.time.x;
  // (the scene's own kernel not in: the whole view hatched — amber a stand-in, red stage 0, violet the waiting sky)
  let kernel = u32(SC.load2.x);
  if (kernel > 0u) {
    let stripe = step(0.5, fract((f32(x.gid.x) + f32(x.gid.y)) / 24.0 - t * 0.5));
    let kc = select(select(vec3f(0.6, 0.3, 1.0), vec3f(1.0, 0.2, 0.15), kernel == 2u), vec3f(1.0, 0.7, 0.15), kernel == 1u);
    o.add += kc * stripe * 0.18;
  }
  if (x.s.d <= 0.0) { return o; }
  // (the parts not mapped — the traced worlds, the ground past the tiles' windows —: a dim wash, the kernel's state only)
  o.col = vec3f(0.02, 0.03, 0.05);
  o.cover = 0.35;
  if (!sflag(SF_LOAD) || !sflag(SF_BODY)) { return o; }
  let ll = latLonAt(x.rd, x.s.d);
  let r = loadAt(ll, 0.0);
  let g = loadAt(ll, 1.0);
  if (!r.found && !g.found) { return o; }
  // (the worse of the relief and the imagery leads: failed, in flight, waiting, coarse, none asked, fine)
  var rank = array<u32, 7>(0u, 2u, 4u, 5u, 3u, 1u, 6u);
  let sr = select(0u, loadState(r.texel.r), r.found);
  let sg = select(0u, loadState(g.texel.r), g.found);
  var lead = sr;
  var hit = r;
  if (rank[min(sg, 6u)] > rank[min(sr, 6u)]) {
    lead = sg;
    hit = g;
  }
  let c = loadColour(lead);
  // (in flight: pulsing; just come in: a white flash fading)
  let pulse = select(1.0, 0.55 + 0.45 * sin(t * 9.0 + f32(x.gid.y) * 0.02), lead == 3u);
  let fresh = max(select(0.0, r.texel.g, r.found), select(0.0, g.texel.g, g.found));
  o.col = mix(o.col, c.rgb * 0.5, c.a * 0.7);
  o.cover = 0.35 + 0.35 * c.a;
  o.add += c.rgb * c.a * 0.35 * pulse + vec3f(0.9, 1.0, 1.0) * fresh * 0.8;
  // (the tile's edges — exact: its Web Mercator square —, a pixel and a half, faded where the tiles crowd under a pixel)
  let tileM = 40075016.0 * cos(radians(ll.x)) / exp2(hit.z);
  let pxT = x.fp / max(abs(dot(x.s.n, x.rd)), 0.1) / max(tileM, 1e-3);
  let e = min(min(hit.f.x, 1.0 - hit.f.x), min(hit.f.y, 1.0 - hit.f.y));
  let border = 1.0 - smoothstep(pxT * 0.75, pxT * 1.75, e);
  o.add += mix(c.rgb, vec3f(1.0), 0.3) * border * 0.7 * clamp(1.5 - pxT * 12.0, 0.0, 1.0);
  return o;
}

// SC4 — topo: contours over the sea (finer as the ground nears, the 5th bolder), the heights' tints, the slopes, TAWS's terrain
// against the craft, the flat ground one could land on
fn topoInk(x: Px) -> Ink {
  var o = inkNone();
  if (x.s.d <= 0.0) { return o; }
  let water = sflag(SF_EARTH) && abs(x.h) < 1.5 && !x.s.tree && x.s.code < 57.0 && dot(x.s.n, upAt(x.rd, x.s.d)) > 0.995;
  var c = 0.0;
  var steps = array<f32, 12>(2.0, 5.0, 10.0, 20.0, 50.0, 100.0, 200.0, 500.0, 1000.0, 2000.0, 5000.0, 10000.0);
  for (var i = 0; i < 12; i++) {
    c = max(c, contourLine(x.h, steps[i], x.dh) * (0.45 + 0.05 * f32(i)));
  }
  let index = max(contourLine(x.h, 500.0, x.dh), contourLine(x.h, 100.0, x.dh) * step(x.dh, 3.0));
  let up = upAt(x.rd, x.s.d);
  let slope = degrees(acos(clamp(dot(x.s.n, up), -1.0, 1.0)));
  // (the cartographers' hillshade: a light from the north-west, 45° up, over the hypsometric tint — the relief read in a glance; the
  // local north from the body's pole)
  let eastV = cross(S.ax2.xyz, up);
  let east = select(S.right.xyz, normalize(eastV), dot(eastV, eastV) > 1e-8);
  let north = cross(up, east);
  let Lnw = normalize((north - east) * 0.70710678 + up);
  let shade = clamp(dot(x.s.n, Lnw) / 0.70710678, 0.0, 1.4);
  let haze = exp(-x.s.d / 80000.0);
  o.col = hypso(x.h) * mix(0.42, 0.18 + 0.36 * shade, haze);
  o.cover = select(0.62, 0.3, water);
  o.add = mix(vec3f(0.9, 0.75, 0.45) * 0.7, vec3f(1.0, 0.95, 0.85) * 1.2, index) * c * select(1.0, 0.0, water) * (0.35 + 0.65 * haze);
  // (the steep: red over 30°, amber over 15°; buildings and trees left to their own outline)
  let built = x.s.code >= 57.0 || x.s.tree;
  // (the slopes read near only — within 20 km the normal is the surface's; far, the depth's noise would hatch it all)
  if (!built && !water && x.s.d < 20000.0) {
    let steep = smoothstep(28.0, 34.0, slope);
    let mid = smoothstep(14.0, 18.0, slope) * (1.0 - steep);
    let hatch = step(0.55, fract((f32(x.gid.x) - f32(x.gid.y)) / 7.0));
    o.add += (vec3f(1.0, 0.2, 0.12) * steep + vec3f(1.0, 0.65, 0.1) * mid * 0.6) * hatch * 0.5 * haze;
  }
  // (the ground one could set down on, within 3 km: under 2.5° and bare — the raster's ground, no tree, no water, no object — marked by
  // small green crosses; the image's own ground under them)
  if (x.s.raster && !built && !water && x.s.code < 56.5 && x.s.d < 3000.0 && slope < 2.5) {
    let q = vec2f(x.gid % vec2i(14)) - 7.0;
    let cross2 = max(step(abs(q.x), 0.6) * step(abs(q.y), 3.0), step(abs(q.y), 0.6) * step(abs(q.x), 3.0));
    o.add += vec3f(0.35, 1.0, 0.45) * cross2 * 0.55 * (1.0 - smoothstep(2000.0, 3000.0, x.s.d));
  }
  // (TAWS: the terrain within 40 km against the craft's height, the avionics' dot densities — red over it, amber within 150 m under;
  // within 300 m under, a sparse green only near (15 km): the ground the craft clears well is left to the relief)
  if (sflag(SF_TAWS) && x.s.d < 40000.0 && !water) {
    let dz = x.h - SC.eye.y;
    if (dz > 0.0) {
      o.add += vec3f(1.0, 0.12, 0.08) * max(dots(x.gid, 6.0, 0.36, 1.0), 0.35) * 0.9;
    } else if (dz > -150.0) {
      o.add += vec3f(1.0, 0.7, 0.1) * dots(x.gid, 6.0, 0.3, 1.0) * 0.8;
    } else if (dz > -300.0 && x.s.d < 15000.0) {
      o.add += vec3f(0.2, 0.9, 0.3) * dots(x.gid, 12.0, 0.18, 1.0) * 0.35;
    }
  }
  return o;
}

// SC5 — ident: each surface's class, filled and outlined in its colour (the labels — the CPU's — over them)
fn identClass(x: Px) -> vec3f {
  let k = x.s.code;
  if (x.s.tree) { return vec3f(0.3, 1.0, 0.4); }
  if (k > 61.5 && k < 62.5) { return vec3f(1.0, 0.35, 0.85); }   // building
  if (k > 59.5 && k < 60.5) { return vec3f(0.85, 0.35, 1.0); }   // a building's box (far)
  if ((k > 60.5 && k < 61.5) || k > 62.5) { return vec3f(1.0, 0.72, 0.2); } // bridge
  // (PLAN-CLOTURES-PISCINES-AAA: the painted structures' leaf — surface-id.ts decodeSurface's rule —: a wall, fence or hedge, a pool)
  if (k > 56.5 && k < 57.5 && x.s.leaf > 10.97 && x.s.leaf < 12.0) { return vec3f(0.62, 0.5, 1.0); }  // a wall, fence, hedge
  if (k > 56.5 && k < 57.5 && x.s.leaf >= 12.0 && x.s.leaf < 13.0) { return vec3f(0.1, 0.95, 0.85); } // a pool
  if (k > 56.5 && k < 57.5) { return vec3f(0.7, 1.0, 1.0); }     // turbine
  if (k > 57.5 && k < 58.5) { return vec3f(1.0, 0.92, 0.25); }   // pylon
  if (k > 58.5 && k < 59.5) { return vec3f(0.75, 0.85, 1.0); }   // cloud
  if (sflag(SF_EARTH) && abs(x.h) < 1.5 && dot(x.s.n, upAt(x.rd, x.s.d)) > 0.995) { return vec3f(0.25, 0.55, 1.0); } // water
  return vec3f(0.25, 0.75, 0.7);                                  // ground
}
fn identInk(x: Px) -> Ink {
  var o = inkNone();
  if (x.s.d <= 0.0) { return o; }
  let c = identClass(x);
  let ground = !x.s.tree && x.s.code < 56.5;
  let haze = exp(-x.s.d / 50000.0);
  // (the objects filled, the ground only tinted; each object's outline in its colour; a faint scan-line texture)
  let scanl = 0.94 + 0.06 * step(0.5, fract(f32(x.gid.y) / 3.0));
  o.col = c * select(0.35, 0.12, ground) * scanl;
  o.cover = select(0.6, 0.4, ground);
  o.add = c * x.edge * (0.6 + 0.4 * haze) + c * select(0.08, 0.02, ground);
  return o;
}

// SC6 — space: the orbit (its points' directions joined), the sphere of influence, the prograde, the hole's rings
// (a line `w` radians wide at the angular distance `e`: its core, and a soft halo seven widths out so a thin figure reads)
fn lineInk(e: f32, w: f32) -> f32 {
  return (1.0 - smoothstep(w * 0.5, w * 1.5, e)) + 0.28 * (1.0 - smoothstep(w * 1.5, w * 7.0, e));
}
fn arcCover(rd: vec3f, a: vec3f, b: vec3f, w: f32) -> f32 {
  // (the angular distance from rd to the great arc a → b, as a line `w` radians wide)
  let n = cross(a, b);
  let ln = length(n);
  if (ln < 1e-7) { return 0.0; }
  let nn = n / ln;
  let off = abs(dot(rd, nn));
  // (within the arc: rd's projection between a and b)
  let pr = rd - nn * dot(rd, nn);
  if (dot(cross(a, pr), nn) < 0.0 || dot(cross(pr, b), nn) < 0.0) {
    let e = min(length(rd - a), length(rd - b));
    return lineInk(e, w);
  }
  return lineInk(off, w);
}
fn ringCover(rd: vec3f, dir: vec3f, sine: f32, w: f32) -> f32 {
  if (sine <= 0.0) { return 0.0; }
  let c = dot(rd, dir);
  if (c <= 0.0) { return 0.0; }
  let s = sqrt(max(1.0 - c * c, 0.0));
  return lineInk(abs(asin(clamp(s, 0.0, 1.0)) - asin(clamp(sine, 0.0, 1.0))), w);
}
fn spaceInk(x: Px) -> Ink {
  var o = inkNone();
  let w = S.ax0.w * 2.2;
  let rd = x.rd;
  // (the near body's limb: a thin cyan arc where its disc ends — from S's centre and radius)
  if (sflag(SF_BODY)) {
    let C = S.centre.xyz;
    let dc = length(C);
    if (dc > 1.0) {
      let sine = 1.0 / dc;
      o.add += CYAN * ringCover(rd, C / dc, sine, w) * 0.7;
    }
  }
  if (!sflag(SF_SPACE)) { return o; }
  // (about a body — not the hole —: its field's lines, great circles through its centre past its limb with chevrons falling in, and
  // its equipotentials at 1.5, 2 and 3 radii, dashed)
  if (sflag(SF_BODY) && SC.hole.w < 0.5) {
    let C = S.centre.xyz;
    let dc = length(C);
    if (dc > 1.05) {
      let Cn = C / dc;
      let c = dot(rd, Cn);
      let sd = 1.0 / dc;
      let s = sqrt(max(1.0 - c * c, 0.0));
      if (c > 0.0 && s > sd) {
        let pole = S.ax2.xyz - Cn * dot(S.ax2.xyz, Cn);
        let ap = select(normalize(pole), S.up.xyz, dot(pole, pole) < 1e-8);
        let bp = cross(Cn, ap);
        let side = rd - Cn * c;
        let phi = atan2(dot(side, bp), dot(side, ap));
        let stepA = 6.2831853 / 12.0;
        let dphi = abs(phi - stepA * round(phi / stepA));
        let out = asin(clamp(s, 0.0, 1.0)) / asin(sd);
        let fade = 1.0 - smoothstep(1.6, 3.0, out);
        let chev = 0.35 + 0.65 * step(0.6, fract(out * 6.0 + SC.time.x * 0.6));
        o.add += vec3f(0.55, 0.8, 1.0) * lineInk(dphi * s, w * 0.8) * fade * chev * 0.45;
        var ks = array<f32, 3>(1.5, 2.0, 3.0);
        for (var i = 0; i < 3; i++) {
          let sk = ks[i] / dc;
          if (sk < 0.98) {
            let dash = step(0.45, fract(phi * 36.0 / 6.2831853));
            o.add += vec3f(0.55, 0.8, 1.0) * ringCover(rd, Cn, sk, w * 0.7) * dash * 0.3;
          }
        }
      }
    }
  }
  // (about the hole: the ergosphere's outline — r = 1 + √(1 − a² cos² θ), dashed magenta — and the horizon's, unlensed (their image
  // lies within the shadow: a schematic); the sky's grid bent by the lens, past the shadow — the weak field to second order,
  // α = 4/b + 15π/(4b²), b the impact from the camera's r —, the light's paths read on the stars)
  if (SC.hole.w > 0.5) {
    let D = normalize(SC.ring.xyz);
    let c = dot(rd, D);
    let s = sqrt(max(1.0 - c * c, 0.0));
    let ax = SC.axis.xyz - D * dot(SC.axis.xyz, D);
    let ap = select(normalize(ax), S.up.xyz, dot(ax, ax) < 1e-8);
    let bp = cross(D, ap);
    let side = rd - D * c;
    let phi = atan2(dot(side, bp), dot(side, ap));
    let a = SC.hole.x;
    let rc = max(SC.hole.y, 1.01);
    if (c > 0.0) {
      let cp = cos(phi);
      let rE = 1.0 + sqrt(max(1.0 - a * a * cp * cp, 0.0));
      let rH = 1.0 + sqrt(max(1.0 - a * a, 0.0));
      let dash = step(0.5, fract(phi * 24.0 / 6.2831853));
      o.add += vec3f(1.0, 0.35, 0.9) * ringCover(rd, D, min(rE / rc, 0.999), w) * dash * 0.85;
      o.add += vec3f(0.65, 0.45, 1.0) * ringCover(rd, D, min(rH / rc, 0.999), w * 0.7) * 0.55;
    }
    let K = rc / sqrt(max(1.0 - 2.0 / rc, 1e-4));
    let b = K * s;
    let th = acos(clamp(c, -1.0, 1.0));
    if (b > SC.hole.z * 1.03 && th < 1.6) {
      let al = 4.0 / b + 11.781 / (b * b);
      let psi = th - al;
      let dpsi = abs(1.0 + (4.0 / (b * b) + 23.562 / (b * b * b)) * K * c);
      let stepP = radians(10.0);
      let gp = abs(psi - stepP * round(psi / stepP)) / max(dpsi, 1e-3);
      let stepF = 6.2831853 / 12.0;
      let gf = abs(phi - stepF * round(phi / stepF)) * s;
      let near = smoothstep(SC.hole.z * 1.03, SC.hole.z * 1.4, b) * (1.0 - smoothstep(1.2, 1.6, th));
      o.add += vec3f(0.45, 0.7, 1.0) * max(lineInk(gp, w * 0.7), lineInk(gf, w * 0.7) * 0.7) * near * 0.35;
    }
  }
  var rings = array<f32, 4>(SC.rings.x, SC.rings.y, SC.rings.z, SC.rings.w);
  var rc = array<vec3f, 4>(vec3f(1.0, 0.6, 0.2), vec3f(0.4, 1.0, 0.6), vec3f(0.6, 0.7, 1.0), vec3f(0.6, 0.7, 1.0));
  for (var i = 0; i < 4; i++) {
    o.add += rc[i] * ringCover(rd, normalize(SC.ring.xyz), rings[i], w * select(1.0, 0.7, i >= 2)) * select(0.9, 0.45, i >= 2);
  }
  // (the sphere of influence: a dashed amber circle round the body)
  if (SC.marks.w > 0.0 && sflag(SF_BODY)) {
    let C = normalize(S.centre.xyz);
    let dash = step(0.5, fract(atan2(dot(rd, S.up.xyz), dot(rd, S.right.xyz)) * 12.0));
    o.add += vec3f(1.0, 0.75, 0.25) * ringCover(rd, C, SC.marks.w, w) * dash * 0.8;
  }
  // (the prograde: a circle with three ticks, the flight path's marker)
  let pg = SC.marks.xyz;
  if (dot(pg, pg) > 0.5) {
    let c = dot(rd, pg);
    if (c > 0.0) {
      let a = acos(clamp(c, -1.0, 1.0));
      let r = S.ax0.w * 14.0;
      var m = 1.0 - smoothstep(w * 0.5, w * 1.5, abs(a - r));
      let side = rd - pg * c;
      let ux = dot(side, S.right.xyz);
      let uy = dot(side, S.up.xyz);
      let tick = (abs(uy) < w && abs(ux) > r && abs(ux) < r * 1.8) || (ux * ux < w * w && uy > r && uy < r * 1.8);
      if (tick) { m = 1.0; }
      o.add += vec3f(0.4, 1.0, 0.5) * m;
    }
  }
  // (the orbit: its points joined — a line, brighter ahead)
  let n = u32(SC.ring.w);
  var orb = 0.0;
  for (var i = 0u; i + 1u < n; i++) {
    let a = spacePts[i];
    let b = spacePts[i + 1u];
    if (a.w < 0.5) { continue; }
    orb = max(orb, arcCover(rd, a.xyz, b.xyz, w));
  }
  o.add += vec3f(0.35, 0.85, 1.0) * orb;
  // (a dark edge under each figure, its halo darkened: the lines read on Gargantua's bright disc as on the night)
  let lum = dot(o.add, vec3f(0.3, 0.5, 0.2));
  o.col = vec3f(0.0);
  o.cover = 0.6 * smoothstep(0.02, 0.3, lum);
  return o;
}

fn modeInk(m: u32, x: Px) -> Ink {
  switch (m) {
    case MODE_STRUCTURE: { return structureInk(x); }
    case MODE_LOAD: { return loadInk(x); }
    case MODE_TOPO: { return topoInk(x); }
    case MODE_IDENT: { return identInk(x); }
    case MODE_SPACE: { return spaceInk(x); }
    default: { return inkNone(); }
  }
}

// (the sample a thread writes: its index in the grid, the screen's centre last; -1 none)
fn sampleIndex(g: vec2u, W: u32, H: u32) -> i32 {
  if (g.x == W / 2u && g.y == H / 2u) { return i32(SCAN_GX * SCAN_GY); }
  let ix = g.x * SCAN_GX / W;
  let iy = g.y * SCAN_GY / H;
  if (g.x != ((2u * ix + 1u) * W) / (2u * SCAN_GX) || g.y != ((2u * iy + 1u) * H) / (2u * SCAN_GY)) { return -1; }
  return i32(iy * SCAN_GX + ix);
}
// (a sample: the sky d < 0 and class -1, the flown craft class -2, a tree 100, else the raster's code (0 the traced worlds' surfaces);
// off a body, latitude and longitude 1e9)
fn writeSample(i: u32, p: vec2i, craft: bool) {
  let rd = rayAt(vec2f(p) + 0.5);
  let s = surfAt(p, rd);
  var a = vec4f(0.0, -1.0, -1.0, 0.0);
  var b = vec4f(1e9, 1e9, -1.0, -1.0);
  if (craft || (s.raster && isCraft(s.id))) {
    a = vec4f(0.0, -1.0, -2.0, 0.0);
  } else if (s.d > 0.0) {
    a = vec4f(heightAt(rd, s.d), s.d, select(s.code, 100.0, s.tree), bitcast<f32>(s.id));
    if (sflag(SF_BODY)) {
      let ll = latLonAt(rd, s.d);
      b = vec4f(ll.x, ll.y, -1.0, -1.0);
      if (sflag(SF_LOAD)) {
        b.z = loadZ(ll, 0.0);
        b.w = loadZ(ll, 1.0);
      }
    }
  }
  scanSamples[2u * i] = a;
  scanSamples[2u * i + 1u] = b;
}

fn loadUnder(p: vec2i) -> vec4f {
  let ud = vec2i(textureDimensions(under));
  let u = textureLoad(under, clamp(p, vec2i(0), ud - 1), 0);
  return u;
}

@compute @workgroup_size(8, 8)
fn scan(@builtin(global_invocation_id) gid: vec3u) {
  let W = u32(S.res.x);
  let H = u32(S.res.y);
  if (gid.x >= W || gid.y >= H) { return; }
  let p = vec2i(gid.xy);
  let X = loadUnder(p);
  let G = S.fwd.w;
  let I = SC.held.w;
  // (the flown craft: never covered — where it went into the scene this frame, or its identity in the raster's)
  let md = vec2f(textureDimensions(craftMask));
  let craftPx = md.x > 1.0 && textureLoad(craftMask, vec2i(min((vec2f(p) + 0.5) * md / S.res.xy, md - 1.0)), 0).r > 0.5;
  let si = sampleIndex(gid.xy, W, H);
  if (si >= 0) { writeSample(u32(si), p, craftPx); }
  if (craftPx) {
    textureStore(overOut, gid.xy, X);
    return;
  }
  let rd = rayAt(vec2f(p) + 0.5);
  let s = surfAt(p, rd);
  if (sflag(SF_DEBUG)) {
    // (red the raster's, green the depth's kept, yellow the shell's for the depth, blue the shell missed: sky; grey no depth)
    var c = vec3f(0.3);
    let v = select(vec4f(0.0), textureLoad(wireDist, rasterTc(p), 0), sflag(SF_RASTER));
    if (v.b > 0.0) { c = vec3f(1.0, 0.1, 0.1); }
    else {
      let d0 = sceneDist(vec2f(p) + 0.5);
      let ds = shellHit(rd);
      if (sflag(SF_BODY) && S.centre.w > 0.5 && ds < 0.0) { c = vec3f(0.1, 0.2, 1.0); }
      else if (s.d != d0) { c = vec3f(1.0, 0.9, 0.1); }
      else if (d0 > 0.0) { c = vec3f(0.1, 1.0, 0.2); }
    }
    if (!sflag(SF_BODY)) { c *= 0.5; }
    if (S.centre.w < 0.5) { c = c * 0.5 + vec3f(0.5, 0.0, 0.5); }
    textureStore(overOut, gid.xy, vec4f(c * S.fwd.w * 0.5, X.a));
    return;
  }
  if (s.raster && isCraft(s.id)) {
    textureStore(overOut, gid.xy, X);
    return;
  }
  // (the pulse: where its front stands from this pixel — the surface's distance; the sky's past the horizon, a ring from the
  // screen's centre to its corners as the front runs on past the horizon — scanner/pass.ts scanWaveRadius)
  let rmax = max(SC.eye.w, 1.0);
  let ring = ringDistance(gid) / (0.5 * length(vec2f(S.up.w, 1.0)));
  let dWave = select(rmax * (1.0 + 0.8 * clamp(ring, 0.0, 1.0)), s.d, s.d > 0.0);
  let k = SC.wave.z;
  var waveFront = 0.0;
  var waveReveal = 0.0;
  if (k >= 0.0) {
    let R = SC.wave.x;
    let wf = SC.wave.y;
    let end = 1.0 - smoothstep(0.82, 1.0, k);
    let behind = R - dWave;
    waveFront = exp(-pow((dWave - R) / wf, 2.0)) * end;
    if (behind > 0.0) {
      // (what the front passed: bright behind it, a trail fading over a third of its radius, all gone at the pulse's end)
      waveReveal = end * smoothstep(0.0, wf, behind) * (0.35 + 0.65 * exp(-behind / (0.33 * R + wf)));
    }
  }
  // (the held scan: eased in by its own front out to the horizon, held, dissolved out in a grain)
  var heldReveal = 0.0;
  let hl = SC.held.x;
  let hp = u32(SC.held.y);
  if (hp == 1u) {
    let Rh = SC.up.w;
    heldReveal = 1.0 - smoothstep(Rh * 0.92 - SC.wave.y, Rh, dWave);
  } else if (hp == 2u) {
    heldReveal = 1.0;
  } else if (hp == 3u) {
    heldReveal = step(grainAt(gid) + 0.5, hl * 1.02);
  }
  // (the image under it, pulled a pixel or two towards the screen's centre at the front — the wave's shimmer)
  let toC = 0.5 * S.res.xy - (vec2f(p) + 0.5);
  let shift = waveFront * 2.5 * I;
  var Xs = X.rgb;
  if (shift > 0.05) { Xs = loadUnder(p + vec2i(round(normalize(toC + vec2f(1e-3)) * shift))).rgb; }
  let reveal = max(waveReveal, heldReveal);
  // (the view under the scan: cooled, dimmed — the instrument's look)
  let lum = dot(Xs, vec3f(0.2126, 0.7152, 0.0722));
  let tint = reveal * I;
  var o = mix(Xs, vec3f(lum) * vec3f(0.72, 0.95, 1.12), 0.55 * tint) * (1.0 - 0.25 * tint);
  if (reveal > 0.0) {
    // (the pixel's context: its point, height, height's change to the next pixel, outline, footprint)
    var x = Px(p, rd, s, rd * max(s.d, 0.0), 0.0, 1e9, 0.0, 0.0);
    if (s.d > 0.0) {
      x.h = heightAt(rd, s.d);
      x.fp = s.d * S.ax0.w;
      // (its height's change a pixel, over the step of its source — the raster's texels or the live target's, coarser than the image
      // under the temporal upsampling: a pixel's neighbour in the same texel changes nothing, and the contours would crowd)
      let src = select(SC.dims.xy, vec2f(textureDimensions(wireDist)), s.raster);
      let st = i32(ceil(max(S.res.x / max(src.x, 1.0), 1.0)));
      let d1 = distAt(p + vec2i(st, 0));
      let d2 = distAt(p + vec2i(0, st));
      var dh = 0.0;
      let o1 = vec2f(f32(st), 0.0);
      let o2 = vec2f(0.0, f32(st));
      if (d1 > 0.0) { dh = max(dh, abs(heightAt(rayAt(vec2f(p) + 0.5 + o1), d1) - x.h)); }
      if (d2 > 0.0) { dh = max(dh, abs(heightAt(rayAt(vec2f(p) + 0.5 + o2), d2) - x.h)); }
      x.dh = max(dh / f32(st), 1e-3);
      x.edge = edgeAt(p, s);
    }
    // (the pulse's mode where the pulse reveals, the held scan's where it does — the stronger leads)
    let wm = i32(SC.wave.w);
    let hm = u32(SC.held.z);
    var ink = inkNone();
    if (heldReveal > 0.0) {
      var a = modeInk(hm, x);
      a.add *= heldReveal;
      a.cover *= heldReveal;
      ink = a;
    }
    if (waveReveal > 0.0 && wm >= 0 && (u32(wm) != hm || heldReveal < waveReveal)) {
      var b = modeInk(u32(wm), x);
      // (the pulse's objects flash as the front reaches them)
      let flash = 1.0 + 2.0 * exp(-max(SC.wave.x - dWave, 0.0) / (SC.wave.y * 3.0));
      b.add *= waveReveal * flash;
      b.cover *= waveReveal;
      ink = inkOver(ink, b);
    }
    o = o * (1.0 - ink.cover * I) + ink.col * G * ink.cover * I + ink.add * G * I;
  }
  // (the front: a cyan band over the surfaces, sparkling in its grain; brighter on the edges it crosses)
  if (waveFront > 0.0) {
    let sparkle = 0.75 + 0.5 * grainAt(gid + vec3u(u32(SC.time.y) % 7u, 0u, 0u));
    o += CYAN * G * waveFront * I * sparkle * select(0.35, 1.1, s.d > 0.0);
  }
  // (the held scan's own front, easing in)
  if (hp == 1u) {
    let Rh = SC.up.w;
    o += CYAN * G * exp(-pow((dWave - Rh) / max(SC.wave.y, Rh * 0.02), 2.0)) * 0.8 * I;
  }
  // (held on: a faint sweep line going down the screen every 2.5 s, the screen's edges cooled)
  if (heldReveal > 0.0) {
    let sweep = fract(SC.time.x / 2.5);
    let yy = (f32(p.y) + 0.5) / S.res.y;
    let band = exp(-pow((yy - sweep) * 90.0, 2.0)) * 0.18;
    let edgeV = smoothstep(0.35, 0.75, length((vec2f(p) + 0.5) / S.res.xy - 0.5));
    o += CYAN * G * (band + edgeV * 0.08) * heldReveal * I;
  }
  textureStore(overOut, gid.xy, vec4f(o, X.a));
}
