import { TABLE_LIFT, TABLE_SHORE, TABLE_TERRAIN, TABLE_TERRAIN_PREV } from "../gpu-tables";
import { SHORE_HEADER_VEC4S, SHORE_NODE_VEC4S } from "./earth-shore-layout";
import { LIFT_DMAX, LIFT_HMAX, LIFT_ND, LIFT_NH } from "./refraction-lift-layout";
import { TERRAIN_CACHE_HEADER, TERRAIN_CACHE_N, TERRAIN_CACHE_NODE_VEC4S, TERRAIN_CACHE_RING_LAST } from "./terrain-cache-layout";

/** The relief's shadow map's side [texels] (system/terrain-raster.ts encodeSunShadow, trace.wgsl sunShadowFar). */
/** a cascade's side in the relief's shadow atlas [texels] (T6: two cascades side by side — 2N × N) */
export const TERRAIN_SUN_N = 2048;
/** the relief's shadow cascades (T6): their count in the atlas */
export const TERRAIN_SUN_CASCADES = 2;
/** the finest cache level drawn into the second cascade (9.8 m texels: the 9.5 m level and finer are the first's, which covers
 *  them — its ±1.5 km about the camera) */
const TERRAIN_CACHE_SUN_C1 = 3;
/** The visibility target: r the ground's distance [m], g the scenery's instance drawn nearest (system/scenery-raster.ts),
 *  b the nearest surface's distance [m] (the ground's, or the instance's proxy in front of it). */
export const TERRAIN_RASTER_FORMAT: GPUTextureFormat = "rgba32float";
/** the visibility pass's second target: the moving meshes' motion on the image since the frame before [px] (xy), z 1 where given
 *  (PLAN-J1 J1-2 — the temporal passes reproject those pixels by it, the rest by the camera and the depth) */
export const TERRAIN_RASTER_MOTION_FORMAT: GPUTextureFormat = "rgba16float";
/** the pipelines that draw no motion: the second target declared, not written */
export const NO_MOTION: GPUColorTargetState = { format: TERRAIN_RASTER_MOTION_FORMAT, writeMask: 0 };
/** The surface's identity (PLAN-J1 J1-2, system/surface-id.ts): object 20 bits | generation 12 bits, 0 nothing — the Earth's
 *  visibility pass's third target, beside the distance and the motion */
export const TERRAIN_RASTER_ID_FORMAT: GPUTextureFormat = "r32uint";
/** a pipeline of that pass that leaves the identity as it is (a mark: no object of its own) */
export const NO_ID: GPUColorTargetState = { format: TERRAIN_RASTER_ID_FORMAT, writeMask: 0 };
import { geoidLibrary, terrainHeightLibrary, type TerrainCacheSources } from "./terrain-cache";
import {
  TERRAIN_FAR_COLS,
  TERRAIN_FAR_ROWS,
  TERRAIN_FAR_UNIFORM_BYTES,
  TERRAIN_RASTER_MAX_PIXELS,
  TERRAIN_RASTER_UNIFORM_BYTES,
} from "./terrain-raster-frame";
import { rasterGroundCode } from "./terrain-raster-hint";
import { ZOOM_LEVEL, ZOOM_OVER, type ZoomDraw, zoomHole } from "./terrain-zoom";
import {
  RASTER_MESH_INDEX_BYTES,
  RASTER_MESH_VERTEX_BYTES,
  type RasterMesh,
  runwayMeshKey,
  terrainRasterMesh,
} from "./terrain-raster-mesh";
import { blocksCasting, blocksSeen, drawSeen } from "./terrain-cull";
import type { MeshReply, MeshRequest } from "./terrain-mesh-worker";
import type { TerrainWindow } from "./terrain-cache-layout";

/**
 * The sea's surface (PLAN-MER-WEBGPU S2, after web-ocean): the FFT's waves as a mesh — sea/surface-nodes.ts's quadtree, a grid a
 * node, its vertices displaced by the cascades (sea/fft-gpu.ts: each cascade's (Dx, height, Dz) at the mip its vertices' spacing
 * resolves), laid on the Earth's curve under the camera at the sea's level, lifted by the air as the ground (R4b) — drawn into
 * its own distance target, its own depth (its crests hide its troughs). A fragment is kept on the open sea's pixels shadeLite
 * found (moments.x, kind 0: the coast's line shadeLite's, at the pixel) and on the sky's (a crest over the sea's horizon); never
 * on the cockpit's. Then seaResolve writes its distance into moments.y — the surface's distance the water's pass reads —, a
 * crest over the sky marked the sea's. A crest before the land behind it — a cliff, a hill over a bay — kept where its own point is
 * the sea's by the shore's distances (system/earth-shore.ts: 6 to 390 m nodes, from the cache's own heights) and the land behind
 * stands over the waves' bound: no sea over a beach, a polder or a low field (PLAN-MER-WEBGPU S2's limit, lifted 10 Nov).
 */
const SEA_SURFACE_WGSL = `
struct SeaS {
  // the camera's tangent axes in the body's frame — the grid's x and y — (w: the waves' weight, renderer seaParams), up there
  // (w: the camera's height over the sea [m])
  tuC: vec4f, tcC: vec4f, upC: vec4f,
  // the sea's anchored axes (the tracer's P.sea[0], [1]) (w: the Earth's radius there [m]; unused)
  tu: vec4f, tc: vec4f,
  // the camera on the anchored axes [m] (the tracer's P.sea[2].xy), unused; the 2 × 2 map of a tangent offset onto them
  cam: vec4f, map: vec4f,
  // the cascades' periods [m]; each cascade's anchor's offset (u, c), two a vec4
  L: vec4f, off0: vec4f, off1: vec4f,
  // the cascades computed, the grid's quads a side, a level 0 node's range [m], the waves' bound [m]
  misc: vec4f,
};
@group(1) @binding(40) var<uniform> sea: SeaS;
@group(1) @binding(41) var seaTex: texture_2d_array<f32>;
@group(1) @binding(42) var seaSmp: sampler;
@group(1) @binding(43) var<storage, read> seaNodesIn: array<vec4f>;
@group(1) @binding(44) var<storage, read> seaMom: array<vec2f>;
@group(1) @binding(45) var seaImage: texture_2d<f32>;
@group(1) @binding(46) var<storage, read_write> seaMomOut: array<vec2f>;
struct SeaV { @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) pb: vec3f };
// The shore's distance at a geodetic normal g [m] (trace.wgsl seaShoreDist's: the tracer's table, the finest level holding g); 1e5
// where none does
fn seaShoreR(g: vec3f) -> f32 {
  for (var s = 0u; s < ${SHORE_HEADER_VEC4S / 2}u; s++) {
    let r = table[${TABLE_SHORE}u + 2u * s];
    let q = table[${TABLE_SHORE}u + 2u * s + 1u];
    if (q.z < 0.5) { continue; }
    let dl = atan2(-g.x * r.y + g.y * r.x, g.x * r.x + g.y * r.y);
    let sz = clamp(g.z, -1.0, 1.0);
    let uv = vec2f(dl, asin(clamp(sz * r.w - sqrt(max(1.0 - sz * sz, 0.0)) * r.z, -1.0, 1.0))) * q.x;
    if (min(uv.x, uv.y) < 1.0 || max(uv.x, uv.y) >= 255.0) { continue; }
    let i = vec2u(floor(uv));
    let f = fract(uv);
    let base = ${TABLE_SHORE}u + ${SHORE_HEADER_VEC4S}u + s * ${SHORE_NODE_VEC4S}u;
    let n00 = i.y * 257u + i.x;
    let n10 = n00 + 1u;
    let n01 = n00 + 257u;
    let n11 = n01 + 1u;
    let a = table[base + n00 / 4u][n00 % 4u];
    let b = table[base + n10 / 4u][n10 % 4u];
    let c = table[base + n01 / 4u][n01 % 4u];
    let d = table[base + n11 / 4u][n11 % 4u];
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  return 1e5;
}
fn seaUvC(x: vec2f, c: u32) -> vec2f {
  let o = select(sea.off1, sea.off0, c < 2u);
  return (x + select(o.zw, o.xy, (c & 1u) == 0u)) / sea.L[c];
}
@vertex fn seaVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SeaV {
  let node = seaNodesIn[ii];
  let n = u32(sea.misc.y);
  let g = vec2f(f32(vi % (n + 1u)), f32(vi / (n + 1u)));
  let spacing = node.z / f32(n);
  var xy = node.xy + g * spacing;
  // (CDLOD: onto the next coarser level's vertices over the outer fifth of the node's range, measured from the camera in 3D)
  let R = sea.misc.z * exp2(node.w);
  let d3 = length(vec3f(xy, sea.upC.w));
  let mk = clamp((d3 - 0.8 * R) / (0.2 * R), 0.0, 1.0);
  xy -= fract(g * 0.5) * 2.0 * spacing * mk;
  let eff = spacing * (1.0 + mk);
  // (its place on the sea's anchored axes — the tracer's coordinates: the mesh and the shading at the same waves)
  let xa = vec2f(sea.map.x * xy.x + sea.map.y * xy.y, sea.map.z * xy.x + sea.map.w * xy.y) + sea.cam.xy;
  var disp = vec3f(0.0);
  for (var c = 0u; c < u32(sea.misc.x + 0.5); c++) {
    let lod = log2(max(eff * 256.0 / sea.L[c], 1.0)) + 0.5;
    if (lod < 8.5) { disp += textureSampleLevel(seaTex, seaSmp, seaUvC(xa, c), i32(3u * c), lod).xyz; }
  }
  disp *= sea.tuC.w;
  // (laid on the curve: the tangent offset bent down the sphere of the Earth's radius there — 2 R sin²(θ/2) —, the waves' height
  // up and their drift along the sea's axes)
  let hv = xy.x * sea.tuC.xyz + xy.y * sea.tcC.xyz + disp.x * sea.tu.xyz + disp.z * sea.tc.xyz;
  let hd = length(hv);
  let th = hd / sea.tu.w;
  let sth = select(1.0, sin(th) / th, th > 1e-6);
  let sh = sin(0.5 * th);
  var p = hv * sth + sea.upC.xyz * (disp.y - sea.upC.w - 2.0 * sea.tu.w * sh * sh);
  // (R4b: lifted where the air shows it, as the ground)
  p += sea.upC.xyz * liftNearM(length(p), 0.0);
  var v: SeaV;
  v.pb = p;
  v.p = vec3f(dot(p, u.right.xyz), dot(p, u.up.xyz), dot(p, u.forward.xyz));
  v.clip = vec4f(v.p.x / u.right.w + u.output.z * v.p.z, v.p.y / u.up.w + u.output.w * v.p.z, u.forward.w, v.p.z);
  return v;
}
@fragment fn seaFs(v: SeaV) -> @location(0) vec4f {
  let ip = vec2i(floor(v.clip.xy));
  let idx = u32(ip.y) * u32(u.image.x) + u32(ip.x);
  let mk = seaMom[idx].x;
  // (the cockpit's cabin: never)
  if (mk < -0.5 && mk > -1.5) { discard; }
  // (the open sea's pixels shadeLite found — kind 0, moments.x in [−5.25, −5): the surface whatever lies under it; the sky's —
  // no ground drawn there —: a crest standing over the sea's horizon)
  let vis = textureLoad(distanceImage, ip, 0);
  let isSea = mk < -5.0 && mk >= -5.2501;
  let sky = vis.r <= 0.0 && vis.b <= 0.0;
  let ds = length(v.p);
  if (!isSea && !sky) {
    // (a crest before the land: the ground behind it farther, standing over the waves' bound — its height from the camera's, its
    // distance, the curve —, and the crest's own point the sea's by the shore's distances — a beach, a polder, a field: land)
    let dg = vis.r;
    // (and nothing nearer before it: the nearest surface drawn — b: a tree, a building's proxy before the ground — farther than the
    // crest too. 25 Nov 2026: the ground's alone was tested — a lifted crest at the horizon 25–57 km off, the land behind it
    // farther, was kept over the trees 10 m before the camera on Mont Faron: the sea's pale horizon drawn through them, a straight
    // band along the horizon — gone without the air's lift, which raised the crest over the land's line)
    let dn = select(dg, vis.b, vis.b > 0.0);
    if (!(dg > ds + 1.0) || !(dn > ds + 1.0)) { discard; }
    let O = sea.upC.xyz * (sea.tu.w + sea.upC.w);
    let hG = length(normalize(v.pb) * dg + O) - sea.tu.w;
    if (!(hG > sea.misc.w)) { discard; }
    let x = seaShoreR(normalize(v.pb + O));
    if (!(x > 3.0 && x < 9e4)) { discard; }
  }
  return vec4f(ds, 0.0, 0.0, 0.0);
}
// The surface's distance into moments.y (shadeLite's convention: metres over mPerM — u.image.z), a crest over the sky marked the
// open sea's whole; the rest left as it is.
@compute @workgroup_size(8, 8, 1)
fn seaResolve(@builtin(global_invocation_id) id: vec3u) {
  if (f32(id.x) >= u.image.x || f32(id.y) >= u.image.y) { return; }
  let d = textureLoad(seaImage, vec2i(id.xy), 0).r;
  if (d <= 0.0) { return; }
  let idx = id.y * u32(u.image.x) + id.x;
  let m = seaMomOut[idx];
  let isSea = m.x < -5.0 && m.x >= -5.2501;
  seaMomOut[idx] = vec2f(select(-5.25, m.x, isSea), d / u.image.z);
}
`;

