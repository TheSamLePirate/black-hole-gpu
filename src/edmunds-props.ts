// Lots 7 & 8: Procedural geological wonders, living wildlife & expedition landmarks on Edmunds:
// - Lot 7: Monumental continuous sculpted natural red-sandstone arches (fly-through 50-78 m spans!),
//          organic eroded sandstone spires/hoodoos, Yellowstone-style volcanic geothermal travertine hot-spring
//          terraces (paired with real volumetric steam plumes in edmunds-clouds.wgsl), hexagonal obsidian basalt
//          columns, exotic desert selenite/amber crystal clusters, and canyon waterfall foam cascades.
// - Lot 8: Wolf Edmunds' original sand-buried Lander crash site + memorial cairn + pulsing distress beacon
//          (-4.12° S, 123.09° E), detailed Lazarus autonomous science/weather stations + 6-wheel exploration rovers,
//          flocks of swept-wing soaring K2 Sky-Mantas, and grazing K2 Oasis Strider herds.
// Rendered via the shared 4× MSAA depth-tested meshbox pipeline (src/meshbox.ts + src/shaders/jwst.wgsl),
// lazily compiled & allocated ONLY on Edmunds (< 20 km altitude); zero GPU cost elsewhere.
import { BRANDS_CAMP_Q } from "./camp";
import { compositeMeshBox, MESH_STRIDE, MeshBox, meshBoxPass, meshBoxPipelines, sphereBox, sphereRadiusPx } from "./meshbox";
import type { Vec3 } from "./physics";
import { edmundsMacro, edmundsSample } from "./terrain";

const D2R = Math.PI / 180;
const dirOf = (lat: number, lon: number): Vec3 => [
  Math.cos(lat * D2R) * Math.cos(lon * D2R),
  Math.cos(lat * D2R) * Math.sin(lon * D2R),
  Math.sin(lat * D2R),
];

/** Wolf Edmunds' original landing/crash site (~16 km SE of Brand's Camp on a sunlit canyon bluff overlooking the cove). */
export const WOLF_SITE_LAT = -4.117;
export const WOLF_SITE_LON = 123.092;
export const WOLF_SITE_Q: Vec3 = dirOf(WOLF_SITE_LAT, WOLF_SITE_LON);

/** Named expedition POIs with guaranteed hero geological wonders, science outposts, rovers & wildlife. */
export const EDMUNDS_POIS: readonly {
  id: string;
  lat: number;
  lon: number;
  q: Vec3;
  kind: "wolf" | "arch-oasis" | "station-coast" | "geyser-caldera" | "station-alpine" | "station-erg";
}[] = [
  { id: "wolf", lat: WOLF_SITE_LAT, lon: WOLF_SITE_LON, q: WOLF_SITE_Q, kind: "wolf" },
  { id: "arch-oasis", lat: -54, lon: 174, q: dirOf(-54, 174), kind: "arch-oasis" },
  { id: "station-coast", lat: 0, lon: 195.7023, q: dirOf(0, 195.7023), kind: "station-coast" },
  { id: "geyser-caldera", lat: -34, lon: 216, q: dirOf(-34, 216), kind: "geyser-caldera" },
  { id: "station-alpine", lat: -66, lon: 160, q: dirOf(-66, 160), kind: "station-alpine" },
  { id: "station-erg", lat: -18, lon: 126, q: dirOf(-18, 126), kind: "station-erg" },
];

export const EDMUNDS_PROPS_PREPARE_KM = 20;
export const EDMUNDS_PROPS_DRAW_KM = 12;
const PATCH_HALF_M = 1600;
const GRID_CELL_M = 520;
const TAU = Math.PI * 2;
/** A soaring Sky-Manta (`addGliderFlock`, surface kind 6 — jwst.wgsl `glide`): the step of its vertices' offsets from its centre [m]
 *  (one biased byte each: ±5.1 m, its wings within) and the unit of its circle's radius in the normal's 4th byte [m] (snorm8: ≤ 128 m). */
export const GLIDE_OFF_M = 0.04;
export const GLIDE_RAD_M = 128;
/** its airspeed round the thermal [m/s] (a soaring bird's, 9–12 m/s: the wheel's angular rate v / radius) */
export const GLIDE_SPEED = 9.5;
/** the shader's clock for the wheel wrapped to this [s] (comp.z: an f32's angle stays fine) */
export const GLIDE_CLOCK_WRAP_S = 3600;
/** The surface kind of a Sky-Manta's triangles (jwst.wgsl: wheeled about its flock's centre). */
export const GLIDER_KIND = 6;
const REBUILD_MOVE_M = 700;

/** A patch's frame on Edmunds' sphere: its camera's vertical, east and south, its origin on the sphere under it [m]. */
export interface PatchFrame {
  up: Vec3;
  east: Vec3;
  south: Vec3;
  origin: Vec3;
}
/** A place in a world-locked cell: its direction on the sphere and its tangent offsets from the patch's origin east, south [m]. */
export type CellPlace = (jx: number, jz: number) => { q: Vec3; lx: number; lz: number };
/**
 * The cells of a world-locked grid about a patch's camera — Edmunds' props and trees: rows of `cell` metres of latitude, each row cut
 * into cells of `cell` metres of longitude **at its own latitude**, `half` cells either way of the camera, rows from south to north.
 * `each(ci, cj, place)` (false: stop) — `place(jx, jz)`: the cell's centre moved `jx` east and `jz` south [m]. The same cells, the same
 * places, wherever the patch is built. Before (20 Dec 2026), every row was cut at the camera's own latitude: the grid slid east-west
 * ~175 m for 250 m the camera went north (at 18° S) — the arches, flocks and trees jumped at each rebuild, and a film's second shot
 * found its arch elsewhere than its stills had (« This is Edmunds »).
 */
export function forWorldCells(
  f: PatchFrame,
  mR: number,
  cell: number,
  half: number,
  each: (ci: number, cj: number, place: CellPlace) => unknown,
): void {
  const baseJ = worldRowOf(f, mR, cell);
  for (let dj = -half; dj <= half; dj++) {
    const cj = baseJ + dj;
    const row = worldRow(f, mR, cell, cj);
    for (let di = -half; di <= half; di++) {
      const ci = row.baseI + di;
      if (each(ci, cj, (jx, jz) => worldCell(f, mR, cell, ci, cj, row.k, jx, jz)) === false) return;
    }
  }
}
/** the row of a world-locked grid (forWorldCells) under a patch's camera */
export function worldRowOf(f: PatchFrame, mR: number, cell: number): number {
  return Math.round((Math.asin(Math.max(-1, Math.min(1, f.up[2]))) * mR) / cell);
}
/** a row of a world-locked grid: its longitude's scale (its own latitude's cosine, at least 0.15) and its cell under the camera */
export function worldRow(f: PatchFrame, mR: number, cell: number, cj: number): { k: number; baseI: number } {
  const k = Math.max(Math.cos((cj * cell) / mR), 0.15);
  return { k, baseI: Math.round((Math.atan2(f.up[1], f.up[0]) * mR * k) / cell) };
}
/** a cell's centre (ci, cj) moved `jx` east and `jz` south [m]: its direction, its tangent offsets from the patch's origin [m] */
export function worldCell(f: PatchFrame, mR: number, cell: number, ci: number, cj: number, k: number, jx: number, jz: number) {
  const lat = (cj * cell - jz) / mR;
  const lon = (ci * cell + jx) / (mR * k);
  const q: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const dx = q[0] * mR - f.origin[0];
  const dy = q[1] * mR - f.origin[1];
  const dz = q[2] * mR - f.origin[2];
  return { q, lx: dx * f.east[0] + dy * f.east[1] + dz * f.east[2], lz: dx * f.south[0] + dy * f.south[1] + dz * f.south[2] };
}

