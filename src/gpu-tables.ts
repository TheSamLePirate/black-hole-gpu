// The tracer's read-only tables in one storage buffer (PLAN-MONDE M9): the bodies, the light probe's
// harmonics, the blackbody's and the synchrotron's colours, the camera's path, the walking grid, the mountains' warp —
// at fixed offsets, in vec4s, the same as trace.wgsl's SH_BASE, LUT_OFF, PATH_OFF and WARP_OFF (tests/gpu-tables.test.ts
// checks them). One binding instead of three: the trace stage within WebGPU's default 8 storage buffers per stage.

import { BB_LUT_SIZE, SYNC_LUT_SIZE } from "./physics";
import { BODY_VEC4, MAX_BODIES } from "./system/scene-bodies";
import { WARP_LEVELS, WARP_N } from "./system/warp-grid";
import { EARTH_HORIZON_VEC4S, TERRAIN_CACHE_LEVELS, TERRAIN_CACHE_NODE_VEC4S, TERRAIN_CACHE_VEC4S } from "./system/terrain-cache-layout";
import { GEOID_H, GEOID_W } from "./system/geoid-grid";
import { ORTHO_PARAM_VEC4S, ZOOM_PARAM_VEC4S } from "./system/earth-tiles";
import { WATER_VEC4S } from "./system/water-kd-grid";
import { SHORE_VEC4S, SWELL_VEC4S } from "./system/earth-shore-layout";
import { REFR_VEC4S } from "./system/refraction-gpu";
import { TLUT_VEC4S } from "./system/earth-air-layout";
import { WXGRID_VEC4S } from "./system/weather-grid-layout";
import { CLV_VEC4S } from "./system/cloud-light-layout";
import { MIRAGE_VEC4S } from "./system/mirage-layout";
import { LIFT_VEC4S } from "./system/refraction-lift-layout";
import { PREFR_VEC4S } from "./system/refraction-planets-layout";

/** the probe's harmonics: 9 × rgb, then the dominant direction */
export const SH_VEC4S = 10;
/** Camera free-fall path drawn in the render: points, then bounding spheres of chunks of 16 segments. */
export const PATH_MAX = 256;
export const PATH_CHUNK = 16;

/** where each table starts [vec4s] */
export const TABLE_SH = MAX_BODIES * BODY_VEC4;
export const TABLE_LUT = TABLE_SH + SH_VEC4S;
export const TABLE_PATH = TABLE_LUT + BB_LUT_SIZE + SYNC_LUT_SIZE;
export const TABLE_WALK = TABLE_PATH + PATH_MAX + PATH_MAX / PATH_CHUNK;
/** the mountains' warp's grids (system/warp-grid.ts): their levels' nodes, one vec4 each */
export const TABLE_WARP = TABLE_WALK + Math.ceil((65 * 65) / 4);
export const TABLE_TERRAIN = TABLE_WARP + WARP_LEVELS * WARP_N * WARP_N;
/** the relief's shadow map's view from the Sun (system/terrain-raster-hint.ts withSunShadow): right, up, the Sun, the
 *  march's split (on, near reach, the patch's radius), the camera's vertical */
export const TABLE_SUN = TABLE_TERRAIN + TERRAIN_CACHE_VEC4S;
/** (its seventh and eighth rows, T6: the cascades — each its centre along right and up from the camera [m], its half-width,
 *  1 when drawn; renderer.ts encodeSunShadow, terrain-raster-hint.ts sunShadowFar)
 *  (its sixth row, R3: the incident Sun — the geometric one lifted by the refraction at the ground under the camera, faded out
 *  by 10° up: xyz on the body's axes, w 1 when set — renderer.ts incidentSun, trace.wgsl incidentSun) */