/** The pilot's geometry and inspector, deliberately separate from radiance and the reference tracer. */
export function terrainRasterShader(trace: string): string {
  const library = terrainHeightLibrary(trace, true, 1);
  return `
${library}
${geoidLibrary(trace, library, "table")}
const GRID_N = ${TERRAIN_CACHE_N}u;
struct U {
  origin: vec4f, reference: vec4f, figure: vec4f,
  right: vec4f, up: vec4f, forward: vec4f,
  image: vec4f, output: vec4f,
  // the next coarser level drawn about this one (T3, its geomorphose): xy this grid's nodes' offset on it (× w), z its heights'
  // place in the table, w the two grids' ratio (2 or 4; 0: none — the last ring, the rings off)
  morph: vec4f,
  // (the frame before's view that followed — PLAN-J1 J1-2's analytic motion of the ground — retired with it, PLAN-J2 J2-8)
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> table: array<vec4f>;
// (T3: the band along a level's edge where its vertices slide onto the next coarser level's triangles — whole over the first
// MORPH_FULL nodes, where that level's mesh overlaps it — RING_OVERLAP and a coarse cell —, none past MORPH_BAND)
const MORPH_FULL = 8.0;
const MORPH_BAND = 16.0;
// (a level's node as drawn — T4: its last bake faded in over the one before, that one's share in its header's s.w: the level
// from its heights' place in the table)
fn cacheNode(base: u32, i: vec2u) -> f32 {
  let node = i.y * GRID_N + i.x;
  let h = table[base + node / 4u][node % 4u];
  let k = (base - ${TABLE_TERRAIN + TERRAIN_CACHE_HEADER}u) / ${TERRAIN_CACHE_NODE_VEC4S}u;
  let share = table[${TABLE_TERRAIN}u + 2u * k + 1u].w;
  if (share <= 0.0) { return h; }
  return mix(h, table[${TABLE_TERRAIN_PREV}u + k * ${TERRAIN_CACHE_NODE_VEC4S}u + node / 4u][node % 4u], share);
}
// (R4b, contract C0-3: the lift the air gives the ground at a slant distance d [m] and a height hP [m over the sea] — the
// tracer's own table and reading, trace.wgsl refrLiftM; 0 without it — renderer.liftOn)
fn liftF(n: u32) -> f32 { return table[${TABLE_LIFT}u + 2u + n / 4u][n % 4u]; }
fn refrLiftM(d: f32, hP: f32) -> f32 {
  if (table[${TABLE_LIFT}u].x < 0.5) { return 0.0; }
  let x = sqrt(clamp(d / ${LIFT_DMAX.toFixed(1)}, 0.0, 1.0)) * ${(LIFT_ND - 1).toFixed(1)};
  let y = sqrt(clamp(hP / ${LIFT_HMAX.toFixed(1)}, 0.0, 1.0)) * ${(LIFT_NH - 1).toFixed(1)};
  let i = min(u32(x), ${LIFT_ND - 2}u);
  let j = min(u32(y), ${LIFT_NH - 2}u);
  let fx = x - f32(i);
  let fy = y - f32(j);
  let a = mix(liftF(j * ${LIFT_ND}u + i), liftF(j * ${LIFT_ND}u + i + 1u), fx);
  let b = mix(liftF((j + 1u) * ${LIFT_ND}u + i), liftF((j + 1u) * ${LIFT_ND}u + i + 1u), fx);
  return mix(a, b, fy);
}
// (as the tracer's liftNearM: the scenery's polynomial under 50 km — the table's second vec4 —, the table past 60 km)
fn liftNearM(d: f32, hP: f32) -> f32 {
  if (table[${TABLE_LIFT}u].x < 0.5) { return 0.0; }
  let c = table[${TABLE_LIFT}u + 1u];
  var near = 0.0;
  if (c.w > 0.5) {
    let L = (c.x + c.y * d) * d * d;
    near = L * smoothstep(0.5 * c.z, c.z, L / max(d, 1.0));
  }
  if (d < 50000.0) { return near; }
  return mix(near, refrLiftM(d, hP), smoothstep(50000.0, 60000.0, d));
}
// (terrainPoint's up and height over the sea at the last vertex — the projection's lift reads them)
var<private> TP_UP: vec3f;
var<private> TP_H: f32;
@group(0) @binding(2) var distanceImage: texture_2d<f32>;
@group(0) @binding(3) var<storage, read> referenceDepth: array<f32>;
struct Vertex { @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f };
// (T5: a level's mark and its smooth normal in the target's a — an integer below 2²⁴, exact in its float: the mark's code
// × 2¹⁸ — terrain-raster-hint.ts RASTER_CODE —, the normal's octahedron 2 × 9 bits, each 1…511 — 0: none)
fn rasterCode(code: f32, n: vec3f) -> f32 {
  if (dot(n, n) < 0.25) { return code * 262144.0; }
  let m = normalize(n);
  var o = m.xy / (abs(m.x) + abs(m.y) + abs(m.z));
  if (m.z < 0.0) { o = (1.0 - abs(o.yx)) * select(vec2f(-1.0), vec2f(1.0), o >= vec2f(0.0)); }
  let q = clamp(round((o * 0.5 + 0.5) * 510.0) + 1.0, vec2f(1.0), vec2f(511.0));
  return code * 262144.0 + q.x * 512.0 + q.y;
}

// A level's ground at a place of its grid [m over the sea]: its nodes' bilinear (its mesh's vertices are its nodes), and near
// its window's edge the geomorphose onto the next coarser level's triangles (T3)
fn levelHeight(ij: vec2f) -> f32 {
  let b0 = u32(u.origin.w);
  var h: f32;
  // (a node — the mesh's vertices, but where a runway's outline cut a cell —: its own height, one read)
  if (all(ij == floor(ij))) {
    h = cacheNode(b0, vec2u(ij));
  } else {
    let cell = min(vec2u(floor(ij)), vec2u(GRID_N - 2u));
    let blend = ij - vec2f(cell);
    h = mix(mix(cacheNode(b0, cell), cacheNode(b0, cell + vec2u(1u, 0u)), blend.x),
            mix(cacheNode(b0, cell + vec2u(0u, 1u)), cacheNode(b0, cell + vec2u(1u, 1u)), blend.x), blend.y);
  }
  if (u.morph.w > 0.5) {
    // (T3, the geomorphose: near its window's edge, the vertex onto the coarser level's surface as it is drawn — its very
    // triangle, the mesh's diagonal (1,0)–(0,1), barycentric: not the bilinear, (h00 + h11 − h10 − h01)/4 off at a cell's
    // centre, in the valleys and on the crests —; at the edge the two levels one surface, no triangle piercing the other)
    let e = min(min(ij.x, ij.y), min(f32(GRID_N - 1u) - ij.x, f32(GRID_N - 1u) - ij.y));
    let w = clamp((MORPH_BAND - e) / (MORPH_BAND - MORPH_FULL), 0.0, 1.0);
    if (w > 0.0) {
      let c = (ij + u.morph.xy) / u.morph.w;
      let cc = vec2u(clamp(floor(c), vec2f(0.0), vec2f(f32(GRID_N - 2u))));
      let f = clamp(c - vec2f(cc), vec2f(0.0), vec2f(1.0));
      let b = u32(u.morph.z);
      let h10 = cacheNode(b, cc + vec2u(1u, 0u));
      let h01 = cacheNode(b, cc + vec2u(0u, 1u));
      var hc: f32;
      if (f.x + f.y <= 1.0) {
        let h00 = cacheNode(b, cc);
        hc = h00 + f.x * (h10 - h00) + f.y * (h01 - h00);
      } else {
        let h11 = cacheNode(b, cc + vec2u(1u, 1u));
        hc = h11 + (1.0 - f.x) * (h01 - h11) + (1.0 - f.y) * (h10 - h11);
      }
      h = mix(h, hc, w);
    }
  }
  return h;
}
// (T5) A grid vertex's smooth normal on the Earth's axes: its level's slopes there (central differences of levelHeight —
// the geomorphose's included —, one-sided at the window's edge) on its geodetic east, north and up; none on a runway's graded
// ground (its triangles flat: the target's normal then the mesh's — trace.wgsl rasterNormal)
fn terrainNormal(vertex: vec3f, graded: bool) -> vec3f {
  if (graded) { return vec3f(0.0); }
  let ij = vertex.xy;
  let d = (ij - vec2f(f32(GRID_N - 1u) * 0.5)) / u.figure.w;
  let sa = u.reference.z * cos(d.y) + u.reference.w * sin(d.y);
  let ca = u.reference.w * cos(d.y) - u.reference.z * sin(d.y);
  let cl = u.reference.x * cos(d.x) - u.reference.y * sin(d.x);
  let sl = u.reference.y * cos(d.x) + u.reference.x * sin(d.x);
  let up = vec3f(ca * cl, ca * sl, sa);
  let last = f32(GRID_N - 1u);
  let x0 = max(ij.x - 1.0, 0.0); let x1 = min(ij.x + 1.0, last);
  let y0 = max(ij.y - 1.0, 0.0); let y1 = min(ij.y + 1.0, last);
  // (a node's step [m]: the figure's radius of curvature over the nodes a radian — the meridian's within 0.7 %, a slope's)
  let step = u.figure.x / u.figure.w;
  let gx = (levelHeight(vec2f(x1, ij.y)) - levelHeight(vec2f(x0, ij.y))) / ((x1 - x0) * step * max(ca, 1e-3));
  let gy = (levelHeight(vec2f(ij.x, y1)) - levelHeight(vec2f(ij.x, y0))) / ((y1 - y0) * step);
  let east = vec3f(-sl, cl, 0.0);
  let north = vec3f(-sa * cl, -sa * sl, ca);
  return normalize(up - gx * east - gy * north);
}
// A grid vertex's point, camera-relative on the Earth's axes [m]
// (the sine of a small angle, exact in float32 — under a quarter of a radian: a grid's half —: the M1's own is off by 1.9e-7 near zero
// whatever the angle, 1.2 m on the ground, a node of the finest level: nodes fell on one another, the ground drawn as slabs and low walls —
// measured 28 Dec 2026, macOS 27.2, Chrome 159)
fn sinSmall(x: vec2f) -> vec2f {
  let q = x * x;
  return x * (1.0 - q / 6.0 * (1.0 - q / 20.0 * (1.0 - q / 42.0)));
}
// Whether a grid vertex stands on a runway's graded ground (its geodetic up — the window's reference turned —: runwayGrade's)
fn vertexGraded(ij: vec2f) -> bool {
  let d = (ij - vec2f(f32(GRID_N - 1u) * 0.5)) / u.figure.w;
  let sa = u.reference.z * cos(d.y) + u.reference.w * sin(d.y);
  let ca = u.reference.w * cos(d.y) - u.reference.z * sin(d.y);
  let cl = u.reference.x * cos(d.x) - u.reference.y * sin(d.x);
  let sl = u.reference.y * cos(d.x) + u.reference.x * sin(d.x);
  return runwayGrade(vec3f(ca * cl, ca * sl, sa)).x > 0.0;
}
// (graded: on a runway's graded ground — runwayGrade, read once a vertex: vertexGraded)
fn terrainPoint(vertex: vec3f, graded: bool) -> vec3f {
  let ij = vertex.xy;
  let d = (ij - vec2f(f32(GRID_N - 1u) * 0.5)) / u.figure.w;
  // Exact trigonometric sums, with cos(d)-1 evaluated without cancellation.
  let halfSin = sinSmall(d * 0.5);
  let sd = sinSmall(d);
  let cm = -2.0 * halfSin.y * halfSin.y;
  let ds = u.reference.z * cm + u.reference.w * sd.y;
  let dc = u.reference.w * cm - u.reference.z * sd.y;
  let sa = u.reference.z + ds;
  let ca = u.reference.w + dc;
  let root = sqrt(1.0 - u.figure.y * sa * sa);
  let dn = u.figure.x * u.figure.y * ds * (sa + u.reference.z) / (root * (u.figure.z + root));
  let dr = dn * ca + u.figure.x * dc;
  let x = dr * cos(d.x) - 2.0 * u.figure.x * u.reference.w * halfSin.x * halfSin.x;
  let y = (u.figure.x + dn) * ca * sd.x;
  let z = (1.0 - u.figure.y) * (dn * sa + u.figure.x * ds);
  let cl = u.reference.x * cos(d.x) - u.reference.y * sin(d.x);
  let sl = u.reference.y * cos(d.x) + u.reference.x * sin(d.x);
  let normal = vec3f(ca * cl, ca * sl, sa);
  var h: f32;
  // The exact grading and detail suppression, not a second approximation of runway flattening.
  if (graded) { h = earthHeightExactG(normal, vertex.z); } else { h = levelHeight(ij); }
  TP_UP = normal;
  TP_H = h;
  // (above the sea, the cache's and the exact heights: over the ellipsoid by the geoid — trace.wgsl earthHeightG)
  h += geoidN(normal);
  let delta = vec3f(x * u.reference.x - y * u.reference.y, x * u.reference.y + y * u.reference.x, z);
  return u.origin.xyz + delta + vec3f(ca * cl, ca * sl, sa) * h;
}
@vertex fn terrainVs(@location(0) vertex: vec3f) -> Vertex { return terrainVertex(vertex); }
fn terrainVertex(vertex: vec3f) -> Vertex {
  let graded = vertexGraded(vertex.xy);
  // (R4b: the point seen where the air shows it — lifted along its up by Λ(d, h); the projection's alone — terrainSunVs, the
  // bake, the CPU never)
  let p0 = terrainPoint(vertex, graded);
  let p = p0 + TP_UP * liftNearM(length(p0), TP_H);
  var v: Vertex;
  v.n = terrainNormal(vertex, graded);
  v.p = vec3f(dot(p, u.right.xyz), dot(p, u.up.xyz), dot(p, u.forward.xyz));
  // Infinite reversed-Z, near plane in metres, WebGPU clip depth [0,1].
  // (the frame's sub-pixel jitter in NDC — output.zw, renderer.rasterJitter — the rays' own)
  v.clip = vec4f(v.p.x / u.right.w + u.output.z * v.p.z, v.p.y / u.up.w + u.output.w * v.p.z, u.forward.w, v.p.z);
  return v;
}
// The relief seen from the Sun (its shadow map — trace.wgsl sunShadowFar): an orthographic view along its direction,
// right and up over half-widths [m], the depth the distance towards the Sun over twice its half-range, nearer the Sun less
// — T6: a cascade's, its centre (xy, along right and up [m] from the camera: on its texels' grid, the shadows' edges still while
// the camera moves) —, drawn into its square of the cascades' atlas (the pass's viewport)
struct Sun { right: vec4f, up: vec4f, toward: vec4f, centre: vec4f };
@group(0) @binding(5) var<uniform> sun: Sun;
@vertex fn terrainSunVs(@location(0) vertex: vec3f) -> @builtin(position) vec4f {
  let p = terrainPoint(vertex, vertexGraded(vertex.xy));
  let z = clamp(0.5 - dot(p, sun.toward.xyz) / (2.0 * sun.toward.w), 0.0, 1.0);
  return vec4f((dot(p, sun.right.xyz) - sun.centre.x) / sun.right.w, (dot(p, sun.up.xyz) - sun.centre.y) / sun.up.w, z, 1.0);
}
// (r: the ground's distance [m]; g: the scenery's instance drawn there — none here, the scenery's draw writes it alone, and
// its proxy's distance over b; a: the patch's code, 1, and its smooth normal — T5)
// (the ground: no object — its identity 0, as its g; PLAN-J1 J1-2)
struct GroundOut { @location(0) vis: vec4f, @location(2) id: u32 };
@fragment fn terrainFs(v: Vertex) -> GroundOut { let d = length(v.p); return GroundOut(vec4f(d, 0.0, d, rasterCode(1.0, v.n)), 0u); }
// A far ring: a coarser level's grid (its cells four times the next finer one's), its triangles under that finer one left out
// of its mesh (system/terrain-raster.ts drawRing) — xy its nodes' place on the finer one's grid (×4 and this offset), z the
// overlap kept along the finer one's edge [its nodes] —; w its mark's code in a (1 + its rank from the patch + 8 × its step,
// how many levels coarser than the reference patch: the tracer's tolerance — trace.wgsl RHINT_TOL —; terrain-raster-hint.ts)
@group(0) @binding(6) var<uniform> ring: vec4f;
// The EOTS's thermal view (PLAN-GUERRE-AAA W13b — Sam, 2 Dec 2026: an infrared camera, the reduced thermal pipeline): the same patch and
// rings from the jet toward its line of sight (its own frames: system/thermal-view.ts), each fragment its ground's apparent temperature
// 0…1 — the sea steady (a little warmer than the land at night, cooler by day), the land warmed by the Sun on its slope, cooled with
// height and by night, its grain; the path's air over it with the distance. Raw temperature in r (the palette at the composite).
struct Thermal { sun: vec4f, mode: vec4f };
@group(0) @binding(7) var<uniform> thermal: Thermal;
struct ThermalV { @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) up: vec3f, @location(3) h: f32 };
@vertex fn thermalVs(@location(0) vertex: vec3f) -> ThermalV {
  let v = terrainVertex(vertex);
  var o: ThermalV;
  o.clip = v.clip;
  o.p = v.p;
  o.n = v.n;
  o.up = TP_UP;
  o.h = TP_H;
  return o;
}
// (Sam, 2 Dec 2026: « rends les airports visibles dans l'EOTS ») The runways near (the tracer's own — P.runways, the four nearest the
// view —) in temperature at a geodetic up g, a pixel px metres wide there: x, the pavement's share (the strip and its shoulders — a
// world runway its own width —, a made-up airfield's taxiway left of it and its apron); y, its paint's (the edges, the centre line's
// dashes, the threshold's bars, the aiming points) — each faded over a pixel, none under two
fn thermalRunway(g: vec3f, px: f32) -> vec2f {
  let point = earthSurface(g);
  var pave = 0.0;
  var paint = 0.0;
  for (var k = 0u; k < rwyCount(); k++) {
    if ((runwayFlags(k) & 256u) != 0u) { continue; }
    let d = point - earthSurface(P.runways[1u + 4u * k].xyz);
    let L = P.runways[1u + 4u * k].w;
    if (dot(d, d) > (L + 2000.0) * (L + 2000.0)) { continue; }
    let a = dot(d, P.runways[2u + 4u * k].xyz);
    let cs = dot(d, P.runways[3u + 4u * k].xyz);
    let c = abs(cs);
    let hw = P.runways[2u + 4u * k].w;
    let world = (runwayFlags(k) & 16u) != 0u;
    let grass = ((runwayFlags(k) >> 1u) & 7u) != 0u;
    let f = max(px, 0.3);
    let inA = clamp((a + 30.0) / f, 0.0, 1.0) * clamp((L + 30.0 - a) / f, 0.0, 1.0);
    let strip = inA * clamp((hw + 7.0 - c) / f, 0.0, 1.0);
    // (a made-up airfield — sites.ts, A2/A3 —: its taxiway 150 m left of the axis, 23 m wide, and its apron at the middle, 120 m deep)
    var taxi = 0.0;
    if (!world) {
      taxi = inA * clamp((11.5 - abs(cs + 150.0)) / f, 0.0, 1.0);
      let mid = abs(a - L * 0.5);
      taxi = max(taxi, clamp((200.0 - mid) / f, 0.0, 1.0) * clamp((-cs - 160.0) / f, 0.0, 1.0) * clamp((cs + 280.0) / f, 0.0, 1.0));
      // (the links between: every 600 m along, square to the axis)
      let link = abs(fract(a / 600.0 + 0.5) - 0.5) * 600.0;
      taxi = max(taxi, inA * clamp((11.0 - link) / f, 0.0, 1.0) * clamp((-cs - hw) / f, 0.0, 1.0) * clamp((cs + 150.0) / f, 0.0, 1.0));
    }
    pave = max(pave, select(max(strip, taxi), strip * 0.6, grass));
    if (grass || px > 6.0) { continue; }
    // (its paint, white — cooler under the Sun than the asphalt —: the edges, the centre line's 30 m dashes and 20 m gaps, 36 m of
    // threshold bars at each end, the aiming points' two blocks 300 m in)
    let on = inA * clamp((hw - c) / f, 0.0, 1.0);
    let edge = clamp((0.9 - abs(c - hw + 1.0)) / f, 0.0, 1.0);
    let dash = select(0.0, clamp((0.45 - c) / f, 0.0, 1.0), fract(a / 50.0) < 0.6);
    let ae = min(a, L - a);
    let bars = select(0.0, clamp((0.9 - abs(fract(c / 3.6) * 3.6 - 1.8)) / f, 0.0, 1.0), ae > 6.0 && ae < 42.0 && c > 2.0 && c < hw - 3.0);
    let aim = select(0.0, 1.0, ae > 300.0 && ae < 360.0 && c > 6.0 && c < 15.0);
    paint = max(paint, on * max(max(edge, dash), max(bars, aim)));
  }
  return vec2f(pave, paint);
}
@fragment fn thermalFs(v: ThermalV) -> @location(0) vec4f {
  let d = length(v.p);
  let day = thermal.sun.w;
  let lit = max(dot(normalize(v.n), thermal.sun.xyz), 0.0);
  // (its grain: the ground's own patchwork — fields, rock, roofs — some 30 m cells, hashed on its place)
  let cell = floor(v.up * 2.2e5);
  let grain = fract(sin(dot(cell, vec3f(12.9898, 78.233, 37.719))) * 43758.5453);
  var t: f32;
  if (v.h <= 0.3) {
    t = mix(0.40, 0.34, day) + 0.015 * grain;
  } else {
    t = 0.26 + (1.0 - day) * 0.06 + day * (0.10 + 0.34 * lit) + 0.08 * (grain - 0.5);
    t -= clamp(v.h / 3500.0, 0.0, 1.0) * 0.14;
  }
  // (the runways: asphalt warmer than the grass under the Sun — it drinks it — and by night — it keeps it —; its paint cooler by day)
  if (rwyCount() > 0u && thermal.mode.z > 0.5) {
    let r = thermalRunway(normalize(v.up), d * thermal.mode.y);
    t = mix(t, 0.34 + 0.06 * (1.0 - day) + day * (0.24 + 0.34 * lit), r.x);
    t = mix(t, t - 0.10 * day - 0.02, r.y);
  }
  // (the air between: the far ground towards the path's own radiance)
  t = mix(t, 0.33, 1.0 - exp(-d / 30000.0));
  return vec4f(t, 0.0, 0.0, 1.0);
}
@fragment fn ringFs(v: Vertex) -> GroundOut {
  let d = length(v.p);
  return GroundOut(vec4f(d, 0.0, d, rasterCode(ring.w, v.n)), 0u);
}
// The ground past the last ring, to the horizon (the rings end ±314 km about the camera at most, half that where their window has
// not moved yet; the horizon 195 km from 3 km up, 1 130 km from 100): a grid of azimuths × distances about the camera, over the
// view's azimuths, from inside the last ring's edge — found for each azimuth — to where a summit as high as the Earth's drops under
// the horizon, its steps a constant share of the distance. Its heights the bake's (earthH, the tiles then the global map) filtered to
// its own steps — it moves with the camera: finer heights would swim —, the geoid, the air's lift as the vertices'. Its pixels the
// material's, as a ring one coarser. (It was main's — one ray a 16-pixel block, rebuilt —, the relief's march and its whole shading
// in that kernel for these few rows: two thirds of its compile. Marched a pixel here first, 23 Dec 2026: 27 ms from 60 km up.)
// eye: the camera on the Earth's axes [m], w the first azimuth; up, east, north its geodetic frame, their w the azimuths' step, the
// farthest angle from the camera, the nearest where no ring is; mark: x its code, y the last ring's half side the grid starts at
// [its nodes; ≤ 0 none], z the depth's bias — a hair behind that ring's —
struct Far { eye: vec4f, up: vec4f, east: vec4f, north: vec4f, mark: vec4f };
@group(0) @binding(8) var<uniform> farAt: Far;
const FAR_COLS = ${TERRAIN_FAR_COLS}u;
const FAR_ROWS = ${TERRAIN_FAR_ROWS}u;
fn farDir(dir: vec3f, s: f32) -> vec3f { return normalize(farAt.up.xyz * cos(s) + dir * sin(s)); }
// (a geodetic direction's place in the last ring's window: nodes from its centre, the farther of the two)
fn farNodes(g: vec3f) -> f32 {
  let dl = atan2(g.y * u.reference.x - g.x * u.reference.y, g.x * u.reference.x + g.y * u.reference.y);
  let db = asin(clamp(g.z, -1.0, 1.0)) - atan2(u.reference.z, u.reference.w);
  return max(abs(dl), abs(db)) * u.figure.w;
}
@vertex fn farVs(@builtin(vertex_index) i: u32) -> Vertex {
  let az = farAt.eye.w + f32(i % (FAR_COLS + 1u)) * farAt.up.w;
  let dir = farAt.north.xyz * cos(az) + farAt.east.xyz * sin(az);
  let s1 = farAt.east.w;
  var s0 = farAt.north.w;
  if (farAt.mark.y > 0.0) {
    var hi = min(2.0 * f32(GRID_N) / u.figure.w, 1.5);
    s0 = 0.0;
    for (var k = 0u; k < 12u; k++) {
      let m = 0.5 * (s0 + hi);
      if (farNodes(farDir(dir, m)) < farAt.mark.y) { s0 = m; } else { hi = m; }
    }
  }
  // (a horizon nearer than the ring's edge: the grid folded there, nothing drawn)
  let k = log(max(s1 / max(s0, 1e-7), 1.0)) / f32(FAR_ROWS);
  let s = s0 * exp(k * f32(i / (FAR_COLS + 1u)));
  let g = farDir(dir, s);
  let a = u.figure.x * u.figure.z;
  // (the step of the grid there, the wider of the two: the heights' filter, half of it, and the slopes' reach)
  let cell = max(s * max(k, farAt.up.w) * a, 1.0);
  let h = max(earthH(g, 0.5 * cell, true).x, 0.0);
  let N = a / sqrt(1.0 - u.figure.y * g.z * g.z);
  let p0 = vec3f(N * g.xy, N * (1.0 - u.figure.y) * g.z) - farAt.eye.xyz + g * (h + geoidN(g));
  let p = p0 + g * liftNearM(length(p0), h);
  let east = normalize(vec3f(-g.y, g.x + 1e-9, 0.0));
  let north = cross(g, east);
  let reach = 0.5 * cell;
  let he = max(earthH(normalize(g + east * (reach / a)), 0.5 * cell, true).x, 0.0);
  let hn = max(earthH(normalize(g + north * (reach / a)), 0.5 * cell, true).x, 0.0);
  var v: Vertex;
  v.n = normalize(g - (he - h) / reach * east - (hn - h) / reach * north);
  v.p = vec3f(dot(p, u.right.xyz), dot(p, u.up.xyz), dot(p, u.forward.xyz));
  v.clip = vec4f(v.p.x / u.right.w + u.output.z * v.p.z, v.p.y / u.up.w + u.output.w * v.p.z, u.forward.w * farAt.mark.z, v.p.z);
  return v;
}
@fragment fn farFs(v: Vertex) -> GroundOut {
  let d = length(v.p);
  return GroundOut(vec4f(d, 0.0, d, rasterCode(farAt.mark.x, v.n)), 0u);
}
// D27 (PLAN-REGLAGES-MACHINES, Q20) — the mesh in lines, stage 0's style 1: the patch's and the rings' own triangles drawn again as
// their edges (a line list pulled from their index buffers — WebGPU has no polygon mode), against the visibility's kept depth
// (read-only, the lines pulled toward the eye: the faces drawn by the visibility hide the lines behind them). r 1 where a line is, g the
// mesh (0 the patch, k the k-th ring) over 16 — shaders/stage0.wgsl reads it.
// D32 (Sam's choice, made lean): each vertex placed once — wirePrep, a compute pass a mesh, as terrainVs places it (its heights, the
// geoid, the air's lift), its clip position kept in wirePoints at the mesh's base —; then each edge once (the way its indices grow),
// its two ends read from there: off the image, thinned out, or under the threshold, an empty line before any rasterising. Measured
// before (D27's: every edge's end placed again, each edge twice): 4.3–6.0 ms on the M1 Max, the vertices' count the cost.
@group(2) @binding(0) var<storage, read> wireIndex: array<u32>;
@group(2) @binding(1) var<storage, read> wireVertex: array<f32>;
@group(2) @binding(2) var<storage, read_write> wirePrepOut: array<vec4f>;
@group(2) @binding(3) var<storage, read> wirePoints: array<vec4f>;
// (the mesh's first point in wirePoints, its vertices' count)
struct WireMesh { base: u32, count: u32, pad0: u32, pad1: u32 };
@group(2) @binding(4) var<uniform> wireMesh: WireMesh;
struct WireV { @builtin(position) clip: vec4f, @location(0) @interpolate(flat) mesh: f32, @location(1) @interpolate(flat) px: f32 };
fn wireNode(i: u32) -> vec3f {
  return vec3f(wireVertex[3u * i], wireVertex[3u * i + 1u], wireVertex[3u * i + 2u]);
}
@compute @workgroup_size(64) fn wirePrep(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= wireMesh.count) { return; }
  let v = terrainVertex(wireNode(g.x));
  // (pulled toward the eye by a pixel's depth across the face — more at grazing incidence, where one pixel of the ground spans much
  // depth: the line on its own face kept, the faces nearer — a ridge — still hiding it)
  let nE = select(v.n, TP_UP, dot(v.n, v.n) < 0.25);
  let nC = vec3f(dot(nE, u.right.xyz), dot(nE, u.up.xyz), dot(nE, u.forward.xyz));
  let inc = max(abs(dot(normalize(nC), normalize(v.p))), 0.03);
  let pull = 1.002 + 4.0 * u.up.w / (u.image.y * inc);
  wirePrepOut[wireMesh.base + g.x] = vec4f(v.clip.xy, v.clip.z * pull, v.clip.w);
}
// (a clip position on the image [px from its centre])
fn wirePx(c: vec4f) -> vec2f { return c.xy / c.w * 0.5 * u.image.xy; }
@vertex fn wireVs(@builtin(vertex_index) k: u32, @builtin(instance_index) mesh: u32) -> WireV {
  // (six vertices a triangle: its edges 0–1, 1–2, 2–0, in its winding; a the edge's first corner, b its second, c the third; this
  // vertex a (k even) or b. What an edge drops, both its ends drop alike — decided from the edge, not the vertex: an empty line, out of
  // the clip volume)
  let t = k / 6u;
  let e = (k % 6u) / 2u;
  let i0 = wireIndex[t * 3u + e];
  let i1 = wireIndex[t * 3u + (e + 1u) % 3u];
  var o: WireV;
  o.clip = vec4f(0.0, 0.0, -1.0, 1.0);
  o.mesh = f32(mesh);
  o.px = 0.0;
  // (each edge once — the mesh's triangles wound alike, an edge between two of them runs both ways: the way its indices grow kept.
  // Lost, the edges along the grid's last row and first column — under the next ring's overlap, which draws them — and those round a
  // ring's hole — under the finer level's ground)
  if (i0 >= i1) { return o; }
  let A = wirePoints[wireMesh.base + i0];
  let B = wirePoints[wireMesh.base + i1];
  // (both ends off the same side of the image, in front of the eye: not seen)
  if (A.w > 0.0 && B.w > 0.0 &&
      ((A.x < -A.w && B.x < -B.w) || (A.x > A.w && B.x > B.w) || (A.y < -A.w && B.y < -B.w) || (A.y > A.w && B.y > B.w))) {
    return o;
  }
  // (the mesh's density on the image, from its triangle there: where two neighbouring rows (columns) of the grid stand under 8 px apart
  // — c's distance from the edge —, only one row in n is drawn, n a power of two, the edges along it whole: the mesh's own lines,
  // thinned —; a diagonal, or a runway's cut, only where its triangle stands 6 px high: from 600 m the far ground, foreshortened, is a
  // felt of lines otherwise)
  let C = wirePoints[wireMesh.base + wireIndex[t * 3u + (e + 2u) % 3u]];
  var px = 1e4;
  if (min(A.w, min(B.w, C.w)) > 1.0) {
    let sa = wirePx(A);
    let ab = wirePx(B) - sa;
    let ac = wirePx(C) - sa;
    let cr = abs(ab.x * ac.y - ab.y * ac.x);
    let a = wireNode(i0).xy;
    let d = wireNode(i1).xy - a;
    if (abs(d.y) < 1e-3 || abs(d.x) < 1e-3) {
      // (along i: the rows' gap, its row a.y; along j: the columns', its column a.x)
      let along = abs(d.y) < 1e-3;
      let gap = cr / max(length(ab), 1e-6);
      let n = exp2(clamp(ceil(log2(8.0 / max(gap, 1e-4))), 0.0, 10.0));
      let r = select(a.x, a.y, along) / n;
      px = select(0.0, 1e4, abs(r - round(r)) < 1e-3);
    } else {
      px = cr / max(max(length(ab), max(length(ac), length(ac - ab))), 1e-6);
    }
  }
  // (thinned out, or under the fragment's threshold: empty — smoothstep(2, 6) below)
  if (px <= 2.0) { return o; }
  o.clip = select(A, B, (k & 1u) == 1u);
  o.px = px;
  return o;
}
@fragment fn wireFs(v: WireV) -> @location(0) vec4f {
  let a = smoothstep(2.0, 6.0, v.px);
  if (a <= 0.0) { discard; }
  return vec4f(a, v.mesh / 16.0, 0.0, 1.0);
}

@vertex fn screenVs(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  let p = array<vec2f, 3>(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
  return vec4f(p[k], 0, 1);
}
fn pixelDistance(i: vec2i) -> f32 { return textureLoad(distanceImage, i, 0).r; }
fn pixelPoint(i: vec2i) -> vec3f {
  let uv = (vec2f(i) + 0.5) / u.image.xy;
  let ray = normalize(vec3f((2.0 * uv.x - 1.0) * u.right.w, (1.0 - 2.0 * uv.y) * u.up.w, 1.0));
  return ray * pixelDistance(i);
}
@fragment fn inspectFs(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let dims = vec2i(u.image.xy);
  let i = clamp(vec2i(pixel.xy / u.output.xy * u.image.xy), vec2i(0), dims - 1);
  let distance = pixelDistance(i);
  if (distance <= 0.0) { discard; }
  if (u.image.w < 0.5) {
    let shade = 1.0 - clamp(log2(1.0 + distance) / log2(1000001.0), 0.0, 1.0);
    return vec4f(vec3f(shade), 1);
  }
  if (u.image.w < 1.5) {
    let l = max(i - vec2i(1,0), vec2i(0)); let r = min(i + vec2i(1,0), dims - 1);
    let b = max(i - vec2i(0,1), vec2i(0)); let t = min(i + vec2i(0,1), dims - 1);
    if (min(min(pixelDistance(l), pixelDistance(r)), min(pixelDistance(b), pixelDistance(t))) <= 0.0) {
      return vec4f(1,0.5,0,1);
    }
    let n0 = cross(pixelPoint(r) - pixelPoint(l), pixelPoint(t) - pixelPoint(b));
    let n = n0 * inverseSqrt(max(dot(n0,n0), 1e-20));
    return vec4f(0.5 + 0.5 * select(n, -n, dot(n, pixelPoint(i)) > 0.0), 1);
  }
  let baseline = referenceDepth[u32(i.y) * u32(dims.x) + u32(i.x)];
  if (baseline <= 0.0 || baseline >= 1e8) { return vec4f(1,0.8,0,1); }
  let error = distance - baseline * u.image.z;
  let amount = clamp(log2(1.0 + abs(error)) / log2(101.0), 0.0, 1.0);
  let color = select(vec3f(0.05,0.25,1), vec3f(1,0.1,0.05), error > 0.0);
  return vec4f(mix(vec3f(0.05,0.7,0.1), color, amount), 1);
}
${SEA_SURFACE_WGSL}
`;
}