export interface EdmundsPropsView {
  camBodyM: Vec3;
  mR: number;
  toCam: (v: Vec3) => Vec3;
  sun: Vec3;
  sunRadius: number;
  sunE: Vec3;
  timeS: number;
  tanH: number;
  aspect: number;
  pre: number;
  mPerM: number;
}

export interface GeyserVent {
  /** Vent position in Edmunds body-fixed metres. */
  bodyM: Vec3;
  /** Volumetric plume height [m]. */
  height: number;
}

export interface PropsMeshData {
  vertices: ArrayBuffer;
  indices: Uint32Array<ArrayBuffer>;
  vertexCount: number;
  indexCount: number;
  reach: number;
  counts: {
    arches: number;
    hoodoos: number;
    geysers: number;
    cascades: number;
    crystals: number;
    basalt: number;
    stations: number;
    rovers: number;
    wolf: number;
    gliders: number;
    striders: number;
  };
  /** Active volcanic geothermal vents for volumetric steam rendering in edmunds-clouds.wgsl. */
  geysers: GeyserVent[];
  origin: Vec3;
  east: Vec3;
  up: Vec3;
  south: Vec3;
}

type RGB = [number, number, number];

function hash2(ix: number, iz: number, salt: number): number {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(salt | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const unitV = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const crossV = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

class PropBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  /** per vertex: the normal's 4th byte (a glider's circle radius, GLIDE_RAD_M a unit) and the `part` bytes (a glider's offset from
   *  its own centre, biased — GLIDE_OFF_M a step —, and its angle on the circle) — 0 for every other prop */
  private nw: number[] = [];
  private prt: number[] = [];
  /** the glider being built (`addGliderFlock`): its centre, its angle on its flock's circle [rad] and that circle's radius [m] */
  private glide: { c: Vec3; a: number; rad: number } | null = null;
  reach = 1;

  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: RGB, kind: number): number {
    const i = this.pos.length / 3;
    const nl = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z);
    this.nrm.push(nx / nl, ny / nl, nz / nl);
    this.col.push(c[0], c[1], c[2], kind);
    const g = this.glide;
    if (g) {
      const b = (d: number) => Math.max(0, Math.min(255, Math.round(d / GLIDE_OFF_M) + 128));
      this.nw.push(g.rad / GLIDE_RAD_M);
      this.prt.push(b(x - g.c[0]), b(y - g.c[1]), b(z - g.c[2]), Math.round((((g.a % TAU) + TAU) % TAU) * (255 / TAU)));
    } else {
      this.nw.push(0);
      this.prt.push(0, 0, 0, 0);
    }
    const r = Math.hypot(x, y, z);
    if (r > this.reach) this.reach = r;
    return i;
  }

  private tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }
  private quad(a: number, b: number, c: number, d: number) {
    this.idx.push(a, b, c, a, c, d);
  }

  private triFlat(p0: Vec3, p1: Vec3, p2: Vec3, c: RGB, kind = 0) {
    const e1: Vec3 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const e2: Vec3 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const n = crossV(e1, e2);
    const a = this.v(p0[0], p0[1], p0[2], n[0], n[1], n[2], c, kind);
    const b = this.v(p1[0], p1[1], p1[2], n[0], n[1], n[2], c, kind);
    const d = this.v(p2[0], p2[1], p2[2], n[0], n[1], n[2], c, kind);
    this.tri(a, b, d);
  }

  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, c: RGB, kind = 0, yaw = 0, pitch = 0) {
    const hx = sx * 0.5,
      hy = sy * 0.5,
      hz = sz * 0.5;
    const cyw = Math.cos(yaw),
      syw = Math.sin(yaw);
    const cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    const rot = (x: number, y: number, z: number): [number, number, number] => {
      const y1 = y * cp - z * sp;
      const z1 = y * sp + z * cp;
      return [x * cyw - z1 * syw, y1, x * syw + z1 * cyw];
    };
    const faces: [number, number, number, [number, number, number][]][] = [
      [
        1,
        0,
        0,
        [
          [hx, -hy, -hz],
          [hx, -hy, hz],
          [hx, hy, hz],
          [hx, hy, -hz],
        ],
      ],
      [
        -1,
        0,
        0,
        [
          [-hx, -hy, hz],
          [-hx, -hy, -hz],
          [-hx, hy, -hz],
          [-hx, hy, hz],
        ],
      ],
      [
        0,
        1,
        0,
        [
          [-hx, hy, -hz],
          [hx, hy, -hz],
          [hx, hy, hz],
          [-hx, hy, hz],
        ],
      ],
      [
        0,
        -1,
        0,
        [
          [-hx, -hy, hz],
          [hx, -hy, hz],
          [hx, -hy, -hz],
          [-hx, -hy, -hz],
        ],
      ],
      [
        0,
        0,
        1,
        [
          [-hx, -hy, hz],
          [hx, -hy, hz],
          [hx, hy, hz],
          [-hx, hy, hz],
        ],
      ],
      [
        0,
        0,
        -1,
        [
          [hx, -hy, -hz],
          [-hx, -hy, -hz],
          [-hx, hy, -hz],
          [hx, hy, -hz],
        ],
      ],
    ];
    for (const [nx0, ny0, nz0, pts] of faces) {
      const [nx, ny, nz] = rot(nx0, ny0, nz0);
      const vs = pts.map(([x, y, z]) => {
        const [rx, ry, rz] = rot(x, y, z);
        return this.v(cx + rx, cy + ry, cz + rz, nx, ny, nz, c, kind);
      });
      this.quad(vs[0]!, vs[1]!, vs[2]!, vs[3]!);
    }
  }

  cylY(cx: number, y0: number, y1: number, cz: number, r0: number, r1: number, segs: number, c: RGB, kind = 0, jag = 0, seed = 0) {
    const dy = y1 - y0,
      dr = r0 - r1;
    const nl = Math.hypot(dy, dr) || 1;
    const nr = dy / nl,
      ny = dr / nl;
    const bR: number[] = [],
      tR: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const j0 = jag > 0 ? 1 + jag * (Math.sin(a * 3 + seed * 11) * 0.6 + Math.cos(a * 5 - seed * 7) * 0.4) : 1;
      const j1 = jag > 0 ? 1 + jag * (Math.sin(a * 3 + seed * 11 + 0.9) * 0.6 + Math.cos(a * 5 - seed * 7 + 0.5) * 0.4) : 1;
      bR.push(this.v(cx + ca * r0 * j0, y0, cz + sa * r0 * j0, ca * nr, ny, sa * nr, c, kind));
      tR.push(this.v(cx + ca * r1 * j1, y1, cz + sa * r1 * j1, ca * nr, ny, sa * nr, c, kind));
    }
    for (let i = 0; i < segs; i++) this.quad(bR[i]!, bR[i + 1]!, tR[i + 1]!, tR[i]!);
    if (r1 > 0.02) {
      const tc = this.v(cx, y1, cz, 0, 1, 0, c, kind);
      for (let i = 0; i < segs; i++) this.tri(tc, tR[i + 1]!, tR[i]!);
    }
  }

  /**
   * Sculpted monumental natural red-sandstone arch (Utah Delicate / Landscape Arch style):
   * faceted craggy sedimentary rock strata with crisp flat rock normals, warm ochre/terracotta/buff
   * sandstone bands, and massive flared buttresses sunk 34 m into the bedrock.
   */
  addNaturalArch(cx: number, cy: number, cz: number, spanM: number, heightM: number, yaw: number, seed: number) {
    const cDeep: RGB = [0.56, 0.28, 0.15];
    const cMid: RGB = [0.7, 0.43, 0.23];
    const cWarm: RGB = [0.8, 0.59, 0.36];
    const cyw = Math.cos(yaw),
      syw = Math.sin(yaw);
    const halfSpan = spanM * 0.5;
    const rings = 22;
    const radial = 10;
    const ringPts: Vec3[][] = [];
    const ringCols: RGB[] = [];

    for (let i = 0; i <= rings; i++) {
      const u = i / rings;
      const ang = (u * 1.24 - 0.12) * Math.PI;
      const sx = -Math.cos(ang) * halfSpan;
      const sy = Math.sin(ang) * heightM;
      const tx = Math.sin(ang) * halfSpan;
      const ty = Math.cos(ang) * heightM;
      const tl = Math.hypot(tx, ty) || 1;
      const nxP = ty / tl;
      const nyP = -tx / tl;

      const crown = Math.sin(Math.max(0, Math.min(1, u)) * Math.PI);
      const flare = 1.0 - 0.64 * crown ** 0.7;
      const rInPlane = spanM * (0.055 + 0.13 * flare);
      const rDepth = spanM * (0.08 + 0.115 * flare);
      const strataF = 0.5 + 0.5 * Math.sin(sy * 0.38 + seed * 9.0);
      ringCols.push(mixRGB(mixRGB(cDeep, cMid, strataF), cWarm, 0.38 * crown + 0.18 * Math.sin(sy * 0.95)));

      const pts: Vec3[] = [];
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        // Angular faceted sandstone block displacement (stepped cliff-like rock ledges)
        const crag =
          1.0 +
          0.26 * Math.sin(a * 3 + u * 13 + seed * 13) +
          0.16 * Math.cos(a * 4 - u * 21 + seed * 7) +
          0.1 * Math.sign(Math.sin(u * 24 + a * 2));
        // Flattened weathered top slab & undercut sandstone arch soffit
        const slab = ca > 0.3 ? 0.84 : 1.0;
        const offP = ca * rInPlane * crag * slab;
        const offB = sa * rDepth * crag;
        const pxA = sx + nxP * offP;
        const pyA = sy + nyP * offP;
        const pzA = offB;
        pts.push([cx + pxA * cyw - pzA * syw, cy + pyA, cz + pxA * syw + pzA * cyw]);
      }
      ringPts.push(pts);
    }
    // Emit faceted per-face rock triangles (crisp flat-shaded sandstone ledges, zero plastic gloss!)
    for (let i = 0; i < rings; i++) {
      const rA = ringPts[i]!;
      const rB = ringPts[i + 1]!;
      const col = ringCols[i]!;
      for (let j = 0; j < radial; j++) {
        const p0 = rA[j]!;
        const p1 = rA[j + 1]!;
        const p2 = rB[j + 1]!;
        const p3 = rB[j]!;
        const band = 0.86 + 0.14 * ((i + j) % 2);
        const fc: RGB = [col[0] * band, col[1] * band, col[2] * band];
        this.triFlat(p0, p1, p2, fc, 0);
        this.triFlat(p0, p2, p3, fc, 0);
      }
    }
  }

  /** Sculpted multi-tiered desert sandstone spire / eroded mesa hoodoo (irregular craggy strata). */
  addHoodoo(cx: number, cy: number, cz: number, h: number, seed: number) {
    const strata: RGB[] = [
      [0.48, 0.22, 0.13],
      [0.62, 0.36, 0.2],
      [0.54, 0.27, 0.15],
      [0.7, 0.48, 0.28],
      [0.44, 0.2, 0.12],
    ];
    const rBase = h * (0.28 + 0.08 * seed);
    const tiers = [
      { y0: -10, y1: 0.26, r0: 1.55, r1: 0.88, ox: 0, oz: 0 },
      { y0: 0.24, y1: 0.5, r0: 0.9, r1: 0.54, ox: 0.06, oz: -0.04 },
      { y0: 0.48, y1: 0.68, r0: 0.58, r1: 0.36, ox: -0.05, oz: 0.05 },
      { y0: 0.66, y1: 0.82, r0: 0.4, r1: 0.98, ox: 0.04, oz: 0.02 },
      { y0: 0.8, y1: 0.93, r0: 0.98, r1: 0.86, ox: 0.04, oz: 0.02 },
      { y0: 0.91, y1: 1.0, r0: 0.84, r1: 0.38, ox: 0.02, oz: 0.0 },
    ];
    tiers.forEach((t, k) => {
      const col = strata[k % strata.length]!;
      this.cylY(
        cx + t.ox * rBase,
        cy + (t.y0 < 0 ? t.y0 : t.y0 * h),
        cy + t.y1 * h,
        cz + t.oz * rBase,
        rBase * t.r0,
        rBase * t.r1,
        9,
        col,
        0,
        0.22,
        seed + k * 0.37,
      );
    });
  }

  /**
   * Yellowstone / Icelandic geothermal travertine hot-spring terrace + glowing turquoise mineral pool
   * + fractured dark obsidian basalt rim rocks. (Steam plumes are rendered volumetrically in edmunds-clouds.wgsl!)
   */
  addGeothermalPool(cx: number, cy: number, cz: number, radiusM: number, seed: number) {
    const crustOuter: RGB = [0.64, 0.46, 0.24];
    const sulfurRim: RGB = [0.8, 0.68, 0.26];
    const sinterWhite: RGB = [0.76, 0.72, 0.64];
    const poolTurq: RGB = [0.12, 0.66, 0.7];
    const poolDeep: RGB = [0.06, 0.36, 0.48];
    const basalt: RGB = [0.14, 0.13, 0.15];
    // Stepped mineral travertine sinter terraces anchored deep into caldera slopes
    this.cylY(cx, cy - 9.5, cy + 1.1, cz, radiusM * 1.52, radiusM * 1.18, 14, crustOuter, 0, 0.16, seed);
    this.cylY(cx + 1.2, cy + 0.9, cy + 2.1, cz - 0.8, radiusM * 1.12, radiusM * 0.88, 14, sulfurRim, 0, 0.14, seed + 1.1);
    this.cylY(cx + 0.6, cy + 1.9, cy + 2.7, cz - 0.4, radiusM * 0.84, radiusM * 0.72, 14, sinterWhite, 0, 0.1, seed + 2.2);
    // Glowing turquoise-emerald mineral hot-spring water basin + deep azure center vent
    this.cylY(cx + 0.6, cy + 2.55, cy + 2.82, cz - 0.4, radiusM * 0.68, radiusM * 0.66, 14, poolTurq, 4, 0.08, seed + 3.1);
    this.cylY(cx + 0.6, cy + 2.8, cy + 2.9, cz - 0.4, radiusM * 0.34, radiusM * 0.32, 12, poolDeep, 4, 0.06, seed + 4.0);
    // Scattered dark volcanic basalt rim boulders
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + seed * 5.2;
      const dist = radiusM * (1.05 + 0.25 * Math.sin(i * 2.7 + seed));
      const bh = 2.2 + (i % 3) * 1.5;
      this.cylY(cx + Math.cos(a) * dist, cy - 2.0, cy + bh, cz + Math.sin(a) * dist, 1.8, 1.4, 6, basalt, 0, 0.15, seed + i);
    }
  }

  /** Giant's Causeway style stepped hexagonal obsidian basalt column cluster. */
  addBasaltColumns(cx: number, cy: number, cz: number, count: number, maxH: number, seed: number) {
    const colA: RGB = [0.15, 0.14, 0.17];
    const colB: RGB = [0.22, 0.2, 0.23];
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996 + seed * 6.28;
      const rad = Math.sqrt(i) * 2.35;
      const h = maxH * (0.28 + 0.72 * Math.exp(-rad / 14)) * (0.75 + 0.45 * hash2(i, 7, Math.round(seed * 99)));
      const r = 1.15 + 0.45 * hash2(i, 11, Math.round(seed * 99));
      this.cylY(cx + Math.cos(a) * rad, cy - 5.0, cy + h, cz + Math.sin(a) * rad, r, r * 0.96, 6, i % 2 === 0 ? colA : colB, 0);
    }
  }

  /** Exotic alien desert selenite / amber-turquoise mineral crystal spire cluster. */
  addCrystalCluster(cx: number, cy: number, cz: number, scale: number, turquoise: boolean, seed: number) {
    const colMain: RGB = turquoise ? [0.28, 0.76, 0.74] : [0.88, 0.64, 0.28];
    const colGlow: RGB = turquoise ? [0.36, 0.92, 0.88] : [0.98, 0.76, 0.36];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + seed * 4.5;
      const dist = i === 0 ? 0 : scale * (0.22 + 0.24 * (i % 3));
      const h = scale * (i === 0 ? 1.0 : 0.42 + 0.42 * hash2(i, 19, Math.round(seed * 77)));
      const w = h * 0.16;
      const tilt = i === 0 ? 0.08 : 0.24 + 0.22 * (i % 3);
      this.box(
        cx + Math.cos(a) * dist,
        cy + h * 0.42,
        cz + Math.sin(a) * dist,
        w,
        h,
        w,
        i % 2 === 0 ? colMain : colGlow,
        i === 0 ? 4 : 1,
        a,
        tilt,
      );
    }
  }

  /** Canyon waterfall foam cascade + stepped turquoise plunge pool mist. */
  addCascade(cx: number, cy: number, cz: number, dropH: number, yaw: number) {
    const foam: RGB = [0.86, 0.93, 0.96];
    const water: RGB = [0.24, 0.68, 0.74];
    this.box(cx, cy - dropH * 0.45, cz, 6.0, dropH, 1.2, foam, 0, yaw, 0.14);
    this.cylY(cx, cy - dropH - 1.5, cy - dropH + 0.8, cz, 11.5, 10.5, 12, water, 4);
  }

  /** Detailed Lazarus autonomous planetary science & weather station with parabolic comms dish & blinking beacon. */
  addScienceStation(cx: number, cy: number, cz: number, yaw: number) {
    const white: RGB = [0.88, 0.87, 0.83];
    const dark: RGB = [0.2, 0.22, 0.26];
    const gold: RGB = [0.95, 0.72, 0.2];
    const solar: RGB = [0.09, 0.24, 0.6];
    const warm: RGB = [1.0, 0.78, 0.34];
    const red: RGB = [1.0, 0.14, 0.08];
    const cyw = Math.cos(yaw),
      syw = Math.sin(yaw);
    const ox = (x: number, z: number) => cx + x * cyw - z * syw;
    const oz = (x: number, z: number) => cz + x * syw + z * cyw;
    // Elevated tripod deck & thermal gold science bus
    this.box(cx, cy + 0.2, cz, 4.4, 1.0, 3.8, dark, 0, yaw);
    this.box(cx, cy + 1.8, cz, 3.4, 2.8, 2.8, white, 0, yaw);
    this.box(cx, cy + 3.3, cz, 3.5, 0.35, 2.9, gold, 1, yaw);
    // Glowing amber status telemetry strip
    this.box(ox(0, 1.45), cy + 2.2, oz(0, 1.45), 1.8, 0.36, 0.12, warm, 4, yaw);
    // Twin angled high-efficiency solar wings
    this.box(ox(-4.4, 0), cy + 2.5, oz(-4.4, 0), 4.6, 0.16, 2.6, solar, 3, yaw, 0.38);
    this.box(ox(4.4, 0), cy + 2.5, oz(4.4, 0), 4.6, 0.16, 2.6, solar, 3, yaw, 0.38);
    // Parabolic high-gain comms dish aimed skyward toward Endurance
    this.cylY(ox(-1.0, -0.4), cy + 3.4, cy + 5.0, oz(-1.0, -0.4), 0.16, 0.14, 6, dark, 0);
    this.cylY(ox(-1.0, -0.4), cy + 4.9, cy + 5.7, oz(-1.0, -0.4), 0.35, 1.75, 12, white, 0);
    // 13 m weather & telemetry mast + blinking red aviation strobe
    this.cylY(ox(1.1, -0.5), cy + 3.4, cy + 13.5, oz(1.1, -0.5), 0.18, 0.1, 6, dark, 0);
    this.cylY(ox(1.1, -0.5), cy + 13.4, cy + 14.2, oz(1.1, -0.5), 0.38, 0.38, 8, red, 5);
  }

  /** Autonomous 6-wheel Lazarus planetary exploration rover with solar deck, stereo mast-cam & headlights. */
  addLazarusRover(cx: number, cy: number, cz: number, yaw: number) {
    const white: RGB = [0.88, 0.86, 0.82];
    const gold: RGB = [0.94, 0.7, 0.18];
    const dark: RGB = [0.16, 0.17, 0.19];
    const solar: RGB = [0.1, 0.25, 0.58];
    const headL: RGB = [1.0, 0.9, 0.64];
    const cyw = Math.cos(yaw),
      syw = Math.sin(yaw);
    const ox = (x: number, z: number) => cx + x * cyw - z * syw;
    const oz = (x: number, z: number) => cz + x * syw + z * cyw;
    // Main chassis & warm Kapton thermal bay
    this.box(cx, cy + 1.35, cz, 2.6, 1.15, 4.4, white, 0, yaw);
    this.box(cx, cy + 1.98, cz, 2.2, 0.22, 3.6, gold, 1, yaw);
    // Rear solar charging wing
    this.box(ox(0, -1.6), cy + 2.25, oz(0, -1.6), 3.4, 0.12, 1.8, solar, 3, yaw, -0.22);
    // Forward stereo mast-cam head + twin warm LED headlights
    this.cylY(ox(0, 1.5), cy + 1.9, cy + 3.4, oz(0, 1.5), 0.12, 0.1, 6, dark, 0);
    this.box(ox(0, 1.55), cy + 3.55, oz(0, 1.55), 0.85, 0.36, 0.42, white, 0, yaw);
    this.box(ox(-0.85, 2.22), cy + 1.45, oz(-0.85, 2.22), 0.36, 0.24, 0.12, headL, 4, yaw);
    this.box(ox(0.85, 2.22), cy + 1.45, oz(0.85, 2.22), 0.36, 0.24, 0.12, headL, 4, yaw);
    // 6 rugged exploration wheels
    for (const sx of [-1.55, 1.55]) {
      for (const sz of [-1.65, 0, 1.65]) {
        this.box(ox(sx, sz), cy + 0.55, oz(sx, sz), 0.52, 1.05, 1.05, dark, 0, yaw);
      }
    }
  }

  /** Wolf Edmunds' original tilted sand-buried Lander crash site + memorial stone cairn + pulsing distress beacon. */
  addWolfCrashSite(cx: number, cy: number, cz: number) {
    const hull: RGB = [0.8, 0.78, 0.73];
    const charred: RGB = [0.2, 0.19, 0.21];
    const gold: RGB = [0.94, 0.68, 0.18];
    const solar: RGB = [0.09, 0.2, 0.5];
    const orange: RGB = [0.9, 0.42, 0.12];
    const stone: RGB = [0.54, 0.36, 0.24];
    const red: RGB = [1.0, 0.12, 0.06];
    const warm: RGB = [1.0, 0.76, 0.34];
    // Iconic tilted Interstellar-style boxy Lander fuselage half-buried in the canyon terrace
    this.box(cx, cy + 2.2, cz, 14.5, 4.8, 7.6, hull, 0, 0.42, 0.24);
    this.box(cx + 3.0, cy + 3.2, cz + 1.4, 4.8, 2.6, 5.8, charred, 0, 0.42, 0.24);
    this.box(cx - 4.4, cy + 1.8, cz - 1.9, 5.2, 0.9, 7.0, gold, 1, 0.42, 0.24);
    // Heat-shield lower chine & snapped landing strut
    this.box(cx, cy + 0.6, cz, 14.2, 0.9, 7.2, charred, 0, 0.42, 0.24);
    this.box(cx - 5.8, cy + 1.4, cz + 4.8, 0.65, 4.6, 0.65, charred, 0, 0.2, 0.72);
    // Warm emergency cabin light glowing from ajar crew hatch
    this.box(cx + 6.0, cy + 3.5, cz + 2.5, 0.7, 1.3, 3.2, warm, 4, 0.42, 0.24);
    // Shattered solar wing half-buried in sand drift
    this.box(cx - 13.5, cy + 0.8, cz + 7.2, 8.8, 0.2, 3.8, solar, 3, -0.68, 0.32);
    // Scattered NASA mission supply crates & magnetometer tripod
    this.box(cx + 11.4, cy + 1.1, cz - 5.2, 3.0, 2.0, 2.0, orange, 0, 0.8);
    this.box(cx + 14.2, cy + 0.8, cz - 2.6, 2.4, 1.6, 1.8, hull, 0, -0.35);
    this.box(cx + 8.5, cy + 0.6, cz - 8.2, 2.2, 1.2, 1.6, gold, 1, 0.2);
    // Wolf Edmunds' solemn piled-stone memorial cairn + Lazarus marker rod
    this.cylY(cx - 6.8, cy - 0.6, cy + 1.3, cz - 9.2, 2.3, 1.2, 7, stone, 0, 0.18, 0.5);
    this.cylY(cx - 6.8, cy + 1.2, cy + 2.3, cz - 9.2, 1.1, 0.4, 6, stone, 0, 0.2, 1.7);
    this.cylY(cx - 6.8, cy + 2.1, cy + 4.6, cz - 9.2, 0.08, 0.06, 5, hull, 0);
    // 16 m emergency distress transponder mast with pulsing red strobe
    this.cylY(cx + 7.6, cy - 0.5, cy + 15.5, cz + 5.2, 0.24, 0.12, 6, charred, 0);
    this.cylY(cx + 7.6, cy + 15.4, cy + 16.4, cz + 5.2, 0.52, 0.52, 10, red, 5);
  }

  /** Graceful swept-wing K2 Sky-Mantas (alien soaring desert gliders wheeling on canyon & coastal thermals). */
  addGliderFlock(cx: number, cy: number, cz: number, count: number, seed: number) {
    const bodyCol: RGB = [0.28, 0.21, 0.17];
    const wingCol: RGB = [0.68, 0.48, 0.26];
    const tipCol: RGB = [0.88, 0.72, 0.42];
    let far = 0;
    for (let i = 0; i < count; i++) {
      // (its angle and radius as the vertices carry them — a byte, a snorm byte —, so the shader finds the flock's centre exactly)
      const a = Math.round(((((i / count) * TAU + seed * 6.28) % TAU) * 255) / TAU) * (TAU / 255);
      const rad = (Math.round(((26 + (i % 4) * 22) / GLIDE_RAD_M) * 127) / 127) * GLIDE_RAD_M;
      const bx = cx + Math.cos(a) * rad;
      const bz = cz + Math.sin(a) * rad;
      const by = cy + 34 + (i % 5) * 14;
      // (flying round the circle — its nose along the way the angle grows, (−sin a, cos a) —, banked into the turn: the outer wing
      // raised; the first builds faced the centre and leant out, frozen in the sky)
      const bank = 0.26 + (i % 3) * 0.08;
      const span = 2.8 + (i % 3) * 0.85;
      const fx = -Math.sin(a),
        fz = Math.cos(a);
      const ox = Math.cos(a),
        oz = Math.sin(a);
      const cb = Math.cos(bank),
        sb = Math.sin(bank);
      /** a point of the bird: `x` towards the outer wing, `y` up, `z` forward */
      const pt = (x: number, y: number, z: number): Vec3 => {
        const y1 = y * cb + x * sb;
        const x1 = x * cb - y * sb;
        return [bx + x1 * ox + z * fx, by + y1, bz + x1 * oz + z * fz];
      };
      this.glide = { c: [bx, by, bz], a, rad };
      // Sleek swept-delta sky-manta wings (upper + lower faces so lit from both above and below)
      const nose = pt(0, 0.05, 1.35);
      const tail = pt(0, 0.0, -1.25);
      const rootL = pt(-0.32, 0.08, 0.15);
      const rootR = pt(0.32, 0.08, 0.15);
      const tipL = pt(-span, 0.32, -0.65);
      const tipR = pt(span, 0.32, -0.65);
      this.triFlat(nose, tipL, tail, wingCol, GLIDER_KIND);
      this.triFlat(nose, tail, tipL, tipCol, GLIDER_KIND);
      this.triFlat(nose, tail, tipR, wingCol, GLIDER_KIND);
      this.triFlat(nose, tipR, tail, tipCol, GLIDER_KIND);
      this.triFlat(nose, rootL, rootR, bodyCol, GLIDER_KIND);
      this.glide = null;
      far = Math.max(far, rad + span + 2);
    }
    // (wheeled round its centre, a bird reaches the far side of the circle: the box drawn reaches it too)
    this.reach = Math.max(this.reach, Math.hypot(cx, cy + 34 + 4 * 14 + 3, cz) + far);
  }

  /** Small grazing herd of slender long-legged K2 Oasis Striders drinking near fertile banks & shores. */
  addOasisStriders(cx: number, cy: number, cz: number, count: number, seed: number) {
    const hide: RGB = [0.64, 0.52, 0.34];
    const back: RGB = [0.44, 0.31, 0.2];
    const leg: RGB = [0.34, 0.25, 0.17];
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(count, 1)) * Math.PI * 2 + seed * 6.28;
      const d = 4.5 + (i % 3) * 4.2;
      const sx = cx + Math.cos(a) * d;
      const sz = cz + Math.sin(a) * d;
      const yaw = a + 1.4 + seed * 3.1;
      const sc = 0.85 + (i % 3) * 0.22;
      const cyw = Math.cos(yaw),
        syw = Math.sin(yaw);
      const ox = (x: number, z: number) => sx + x * cyw - z * syw;
      const oz = (x: number, z: number) => sz + x * syw + z * cyw;
      // Graceful arched torso + slender raised neck & head + 4 delicate strider legs
      this.box(sx, cy + 2.3 * sc, sz, 0.78 * sc, 0.82 * sc, 2.2 * sc, hide, 0, yaw);
      this.box(sx, cy + 2.65 * sc, sz, 0.62 * sc, 0.3 * sc, 1.9 * sc, back, 0, yaw);
      this.box(ox(0, 1.25 * sc), cy + 3.45 * sc, oz(0, 1.25 * sc), 0.34 * sc, 1.65 * sc, 0.42 * sc, hide, 0, yaw, 0.28);
      this.box(ox(0, 1.65 * sc), cy + 4.15 * sc, oz(0, 1.65 * sc), 0.32 * sc, 0.34 * sc, 0.78 * sc, back, 0, yaw);
      for (const lx of [-0.32 * sc, 0.32 * sc]) {
        for (const lz of [-0.82 * sc, 0.82 * sc]) {
          this.box(ox(lx, lz), cy + 1.05 * sc, oz(lx, lz), 0.16 * sc, 2.2 * sc, 0.16 * sc, leg, 0, yaw);
        }
      }
    }
  }

  finish(origin: Vec3, east: Vec3, up: Vec3, south: Vec3, counts: PropsMeshData["counts"], geysers: GeyserVent[]): PropsMeshData {
    const nv = this.pos.length / 3;
    const vertices = new ArrayBuffer(nv * MESH_STRIDE);
    const dv = new DataView(vertices);
    const snorm = (x: number) => Math.max(-127, Math.min(127, Math.round(x * 127)));
    const unorm = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
    for (let i = 0; i < nv; i++) {
      const o = i * MESH_STRIDE;
      dv.setFloat32(o, this.pos[i * 3]!, true);
      dv.setFloat32(o + 4, this.pos[i * 3 + 1]!, true);
      dv.setFloat32(o + 8, this.pos[i * 3 + 2]!, true);
      dv.setInt8(o + 12, snorm(this.nrm[i * 3]!));
      dv.setInt8(o + 13, snorm(this.nrm[i * 3 + 1]!));
      dv.setInt8(o + 14, snorm(this.nrm[i * 3 + 2]!));
      dv.setInt8(o + 15, snorm(this.nw[i]!));
      dv.setUint8(o + 16, unorm(this.col[i * 4]!));
      dv.setUint8(o + 17, unorm(this.col[i * 4 + 1]!));
      dv.setUint8(o + 18, unorm(this.col[i * 4 + 2]!));
      dv.setUint8(o + 19, Math.min(255, Math.max(0, Math.round(this.col[i * 4 + 3]!))));
      for (let k = 0; k < 4; k++) dv.setUint8(o + 20 + k, this.prt[i * 4 + k]!);
    }
    const indices = new Uint32Array(this.idx);
    return {
      vertices,
      indices,
      vertexCount: nv,
      indexCount: indices.length,
      reach: this.reach,
      counts,
      geysers,
      origin,
      east,
      up,
      south,
    };
  }
}