export const SUN_SHADOW_VEC4S = 8;
/** the clear sky's light, physical (trace.wgsl skyAmbient): its frame, four altitudes' second-order spherical harmonics */
export const TABLE_SKY = TABLE_SUN + SUN_SHADOW_VEC4S;
// (its frame, the harmonics at four heights, the sea level's radiance on an 8 × 8 grid: trace.wgsl skyAmbient, skyMirror)
export const SKY_AMBIENT_VEC4S = 4 + 4 * 9 + 64;
/** the clouds' transmittance map's frame (trace.wgsl cloudShadow → csmHead; system/cloud-shadow.ts): its centre and
 *  half-width, right and weather key, up and packed 12-bit scroll offsets, towards the Sun and whether it is drawn */
export const TABLE_CSM = TABLE_SKY + SKY_AMBIENT_VEC4S;
export const CSM_VEC4S = 4;
/** the trees' and buildings' shadow map's frame (system/scenery-raster.ts encodeShadow; system/tree-shadow.ts): right, up,
 *  towards the Sun (each with its half-extent), its centre in the scenery's frame and whether it is drawn */
export const TABLE_TSM = TABLE_CSM + CSM_VEC4S;
export const TSM_VEC4S = 4;
/** the geoid's map (system/geoid.ts; trace.wgsl geoidN): its N [m] node by node, four a vec4, row by row from the north */
export const TABLE_GEOID = TABLE_TSM + TSM_VEC4S;
export const GEOID_VEC4S = (GEOID_W * GEOID_H) / 4;
/** the orthophotos' levels (system/earth-tiles.ts orthoParams; trace.wgsl earthImagery): three vec4s each */
export const TABLE_ORTHO = TABLE_GEOID + GEOID_VEC4S;
export const ORTHO_VEC4S = ORTHO_PARAM_VEC4S;
/** Saturn's rings' optical depth every kilometre (system/ring-profile.ts: Cassini's radio occultation — PLAN-PLANETES-AAA P9
 *  G3; trace.wgsl ringTauFine): RING_N values from RING_R0_KM, four a vec4, −1 where none was measured */
export const RING_R0_KM = 69800;
export const RING_N = 71100;
export const TABLE_RING = TABLE_ORTHO + ORTHO_VEC4S;
export const RING_VEC4S = RING_N / 4;
/** the giants' zonal winds (system/giant-winds.ts; trace.wgsl giantWind): 146 values, four a vec4 */
export const TABLE_WIND = TABLE_RING + RING_VEC4S;
export const WIND_VEC4S = 37;
/** Saturn's rings' opacity (1 − e^(−τ) of Cassini's τ, 0 where none) summed from RING_R0_KM, kilometre by kilometre (RING_N + 1
 *  values — system/ring-profile.ts ringOpacitySums; trace.wgsl ringTauFine): the profile's mean over any footprint in two reads */
export const TABLE_RINGSUM = TABLE_WIND + WIND_VEC4S;
export const RINGSUM_VEC4S = Math.ceil((RING_N + 1) / 4);
/** the giants' cloud tops by latitude (system/giant-tops.ts — PLAN-PLANETES-AAA P9 G9a; trace.wgsl giantTop): Jupiter's
 *  methane-band profile, its map's luminance, Saturn's, each 181 values from 90 S, four a vec4 */
export const TABLE_TOPS = TABLE_RINGSUM + RINGSUM_VEC4S;
export const TOPS_VEC4S = 181;
/** (T4) each relief cache level's heights as they were drawn before its last bake (terrain-cache.ts): faded out over
 *  TerrainCache.FADE_MS — its share in the level's header (s.w) —, a bake never a jump; last in the table, no offset moved */
export const TABLE_TERRAIN_PREV = TABLE_TOPS + TOPS_VEC4S;
export const TERRAIN_PREV_VEC4S = TERRAIN_CACHE_LEVELS * TERRAIN_CACHE_NODE_VEC4S;
/** (H2) the near body's horizon maps (system/horizon-maps.ts withHorizonMaps; trace.wgsl horizonLight): [0] on, the map's
 *  D_bake, the caps' D_bake [m], the caps' rmax; [1] the receiver's level of the map's bake and of the caps' (the DEM's mips) */