/** the band along a finer level's edge [its nodes] a ring's triangles overlap it by: both drawn there, no crack */
const RING_OVERLAP = 4;
/** A far ring to draw about the patch: its level's frame (terrainRasterFrame), level and window, its nodes' offset on the next
 *  finer level's grid (×4 and this: its hole), how many levels coarser than the patch it is. */
/** The far ground's grid's triangles (farVs): its vertices row by row, a row TERRAIN_FAR_COLS + 1 of them. */
export function farGridIndices(): Uint16Array<ArrayBuffer> {
  const [C, R] = [TERRAIN_FAR_COLS, TERRAIN_FAR_ROWS];
  const out = new Uint16Array(6 * C * R);
  let n = 0;
  for (let r = 0; r < R; r++)
    for (let c = 0; c < C; c++) {
      const a = r * (C + 1) + c;
      out.set([a, a + 1, a + C + 1, a + 1, a + C + 2, a + C + 1], n);
      n += 6;
    }
  return out;
}
export interface TerrainRing {
  frame: Float32Array<ArrayBuffer>;
  level: number;
  window: TerrainWindow;
  hole: [number, number];
  /** its nodes' spacing over the next finer level's (4, or 2 between the finest two) */
  ratio: number;
  step: number;
  /** its rank from the patch (1 the first ring): its seams' mark (T2) */
  rank: number;
}
/** each triangle's corners' box (min x, max x, min y, max y — grid units) of a ring's grid, once a grid (they are shared: plainGrids) */
const ringBoxCache = new WeakMap<object, Float32Array>();
function ringBoxes(mesh: { vertices: Float32Array; indices: Uint32Array }): Float32Array {
  let b = ringBoxCache.get(mesh);
  if (b) return b;
  const v = mesh.vertices,
    ix = mesh.indices;
  b = new Float32Array((ix.length / 3) * 4);
  for (let t = 0, i = 0; i < ix.length; t += 4, i += 3) {
    const a = 3 * ix[i]!,
      c = 3 * ix[i + 1]!,
      e = 3 * ix[i + 2]!;
    b[t] = Math.min(v[a]!, v[c]!, v[e]!);
    b[t + 1] = Math.max(v[a]!, v[c]!, v[e]!);
    b[t + 2] = Math.min(v[a + 1]!, v[c + 1]!, v[e + 1]!);
    b[t + 3] = Math.max(v[a + 1]!, v[c + 1]!, v[e + 1]!);
  }
  ringBoxCache.set(mesh, b);
  return b;
}