/**
 * Pure deterministic procedural builder for Edmunds' geological wonders, Wolf Edmunds' crash site,
 * Lazarus science stations & rovers, and living wildlife flocks around `camBodyM`. Unit-testable without WebGPU.
 */
export function buildEdmundsPropsMesh(camBodyM: Vec3, mR: number): PropsMeshData {
  const up = unitV(camBodyM);
  const east = Math.hypot(up[0], up[1]) > 1e-4 ? unitV([-up[1], up[0], 0]) : ([1, 0, 0] as Vec3);
  const south = unitV(crossV(east, up));
  const origin: Vec3 = [up[0] * mR, up[1] * mR, up[2] * mR];

  const b = new PropBuilder();
  const counts = {
    arches: 0,
    hoodoos: 0,
    geysers: 0,
    cascades: 0,
    crystals: 0,
    basalt: 0,
    stations: 0,
    rovers: 0,
    wolf: 0,
    gliders: 0,
    striders: 0,
  };
  const geysers: GeyserVent[] = [];

  const toLocal = (q: Vec3, h: number): [number, number, number] => {
    const r = mR + h;
    const dx = q[0] * r - origin[0];
    const dy = q[1] * r - origin[1];
    const dz = q[2] * r - origin[2];
    return [
      dx * east[0] + dy * east[1] + dz * east[2],
      dx * up[0] + dy * up[1] + dz * up[2],
      dx * south[0] + dy * south[1] + dz * south[2],
    ];
  };

  /** Sample exact ground height & local position at local tangent offset (lx, lz) from origin. */
  const groundAt = (lx: number, lz: number): { ly: number; bodyM: Vec3; depth: number; h: number } => {
    const px = origin[0] + east[0] * lx + south[0] * lz;
    const py = origin[1] + east[1] * lx + south[1] * lz;
    const pz = origin[2] + east[2] * lx + south[2] * lz;
    const pl = Math.hypot(px, py, pz) || 1;
    const q: Vec3 = [px / pl, py / pl, pz / pl];
    const s = edmundsSample(q, mR, 4);
    const ly = s.h - (lx * lx + lz * lz) / (2 * mR);
    const r = mR + s.h;
    return { ly, bodyM: [q[0] * r, q[1] * r, q[2] * r], depth: s.depth, h: s.h };
  };

  // 1) Guaranteed hero POIs when within PATCH_HALF_M
  for (const poi of EDMUNDS_POIS) {
    const dM = Math.hypot(poi.q[0] - up[0], poi.q[1] - up[1], poi.q[2] - up[2]) * mR;
    if (dM > PATCH_HALF_M) continue;
    const s = edmundsSample(poi.q, mR, 4);
    const [lx, ly, lz] = toLocal(poi.q, s.h);
    if (poi.kind === "wolf") {
      b.addWolfCrashSite(lx, ly, lz);
      counts.wolf++;
    } else if (poi.kind === "arch-oasis") {
      // Hero Monumental Natural Arch framing the Grand Canyon Oasis shoreline (~265 m NW along heading 305°)
      const archG = groundAt(lx - 220, lz - 158);
      b.addNaturalArch(lx - 220, archG.ly, lz - 158, 84, 46, -0.62, 0.42);
      // Autonomous Lazarus science station & parked 6-wheel exploration rover on the sunny meadow bluff
      const stG = groundAt(lx - 58, lz - 26);
      b.addScienceStation(lx - 58, stG.ly, lz - 26, 0.8);
      const rvG = groundAt(lx - 46, lz - 36);
      b.addLazarusRover(lx - 46, rvG.ly, lz - 36, -0.7);
      // Exotic amber mineral crystal cluster & grazing K2 Oasis Striders near the forested shore
      const crG = groundAt(lx - 82, lz - 16);
      b.addCrystalCluster(lx - 82, crG.ly, lz - 16, 6.5, false, 0.3);
      const strG = groundAt(lx - 96, lz - 58);
      if (strG.depth <= 0) {
        b.addOasisStriders(lx - 96, strG.ly, lz - 58, 4, 0.5);
        counts.striders += 4;
      }
      // Flock of 10 soaring K2 Sky-Mantas wheeling over the arch & turquoise lagoon
      b.addGliderFlock(lx - 140, ly + 22, lz - 120, 10, 0.25);
      counts.arches++;
      counts.stations++;
      counts.rovers++;
      counts.crystals++;
      counts.gliders += 10;
    } else if (poi.kind === "station-coast") {
      // Coastal Lazarus station + rover + dry headland basalt rocks + grazing striders + soaring sea-mantas
      const stG = groundAt(lx + 72, lz + 24);
      if (stG.depth <= 0) {
        b.addScienceStation(lx + 72, stG.ly, lz + 24, -0.6);
        counts.stations++;
      }
      const rvG = groundAt(lx + 56, lz + 34);
      if (rvG.depth <= 0) {
        b.addLazarusRover(lx + 56, rvG.ly, lz + 34, 1.2);
        counts.rovers++;
      }
      const bsG = groundAt(lx + 115, lz + 48);
      if (bsG.depth <= 0) {
        b.addBasaltColumns(lx + 115, bsG.ly, lz + 48, 12, 9, 0.7);
        counts.basalt++;
      }
      const strG = groundAt(lx + 42, lz + 44);
      if (strG.depth <= 0) {
        b.addOasisStriders(lx + 42, strG.ly, lz + 44, 4, 0.9);
        counts.striders += 4;
      }
      b.addGliderFlock(lx + 105, ly + 12, lz - 35, 9, 0.7);
      counts.gliders += 9;
    } else if (poi.kind === "geyser-caldera") {
      // Yellowstone-style geothermal travertine hot-spring basins + basalt columns + turquoise crystals + volumetric steam!
      const p1 = groundAt(lx + 14, lz - 18);
      b.addGeothermalPool(lx + 14, p1.ly, lz - 18, 16, 0.3);
      geysers.push({ bodyM: p1.bodyM, height: 86 });
      const p2 = groundAt(lx + 76, lz - 68);
      b.addGeothermalPool(lx + 76, p2.ly, lz - 68, 13, 0.8);
      geysers.push({ bodyM: p2.bodyM, height: 72 });
      const p3 = groundAt(lx - 26, lz - 92);
      b.addGeothermalPool(lx - 26, p3.ly, lz - 92, 11, 0.5);
      // Giant hexagonal obsidian basalt columns & glowing turquoise geothermal crystals framing the basins
      const b1 = groundAt(lx - 22, lz - 24);
      b.addBasaltColumns(lx - 22, b1.ly, lz - 24, 18, 18, 0.4);
      const b2 = groundAt(lx + 54, lz - 28);
      b.addBasaltColumns(lx + 54, b2.ly, lz - 28, 14, 14, 0.9);
      const c1 = groundAt(lx + 4, lz - 4);
      b.addCrystalCluster(lx + 4, c1.ly, lz - 4, 5.2, true, 0.6);
      // Volcanic monitoring station & rover safely on the ridge
      const stG = groundAt(lx - 14, lz + 18);
      b.addScienceStation(lx - 14, stG.ly, lz + 18, 0.35);
      counts.geysers += 3;
      counts.basalt += 2;
      counts.crystals++;
      counts.stations++;
    } else {
      b.addScienceStation(lx + 26, ly, lz - 20, 0.3);
      counts.stations++;
    }
  }

  // Also place a parked Lazarus exploration rover right next to Brand's Camp if nearby!
  const dCampM = Math.hypot(BRANDS_CAMP_Q[0] - up[0], BRANDS_CAMP_Q[1] - up[1], BRANDS_CAMP_Q[2] - up[2]) * mR;
  if (dCampM < PATCH_HALF_M) {
    const sC = edmundsSample(BRANDS_CAMP_Q, mR, 4);
    const [cx, , cz] = toLocal(BRANDS_CAMP_Q, sC.h);
    const rvG = groundAt(cx + 38, cz + 18);
    b.addLazarusRover(cx + 38, rvG.ly, cz + 18, 2.2);
    counts.rovers++;
  }

  // 2) World-locked procedural grid for arches, hoodoos, volcanic geothermal pools, basalt, crystals & wildlife (forWorldCells)
  const half = Math.ceil(PATCH_HALF_M / GRID_CELL_M);

  const mCam = edmundsMacro(up);
  if (mCam.polar < 0.75) {
    forWorldCells({ up, east, south, origin }, mR, GRID_CELL_M, half, (ci, cj, place) => {
      const r0 = hash2(ci, cj, 11);
      const r1 = hash2(ci, cj, 12);
      const r2 = hash2(ci, cj, 13);
      const jx = (hash2(ci, cj, 14) - 0.5) * GRID_CELL_M * 0.7;
      const jz = (hash2(ci, cj, 15) - 0.5) * GRID_CELL_M * 0.7;
      const { q, lx, lz } = place(jx, jz);
      if (lx * lx + lz * lz > PATCH_HALF_M * PATCH_HALF_M) return;

      // Keep Brand's Camp landing terrace & Wolf's site completely clear of random props
      if (Math.hypot(q[0] - BRANDS_CAMP_Q[0], q[1] - BRANDS_CAMP_Q[1], q[2] - BRANDS_CAMP_Q[2]) < 3.5e-5) return;
      if (Math.hypot(q[0] - WOLF_SITE_Q[0], q[1] - WOLF_SITE_Q[1], q[2] - WOLF_SITE_Q[2]) < 2.4e-5) return;

      const s = edmundsSample(q, mR, 4);
      const m = s.macro;
      const ly = s.h - (lx * lx + lz * lz) / (2 * mR);
      const rBody = mR + s.h;

      if (s.depth > 0) {
        // Soaring K2 Sky-Manta flocks above turquoise lagoons & canyon rivers
        if (r0 < 0.18 && m.polar < 0.2) {
          b.addGliderFlock(lx, ly + 8, lz, 7, r1);
          counts.gliders += 7;
        }
        return;
      }

      // Volcanic geothermal travertine hot-spring basins + hexagonal obsidian basalt pillars
      if (m.volc > 0.3 && r0 < 0.42) {
        if (r1 < 0.58) {
          b.addGeothermalPool(lx, ly, lz, 10 + r2 * 8, r2);
          geysers.push({ bodyM: [q[0] * rBody, q[1] * rBody, q[2] * rBody], height: 55 + r2 * 45 });
          counts.geysers++;
        } else {
          b.addBasaltColumns(lx, ly, lz, 12, 12 + r2 * 10, r2);
          counts.basalt++;
        }
        return;
      }

      // Monumental sculpted natural red-sandstone arches & spires strictly in dry red mesa/canyon desert
      if ((m.mesaZone > 0.44 || s.canyon > 0.35) && m.oasis < 0.16 && m.polar < 0.2 && m.volc < 0.25) {
        if (r0 < 0.18 && s.h > 65) {
          b.addNaturalArch(lx, ly, lz, 50 + r1 * 28, 28 + r2 * 16, r1 * Math.PI, r2);
          counts.arches++;
        } else if (r0 < 0.36 && s.h > 75 && m.mesaZone > 0.48) {
          b.addHoodoo(lx, ly, lz, 20 + r1 * 20, r2);
          counts.hoodoos++;
        } else if (r0 > 0.86 && s.h > 35) {
          b.addCrystalCluster(lx, ly, lz, 4.5 + r1 * 3.5, false, r2);
          counts.crystals++;
        }
      }

      // Canyon waterfall cascades where cliff drops toward water
      if (s.canyon > 0.44 && s.h > 35 && s.h < 185 && r0 > 0.74) {
        b.addCascade(lx, ly, lz, Math.min(s.h * 0.85, 95), r1 * Math.PI * 2);
        counts.cascades++;
      }

      // Living K2 wildlife in fertile oases & canyons: grazing striders & wheeling sky-mantas
      if ((m.oasis > 0.28 || s.canyon > 0.32) && m.polar < 0.2) {
        if (r0 > 0.84) {
          b.addGliderFlock(lx, ly + 22, lz, 8, r2);
          counts.gliders += 8;
        } else if (r0 > 0.62 && r0 < 0.74 && s.h < 120) {
          b.addOasisStriders(lx, ly, lz, 3 + Math.floor(r1 * 3), r2);
          counts.striders += 3 + Math.floor(r1 * 3);
        }
      }
      return;
    });
  }

  return b.finish(origin, east, up, south, counts, geysers);
}

