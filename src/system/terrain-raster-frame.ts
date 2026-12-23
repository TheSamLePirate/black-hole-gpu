import type { CameraFrame } from "../camera";
import { dot, type Vec3 } from "../math/vec3";
import type { LocalPatch } from "./local-patch";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "./ellipsoid";
import { TABLE_TERRAIN } from "../gpu-tables";
import {
  TERRAIN_CACHE_HEADER,
  TERRAIN_CACHE_N,
  TERRAIN_CACHE_NODE_VEC4S,
  TERRAIN_CACHE_ROUNDS,
  type TerrainWindow,
} from "./terrain-cache-layout";

export type TerrainRasterView = "off" | "depth" | "normals" | "difference";
/** (a ninth vec4: the next coarser level's, its geomorphose — T3 —, set by the renderer's rings; 0: none) */
/** the frame's uniform: 9 vec4s (the frame before's view that followed — PLAN-J1 J1-2's analytic motion of the ground, never read —
 *  retired with it, PLAN-J2 J2-8) */
export const TERRAIN_RASTER_UNIFORM_BYTES = 9 * 16;
/** the camera in the body's axes [m] (float64: the frame's eye, terrainRasterFrame's own) */
export function terrainRasterEye(near: LocalPatch): Vec3 {
  return near.axes.map((a) => -dot(near.centre, a) * WGS84_A) as Vec3;
}
/** The far ground's grid (terrain-raster.ts farVs): its columns — azimuths over the view's — and its rows — distances. */
export const TERRAIN_FAR_COLS = 320;
export const TERRAIN_FAR_ROWS = 128;
/** The far ground's uniform (terrain-raster.ts farVs): 5 vec4s. */
export const TERRAIN_FAR_UNIFORM_BYTES = 5 * 16;
/** the highest summit the far ground reaches out for [m] */
const FAR_SUMMIT_M = 9000;
/** the horizon's distance as an angle at the Earth's centre from h [m] up, the air's bending with it (its radius 7/6 as large) */
const horizonAngle = (h: number) => Math.acos(1 / (1 + Math.max(h, 0) / WGS84_A)) * Math.sqrt(7 / 6);
/**
 * The ground past the last ring drawn: `u` that ring's frame (its view), `window` and `level` its own (null: none — the grid from
 * `nearM`). Null: none of it in the view — the camera looking down inside the rings.
 */