let ringScratch = new Uint32Array(0);
/** A ring's triangles kept: those not wholly inside the finer level (x = v·ratio + hole in (RING_OVERLAP, last − RING_OVERLAP) at their
 *  three corners) — tests/terrain-ring-cut.test.ts: the same set as the corners tested one by one. `kept` is a shared scratch array: its
 *  first `n` read before the next call. `also`: a second grid over the ring, its triangles cut out alike (the zoom's: terrain-zoom.ts) */
export function ringCut(
  mesh: { vertices: Float32Array; indices: Uint32Array; starts: Uint32Array },
  hole: readonly number[],
  ratio: number,
  also?: { hole: readonly number[]; ratio: number },
) {
  const ix = mesh.indices;
  const last = TERRAIN_CACHE_N - 1;
  const box = ringBoxes(mesh);
  const lo = (RING_OVERLAP - hole[0]!) / ratio,
    hi = (last - RING_OVERLAP - hole[0]!) / ratio,
    loY = (RING_OVERLAP - hole[1]!) / ratio,
    hiY = (last - RING_OVERLAP - hole[1]!) / ratio;
  // (none: an empty box)
  const [lo2, hi2, loY2, hiY2] = also
    ? [0, 1].flatMap((k) => [(RING_OVERLAP - also.hole[k]!) / also.ratio, (last - RING_OVERLAP - also.hole[k]!) / also.ratio])
    : [1, 0, 1, 0];
  // (into one scratch array, grown when needed, not a new one at each step: 1.5 MB a rebuild, four a second in flight — the collector's
  // work; the caller copies its first n out before the next call)
  if (ringScratch.length < ix.length) ringScratch = new Uint32Array(ix.length);
  const kept = ringScratch;
  let n = 0;
  // (the mesh's blocks — terrain-cull.ts — kept: each one's first index among those kept)
  const starts = new Uint32Array(mesh.starts.length);
  let k = 1;
  for (let t = 0, i = 0; i < ix.length; t += 4, i += 3) {
    while (i >= mesh.starts[k]!) starts[k++] = n;
    if (
      !(box[t]! > lo && box[t + 1]! < hi && box[t + 2]! > loY && box[t + 3]! < hiY) &&
      !(also && box[t]! > lo2! && box[t + 1]! < hi2! && box[t + 2]! > loY2! && box[t + 3]! < hiY2!)
    ) {
      kept[n++] = ix[i]!;
      kept[n++] = ix[i + 1]!;
      kept[n++] = ix[i + 2]!;
    }
  }
  starts.fill(n, k);
  return { kept, n, starts };
}

interface RingState {
  key: string;
  /** its cut (level, the finer level's hole, the ratio) and the level its vertices were written for: a window's step alone changes neither
   *  — the rings' grid is the level's, the same for every window (terrain-raster-mesh.ts plainGrids) */
  cutKey: string;
  vertexLevel: number;
  indexCount: number;
  /** its blocks (terrain-cull.ts): each one's first index */
  starts: Uint32Array | null;
  /** D32: its vertices written (the wire's placing pass) */
  vertexCount: number;
  vertex: GPUBuffer;
  index: GPUBuffer;
  uniform: GPUBuffer;
  hole: GPUBuffer;
  bind: GPUBindGroup | null;
  heightBind: GPUBindGroup | null;
  table: GPUBuffer | null;
  sources: TerrainCacheSources | null;
  /** (T6) its bind groups for each cascade of the shadow atlas, and the table they were made with */
  sunBinds: (GPUBindGroup | null)[];
  sunTable: GPUBuffer | null;
  /** under the zoom grid (terrain-zoom.ts): its triangles with that grid's place cut out too, for the ground's pass and the relief's shadow
   *  map, which draw it; the other views of the ground draw the ring whole */
  zoomed: { key: string; index: GPUBuffer; count: number; starts: Uint32Array } | null;
}

interface Attachments {
  distance: GPUTexture;
  /** the moving meshes' motion (TERRAIN_RASTER_MOTION_FORMAT; PLAN-J1 J1-2): the Earth's visibility pass only */
  motion: GPUTexture;
  /** the surface's identity (TERRAIN_RASTER_ID_FORMAT; PLAN-J1 J1-2): the Earth's visibility pass only */
  identity: GPUTexture;
  /** the visibility's reversed-Z depth, kept (stored) by the Earth's pass — the final depth's contract, J1-2 */
  depth: GPUTexture;
  width: number;
  height: number;
}