export const TABLE_HORIZON = TABLE_TERRAIN_PREV + TERRAIN_PREV_VEC4S;
export const HORIZON_VEC4S = 2;
/** (H5) the Earth's horizons in 8 directions on the relief cache's levels 4–6 (system/earth-horizons.ts; trace.wgsl
 *  earthHorizonSin): each level's header (its window, nodes a radian, D_bake, weight), then its nodes' records */
export const TABLE_EARTH_HORIZON = TABLE_HORIZON + HORIZON_VEC4S;
export { EARTH_HORIZON_VEC4S };
/** (T7) the sea's water by region: Kd490, its header then its cells three a float (system/water-kd.ts; trace.wgsl seaKd490) */
export const TABLE_WATER = TABLE_EARTH_HORIZON + EARTH_HORIZON_VEC4S;
export { WATER_VEC4S };
/** (T7) the shore's distances on the relief cache's levels 3 and 4 (system/earth-shore.ts; trace.wgsl seaShoreDist) */
export const TABLE_SHORE = TABLE_WATER + WATER_VEC4S;
export { SHORE_VEC4S };
/** (R2) the layered air's refraction tables (system/refraction-gpu.ts: B_haut's log, B_limbe, N; trace.wgsl airBend) */
export const TABLE_REFR = TABLE_SHORE + SHORE_VEC4S;
export { REFR_VEC4S };
/** (Q5 C1) the Earth's air's transmittance table (system/earth-air.ts: a header, 256 × 64 optical depths; trace.wgsl sunThrough) */
export const TABLE_TLUT = TABLE_REFR + REFR_VEC4S;
export { TLUT_VEC4S };
/** (Q5 C5) the real weather's model on a grid about the camera (system/weather-grid.ts; trace.wgsl wxGridCover) */
export const TABLE_WXGRID = TABLE_TLUT + TLUT_VEC4S;
export { WXGRID_VEC4S };
/** (Q5) the clouds' light volume about the camera: the sunlight's optical depth past each sample's own first steps
 *  (system/cloud-light-layout.ts; trace.wgsl cloudLightVolume, clvTau) */
export const TABLE_CLV = TABLE_WXGRID + WXGRID_VEC4S;
export { CLV_VEC4S };
/** (R6a-ciel) the mirages' tables for the eye: three colours' true elevations across the horizon's band (system/mirage.ts) */
export const TABLE_MIR = TABLE_CLV + CLV_VEC4S;
export { MIRAGE_VEC4S };
/** (R4) the ground's lift by the air for the eye: Λ [m] by distance and point height (system/refraction-lift.ts; trace.wgsl
 *  refrLiftM, the rasters' projection) */
export const TABLE_LIFT = TABLE_MIR + MIRAGE_VEC4S;
export { LIFT_VEC4S };
/** (R5) the near body's limb-bending table — Venus's, Titan's air (system/refraction-planets.ts; trace.wgsl planetBend) */
export const TABLE_PREFR = TABLE_LIFT + LIFT_VEC4S;
export { PREFR_VEC4S };
/** (L1) the coastal swell field on the shore's levels: its phase and height gain a node (system/earth-swell.ts; trace.wgsl
 *  seaSwellAt) — last in the table, no offset moved */
export const TABLE_SWELL = TABLE_PREFR + PREFR_VEC4S;
export { SWELL_VEC4S };
/** the zoom's two windows of photographs (system/photo-aim.ts; earth-tiles.ts zoomParams; trace.wgsl earthImageryAniso): three vec4s each,
 *  the finest first, as an orthophotos' level's — last in the table, no offset moved */
export const TABLE_PHOTO_ZOOM = TABLE_SWELL + SWELL_VEC4S;
export const PHOTO_ZOOM_VEC4S = ZOOM_PARAM_VEC4S;
export const TABLE_VEC4S = TABLE_PHOTO_ZOOM + PHOTO_ZOOM_VEC4S;