interface Gpu {
  uniform: GPUBuffer;
  pipe: GPURenderPipeline;
  comp: GPURenderPipeline;
  sampler: GPUSampler;
  noShadow: GPUTexture;
}

interface Mesh {
  vbuf: GPUBuffer;
  ibuf: GPUBuffer;
  indexCount: number;
  reach: number;
  origin: Vec3;
  east: Vec3;
  up: Vec3;
  south: Vec3;
  geysers: GeyserVent[];
}

export class EdmundsPropsRenderer {
  ready = false;
  preparing: Promise<void> | null = null;
  private gpu: Gpu | null = null;
  private mesh: Mesh | null = null;
  private patchCam: Vec3 | null = null;
  private bind: { g: GPUBindGroup; sceneDepth: GPUBuffer } | null = null;
  private box: MeshBox;
  stats = { prepared: 0, draws: 0, arches: 0, hoodoos: 0, geysers: 0, stations: 0, wolf: 0, gliders: 0 };

  constructor(
    private device: GPUDevice,
    private wgsl: string,
  ) {
    this.box = new MeshBox(device);
  }

  /** Ensure prop patch around `camBodyM` is up to date and expose its GPU mesh for Edmunds' unified sun shadow map. */
  shadowMesh(
    camBodyM?: Vec3,
    mR?: number,
  ): { vbuf: GPUBuffer; ibuf: GPUBuffer; count: number; origin: Vec3; east: Vec3; up: Vec3; south: Vec3 } | null {
    if (!this.ready) return null;
    if (camBodyM && mR) {
      const uNow = unitV(camBodyM);
      const uPrev = this.patchCam ? unitV(this.patchCam) : null;
      if (!uPrev || Math.hypot(uNow[0] - uPrev[0], uNow[1] - uPrev[1], uNow[2] - uPrev[2]) * mR > REBUILD_MOVE_M) {
        this.rebuild(camBodyM, mR);
      }
    }
    const m = this.mesh;
    if (!m || m.indexCount === 0) return null;
    return { vbuf: m.vbuf, ibuf: m.ibuf, count: m.indexCount, origin: m.origin, east: m.east, up: m.up, south: m.south };
  }
  nearestGeysers(camBodyM: Vec3): { rel: Vec3; height: number }[] {
    if (!this.mesh || this.mesh.geysers.length === 0) return [];
    const list = this.mesh.geysers
      .map((g) => {
        const rel: Vec3 = [g.bodyM[0] - camBodyM[0], g.bodyM[1] - camBodyM[1], g.bodyM[2] - camBodyM[2]];
        return { rel, height: g.height, d2: rel[0] * rel[0] + rel[1] * rel[1] + rel[2] * rel[2] };
      })
      .filter((g) => g.d2 < 1200 * 1200)
      .sort((a, b) => a.d2 - b.d2);
    return list.slice(0, 2).map(({ rel, height }) => ({ rel, height }));
  }

