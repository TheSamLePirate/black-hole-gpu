/**
 * Kernels launched over a list of the screen's 8 × 8 tiles, a workgroup a tile: the ground's material (lite-tiles.ts) and the raster's
 * water (renderer encodeWaterTiles). WebGPU takes 65 535 workgroups at most in one dimension of a dispatch, and drops an indirect one
 * past it without an error: a sea filling a 4K film's image has 129 600 tiles, and lost its water whole (23 Dec 2026). So the list is
 * launched in rows of TILE_ROW, the last one's spare workgroups returning at once — the count kept beside the list for them
 * (trace.wgsl waterTilePixel, liteTilePixel: the workgroup's place in the list, its y × TILE_ROW + its x).
 */

/** the workgroups of a row of the indirect launches */
export const TILE_ROW = 1024;

/** a list's launch: its workgroups (x, y, z), none of them past a dispatch's limit up to 67 million tiles */
export function tileRows(count: number): [number, number, number] {
  return [Math.min(count, TILE_ROW), Math.ceil(count / TILE_ROW), 1];
}

/** tileRows in WGSL */
export const TILE_ROWS_WGSL = `fn tileRows(count: u32) -> vec3u {
  return vec3u(min(count, ${TILE_ROW}u), (count + ${TILE_ROW - 1}u) / ${TILE_ROW}u, 1u);
}`;

/** the words before the water's list: its launch (x, y, z), then its count — copied with the list to the stamps' tail */
export const WATER_TILE_HEAD = 4;

/** The water's tiles listed (renderer encodeWaterTiles): `sort`, a workgroup a tile, then `launch`, the list's rows. */
export const WATER_TILES_WGSL = `struct TileOut { x: u32, y: u32, z: u32, count: atomic<u32>, list: array<u32> }
@group(0) @binding(0) var<storage, read> moments: array<vec2f>;
@group(0) @binding(1) var<storage, read_write> out: TileOut;
// (the image's width and height, its tiles across)
@group(0) @binding(2) var<uniform> U: vec4u;
var<workgroup> wet: atomic<u32>;
${TILE_ROWS_WGSL}
// (a pixel marked water — trace.wgsl RASTER_WATER, less its kind and a quarter of its cover: (−8, −5])
@compute @workgroup_size(8, 8)
fn sort(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  if (g.x < U.x && g.y < U.y) {
    let mk = moments[g.y * U.x + g.x].x;
    if (mk <= -5.0 && mk > -8.0) { atomicOr(&wet, 1u); }
  }
  workgroupBarrier();
  if (li == 0u && atomicLoad(&wet) != 0u) { out.list[atomicAdd(&out.count, 1u)] = w.y * U.z + w.x; }
}
@compute @workgroup_size(1)
fn launch() {
  let rows = tileRows(atomicLoad(&out.count));
  out.x = rows.x;
  out.y = rows.y;
  out.z = rows.z;
}`;