/** One bounded WGS84 patch, one level at a time. Its depth is not yet authoritative for gameplay. */
export class TerrainRaster {
  /** the attachments' pixel budget (renderer.rasterMaxPixels: the game's, or a film's larger one — PLAN-RENDU-VIDEO-AAA RV6) */
  maxPixels = TERRAIN_RASTER_MAX_PIXELS;
  private mesh: GPURenderPipeline | null = null;
  private overlays = new Map<GPUTextureFormat, GPURenderPipeline | null>();
  private module: GPUShaderModule;
  private inspectLayout: GPUBindGroupLayout;
  private uniform: GPUBuffer | null = null;
  /** the frame's view as the mesh is drawn with it (struct U): the kernels' that sort the pixels it drew — lite-tiles.ts */
  get view(): GPUBuffer | null {
    return this.uniform;
  }
  private index: GPUBuffer | null = null;
  private vertex: GPUBuffer | null = null;
  private meshKey = "";
  private indexCount = 0;
  private starts: Uint32Array | null = null;
  /** the ground's blocks out of the image not drawn (terrain-cull.ts; false: whole, a measure), its indices drawn and all, last frame */
  cullOn = true;
  drawnIndices = 0;
  allIndices = 0;
  /** D32: the patch's vertices written (the wire's placing pass: one invocation each) */
  private vertexCount = 0;
  private columns = 0;
  private rows = 0;
  private meshBuilds = 0;
  /** the meshes made ahead in the worker (the next window's), by key; the one asked and not back yet */
  private meshWorker: Worker | null | undefined;
  private meshReady = new Map<string, RasterMesh>();
  private meshAsked = "";
  /** the patch's meshes taken ready from the worker, made in the frame (none ready), the worker's last time [ms] */
  private meshAhead = 0;
  private meshInFrame = 0;
  private meshWorkerMs = 0;
  private conforming = false;
  private cutVertices = 0;
  private cutTriangles = 0;
  private meshBind: GPUBindGroup | null = null;
  private table: GPUBuffer | null = null;
  private heightSources: TerrainCacheSources | null = null;
  private heightBind: GPUBindGroup | null = null;
  private attachments: Attachments | null = null;
  private retired = new Set<Attachments>();
  // the sea's surface (PLAN-MER-WEBGPU S2): its pipelines, target (distance, depth), uniform, nodes and bind groups
  private seaPipe: GPURenderPipeline | null | undefined;
  private seaResolvePipe: GPUComputePipeline | null | undefined;
  private seaTarget: { distance: GPUTexture; depth: GPUTexture; width: number; height: number } | null = null;
  private seaUniform: GPUBuffer | null = null;
  private seaNodeBuf: GPUBuffer | null = null;
  private seaBinds: { key: unknown[]; draw0: GPUBindGroup; draw1: GPUBindGroup; res0: GPUBindGroup; res1: GPUBindGroup } | null = null;
  private seaIndex: { grid: number; buf: GPUBuffer } | null = null;
  /** a node's grid of quads as indices (its (grid + 1)² vertices from the vertex index — seaVs) */
  private seaGridIndex(grid: number): GPUBuffer {
    if (this.seaIndex?.grid === grid) return this.seaIndex.buf;
    this.seaIndex?.buf.destroy();
    const idx = new Uint16Array(grid * grid * 6);
    let k = 0;
    for (let j = 0; j < grid; j++)
      for (let i = 0; i < grid; i++) {
        const a = i + j * (grid + 1),
          b = a + 1,
          c = a + grid + 1,
          d = c + 1;
        idx.set([a, c, d, a, d, b], k);
        k += 6;
      }
    const buf = this.device.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(buf, 0, idx);
    this.seaIndex = { grid, buf };
    return buf;
  }
  /** the sea's surface last drawn: its nodes, frames drawn */
  seaStats = { nodes: 0, frames: 0, reason: "off" };
  private disposed = false;
  private error: string | null = null;
  private encodedFrames = 0;
  private active = false;
  private reason = "compiling";
  private level = -1;
  // the relief seen from the Sun: its depth map (trace.wgsl sunShadowFar), its pipeline, uniform and bind groups
  readonly sunDepth: GPUTexture;
  private sunPipe: GPURenderPipeline | null = null;
  private sunUniform: GPUBuffer;
  /** (T6) each cascade's view from the Sun — the patch's and each ring's bind groups with it */
  private sunUniforms: GPUBuffer[];
  private sunBinds: (GPUBindGroup | null)[] = [];
  private sunTable: GPUBuffer | null = null;
  private sunHeightBind: GPUBindGroup | null = null;
  private sunSources: TerrainCacheSources | null = null;
  sunFrames = 0;
  // the far rings (levels coarser than the patch's, each about the next finer): their pipeline and each one's mesh and bindings
  private ringPipe: GPURenderPipeline | null = null;
  private rings: RingState[] = [];
  ringsDrawn = 0;
  // the ground past the last ring (farFs): its pipeline, its uniform, its bindings — made again with the ring's they share
  private farPipe: GPURenderPipeline | null = null;
  private farUniform: GPUBuffer;
  private farIndex: GPUBuffer;
  private farBind: { u: GPUBuffer; table: GPUBuffer; bind: GPUBindGroup } | null = null;
  private farHeight: { sources: TerrainCacheSources; bind: GPUBindGroup } | null = null;
  /** whether the far ground was drawn this frame (stats) */
  farDrawn = false;
  /** the rings drawn this frame and their levels (T6: drawn again into the shadow cascades) */
  private ringsLast: { r: RingState; level: number; frame?: Float32Array<ArrayBuffer> }[] = [];
  /** (W13b) the patch's frame drawn last (its uniform's), for a second view of the same meshes */
  private patchFrame: Float32Array<ArrayBuffer> | null = null;
  private thermalPipe: GPURenderPipeline | null = null;
  private thermalPending = false;
  private thermalBufs: GPUBuffer[] = [];
  private thermalBinds: { table: GPUBuffer; u: GPUBuffer; th: GPUBuffer; bind: GPUBindGroup }[] = [];
  private thermalHeight: { sources: TerrainCacheSources; bind: GPUBindGroup } | null = null;
  /** (T6) what the cascades were last drawn from — skipped while it stays the same: a still view, a tripod */
  private sunKey = "";
  sunSkipped = 0;
  /** whether the last encodeSunShadow drew the cascades (else they were kept: the caller's frame of them unchanged) */
  sunDrewNow = false;