  prepare(): Promise<void> {
    if (this.ready) return Promise.resolve();
    return (this.preparing ??= (async () => {
      try {
        const d = this.device;
        if (!this.gpu) {
          const module = d.createShaderModule({ code: this.wgsl, label: "edmunds props" });
          const P = meshBoxPipelines(module, "edmunds props");
          const [pipe, comp] = await Promise.all([d.createRenderPipelineAsync(P.main), d.createRenderPipelineAsync(P.comp)]);
          const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
          if (errors.length)
            throw new Error(`edmunds props wgsl: ${errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join("; ")}`);
          this.gpu = {
            uniform: d.createBuffer({ size: 11 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
            pipe,
            comp,
            sampler: d.createSampler({ compare: "less-equal", magFilter: "linear", minFilter: "linear" }),
            noShadow: d.createTexture({
              size: [1, 1],
              format: "depth32float",
              usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
            }),
          };
        }
        this.ready = true;
        this.stats.prepared++;
      } finally {
        this.preparing = null;
      }
    })());
  }

  release() {
    if (this.preparing) return;
    if (this.mesh) {
      const m = this.mesh;
      this.mesh = null;
      this.patchCam = null;
      void this.device.queue.onSubmittedWorkDone().then(() => {
        m.vbuf.destroy();
        m.ibuf.destroy();
      });
    }
    this.box.release();
  }

  private rebuild(camBodyM: Vec3, mR: number) {
    const data = buildEdmundsPropsMesh(camBodyM, mR);
    this.patchCam = [...camBodyM];
    this.stats.arches = data.counts.arches;
    this.stats.hoodoos = data.counts.hoodoos;
    this.stats.geysers = data.counts.geysers;
    this.stats.stations = data.counts.stations;
    this.stats.wolf = data.counts.wolf;
    this.stats.gliders = data.counts.gliders;
    const old = this.mesh;
    if (data.indexCount === 0) {
      this.mesh = null;
      if (old) {
        void this.device.queue.onSubmittedWorkDone().then(() => {
          old.vbuf.destroy();
          old.ibuf.destroy();
        });
      }
      return;
    }
    const d = this.device;
    const vbuf = d.createBuffer({
      label: "edmunds props vbuf",
      size: Math.max(data.vertices.byteLength, 32),
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    const ibuf = d.createBuffer({
      label: "edmunds props ibuf",
      size: Math.max(data.indices.byteLength, 16),
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
    });
    d.queue.writeBuffer(vbuf, 0, data.vertices);
    d.queue.writeBuffer(ibuf, 0, data.indices);
    this.mesh = {
      vbuf,
      ibuf,
      indexCount: data.indexCount,
      reach: data.reach,
      origin: data.origin,
      east: data.east,
      up: data.up,
      south: data.south,
      geysers: data.geysers,
    };
    if (old) {
      void this.device.queue.onSubmittedWorkDone().then(() => {
        old.vbuf.destroy();
        old.ibuf.destroy();
      });
    }
  }

  /** Draws the decors into `hdr` (and `shown`); returns the box's resolved distance and its corner in `hdr` when drawn (E1: the
   *  renderer writes it into `sceneDepth`, layer-depth.ts). */
  encode(
    enc: GPUCommandEncoder,
    hdr: GPUTexture,
    sceneDepth: GPUBuffer,
    v: EdmundsPropsView,
    shown?: GPUTexture,
  ): { tex: GPUTexture; x: number; y: number } | undefined {
    const g = this.gpu;
    if (!this.ready || !g) return;
    const uNow = unitV(v.camBodyM);
    const uPrev = this.patchCam ? unitV(this.patchCam) : null;
    if (!uPrev || Math.hypot(uNow[0] - uPrev[0], uNow[1] - uPrev[1], uNow[2] - uPrev[2]) * v.mR > REBUILD_MOVE_M) {
      this.rebuild(v.camBodyM, v.mR);
    }
    const m = this.mesh;
    if (!m || m.indexCount === 0) return;

    const W = hdr.width,
      H = hdr.height;
    const relB: Vec3 = [m.origin[0] - v.camBodyM[0], m.origin[1] - v.camBodyM[1], m.origin[2] - v.camBodyM[2]];
    const rel = v.toCam(relB);
    const axes: [Vec3, Vec3, Vec3] = [unitV(v.toCam(m.east)), unitV(v.toCam(m.up)), unitV(v.toCam(m.south))];

    const dist = Math.hypot(rel[0], rel[1], rel[2]);
    const R = m.reach + 2.0;
    const px = sphereRadiusPx(R, dist, H, v.tanH);
    if (px < 1.0) return;
    const rect = sphereBox(rel, R, W, H, v.tanH, v.aspect);
    if (!rect) return;
    const [bx, by, bw, bh] = rect;
    const box = this.box.ensure(Math.ceil(bw / 64) * 64, Math.ceil(bh / 64) * 64);

    const sunM: Vec3 = [
      v.sun[0] * axes[0][0] + v.sun[1] * axes[0][1] + v.sun[2] * axes[0][2],
      v.sun[0] * axes[1][0] + v.sun[1] * axes[1][1] + v.sun[2] * axes[1][2],
      v.sun[0] * axes[2][0] + v.sun[1] * axes[2][1] + v.sun[2] * axes[2][2],
    ];
    const u = new Float32Array(11 * 4);
    u.set([v.tanH * v.aspect, v.tanH, Math.max(dist - R * 1.4, 0.25), dist + R * 1.4], 0);
    u.set([bx, by, box.w, box.h], 4);
    u.set([W, H, v.mPerM, v.pre], 8);
    u.set([...v.sun, v.sunRadius], 12);
    u.set([...v.sunE, 0.07], 16);
    u.set([...rel, R], 20);
    for (let r = 0; r < 3; r++) u.set([axes[0][r]!, axes[1][r]!, axes[2][r]!, rel[r]!], 24 + 4 * r);
    u.set([...sunM, 0], 36);
    // (z: the Sky-Mantas' clock, wrapped — jwst.wgsl glide)
    u.set([shown ? shown.width / W : 1, v.timeS, v.timeS % GLIDE_CLOCK_WRAP_S, 0], 40);
    const d = this.device;
    d.queue.writeBuffer(g.uniform, 0, u);

    if (this.bind?.sceneDepth !== sceneDepth) {
      this.bind = {
        sceneDepth,
        g: d.createBindGroup({
          layout: g.pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: g.uniform } },
            { binding: 1, resource: { buffer: sceneDepth } },
            { binding: 2, resource: g.noShadow.createView() },
            { binding: 3, resource: g.sampler },
          ],
        }),
      };
    }

    const rp = enc.beginRenderPass({ label: "edmunds props", ...meshBoxPass(box) });
    rp.setPipeline(g.pipe);
    rp.setBindGroup(0, this.bind.g);
    rp.setVertexBuffer(0, m.vbuf);
    rp.setIndexBuffer(m.ibuf, "uint32");
    rp.drawIndexed(m.indexCount);
    rp.end();

    compositeMeshBox(d, enc, "edmunds props composite", hdr, g.comp, g.uniform, box, bx, by);
    if (shown)
      compositeMeshBox(d, enc, "edmunds props composite (shown)", hdr, g.comp, g.uniform, box, bx, by, {
        out: shown,
        k: shown.width / W,
      });
    this.stats.draws++;
    return { tex: box.resDepth, x: bx, y: by };
  }
}