export function terrainFarFrame(
  near: LocalPatch,
  u: Float32Array,
  window: TerrainWindow | null,
  level: number,
  code: number,
  rank: number,
  nearM = 20,
): Float32Array<ArrayBuffer> | null {
  const eye = terrainRasterEye(near);
  const g = cartToGeodetic(WGS84_A, WGS84_F, eye);
  const [sl, cl, sp, cp] = [Math.sin(g.lon), Math.cos(g.lon), Math.sin(g.lat), Math.cos(g.lat)];
  const up: Vec3 = [cp * cl, cp * sl, sp];
  const east: Vec3 = [-sl, cl, 0];
  const north: Vec3 = [-sp * cl, -sp * sl, cp];
  // the view's azimuths and its highest look, along the image's border (terrainRasterFrame's axes and half-widths)
  const axis = (k: number) => [u[k]!, u[k + 1]!, u[k + 2]!] as Vec3;
  const [right, vup, fwd] = [axis(12), axis(16), axis(20)];
  const [tx, ty] = [u[15]!, u[19]!];
  const az = (d: Vec3) => Math.atan2(dot(d, east), dot(d, north));
  const mid = az(fwd);
  let lo = 0;
  let hi = 0;
  let top = -1;
  for (let i = 0; i < 40; i++) {
    const e = ((i % 10) / 10) * 2 - 1;
    const [x, y] = i < 10 ? [e, 1] : i < 20 ? [1, -e] : i < 30 ? [-e, -1] : [-1, e];
    const d = fwd.map((v, k) => v + x * tx * right[k]! + y * ty * vup[k]!) as Vec3;
    const da = az(d) - mid;
    const w = da - Math.round(da / (2 * Math.PI)) * 2 * Math.PI;
    lo = Math.min(lo, w);
    hi = Math.max(hi, w);
    top = Math.max(top, dot(d, up) / Math.hypot(d[0], d[1], d[2]));
  }
  // (the vertical in the image, above or below: every azimuth)
  const z = dot(fwd, up);
  const vertical = Math.abs(dot(right, up) / z) <= tx && Math.abs(dot(vup, up) / z) <= ty;
  if (vertical && z > 0) top = 1;
  if (vertical || hi - lo > 5) [lo, hi] = [-Math.PI, Math.PI];
  else [lo, hi] = [lo - 0.01, hi + 0.01];
  let half = 0;
  let nearest = nearM / WGS84_A;
  if (window) {
    const node = (2 * Math.PI) / TERRAIN_CACHE_ROUNDS[level]!;
    const last = TERRAIN_CACHE_N - 1;
    const south = g.lat - window.j * node;
    const lonAt = g.lon - window.i * node;
    const west = lonAt - Math.round((lonAt - (last / 2) * node) / (2 * Math.PI)) * 2 * Math.PI;
    const cos = Math.cos(Math.min(Math.max(Math.abs(window.j), Math.abs(window.j + last)) * node, Math.PI / 2));
    // (three nodes over the ring's edge: the grid's chords across its corners inside it)
    half = last / 2 - 3;
    nearest = Math.max(nearest, Math.min(south, last * node - south, west * cos, (last * node - west) * cos) - 3 * node);
  }
  // (looking under all of it: its nearest ground, at the sea's level, already over the image's highest look)
  const lowest = Math.atan2(WGS84_A * Math.cos(nearest) - (WGS84_A + g.h), WGS84_A * Math.sin(nearest));
  if (top < Math.sin(lowest) - 0.01) return null;
  const f = new Float32Array(TERRAIN_FAR_UNIFORM_BYTES / 4);
  f.set([...eye, mid + lo], 0);
  f.set([...up, (hi - lo) / TERRAIN_FAR_COLS], 4);
  f.set([...east, horizonAngle(g.h) + horizonAngle(FAR_SUMMIT_M)], 8);
  f.set([...north, nearest], 12);
  f.set([code, half, 1 - 1e-5 * rank, 0], 16);
  return f;
}
/** At most 32 MiB of attachments, plus one retired pair during resize. No allocation when off. */
export const TERRAIN_RASTER_MAX_PIXELS = 4_194_304;

/** A camera-relative WGS84 frame. No absolute million-metre float32 position is subtracted on the GPU. */
export function terrainRasterFrame(
  near: LocalPatch,
  camera: CameraFrame,
  window: TerrainWindow,
  level: number,
  image: { width: number; height: number },
  output: { width: number; height: number },
  view: TerrainRasterView,
  fovDegrees: number,
  mPerM: number,
): Float32Array<ArrayBuffer> {
  const round = TERRAIN_CACHE_ROUNDS[level];
  if (!round) throw new Error("terrain-raster: invalid cache level");
  const centre = (TERRAIN_CACHE_N - 1) / 2;
  const lon = ((window.i + centre) / round) * 2 * Math.PI;
  const lat = ((window.j + centre) / round) * 2 * Math.PI;
  const anchor = geodeticToCart(WGS84_A, WGS84_F, lat, lon, 0);
  const eye = terrainRasterEye(near);
  const origin = anchor.map((v, k) => v - eye[k]!) as Vec3;
  const body = (v: Vec3) => near.axes.map((a) => dot(a, v));
  const e2 = WGS84_F * (2 - WGS84_F);
  const root = Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
  const tanV = Math.tan((fovDegrees * Math.PI) / 360);
  const f = new Float32Array(TERRAIN_RASTER_UNIFORM_BYTES / 4);
  f.set([...origin, TABLE_TERRAIN + TERRAIN_CACHE_HEADER + level * TERRAIN_CACHE_NODE_VEC4S], 0);
  f.set([Math.cos(lon), Math.sin(lon), Math.sin(lat), Math.cos(lat)], 4);
  f.set([WGS84_A / root, e2, root, round / (2 * Math.PI)], 8);
  f.set([...body(camera.right), (tanV * image.width) / image.height], 12);
  f.set([...body(camera.up), tanV], 16);
  f.set([...body(camera.fwd), 0.25], 20);
  f.set([image.width, image.height, mPerM, view === "depth" ? 0 : view === "normals" ? 1 : 2], 24);
  f.set([output.width, output.height, 0, 0], 28);
  return f;
}