  constructor(
    private device: GPUDevice,
    trace: string,
  ) {
    this.module = device.createShaderModule({ code: terrainRasterShader(trace), label: "terrain raster pilot" });
    this.sunDepth = device.createTexture({
      label: "relief seen from the Sun",
      size: [TERRAIN_SUN_CASCADES * TERRAIN_SUN_N, TERRAIN_SUN_N],
      format: "depth32float",
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.farUniform = device.createBuffer({ size: TERRAIN_FAR_UNIFORM_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const grid = farGridIndices();
    this.farIndex = device.createBuffer({ size: grid.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.farIndex, 0, grid);
    this.sunUniform = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sunUniforms = Array.from({ length: TERRAIN_SUN_CASCADES }, () =>
      device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    );
    void device
      .createRenderPipelineAsync({
        layout: "auto",
        vertex: {
          module: this.module,
          entryPoint: "terrainSunVs",
          buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }] }],
        },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
      })
      .then(
        (p) => {
          if (!this.disposed) this.sunPipe = p;
        },
        (e) => this.failed(e),
      );
    this.inspectLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "unfilterable-float" } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } },
      ],
    });
    this.buildGround();
  }

  /** The ground's two pipelines — the patch's and the rings' —; their bind groups made again from the new layouts. (PLAN-J1 J1-2's
   *  analytic motion of the ground — its own entry points, a switch on the renderer — never had a reader: retired, PLAN-J2 J2-8.) */
  private buildGround(): void {
    const d = this.device;
    const make = (entryPoint: string) =>
      d.createRenderPipelineAsync({
        layout: "auto",
        vertex: {
          module: this.module,
          entryPoint: "terrainVs",
          buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }] }],
        },
        fragment: {
          module: this.module,
          entryPoint,
          // (the motion target left alone where the ground is: the moving meshes' alone write it)
          targets: [{ format: TERRAIN_RASTER_FORMAT }, NO_MOTION, { format: TERRAIN_RASTER_ID_FORMAT }],
        },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
      });
    Promise.all([make("terrainFs"), make("ringFs")]).then(
      ([mesh, ring]) => {
        if (this.disposed) return;
        this.mesh = mesh;
        this.ringPipe = ring;
        // (the bind groups from the new layouts: made again at the next draw)
        this.heightSources = null;
        this.table = null;
        for (const r of this.rings) {
          r.bind = null;
          r.heightBind = null;
          r.sources = null;
        }
      },
      (e) => this.failed(e),
    );
    void d
      .createRenderPipelineAsync({
        layout: "auto",
        vertex: { module: this.module, entryPoint: "farVs" },
        fragment: {
          module: this.module,
          entryPoint: "farFs",
          targets: [{ format: TERRAIN_RASTER_FORMAT }, NO_MOTION, { format: TERRAIN_RASTER_ID_FORMAT }],
        },
        primitive: { topology: "triangle-list" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
      })
      .then(
        (p) => {
          if (!this.disposed) this.farPipe = p;
        },
        (e) => this.failed(e),
      );
  }

  /** The far ground after the meshes: `frame` its uniform (terrain-raster-frame.ts terrainFarFrame), `u` the last mesh's. */
  private drawFar(pass: GPURenderPassEncoder, frame: Float32Array<ArrayBuffer>, u: GPUBuffer, sources: TerrainCacheSources): boolean {
    const pipe = this.farPipe;
    if (!pipe) return false;
    const d = this.device;
    if (this.farBind?.u !== u || this.farBind.table !== sources.table)
      this.farBind = {
        u,
        table: sources.table,
        bind: d.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: u } },
            { binding: 1, resource: { buffer: sources.table } },
            { binding: 8, resource: { buffer: this.farUniform } },
          ],
        }),
      };
    const old = this.farHeight?.sources;
    if (!this.farHeight || !old || !(Object.keys(sources) as (keyof TerrainCacheSources)[]).every((k) => old[k] === sources[k]))
      this.farHeight = {
        sources,
        bind: d.createBindGroup({
          layout: pipe.getBindGroupLayout(1),
          entries: [
            { binding: 0, resource: { buffer: sources.params } },
            { binding: 4, resource: sources.sampler },
            { binding: 21, resource: sources.elevation.createView() },
            { binding: 28, resource: sources.tiles.createView({ dimension: "2d-array" }) },
          ],
        }),
      };
    d.queue.writeBuffer(this.farUniform, 0, frame);
    pass.setPipeline(pipe);
    pass.setBindGroup(0, this.farBind.bind);
    pass.setBindGroup(1, this.farHeight.bind);
    pass.setIndexBuffer(this.farIndex, "uint16");
    pass.drawIndexed(6 * TERRAIN_FAR_COLS * TERRAIN_FAR_ROWS);
    return true;
  }

  private ringState(k: number): RingState {
    let r = this.rings[k];
    if (!r) {
      const d = this.device;
      r = {
        key: "",
        cutKey: "",
        vertexLevel: -1,
        starts: null,
        indexCount: 0,
        vertexCount: 0,
        vertex: d.createBuffer({
          size: RASTER_MESH_VERTEX_BYTES,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST | GPUBufferUsage.STORAGE,
        }),
        index: d.createBuffer({
          size: RASTER_MESH_INDEX_BYTES,
          usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST | GPUBufferUsage.STORAGE,
        }),
        uniform: d.createBuffer({ size: TERRAIN_RASTER_UNIFORM_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
        hole: d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
        bind: null,
        heightBind: null,
        table: null,
        sources: null,
        sunBinds: [],
        sunTable: null,
        zoomed: null,
      };
      this.rings[k] = r;
    }
    return r;
  }

  private failed(e: unknown) {
    if (this.disposed) return;
    this.error = String(e);
    this.reason = "failed";
    console.warn("Terrain raster pilot unavailable; reference view retained:", e);
  }

  get unavailable() {
    return this.disposed || this.error !== null;
  }

  idle(reason: string) {
    this.active = false;
    this.reason = this.error ? "failed" : reason;
  }

  private retire(old: Attachments) {
    this.retired.add(old);
    const release = () => {
      if (!this.retired.delete(old)) return;
      old.distance.destroy();
      old.motion.destroy();
      old.identity.destroy();
      old.depth.destroy();
    };
    void this.device.queue.onSubmittedWorkDone().then(release, release);
  }

  /** Return the sizeable attachments after the inspector is disabled; keep its small reusable mesh. */
  suspend() {
    this.idle("off");
    if (this.attachments) this.retire(this.attachments);
    this.attachments = null;
  }

  private overlay(format: GPUTextureFormat) {
    if (!this.overlays.has(format)) {
      this.overlays.set(format, null);
      void this.device
        .createRenderPipelineAsync({
          layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.inspectLayout] }),
          vertex: { module: this.module, entryPoint: "screenVs" },
          fragment: { module: this.module, entryPoint: "inspectFs", targets: [{ format }] },
          primitive: { topology: "triangle-list" },
        })
        .then(
          (p) => {
            if (!this.disposed) this.overlays.set(format, p);
          },
          (e) => this.failed(e),
        );
    }
    return this.overlays.get(format);
  }

  /** The sea surface's pipelines, compiled once, asynchronously (null: failed — the flat sea stays). */
  private seaPipelines(): boolean {
    if (this.seaPipe === undefined) {
      this.seaPipe = null;
      this.seaResolvePipe = null;
      void Promise.all([
        this.device.createRenderPipelineAsync({
          layout: "auto",
          label: "sea surface",
          vertex: { module: this.module, entryPoint: "seaVs" },
          fragment: { module: this.module, entryPoint: "seaFs", targets: [{ format: "r32float" }] },
          primitive: { topology: "triangle-list", cullMode: "none" },
          depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
        }),
        this.device.createComputePipelineAsync({
          layout: "auto",
          label: "sea surface resolve",
          compute: { module: this.module, entryPoint: "seaResolve" },
        }),
      ]).then(
        ([draw, res]) => {
          if (this.disposed) return;
          this.seaPipe = draw;
          this.seaResolvePipe = res;
        },
        (e) => {
          this.seaStats.reason = `failed: ${(e as Error).message ?? e}`;
        },
      );
    }
    return !!this.seaPipe && !!this.seaResolvePipe;
  }

  /**
   * The sea's surface (PLAN-MER-WEBGPU S2), after shadeLite marked the water and before shadeWater shades it: the nodes drawn into
   * the sea's own distance target against its own depth, then their distances into `moments` (seaResolve) where the surface is
   * kept — the open sea's pixels, the sky's. The frame's uniform is the one encodeVisibility wrote this frame. False: nothing
   * drawn (compiling, no visibility this frame, no nodes).
   */
  encodeSea(
    enc: GPUCommandEncoder,
    o: {
      uniform: Float32Array<ArrayBuffer>;
      nodes: Float32Array<ArrayBuffer>;
      count: number;
      grid: number;
      fft: GPUTexture;
      sampler: GPUSampler;
      moments: GPUBuffer;
      profile: (label: string, d: GPURenderPassDescriptor) => GPURenderPassDescriptor;
      computeProfile: (label: string) => GPUComputePassDescriptor;
    },
  ): boolean {
    if (!this.seaPipelines()) {
      this.seaStats.reason = this.seaStats.reason.startsWith("failed") ? this.seaStats.reason : "compiling";
      return false;
    }
    const a = this.attachments;
    if (!a || !this.uniform || !this.table || !this.active || o.count <= 0) {
      this.seaStats.reason = "no visibility";
      return false;
    }
    const d = this.device;
    if (!this.seaTarget || this.seaTarget.width !== a.width || this.seaTarget.height !== a.height) {
      this.seaTarget?.distance.destroy();
      this.seaTarget?.depth.destroy();
      this.seaTarget = {
        distance: d.createTexture({
          label: "sea surface distance",
          size: [a.width, a.height],
          format: "r32float",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        }),
        depth: d.createTexture({
          label: "sea surface depth",
          size: [a.width, a.height],
          format: "depth32float",
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        }),
        width: a.width,
        height: a.height,
      };
      this.seaBinds = null;
    }
    this.seaUniform ??= d.createBuffer({ size: o.uniform.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.seaNodeBuf ??= d.createBuffer({ size: o.nodes.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(this.seaUniform, 0, o.uniform);
    d.queue.writeBuffer(this.seaNodeBuf, 0, o.nodes, 0, o.count * 4);
    const key = [a.distance, this.table, o.fft, o.sampler, o.moments, this.seaTarget.distance];
    if (!this.seaBinds || this.seaBinds.key.some((k, i) => k !== key[i])) {
      const draw = this.seaPipe!,
        res = this.seaResolvePipe!;
      this.seaBinds = {
        key,
        draw0: d.createBindGroup({
          layout: draw.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: this.uniform } },
            { binding: 1, resource: { buffer: this.table } },
            { binding: 2, resource: a.distance.createView() },
          ],
        }),
        draw1: d.createBindGroup({
          layout: draw.getBindGroupLayout(1),
          entries: [
            { binding: 40, resource: { buffer: this.seaUniform } },
            { binding: 41, resource: o.fft.createView({ dimension: "2d-array" }) },
            { binding: 42, resource: o.sampler },
            { binding: 43, resource: { buffer: this.seaNodeBuf } },
            { binding: 44, resource: { buffer: o.moments } },
          ],
        }),
        res0: d.createBindGroup({ layout: res.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }] }),
        res1: d.createBindGroup({
          layout: res.getBindGroupLayout(1),
          entries: [
            { binding: 45, resource: this.seaTarget.distance.createView() },
            { binding: 46, resource: { buffer: o.moments } },
          ],
        }),
      };
    }
    const b = this.seaBinds;
    const pass = enc.beginRenderPass(
      o.profile("sea surface", {
        colorAttachments: [{ view: this.seaTarget.distance.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
        depthStencilAttachment: {
          view: this.seaTarget.depth.createView(),
          depthClearValue: 0,
          depthLoadOp: "clear",
          depthStoreOp: "discard",
        },
      }),
    );
    pass.setPipeline(this.seaPipe!);
    pass.setBindGroup(0, b.draw0);
    pass.setBindGroup(1, b.draw1);
    pass.setIndexBuffer(this.seaGridIndex(o.grid), "uint16");
    pass.drawIndexed(o.grid * o.grid * 6, o.count);
    pass.end();
    const cp = enc.beginComputePass(o.computeProfile("sea surface resolve"));
    cp.setPipeline(this.seaResolvePipe!);
    cp.setBindGroup(0, b.res0);
    cp.setBindGroup(1, b.res1);
    cp.dispatchWorkgroups(Math.ceil(a.width / 8), Math.ceil(a.height / 8));
    cp.end();
    this.seaStats = { nodes: o.count, frames: this.seaStats.frames + 1, reason: "drawn" };
    return true;
  }

  private resize(width: number, height: number): boolean {
    if (this.attachments?.width === width && this.attachments.height === height) return true;
    if (width * height > this.maxPixels) {
      this.idle("pixel-budget");
      return false;
    }
    if (this.retired.size) {
      this.idle("retiring-target");
      return false;
    }
    const old = this.attachments;
    const distance = this.device.createTexture({
      label: "terrain raster metric distance",
      size: [width, height],
      format: TERRAIN_RASTER_FORMAT,
      // (copied from by renderer.rasterColumn — a diagnostic)
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    });
    const motion = this.device.createTexture({
      label: "terrain raster motion",
      size: [width, height],
      format: TERRAIN_RASTER_MOTION_FORMAT,
      // (copied from by a diagnostic — the probes read the motion back; written by the craft's composition — PLAN-J1 J1-5)
      usage:
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.STORAGE_BINDING,
    });
    const identity = this.device.createTexture({
      label: "terrain raster identity",
      size: [width, height],
      format: TERRAIN_RASTER_ID_FORMAT,
      // (read back by renderer.surfaceAt — the selection, a diagnostic; written by the craft's composition — PLAN-J1 J1-5)
      usage:
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.STORAGE_BINDING,
    });
    const depth = this.device.createTexture({
      label: "terrain raster reversed-Z",
      size: [width, height],
      format: "depth32float",
      // (kept by the Earth's pass — J1-2's final depth — and read back by renderer.surfaceAt)
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    });
    this.attachments = { distance, motion, identity, depth, width, height };
    if (old) this.retire(old);
    return true;
  }

  /**
   * The patch's mesh for the window the cache moves to next (TerrainCache.upcomingWindow), made in a worker ahead of the move;
   * taken by encodeVisibility when that window comes. Without a worker (one failed to start): nothing, the mesh made in the frame.
   */
  prepare(level: number, window: TerrainWindow | null, runways: Float32Array) {
    if (!window || this.disposed) return;
    const key = `${level}:${window.i}:${window.j}:${runwayMeshKey(runways)}`;
    if (key === this.meshKey || key === this.meshAsked || this.meshReady.has(key)) return;
    if (this.meshWorker === undefined) {
      try {
        this.meshWorker = new Worker(new URL("terrain-mesh-worker.js", location.href), { type: "module" });
        this.meshWorker.onmessage = (e: MessageEvent<MeshReply>) => {
          if (e.data.key === this.meshAsked) this.meshAsked = "";
          this.meshWorkerMs = e.data.ms;
          // (two kept at most: the next window's, and one the motion turned from)
          this.meshReady.set(e.data.key, e.data.mesh);
          while (this.meshReady.size > 2) this.meshReady.delete(this.meshReady.keys().next().value!);
        };
        this.meshWorker.onerror = () => {
          this.meshWorker?.terminate();
          this.meshWorker = null;
        };
      } catch {
        this.meshWorker = null;
      }
    }
    if (!this.meshWorker) return;
    this.meshAsked = key;
    const q: MeshRequest = { key, level, window, runways: runways.slice() };
    this.meshWorker.postMessage(q);
  }

  /**
   * The patch's visibility pass: its metric distances in a texture the tracer's ground march can start from, and
   * the inspector's. False: nothing was drawn (compiling, no room, a target retiring), the texture not to be read.
   */
  encodeVisibility(
    enc: GPUCommandEncoder,
    sources: TerrainCacheSources,
    frame: Float32Array<ArrayBuffer>,
    level: number,
    window: TerrainWindow,
    runways: Float32Array,
    profile: (label: string, descriptor: GPURenderPassDescriptor) => GPURenderPassDescriptor,
    scenery?: (pass: GPURenderPassEncoder) => void,
    rings: TerrainRing[] = [],
    far: ((last: TerrainRing | null) => Float32Array<ArrayBuffer> | null) | null = null,
    zoom: ZoomDraw | null = null,
  ): boolean {
    this.zoomLast = null;
    this.idle("compiling");
    if (this.disposed || this.error) return false;
    if (!this.mesh) return false;
    if (!this.resize(frame[24]!, frame[25]!)) return false;
    if (!this.uniform) {
      this.uniform = this.device.createBuffer({
        size: TERRAIN_RASTER_UNIFORM_BYTES,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      this.index = this.device.createBuffer({
        size: RASTER_MESH_INDEX_BYTES,
        usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST | GPUBufferUsage.STORAGE,
      });
      this.vertex = this.device.createBuffer({
        size: RASTER_MESH_VERTEX_BYTES,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST | GPUBufferUsage.STORAGE,
      });
    }
    const key = `${level}:${window.i}:${window.j}:${runwayMeshKey(runways)}`;
    if (key !== this.meshKey) {
      // (made ahead in the worker for this window — none: made here, in the frame)
      const ready = this.meshReady.get(key);
      const mesh = ready ?? terrainRasterMesh(window, level, runways);
      if (ready) this.meshAhead++;
      else this.meshInFrame++;
      this.meshReady.delete(key);
      this.device.queue.writeBuffer(this.vertex!, 0, mesh.vertices);
      this.device.queue.writeBuffer(this.index!, 0, mesh.indices);
      this.indexCount = mesh.indices.length;
      this.starts = mesh.starts;
      this.vertexCount = mesh.vertices.length / 3;
      this.columns = mesh.columns;
      this.rows = mesh.rows;
      this.conforming = mesh.conforming;
      this.cutVertices = mesh.cutVertices;
      this.cutTriangles = mesh.cutTriangles;
      this.meshKey = key;
      this.meshBuilds++;
    }
    const table = sources.table;
    const old = this.heightSources;
    if (!old || !(Object.keys(sources) as (keyof TerrainCacheSources)[]).every((k) => old[k] === sources[k])) {
      this.heightBind = this.device.createBindGroup({
        layout: this.mesh.getBindGroupLayout(1),
        entries: [
          { binding: 0, resource: { buffer: sources.params } },
          { binding: 4, resource: sources.sampler },
          { binding: 21, resource: sources.elevation.createView() },
          { binding: 28, resource: sources.tiles.createView({ dimension: "2d-array" }) },
        ],
      });
      this.heightSources = sources;
    }
    if (this.table !== table) {
      this.table = table;
      this.meshBind = this.device.createBindGroup({
        layout: this.mesh.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniform } },
          { binding: 1, resource: { buffer: table } },
        ],
      });
    }
    this.device.queue.writeBuffer(this.uniform, 0, frame);
    this.patchFrame = frame;
    // (the ground's analytic motion asked or no longer: its pipelines rebuilt — the old ones drawn meanwhile)
    this.visibilityCalls++;
    const a = this.attachments!;
    const pass = enc.beginRenderPass(
      profile("terrain raster visibility", {
        colorAttachments: [
          { view: a.distance.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] },
          { view: a.motion.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] },
          { view: a.identity.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] },
        ],
        // (the final depth kept — PLAN-J1 J1-2 —: its readers to come, the selection's now)
        depthStencilAttachment: { view: a.depth.createView(), depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "store" },
      }),
    );
    pass.setPipeline(this.mesh);
    pass.setBindGroup(0, this.meshBind!);
    pass.setBindGroup(1, this.heightBind!);
    pass.setIndexBuffer(this.index!, "uint32");
    pass.setVertexBuffer(0, this.vertex!);
    this.drawnIndices = this.allIndices = 0;
    this.drawGround(pass, frame, this.starts, this.indexCount);
    // (the far rings beyond it: the farther ground found from them too, not marched from the camera)
    this.ringsDrawn = 0;
    this.ringsLast = [];
    let last: TerrainRing | null = null;
    let lastUniform = this.uniform;
    if (this.ringPipe)
      for (let k = 0; k < rings.length; k++) {
        const r = this.ringState(k);
        if (this.drawRing(pass, this.ringPipe, r, rings[k]!, sources, zoom)) {
          this.ringsDrawn++;
          this.ringsLast.push({ r, level: rings[k]!.level, frame: rings[k]!.frame });
          last = rings[k]!;
          lastUniform = r.uniform;
        }
      }
    // (the zoom grid, where the view looks under a narrow field)
    if (zoom) {
      const plain = terrainRasterMesh(zoom.window, ZOOM_LEVEL, new Float32Array(4));
      // (and the finer one inside it: the same plain grid, on its own lattice)
      for (const z of [zoom, zoom.finer]) {
        if (!z) continue;
        z.grid.mesh(
          z,
          () => plain.vertices,
          (hole, also) => ringCut(plain, hole, 1, also),
        );
        z.grid.set(pass, z, sources);
        this.drawGround(pass, z.frame, z.grid.starts, z.grid.indexCount);
      }
      this.zoomLast = { ...zoom, sources };
    }
    // (past the last of them, to the horizon)
    const farFrame = far?.(last);
    this.farDrawn = !!farFrame && this.drawFar(pass, farFrame, lastUniform, sources);
    // (the scenery's instances after the ground, against its depth, their ids in g alone — system/scenery-raster.ts)
    scenery?.(pass);
    pass.end();
    this.active = true;
    this.reason = "pilot";
    this.level = level;
    this.encodedFrames++;
    return true;
  }

  /**
   * Another world's ground in the same target (system/body-raster.ts — PLAN-PLANETES-AAA P1): its distances where the tracer's
   * kernels read the Earth's. False: nothing drawn (no room, a target retiring, its pipeline compiling).
   */
  encodeBody(
    enc: GPUCommandEncoder,
    width: number,
    height: number,
    body: { ready: boolean; draw: (pass: GPURenderPassEncoder) => void },
    profile: (label: string, descriptor: GPURenderPassDescriptor) => GPURenderPassDescriptor,
  ): boolean {
    this.idle("compiling");
    if (this.disposed || this.error || !body.ready) return false;
    if (!this.resize(width, height)) return false;
    const a = this.attachments!;
    const pass = enc.beginRenderPass(
      profile("body raster visibility", {
        colorAttachments: [{ view: a.distance.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
        depthStencilAttachment: { view: a.depth.createView(), depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "discard" },
      }),
    );
    body.draw(pass);
    pass.end();
    this.ringsDrawn = 0;
    this.active = true;
    this.reason = "body";
    this.encodedFrames++;
    return true;
  }

  /** the zoom grid drawn this frame (null: none) — the relief's shadow map draws it too */
  private zoomLast: (ZoomDraw & { sources: TerrainCacheSources }) | null = null;
  /** A ring's triangles less those under the zoom grid: made again when either has moved. */
  private ringUnderZoom(r: RingState, ring: TerrainRing, zoom: ZoomDraw): NonNullable<RingState["zoomed"]> {
    const also = zoomHole(zoom.window, ring.window, ring.level);
    const key = `${r.cutKey}|${also.hole.join(":")}:${also.ratio}`;
    if (r.zoomed?.key === key) return r.zoomed;
    const mesh = terrainRasterMesh(ring.window, ring.level, new Float32Array(4));
    const { kept, n, starts } = ringCut(mesh, ring.hole, ring.ratio, also);
    const index =
      r.zoomed?.index ?? this.device.createBuffer({ size: RASTER_MESH_INDEX_BYTES, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(index, 0, kept, 0, n);
    return (r.zoomed = { key, index, count: n, starts });
  }

  private drawRing(
    pass: GPURenderPassEncoder,
    pipe: GPURenderPipeline,
    r: RingState,
    ring: TerrainRing,
    sources: TerrainCacheSources,
    zoom: ZoomDraw | null = null,
  ) {
    const d = this.device;
    const key = `${ring.level}:${ring.window.i}:${ring.window.j}:${ring.hole[0]}:${ring.hole[1]}:${ring.ratio}`;
    const cut = `${ring.level}:${ring.hole[0]}:${ring.hole[1]}:${ring.ratio}`;
    if (key !== r.key && this.ringReuse && cut === r.cutKey && r.vertexLevel === ring.level) {
      // (the window stepped, its cut the same: its buffers as they are — the grid is the level's, placed by the uniform)
      this.ringStats.kept++;
      r.key = key;
    }
    if (key !== r.key) {
      const t0 = performance.now();
      this.ringStats.rebuilt++;
      // (a plain grid — the runways' cuts are the patch's, near —, its cells under the finer level left out: the triangles
      // whose corners all fall inside it, its edge's band of RING_OVERLAP nodes kept — drawn both, the nearer kept, no crack;
      // cut out of the mesh, not discarded: the depth test early, no hidden ground shaded twice)
      const mesh = terrainRasterMesh(ring.window, ring.level, new Float32Array(4));
      const v = mesh.vertices;
      // (a triangle is cut out when its three corners fall inside the finer level, x = v·ratio + hole in (RING_OVERLAP, last −
      // RING_OVERLAP): in the grid's own units, its corners' box strictly within that rectangle — the boxes worked out once a grid
      // (ringBoxes), four comparisons a triangle; the same triangles as the corners tested one by one, 14 Nov 2026)
      const { kept, n, starts } = ringCut(mesh, ring.hole, ring.ratio);
      r.starts = starts;
      // (its vertices only when its level changed: the same grid for every window and cut of a level)
      if (!this.ringReuse || r.vertexLevel !== ring.level) {
        d.queue.writeBuffer(r.vertex, 0, v);
        r.vertexCount = v.length / 3;
        r.vertexLevel = ring.level;
        this.ringStats.vertexWrites++;
      }
      d.queue.writeBuffer(r.index, 0, kept, 0, n);
      r.indexCount = n;
      r.key = key;
      r.cutKey = cut;
      this.ringStats.ms += performance.now() - t0;
    }
    const old = r.sources;
    if (!r.heightBind || !old || !(Object.keys(sources) as (keyof TerrainCacheSources)[]).every((k) => old[k] === sources[k])) {
      r.heightBind = d.createBindGroup({
        layout: pipe.getBindGroupLayout(1),
        entries: [
          { binding: 0, resource: { buffer: sources.params } },
          { binding: 4, resource: sources.sampler },
          { binding: 21, resource: sources.elevation.createView() },
          { binding: 28, resource: sources.tiles.createView({ dimension: "2d-array" }) },
        ],
      });
      r.sources = sources;
    }
    if (r.table !== sources.table || !r.bind) {
      r.table = sources.table;
      r.bind = d.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: r.uniform } },
          { binding: 1, resource: { buffer: sources.table } },
          { binding: 6, resource: { buffer: r.hole } },
        ],
      });
    }
    d.queue.writeBuffer(r.uniform, 0, ring.frame);
    // (its mark: its rank from the patch — its seams, rasterNormal, PLAN-REFRACTION-HORIZONS T2 — and its step — the tracer's
    // tolerance, the rings' sparser shading: the rings finer than the reference patch share step 0 —, terrain-raster-hint.ts)
    d.queue.writeBuffer(r.hole, 0, new Float32Array([ring.hole[0], ring.hole[1], RING_OVERLAP, rasterGroundCode(ring.rank, ring.step)]));
    pass.setPipeline(pipe);
    pass.setBindGroup(0, r.bind);
    pass.setBindGroup(1, r.heightBind);
    pass.setVertexBuffer(0, r.vertex);
    if (zoom && (ZOOM_OVER as readonly number[]).includes(ring.level)) {
      const z = this.ringUnderZoom(r, ring, zoom);
      pass.setIndexBuffer(z.index, "uint32");
      this.drawGround(pass, ring.frame, z.starts, z.count);
      return true;
    }
    pass.setIndexBuffer(r.index, "uint32");
    this.drawGround(pass, ring.frame, r.starts, r.indexCount);
    return true;
  }
  /** A ground mesh's draw: its blocks the image may see (terrain-cull.ts), in as few draws as they stand in runs. */
  private drawGround(pass: GPURenderPassEncoder, frame: Float32Array, starts: Uint32Array | null, count: number) {
    this.allIndices += count;
    if (!this.cullOn || !starts) {
      pass.drawIndexed(count);
      this.drawnIndices += count;
      return;
    }
    this.drawnIndices += drawSeen(starts, blocksSeen(frame), (n, first) => pass.drawIndexed(n, 1, first));
  }

  /**
   * The EOTS's thermal view of the ground (W13b — system/thermal-view.ts): the patch and the rings drawn this frame, into `pass` (its own
   * target: an rgba8 temperature, a depth32float cleared to 0), each from its own frame turned by `turn` (the jet's eye and line of sight:
   * system/thermal-view.ts eotsFrame), `thermal` its uniform (the Sun in the body's axes and the day; the mode). False: not drawn (no
   * ground drawn this frame, its pipeline compiling).
   */
  encodeThermal(
    pass: GPURenderPassEncoder,
    sources: TerrainCacheSources,
    turn: (f: Float32Array<ArrayBuffer>) => Float32Array<ArrayBuffer>,
    thermal: GPUBuffer,
  ): boolean {
    if (this.disposed || this.error || !this.patchFrame || !this.vertex || !this.index) return false;
    if (!this.thermalPipe) {
      if (!this.thermalPending) {
        this.thermalPending = true;
        void this.device
          .createRenderPipelineAsync({
            label: "eots thermal ground",
            layout: "auto",
            vertex: {
              module: this.module,
              entryPoint: "thermalVs",
              buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }] }],
            },
            fragment: { module: this.module, entryPoint: "thermalFs", targets: [{ format: "rgba8unorm" }] },
            primitive: { topology: "triangle-list", cullMode: "none" },
            depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
          })
          .then(
            (p) => (this.thermalPipe = p),
            (e) => this.failed(e),
          );
      }
      return false;
    }
    const d = this.device;
    const P = this.thermalPipe;
    const old = this.thermalHeight;
    if (!old || !(Object.keys(sources) as (keyof TerrainCacheSources)[]).every((k) => old.sources[k] === sources[k]))
      this.thermalHeight = {
        sources,
        bind: d.createBindGroup({
          layout: P.getBindGroupLayout(1),
          entries: [
            { binding: 0, resource: { buffer: sources.params } },
            { binding: 4, resource: sources.sampler },
            { binding: 21, resource: sources.elevation.createView() },
            { binding: 28, resource: sources.tiles.createView({ dimension: "2d-array" }) },
          ],
        }),
      };
    const meshes: { vertex: GPUBuffer; index: GPUBuffer; count: number; frame: Float32Array<ArrayBuffer> }[] = [
      { vertex: this.vertex, index: this.index, count: this.indexCount, frame: this.patchFrame },
      ...this.ringsLast
        .filter((x) => x.frame)
        .map((x) => ({ vertex: x.r.vertex, index: x.r.index, count: x.r.indexCount, frame: x.frame! })),
    ];
    pass.setPipeline(P);
    pass.setBindGroup(1, this.thermalHeight!.bind);
    meshes.forEach((m, k) => {
      const u = (this.thermalBufs[k] ??= d.createBuffer({
        size: TERRAIN_RASTER_UNIFORM_BYTES,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      }));
      d.queue.writeBuffer(u, 0, turn(m.frame));
      let B = this.thermalBinds[k];
      if (!B || B.table !== sources.table || B.u !== u || B.th !== thermal)
        B = this.thermalBinds[k] = {
          table: sources.table,
          u,
          th: thermal,
          bind: d.createBindGroup({
            layout: P.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: u } },
              { binding: 1, resource: { buffer: sources.table } },
              { binding: 7, resource: { buffer: thermal } },
            ],
          }),
        };
      pass.setBindGroup(0, B.bind);
      pass.setIndexBuffer(m.index, "uint32");
      pass.setVertexBuffer(0, m.vertex);
      pass.drawIndexed(m.count);
    });
    return true;
  }

  /** D27 — the mesh in lines' pipelines (D32: wirePrep, the vertices placed once; wireVs/wireFs, the edges): asked once, compiled in
   *  the background (from the pilot's module) */
  prepareWire(): void {
    if (this.wirePipe || this.wirePending || this.disposed || this.error) return;
    this.wirePending = true;
    const t0 = performance.now();
    const prep = this.device.createComputePipelineAsync({
      label: "stage 0 wire prep",
      layout: "auto",
      compute: { module: this.module, entryPoint: "wirePrep" },
    });
    const draw = this.device.createRenderPipelineAsync({
      label: "stage 0 wire",
      layout: "auto",
      vertex: { module: this.module, entryPoint: "wireVs" },
      fragment: {
        module: this.module,
        entryPoint: "wireFs",
        // (the brightest line kept where two cross — a long edge not dimmed by a short one drawn after it)
        targets: [
          {
            format: "rgba8unorm",
            blend: {
              color: { operation: "max", srcFactor: "one", dstFactor: "one" },
              alpha: { operation: "max", srcFactor: "one", dstFactor: "one" },
            },
          },
        ],
      },
      primitive: { topology: "line-list" },
      depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater-equal" },
    });
    void Promise.all([prep, draw]).then(
      ([c, p]) => {
        this.wireCompileMs = performance.now() - t0;
        if (!this.disposed) {
          this.wirePrep = c;
          this.wirePipe = p;
        }
      },
      (e) => {
        this.wirePending = false;
        console.warn("stage 0 wire: compile failed", e);
      },
    );
  }
  private wirePipe: GPURenderPipeline | null = null;
  private wirePrep: GPUComputePipeline | null = null;
  private wirePending = false;
  private wireTex: GPUTexture | null = null;
  private wireHeight: { sources: TerrainCacheSources; bind: GPUBindGroup } | null = null;
  /** D32: every mesh's vertices placed (clip positions, the patch's then the rings'), grown to the meshes drawn */
  private wirePoints: GPUBuffer | null = null;
  private wireEmpty: GPUBindGroup | null = null;
  private wireBinds = new Map<
    GPUBuffer,
    { table: GPUBuffer; points: GPUBuffer; mesh: GPUBuffer; g0: GPUBindGroup; g2: GPUBindGroup; c0: GPUBindGroup; c2: GPUBindGroup }
  >();
  /** the wire pipeline's compile [ms] (0: not compiled); the lines' passes encoded */
  wireCompileMs = 0;
  wireFrames = 0;
  get wireReady(): boolean {
    return !!this.wirePipe;
  }

  /**
   * D27 (PLAN-REGLAGES-MACHINES, Q20) — stage 0's style 1, the mesh in lines: the Earth's patch and rings drawn this frame (their own
   * meshes, uniforms and heights — encodeVisibility's) again as their triangles' edges, into an rgba8 target the size of the
   * visibility's, against its kept depth. Returns what stage 0 reads (the lines, the distances, the identities), or null: no Earth
   * visibility this frame (another world's, none), the pipeline compiling (asked then).
   */
  encodeWire(
    enc: GPUCommandEncoder,
    profile: (label: string, descriptor: GPURenderPassDescriptor) => GPURenderPassDescriptor,
  ): { wire: GPUTexture; distance: GPUTexture; identity: GPUTexture } | null {
    const a = this.attachments;
    const sources = this.heightSources;
    if (this.disposed || this.error || !this.active || this.reason !== "pilot" || !a || !sources) return null;
    if (!this.uniform || !this.vertex || !this.index || !this.table) return null;
    if (!this.wirePipe || !this.wirePrep) {
      this.prepareWire();
      return null;
    }
    const d = this.device;
    const P = this.wirePipe;
    const Q = this.wirePrep;
    if (!this.wireTex || this.wireTex.width !== a.width || this.wireTex.height !== a.height) {
      this.wireTex?.destroy();
      this.wireTex = d.createTexture({
        label: "stage 0 wire",
        size: [a.width, a.height],
        format: "rgba8unorm",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    }
    const old = this.wireHeight;
    if (!old || !(Object.keys(sources) as (keyof TerrainCacheSources)[]).every((k) => old.sources[k] === sources[k]))
      this.wireHeight = {
        sources,
        bind: d.createBindGroup({
          layout: Q.getBindGroupLayout(1),
          entries: [
            { binding: 0, resource: { buffer: sources.params } },
            { binding: 4, resource: sources.sampler },
            { binding: 21, resource: sources.elevation.createView() },
            { binding: 28, resource: sources.tiles.createView({ dimension: "2d-array" }) },
          ],
        }),
      };
    const table = this.table;
    const meshes = [
      { u: this.uniform, vertex: this.vertex, index: this.index, count: this.indexCount, vertices: this.vertexCount },
      ...this.ringsLast.map((x) => ({
        u: x.r.uniform,
        vertex: x.r.vertex,
        index: x.r.index,
        count: x.r.indexCount,
        vertices: x.r.vertexCount,
      })),
    ];
    // (D32: each mesh's points at its base in one buffer — grown, never shrunk: the meshes' sizes are bounded)
    const bases: number[] = [];
    let total = 0;
    for (const m of meshes) {
      bases.push(total);
      total += m.vertices;
    }
    if (!this.wirePoints || this.wirePoints.size < total * 16) {
      this.wirePoints?.destroy();
      this.wirePoints = d.createBuffer({ label: "stage 0 wire points", size: Math.max(16, total * 16), usage: GPUBufferUsage.STORAGE });
    }
    const points = this.wirePoints;
    this.wireEmpty ??= d.createBindGroup({ layout: P.getBindGroupLayout(1), entries: [] });
    const binds = meshes.map((m, k) => {
      let B = this.wireBinds.get(m.u);
      if (!B || B.table !== table || B.points !== points) {
        const mesh =
          B?.mesh ?? d.createBuffer({ label: "stage 0 wire mesh", size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        B = {
          table,
          points,
          mesh,
          g0: d.createBindGroup({ layout: P.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: m.u } }] }),
          g2: d.createBindGroup({
            layout: P.getBindGroupLayout(2),
            entries: [
              { binding: 0, resource: { buffer: m.index } },
              { binding: 1, resource: { buffer: m.vertex } },
              { binding: 3, resource: { buffer: points } },
              { binding: 4, resource: { buffer: mesh } },
            ],
          }),
          c0: d.createBindGroup({
            layout: Q.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: m.u } },
              { binding: 1, resource: { buffer: table } },
            ],
          }),
          c2: d.createBindGroup({
            layout: Q.getBindGroupLayout(2),
            entries: [
              { binding: 1, resource: { buffer: m.vertex } },
              { binding: 2, resource: { buffer: points } },
              { binding: 4, resource: { buffer: mesh } },
            ],
          }),
        };
        this.wireBinds.set(m.u, B);
      }
      d.queue.writeBuffer(B.mesh, 0, new Uint32Array([bases[k]!, m.vertices, 0, 0]));
      return B;
    });
    // (each vertex placed once — its heights, the geoid, the air's lift, its pull toward the eye)
    const cp = enc.beginComputePass(profile("stage 0 wire prep", {} as GPURenderPassDescriptor) as GPUComputePassDescriptor);
    cp.setPipeline(Q);
    cp.setBindGroup(1, this.wireHeight!.bind);
    meshes.forEach((m, k) => {
      if (!m.vertices) return;
      cp.setBindGroup(0, binds[k]!.c0);
      cp.setBindGroup(2, binds[k]!.c2);
      cp.dispatchWorkgroups(Math.ceil(m.vertices / 64));
    });
    cp.end();
    const pass = enc.beginRenderPass(
      profile("stage 0 wire", {
        colorAttachments: [{ view: this.wireTex.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
        depthStencilAttachment: { view: a.depth.createView(), depthReadOnly: true },
      }),
    );
    pass.setPipeline(P);
    pass.setBindGroup(1, this.wireEmpty);
    meshes.forEach((m, k) => {
      pass.setBindGroup(0, binds[k]!.g0);
      pass.setBindGroup(2, binds[k]!.g2);
      // (two line vertices an edge, three edges a triangle: twice the triangles' indices; the instance the mesh's rank)
      pass.draw(m.count * 2, 1, 0, k);
    });
    pass.end();
    this.wireFrames++;
    return { wire: this.wireTex, distance: a.distance, identity: a.identity };
  }

  /**
   * The patch seen from the Sun, after this frame's visibility (its mesh and heights): `sun` its orthographic view —
   * right, up over their half-widths, the Sun's direction over the depth's half-range (vec4s; the Earth's axes, camera-
   * relative metres). False: not drawn (compiling, nothing drawn this frame) — the shadows then marched as before.
   */
  encodeSunShadow(
    enc: GPUCommandEncoder,
    sources: TerrainCacheSources,
    suns: Float32Array[],
    profile: (label: string, descriptor: GPURenderPassDescriptor) => GPURenderPassDescriptor,
    revision = "",
    /** (Q4 S1) what else casts into cascade k — the scenery's buildings —, drawn after the relief in its square */
    scenery?: (pass: GPURenderPassEncoder, k: number) => void,
  ): boolean {
    if (!this.active || !this.sunPipe || !this.uniform || !this.table || this.disposed) return false;
    // (the cascades kept while nothing they are drawn from changed: the Sun's view and the cascades' centres, the meshes' windows,
    // the heights' bakes — the caller's revision, renderer.sunRevision)
    // (the meshes' windows in it since Q6 I3: a window recentred does not draw the same relief — its geomorphose follows the
    // window's edge, a place passes from a ring to a finer level —; kept, the map stood metres above the image's ground in the
    // hollows, shadows in combs where nothing stands)
    const key = revision;
    this.sunDrewNow = false;
    if (key === this.sunKey) {
      this.sunSkipped++;
      return true;
    }
    this.sunKey = key;
    this.sunDrewNow = true;
    const d = this.device;
    const pipe = this.sunPipe;
    const old = this.sunSources;
    const table = this.table;
    if (!this.sunHeightBind || !old || !(Object.keys(sources) as (keyof TerrainCacheSources)[]).every((k) => old[k] === sources[k])) {
      this.sunHeightBind = d.createBindGroup({
        layout: pipe.getBindGroupLayout(1),
        entries: [
          { binding: 0, resource: { buffer: sources.params } },
          { binding: 4, resource: sources.sampler },
          { binding: 21, resource: sources.elevation.createView() },
          { binding: 28, resource: sources.tiles.createView({ dimension: "2d-array" }) },
        ],
      });
      this.sunSources = sources;
    }
    // (each cascade's bind groups: the patch's frame, or a ring's, the table, the cascade's view — made again with a new table)
    const bind = (uniform: GPUBuffer, k: number) =>
      d.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uniform } },
          { binding: 1, resource: { buffer: table } },
          { binding: 5, resource: { buffer: this.sunUniforms[k]! } },
        ],
      });
    if (this.sunTable !== table) {
      this.sunBinds = [];
      this.sunTable = table;
    }
    const pass = enc.beginRenderPass(
      profile("terrain from the Sun", {
        colorAttachments: [],
        depthStencilAttachment: { view: this.sunDepth.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
      }),
    );
    pass.setPipeline(pipe);
    pass.setBindGroup(1, this.sunHeightBind!);
    // (T6: each cascade in its square of the atlas — the patch and every ring drawn this frame, their surfaces geomorphosed as the
    // image's: the ground's shadows cast by the same relief the camera sees, near and out to the cascade's edge)
    const n = Math.min(suns.length, TERRAIN_SUN_CASCADES);
    for (let k = 0; k < n; k++) {
      // (the relief's pipeline and heights set again for each cascade: the scenery's draws — Q4 S1 — leave theirs)
      if (k > 0 && scenery) {
        pass.setPipeline(pipe);
        pass.setBindGroup(1, this.sunHeightBind!);
      }
      d.queue.writeBuffer(this.sunUniforms[k]!, 0, suns[k]! as Float32Array<ArrayBuffer>);
      pass.setViewport(k * TERRAIN_SUN_N, 0, TERRAIN_SUN_N, TERRAIN_SUN_N, 0, 1);
      pass.setScissorRect(k * TERRAIN_SUN_N, 0, TERRAIN_SUN_N, TERRAIN_SUN_N);
      this.sunBinds[k] ??= bind(this.uniform, k);
      pass.setBindGroup(0, this.sunBinds[k]!);
      pass.setIndexBuffer(this.index!, "uint32");
      pass.setVertexBuffer(0, this.vertex!);
      // (the finest levels in the first cascade alone — the second is read beyond it —; the coarsest ring, past the depth's reach,
      // in neither: its window outside the finer ones' is ±40 km away and more)
      // (each mesh's blocks over the cascade's box alone: ±1.5 km of a ring 40 km wide and more — terrain-cull.ts)
      const cast = (frame: Float32Array | null | undefined, starts: Uint32Array | null, count: number) => {
        if (!this.cullOn || !starts || !frame) pass.drawIndexed(count);
        else drawSeen(starts, blocksCasting(frame, suns[k]!), (c, first) => pass.drawIndexed(c, 1, first));
      };
      if (k === 0) cast(this.patchFrame, this.starts, this.indexCount);
      for (const { r, level, frame } of this.ringsLast) {
        if (level >= TERRAIN_CACHE_RING_LAST || (k > 0 && level < TERRAIN_CACHE_SUN_C1)) continue;
        if (r.sunTable !== table) {
          r.sunBinds = [];
          r.sunTable = table;
        }
        r.sunBinds[k] ??= bind(r.uniform, k);
        pass.setBindGroup(0, r.sunBinds[k]!);
        const z = this.zoomLast && (ZOOM_OVER as readonly number[]).includes(level) ? r.zoomed : null;
        pass.setIndexBuffer(z?.index ?? r.index, "uint32");
        pass.setVertexBuffer(0, r.vertex);
        cast(frame, z?.starts ?? r.starts, z?.count ?? r.indexCount);
      }
      // (the zoom grid as the image has it: a crest drawn finer casts its own shadow)
      const z = this.zoomLast;
      if (z && k > 0) {
        for (const g of [z, z.finer]) {
          if (!g) continue;
          g.grid.set(pass, g, z.sources, this.sunUniforms[k]!);
          cast(g.frame, g.grid.starts, g.grid.indexCount);
        }
        if (!scenery) {
          pass.setPipeline(pipe);
          pass.setBindGroup(1, this.sunHeightBind!);
        }
      }
      scenery?.(pass, k);
    }
    pass.end();
    this.sunFrames++;
    return true;
  }

  /**
   * Another world's ground seen from the Sun (system/body-raster.ts drawSun: its levels' mesh and heights, after this frame's
   * visibility) into the relief's shadow map — the Earth's own, read alike (trace.wgsl sunShadowFar). False: not drawn.
   */
  encodeBodySun(
    enc: GPUCommandEncoder,
    body: { drawSun: (pass: GPURenderPassEncoder, sun: GPUBuffer) => boolean },
    sun: Float32Array,
    profile: (label: string, descriptor: GPURenderPassDescriptor) => GPURenderPassDescriptor,
  ): boolean {
    if (this.disposed || this.error) return false;
    this.device.queue.writeBuffer(this.sunUniform, 0, sun as Float32Array<ArrayBuffer>);
    const pass = enc.beginRenderPass(
      profile("body from the Sun", {
        colorAttachments: [],
        depthStencilAttachment: { view: this.sunDepth.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
      }),
    );
    // (another world: the first cascade's square alone — sunShadowFar reads the second only where its row says it is drawn —;
    // the Earth's cascades drawn again when it comes back)
    this.sunKey = "";
    pass.setViewport(0, 0, TERRAIN_SUN_N, TERRAIN_SUN_N, 0, 1);
    pass.setScissorRect(0, 0, TERRAIN_SUN_N, TERRAIN_SUN_N);
    const drawn = body.drawSun(pass, this.sunUniform);
    pass.end();
    if (drawn) this.sunFrames++;
    return drawn;
  }

  /** The distances drawn this frame (rgba32float: r the ground's metres from the camera, 0 where no triangle covers a pixel;
   *  g the scenery's instance; b the nearest surface's metres), else null. */
  distanceTexture(): GPUTexture | null {
    return this.active && !this.error ? (this.attachments?.distance ?? null) : null;
  }
  /** the Earth's visibility's identity, kept depth and motion (PLAN-J1 J1-2) — null otherwise */
  surfaceTextures(): { identity: GPUTexture; depth: GPUTexture; motion: GPUTexture } | null {
    const a = this.active && !this.error ? this.attachments : null;
    return a ? { identity: a.identity, depth: a.depth, motion: a.motion } : null;
  }
  /** how many visibility passes were encoded (the probes') */
  visibilityCalls = 0;
  /** the moving meshes' motion of the last Earth visibility pass (PLAN-J1 J1-2); null when it did not run — another world's body
   *  raster leaves the target as it was */
  motionTexture(): GPUTexture | null {
    return this.active && !this.error && this.reason === "pilot" ? (this.attachments?.motion ?? null) : null;
  }

  /** The inspector's overlay over the final image, after the patch was drawn this frame. */
  encodeInspector(
    enc: GPUCommandEncoder,
    output: GPUTexture,
    sceneDepth: GPUBuffer,
    profile: (label: string, descriptor: GPURenderPassDescriptor) => GPURenderPassDescriptor,
  ): boolean {
    const overlay = this.overlay(output.format);
    const a = this.attachments;
    if (!this.active || !overlay || !a || !this.uniform) return false;
    const bind = this.device.createBindGroup({
      layout: overlay.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 2, resource: a.distance.createView() },
        { binding: 3, resource: { buffer: sceneDepth } },
      ],
    });
    const inspect = enc.beginRenderPass(
      profile("terrain raster inspector", {
        colorAttachments: [{ view: output.createView(), loadOp: "load", storeOp: "store" }],
      }),
    );
    inspect.setPipeline(overlay);
    inspect.setBindGroup(0, bind);
    inspect.draw(3);
    inspect.end();
    return true;
  }

  /** (a measuring lever, true) a ring's buffers kept when its window stepped and its cut did not, its vertices written only when its level
   *  changed — false: rebuilt at every step, as before 14 Nov 2026 (J0's CPU profile: drawRing 0.27 ms an image on kerr-mini) */
  ringReuse = true;
  /** the rings' rebuilds since the start: kept (a step, the same cut), rebuilt (a cut changed), the vertices written, their CPU time [ms] */
  ringStats = { kept: 0, rebuilt: 0, vertexWrites: 0, ms: 0 };
  stats() {
    const a = this.attachments;
    return {
      ringBuilds: { ...this.ringStats, ms: +this.ringStats.ms.toFixed(1) },
      compiled: this.mesh !== null,
      error: this.error,
      active: this.active,
      reason: this.reason,
      encodedFrames: this.encodedFrames,
      level: this.level,
      rings: this.ringsDrawn,
      far: this.farDrawn,
      triangles: this.indexCount / 3,
      columns: this.columns,
      rows: this.rows,
      meshBuilds: this.meshBuilds,
      meshAhead: this.meshAhead,
      meshInFrame: this.meshInFrame,
      meshWorkerMs: +this.meshWorkerMs.toFixed(1),
      conforming: this.conforming,
      cutVertices: this.cutVertices,
      cutTriangles: this.cutTriangles,
      width: a?.width ?? 0,
      height: a?.height ?? 0,
      targetBytes: a ? a.width * a.height * 20 : 0,
      retiredBytes: [...this.retired].reduce((s, p) => s + p.width * p.height * 20, 0),
      indexBytes: this.index?.size ?? 0,
      vertexBytes: this.vertex?.size ?? 0,
      uniformBytes: this.uniform?.size ?? 0,
    };
  }

  dispose() {
    this.disposed = true;
    this.meshWorker?.terminate();
    this.meshWorker = null;
    this.meshReady.clear();
    this.idle("disposed");
    this.uniform?.destroy();
    this.sunDepth.destroy();
    this.sunUniform.destroy();
    this.farUniform.destroy();
    this.farIndex.destroy();
    for (const b of this.sunUniforms) b.destroy();
    this.index?.destroy();
    this.vertex?.destroy();
    this.wireTex?.destroy();
    this.wirePoints?.destroy();
    for (const b of this.wireBinds.values()) b.mesh.destroy();
    this.wireBinds.clear();
    for (const r of this.rings) for (const b of [r.vertex, r.index, r.uniform, r.hole, r.zoomed?.index]) b?.destroy();
    this.rings = [];
    for (const a of [...this.retired, ...(this.attachments ? [this.attachments] : [])]) {
      a.distance.destroy();
      a.motion.destroy();
      a.identity.destroy();
      a.depth.destroy();
    }
    this.retired.clear();
    this.attachments = null;
    this.seaTarget?.distance.destroy();
    this.seaTarget?.depth.destroy();
    this.seaTarget = null;
    this.seaUniform?.destroy();
    this.seaNodeBuf?.destroy();
    this.seaIndex?.buf.destroy();
    this.seaBinds = null;
    this.meshBind = null;
    this.table = null;
    this.heightBind = null;
    this.heightSources = null;
  }
}
