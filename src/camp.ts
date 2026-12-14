// Brand's Camp — the modular exoplanet outpost on Edmunds (-4° S, 123° E, leveled 380 m canyon-rim terrace).
// Procedurally constructed on the CPU (zero external binary asset) and rendered via the shared 4× MSAA depth-tested
// meshbox pipeline (src/meshbox.ts, src/shaders/jwst.wgsl with emissive kinds 4 & 5), composited into linear HDR
// before bloom. Nothing is allocated on the GPU until the camera approaches within CAMP_PREPARE_KM on Edmunds.
import type { Vec3 } from "./physics";
import { compositeMeshBox, MESH_STRIDE, MeshBox, meshBoxPass, meshBoxPipelines, sphereBox, sphereRadiusPx } from "./meshbox";

/** Brand's Camp coordinates on Edmunds' body-fixed axes (golden afternoon K2 elevation ~33°, overlooking canyon & mesas). */
export const BRANDS_CAMP_LAT = -4;
export const BRANDS_CAMP_LON = 123;
/** Natural leveled terrace elevation [m] at Brand's Camp (identical in terrain.ts and trace.wgsl edmundsRelief). */
export const BRANDS_CAMP_H = 380;
const D2R = Math.PI / 180;
/** Unit body-fixed direction of Brand's Camp on Edmunds. */
export const BRANDS_CAMP_Q: Vec3 = [
  Math.cos(BRANDS_CAMP_LAT * D2R) * Math.cos(BRANDS_CAMP_LON * D2R),
  Math.cos(BRANDS_CAMP_LAT * D2R) * Math.sin(BRANDS_CAMP_LON * D2R),
  Math.sin(BRANDS_CAMP_LAT * D2R),
];

const SHADOW = 2048;
/** Within [km] pipelines and mesh are prepared on approach. */
export const CAMP_PREPARE_KM = 50;
/** Within [km] the outpost is drawn. */
export const CAMP_DRAW_KM = 25;
/** Least apparent radius [px] to draw. */
export const CAMP_MIN_PX = 1.5;
/** Least apparent radius [px] to enable 2048² self-shadow map. */
export const CAMP_SHADOW_PX = 24;
/** Beyond [km] for CAMP_RELEASE_S of wall time, GPU buffers are released. */
export const CAMP_RELEASE_KM = 80;
export const CAMP_RELEASE_S = 60;
const SHADOW_REDRAW_RAD = 2e-4;

export interface CampView {
  /** Camp centre from the camera [m], and its axes [east, up, south] in camera frame. */
  rel: Vec3;
  axes: [Vec3, Vec3, Vec3];
  /** Towards K2 star (camera frame), its angular radius, its irradiance (tracer units). */
  sun: Vec3;
  sunRadius: number;
  sunE: Vec3;
  /** Real clock [s] for blinking radio tower aviation strobe. */
  timeS: number;
  tanH: number;
  aspect: number;
  pre: number;
  mPerM: number;
}

export interface CampMeshData {
  vertices: ArrayBuffer;
  indices: Uint32Array<ArrayBuffer>;
  vertexCount: number;
  indexCount: number;
  reach: number;
}

type RGB = [number, number, number];

class MeshBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  reach = 1;

  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: RGB, kind: number): number {
    const i = this.pos.length / 3;
    const nl = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z);
    this.nrm.push(nx / nl, ny / nl, nz / nl);
    this.col.push(c[0], c[1], c[2], kind);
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

  /** Axis-aligned box centred at (cx, cy, cz) with full size (sx, sy, sz), optionally rotated about Y by yaw [rad]. */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, c: RGB, kind = 0, yaw = 0) {
    const hx = sx * 0.5,
      hy = sy * 0.5,
      hz = sz * 0.5;
    const co = Math.cos(yaw),
      si = Math.sin(yaw);
    const tx = (x: number, z: number) => cx + x * co - z * si;
    const tz = (x: number, z: number) => cz + x * si + z * co;
    const rn = (nx: number, nz: number): [number, number] => [nx * co - nz * si, nx * si + nz * co];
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
    for (const [nx0, ny, nz0, pts] of faces) {
      const [nx, nz] = rn(nx0, nz0);
      const vs = pts.map(([x, y, z]) => this.v(tx(x, z), cy + y, tz(x, z), nx, ny, nz, c, kind));
      this.quad(vs[0]!, vs[1]!, vs[2]!, vs[3]!);
    }
  }

  /** Vertical cylinder/frustum along Y from y0 (r0) to y1 (r1). */
  cylY(cx: number, y0: number, y1: number, cz: number, r0: number, r1: number, segs: number, c: RGB, kind = 0, caps = true) {
    const dy = y1 - y0,
      dr = r0 - r1;
    const nl = Math.hypot(dy, dr) || 1;
    const nr = dy / nl,
      ny = dr / nl;
    const bRing: number[] = [],
      tRing: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      bRing.push(this.v(cx + ca * r0, y0, cz + sa * r0, ca * nr, ny, sa * nr, c, kind));
      tRing.push(this.v(cx + ca * r1, y1, cz + sa * r1, ca * nr, ny, sa * nr, c, kind));
    }
    for (let i = 0; i < segs; i++) this.quad(bRing[i]!, bRing[i + 1]!, tRing[i + 1]!, tRing[i]!);
    if (caps && r1 > 0.01) {
      const tc = this.v(cx, y1, cz, 0, 1, 0, c, kind);
      const ring: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        ring.push(this.v(cx + Math.cos(a) * r1, y1, cz + Math.sin(a) * r1, 0, 1, 0, c, kind));
      }
      for (let i = 0; i < segs; i++) this.tri(tc, ring[i + 1]!, ring[i]!);
    }
  }

  /** Horizontal cylinder from (x0, cy, z0) to (x1, cy, z1) of radius r. */
  cylHoriz(x0: number, cy: number, z0: number, x1: number, z1: number, r: number, segs: number, c: RGB, kind = 0, caps = true) {
    const dx = x1 - x0,
      dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const ax = dx / len,
      az = dz / len;
    const rx = -az,
      rz = ax;
    const r0: number[] = [],
      r1: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const nx = rx * ca,
        ny = sa,
        nz = rz * ca;
      r0.push(this.v(x0 + nx * r, cy + ny * r, z0 + nz * r, nx, ny, nz, c, kind));
      r1.push(this.v(x1 + nx * r, cy + ny * r, z1 + nz * r, nx, ny, nz, c, kind));
    }
    for (let i = 0; i < segs; i++) this.quad(r0[i]!, r1[i]!, r1[i + 1]!, r0[i + 1]!);
    if (caps) {
      for (const end of [0, 1]) {
        const ex = end ? x1 : x0,
          ez = end ? z1 : z0;
        const enx = end ? ax : -ax,
          enz = end ? az : -az;
        const ctr = this.v(ex, cy, ez, enx, 0, enz, c, kind);
        const capR: number[] = [];
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          capR.push(this.v(ex + rx * Math.cos(a) * r, cy + Math.sin(a) * r, ez + rz * Math.cos(a) * r, enx, 0, enz, c, kind));
        }
        for (let i = 0; i < segs; i++) this.tri(ctr, end ? capR[i]! : capR[i + 1]!, end ? capR[i + 1]! : capR[i]!);
      }
    }
  }

  /** Hemisphere / ellipsoid dome sitting at y = yBase, radius (rx, ry, rz). */
  dome(cx: number, yBase: number, cz: number, rx: number, ry: number, rz: number, segs: number, rings: number, c: RGB, kind = 0) {
    const grid: number[][] = [];
    for (let j = 0; j <= rings; j++) {
      const phi = (j / rings) * Math.PI * 0.5;
      const sp = Math.sin(phi),
        cp = Math.cos(phi);
      const row: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        const ct = Math.cos(th),
          st = Math.sin(th);
        row.push(this.v(cx + cp * ct * rx, yBase + sp * ry, cz + cp * st * rz, (cp * ct) / rx, sp / ry, (cp * st) / rz, c, kind));
      }
      grid.push(row);
    }
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < segs; i++) this.quad(grid[j]![i]!, grid[j]![i + 1]!, grid[j + 1]![i + 1]!, grid[j + 1]![i]!);
  }

  /** Sphere centred at (cx, cy, cz) of radius r. */
  sphere(cx: number, cy: number, cz: number, r: number, segs: number, rings: number, c: RGB, kind = 0) {
    const grid: number[][] = [];
    for (let j = 0; j <= rings; j++) {
      const phi = (j / rings - 0.5) * Math.PI;
      const sp = Math.sin(phi),
        cp = Math.cos(phi);
      const row: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        const ct = Math.cos(th),
          st = Math.sin(th);
        row.push(this.v(cx + cp * ct * r, cy + sp * r, cz + cp * st * r, cp * ct, sp, cp * st, c, kind));
      }
      grid.push(row);
    }
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < segs; i++) this.quad(grid[j]![i]!, grid[j]![i + 1]!, grid[j + 1]![i + 1]!, grid[j + 1]![i]!);
  }

  /** Tilted rectangular solar panel centred at (cx, cy, cz), width w (local X), depth d (local Z), pitch tilt [rad] around local X, yaw [rad] around Y. */
  panel(cx: number, cy: number, cz: number, w: number, d: number, tilt: number, yaw: number, c: RGB, kind = 3) {
    const hw = w * 0.5,
      hd = d * 0.5;
    const ct = Math.cos(tilt),
      st = Math.sin(tilt);
    const cyw = Math.cos(yaw),
      syw = Math.sin(yaw);
    const pt = (lx: number, lz: number): [number, number, number] => {
      const y1 = -lz * st;
      const z1 = lz * ct;
      return [cx + lx * cyw - z1 * syw, cy + y1, cz + lx * syw + z1 * cyw];
    };
    const nx0 = 0,
      ny0 = ct,
      nz0 = st;
    const nx = nx0 * cyw - nz0 * syw,
      nz = nx0 * syw + nz0 * cyw;
    const corners: [number, number][] = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ];
    const vs = corners.map(([lx, lz]) => {
      const [x, y, z] = pt(lx, lz);
      return this.v(x, y, z, nx, ny0, nz, c, kind);
    });
    this.quad(vs[0]!, vs[1]!, vs[2]!, vs[3]!);
  }

  /** Parabolic dish centred at (cx, cy, cz) facing unit direction (dx, dy, dz). */
  dish(cx: number, cy: number, cz: number, r: number, depth: number, dx: number, dy: number, dz: number, segs: number, c: RGB, kind = 2) {
    const dl = Math.hypot(dx, dy, dz) || 1;
    const fx = dx / dl,
      fy = dy / dl,
      fz = dz / dl;
    const ref: Vec3 = Math.abs(fy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let ux = ref[1] * fz - ref[2] * fy,
      uy = ref[2] * fx - ref[0] * fz,
      uz = ref[0] * fy - ref[1] * fx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const vx = fy * uz - fz * uy,
      vy = fz * ux - fx * uz,
      vz = fx * uy - fy * ux;
    const rings = 4;
    const grid: number[][] = [];
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      const rr = r * t;
      const fOff = depth * t * t;
      const row: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        const px = cx + (ux * ca + vx * sa) * rr + fx * fOff;
        const py = cy + (uy * ca + vy * sa) * rr + fy * fOff;
        const pz = cz + (uz * ca + vz * sa) * rr + fz * fOff;
        const slope = (2 * depth * t) / Math.max(r, 0.1);
        const nx = fx - (ux * ca + vx * sa) * slope;
        const ny = fy - (uy * ca + vy * sa) * slope;
        const nz = fz - (uz * ca + vz * sa) * slope;
        row.push(this.v(px, py, pz, nx, ny, nz, c, kind));
      }
      grid.push(row);
    }
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < segs; i++) this.quad(grid[j]![i]!, grid[j]![i + 1]!, grid[j + 1]![i + 1]!, grid[j + 1]![i]!);
  }

  finish(): CampMeshData {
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
      dv.setInt8(o + 15, 0);
      dv.setUint8(o + 16, unorm(this.col[i * 4]!));
      dv.setUint8(o + 17, unorm(this.col[i * 4 + 1]!));
      dv.setUint8(o + 18, unorm(this.col[i * 4 + 2]!));
      dv.setUint8(o + 19, Math.min(255, Math.max(0, Math.round(this.col[i * 4 + 3]!))));
      dv.setUint32(o + 20, 0, true);
    }
    const indices = new Uint32Array(this.idx);
    return { vertices, indices, vertexCount: nv, indexCount: indices.length, reach: this.reach };
  }
}

/** Procedurally builds Brand's Camp 3D outpost mesh (pure CPU, deterministic, local metres [East, Up, South]). */
export function buildBrandsCampMesh(): CampMeshData {
  const b = new MeshBuilder();
  const white: RGB = [0.88, 0.87, 0.84];
  const offWhite: RGB = [0.8, 0.78, 0.74];
  const darkMetal: RGB = [0.22, 0.23, 0.25];
  const padDeck: RGB = [0.26, 0.26, 0.28];
  const padMark: RGB = [0.92, 0.78, 0.28];
  const gold: RGB = [0.96, 0.72, 0.22];
  const mli: RGB = [0.76, 0.77, 0.8];
  const solar: RGB = [0.1, 0.22, 0.56];
  const warmLight: RGB = [1.0, 0.76, 0.36];
  const bioLight: RGB = [0.58, 0.9, 0.48];
  const redBeacon: RGB = [1.0, 0.14, 0.08];
  const crateOrange: RGB = [0.86, 0.42, 0.14];
  const basalt: RGB = [0.24, 0.21, 0.19];
  const desertRock: RGB = [0.4, 0.28, 0.2];

  // 1) Central Command Geodesic Dome at (0, 0, 0)
  b.cylY(0, -0.4, 0.75, 0, 10.2, 9.5, 24, darkMetal, 0);
  b.dome(0, 0.7, 0, 8.6, 6.4, 8.6, 20, 8, white, 0);
  b.cylY(0, 0.65, 1.35, 0, 8.85, 8.85, 20, gold, 1, false);
  // Structural arch ribs & illuminated panoramic viewports
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    b.box(Math.cos(a) * 8.45, 2.4, Math.sin(a) * 8.45, 0.5, 3.0, 2.2, warmLight, 4, -a);
    b.box(Math.cos(a + 0.52) * 8.6, 3.2, Math.sin(a + 0.52) * 8.6, 0.45, 5.2, 0.45, darkMetal, 0, -(a + 0.52));
  }
  // Upper cupola & beacon skylight
  b.cylY(0, 6.7, 7.6, 0, 2.3, 1.9, 14, darkMetal, 0);
  b.dome(0, 7.55, 0, 1.8, 0.9, 1.8, 14, 4, warmLight, 4);
  // South airlock vestibule
  b.box(0, 1.9, 10.2, 3.8, 3.1, 4.4, offWhite, 0);
  b.box(0, 2.0, 12.45, 2.0, 2.2, 0.15, darkMetal, 0);
  b.box(0, 3.3, 12.5, 1.4, 0.22, 0.18, warmLight, 4);

  // 2) West & North Endurance-Style Cylindrical Habitat Modules + MLI Airlock Tunnels
  // West module: (-20, 3.6, -4), oriented along Z
  b.cylHoriz(-20, 3.7, -11, -20, 3, 3.25, 16, white, 0);
  b.cylHoriz(-20, 3.7, -11.3, -20, -10.5, 3.38, 16, gold, 1);
  b.cylHoriz(-20, 3.7, 2.5, -20, 3.3, 3.38, 16, gold, 1);
  for (const zc of [-9, -4, 1]) {
    b.box(-20, 0.9, zc, 5.2, 2.2, 0.85, darkMetal, 0);
    b.box(-16.75, 3.8, zc, 0.16, 1.0, 1.8, warmLight, 4);
    b.box(-23.25, 3.8, zc, 0.16, 1.0, 1.8, warmLight, 4);
  }
  b.cylHoriz(-17.0, 2.3, -3.5, -8.2, -1.6, 1.45, 12, mli, 2);

  // North module: (-4, 3.6, -21), oriented along X
  b.cylHoriz(-11.5, 3.7, -21, 3.5, -21, 3.25, 16, white, 0);
  b.cylHoriz(-11.8, 3.7, -21, -11.0, -21, 3.38, 16, gold, 1);
  b.cylHoriz(3.0, 3.7, -21, 3.8, -21, 3.38, 16, gold, 1);
  for (const xc of [-9, -4, 1]) {
    b.box(xc, 0.9, -21, 0.85, 2.2, 5.2, darkMetal, 0);
    b.box(xc, 3.8, -17.75, 1.8, 1.0, 0.16, warmLight, 4);
    b.box(xc, 3.8, -24.25, 1.8, 1.0, 0.16, warmLight, 4);
  }
  b.cylHoriz(-2.2, 2.3, -18.0, -0.8, -8.2, 1.45, 12, mli, 2);

  // 3) Hydroponic Bio-Dome at (16, 0, -14) — structural greenhouse shell + subtle interior grow-light ring
  const bioGlass: RGB = [0.46, 0.6, 0.48];
  b.cylY(16, -0.4, 0.85, -14, 7.2, 6.6, 18, darkMetal, 0);
  b.dome(16, 0.8, -14, 6.2, 4.9, 6.2, 18, 7, bioGlass, 0);
  b.cylY(16, 1.1, 2.0, -14, 6.28, 6.18, 18, bioLight, 4, false);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.box(16 + Math.cos(a) * 6.32, 2.7, -14 + Math.sin(a) * 6.32, 0.35, 4.4, 0.35, darkMetal, 0, -a);
  }
  b.cylHoriz(6.6, 2.2, -5.8, 11.4, -10.0, 1.35, 12, mli, 2);

  // 4) K2-Tilted Solar Array Farm (2 rows × 4 wings SW of main dome, tilted toward afternoon K2)
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const sx = -26 + col * 6.8;
      const sz = 14 + row * 8.2;
      b.cylY(sx, -0.3, 2.3, sz, 0.28, 0.22, 8, darkMetal, 0);
      b.box(sx, 2.35, sz, 0.6, 0.35, 0.6, gold, 1);
      b.panel(sx, 2.6, sz, 5.6, 3.4, 0.42, 0.35, solar, 3);
    }
  }

  // 5) Reinforced Octagonal Landing Pad at (44, 0, 6) — raised 1.15 m plinth so it never z-clips terrain depth
  const px = 44,
    pz = 6;
  b.cylY(px, -0.6, 1.15, pz, 20.5, 16.8, 8, padDeck, 0);
  // Crisp painted yellow-white H marking & boundary bars
  b.box(px - 4.2, 1.2, pz, 1.4, 0.08, 11.0, padMark, 0);
  b.box(px + 4.2, 1.2, pz, 1.4, 0.08, 11.0, padMark, 0);
  b.box(px, 1.2, pz, 8.4, 0.08, 1.4, padMark, 0);
  // 8 perimeter approach beacons on corner stanchions
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const bx = px + Math.cos(a) * 15.6;
    const bz = pz + Math.sin(a) * 15.6;
    b.cylY(bx, 1.05, 1.95, bz, 0.16, 0.14, 8, darkMetal, 0);
    b.sphere(bx, 2.12, bz, 0.3, 10, 6, warmLight, 4);
  }

  // 6) High-Gain Communications Mast at (14, 0, 18) — 22 m tower + metallic dish + blinking red beacon
  const tx = 14,
    tz = 18;
  b.box(tx, 0.35, tz, 4.6, 1.1, 4.6, darkMetal, 0);
  for (const [lx, lz] of [
    [-1.6, -1.6],
    [1.6, -1.6],
    [1.6, 1.6],
    [-1.6, 1.6],
  ] as const) {
    b.cylY(tx + lx * 0.55, 0.8, 22.0, tz + lz * 0.55, 0.16, 0.09, 6, darkMetal, 0);
  }
  for (const h of [5, 10, 15, 20]) {
    const s = 2.0 - h * 0.03;
    b.box(tx, h, tz, s, 0.22, s, darkMetal, 0);
  }
  // Sky-aimed parabolic high-gain dish & gold feed horn
  b.dish(tx + 0.4, 17.5, tz - 0.6, 3.1, 0.95, 0.45, 0.72, -0.52, 18, mli, 2);
  b.sphere(tx + 1.1, 18.6, tz - 1.4, 0.42, 10, 6, gold, 1);
  // Blinking red aviation warning strobe at apex (kind 5!)
  b.cylY(tx, 21.8, 23.0, tz, 0.12, 0.08, 8, darkMetal, 0);
  b.sphere(tx, 23.35, tz, 0.42, 12, 8, redBeacon, 5);

  // 7) Cryogenic Fuel Depot & Mission Cargo Yard at (21, 0, 9)
  for (const [fx, fz] of [
    [19.5, 8.5],
    [23.5, 8.5],
  ] as const) {
    b.cylY(fx, -0.2, 6.2, fz, 1.55, 1.55, 16, offWhite, 0);
    b.dome(fx, 6.15, fz, 1.55, 1.0, 1.55, 16, 5, gold, 1);
    b.cylY(fx, 0.5, 1.1, fz, 1.62, 1.62, 16, darkMetal, 0, false);
  }
  b.box(21.5, 1.1, 13.5, 3.6, 2.2, 2.2, crateOrange, 0, 0.15);
  b.box(17.5, 0.85, 13.8, 2.4, 1.7, 2.0, offWhite, 0, -0.2);
  b.box(21.2, 2.85, 13.6, 2.0, 1.3, 1.6, offWhite, 0, 0.05);

  // 8) Wolf Edmunds' Memorial Cairn at (-4, 0, -40) overlooking the northern canyon rim
  const cx = -4,
    cz = -40;
  b.dome(cx, -0.2, cz, 2.4, 0.95, 2.0, 10, 4, desertRock, 0);
  b.box(cx, 0.85, cz, 1.45, 0.55, 1.25, basalt, 0, 0.3);
  b.box(cx - 0.1, 1.35, cz + 0.05, 1.05, 0.48, 0.92, desertRock, 0, -0.45);
  b.box(cx + 0.08, 1.78, cz - 0.04, 0.68, 0.42, 0.62, basalt, 0, 0.85);
  b.box(cx, 2.12, cz, 0.36, 0.3, 0.34, desertRock, 0, 0.1);
  b.box(cx, 0.65, cz + 1.45, 0.65, 0.45, 0.12, gold, 1, 0);

  return b.finish();
}

interface Gpu {
  module: GPUShaderModule;
  uniform: GPUBuffer;
  pipe: GPURenderPipeline;
  shadowPipe: GPURenderPipeline;
  comp: GPURenderPipeline;
  shadowBind: GPUBindGroup;
  sampler: GPUSampler;
  noShadow: GPUTexture;
}

interface Mesh {
  vbuf: GPUBuffer;
  ibuf: GPUBuffer;
  count: number;
  reach: number;
}

export class CampRenderer {
  ready = false;
  preparing: Promise<void> | null = null;
  private gpu: Gpu | null = null;
  private mesh: Mesh | null = null;
  private shadowTex: GPUTexture | null = null;
  private shadowSun: Vec3 | null = null;
  private bind: { g: GPUBindGroup; sceneDepth: GPUBuffer; shadow: GPUTexture } | null = null;
  private box: MeshBox;
  private farSince: number | null = null;
  stats = { prepared: 0, released: 0, shadowDraws: 0, draws: 0 };
  rect: [number, number, number, number] = [0, 0, 0, 0];

  depthTexture(): GPUTexture | null {
    return this.rect[2] > 0 ? (this.box.current?.resDepth ?? null) : null;
  }

  /** Expose GPU mesh for Edmunds' unified 2048x2048 sun shadow map so Brand's Camp casts real ground shadows. */
  shadowMesh(mR: number): { vbuf: GPUBuffer; ibuf: GPUBuffer; count: number; origin: Vec3; east: Vec3; up: Vec3; south: Vec3 } | null {
    if (!this.ready || !this.mesh) return null;
    const up = BRANDS_CAMP_Q;
    const el = Math.hypot(-up[1], up[0]) || 1;
    const east: Vec3 = [-up[1] / el, up[0] / el, 0];
    const south: Vec3 = [east[1] * up[2] - east[2] * up[1], east[2] * up[0] - east[0] * up[2], east[0] * up[1] - east[1] * up[0]];
    const rCamp = mR + BRANDS_CAMP_H;
    const origin: Vec3 = [up[0] * rCamp, up[1] * rCamp, up[2] * rCamp];
    return { vbuf: this.mesh.vbuf, ibuf: this.mesh.ibuf, count: this.mesh.count, origin, east, up, south };
  }

  constructor(
    private device: GPUDevice,
    private wgsl: string,
  ) {
    this.box = new MeshBox(device);
  }

  prepare(): Promise<void> {
    if (this.ready) return Promise.resolve();
    return (this.preparing ??= (async () => {
      try {
        const d = this.device;
        if (!this.gpu) {
          const module = d.createShaderModule({ code: this.wgsl, label: "edmunds camp" });
          const P = meshBoxPipelines(module, "edmunds camp");
          const [pipe, shadowPipe, comp] = await Promise.all([
            d.createRenderPipelineAsync(P.main),
            d.createRenderPipelineAsync(P.shadow),
            d.createRenderPipelineAsync(P.comp),
          ]);
          const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
          if (errors.length)
            throw new Error(`edmunds camp wgsl: ${errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join("; ")}`);
          const uniform = d.createBuffer({ size: 11 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          this.gpu = {
            module,
            uniform,
            pipe,
            shadowPipe,
            comp,
            shadowBind: d.createBindGroup({
              layout: shadowPipe.getBindGroupLayout(0),
              entries: [{ binding: 0, resource: { buffer: uniform } }],
            }),
            sampler: d.createSampler({ compare: "less-equal", magFilter: "linear", minFilter: "linear" }),
            noShadow: d.createTexture({
              size: [1, 1],
              format: "depth32float",
              usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
            }),
          };
        }
        if (!this.mesh) {
          const m = buildBrandsCampMesh();
          const vbuf = d.createBuffer({ size: m.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(vbuf, 0, m.vertices);
          const ibuf = d.createBuffer({ size: m.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(ibuf, 0, m.indices);
          this.mesh = { vbuf, ibuf, count: m.indexCount, reach: m.reach };
        }
        this.ready = true;
        this.stats.prepared++;
      } finally {
        this.preparing = null;
      }
    })());
  }

  distance(km: number, nowMs: number) {
    if (!(km > CAMP_RELEASE_KM)) {
      this.farSince = null;
      return;
    }
    this.farSince ??= nowMs;
    if (nowMs - this.farSince > CAMP_RELEASE_S * 1000 && (this.mesh || this.shadowTex || this.box.current)) this.release();
  }

  release() {
    if (this.preparing) return;
    const mesh = this.mesh,
      shadow = this.shadowTex;
    this.mesh = null;
    this.shadowTex = null;
    this.shadowSun = null;
    this.bind = null;
    this.ready = false;
    this.box.release();
    void this.device.queue.onSubmittedWorkDone().then(() => {
      mesh?.vbuf.destroy();
      mesh?.ibuf.destroy();
      shadow?.destroy();
    });
    this.stats.released++;
  }

  encode(enc: GPUCommandEncoder, hdr: GPUTexture, sceneDepth: GPUBuffer, v: CampView, shown?: GPUTexture) {
    this.rect = [0, 0, 0, 0];
    const g = this.gpu,
      mesh = this.mesh;
    if (!this.ready || !g || !mesh) return;
    const W = hdr.width,
      H = hdr.height;
    const p = v.rel;
    const R = mesh.reach + 2.0;
    const dist = Math.hypot(...p);
    const px = sphereRadiusPx(R, dist, H, v.tanH);
    if (px < CAMP_MIN_PX) return;
    const rect = sphereBox(p, R, W, H, v.tanH, v.aspect);
    if (!rect) return;
    const [bx, by, bw, bh] = rect;
    const box = this.box.ensure(Math.ceil(bw / 64) * 64, Math.ceil(bh / 64) * 64);
    const sunM: Vec3 = [
      v.sun[0] * v.axes[0][0] + v.sun[1] * v.axes[0][1] + v.sun[2] * v.axes[0][2],
      v.sun[0] * v.axes[1][0] + v.sun[1] * v.axes[1][1] + v.sun[2] * v.axes[1][2],
      v.sun[0] * v.axes[2][0] + v.sun[1] * v.axes[2][1] + v.sun[2] * v.axes[2][2],
    ];
    const shadowed = px >= CAMP_SHADOW_PX;
    const u = new Float32Array(11 * 4);
    u.set([v.tanH * v.aspect, v.tanH, Math.max(dist - R * 1.4, 0.1), dist + R * 1.4], 0);
    u.set([bx, by, box.w, box.h], 4);
    u.set([W, H, v.mPerM, v.pre], 8);
    u.set([...v.sun, v.sunRadius], 12);
    // AAA crisp sun-to-sky contrast (deep cool shadows vs warm sunlit K2 facades)
    u.set([...v.sunE, 0.065], 16);
    u.set([...p, R], 20);
    for (let r = 0; r < 3; r++) u.set([v.axes[0][r]!, v.axes[1][r]!, v.axes[2][r]!, p[r]!], 24 + 4 * r);
    u.set([...sunM, shadowed ? 1 : 0], 36);
    u.set([shown ? shown.width / W : 1, v.timeS, 0, 0], 40);
    const d = this.device;
    d.queue.writeBuffer(g.uniform, 0, u);

    if (shadowed) {
      if (!this.shadowTex) {
        this.shadowTex = d.createTexture({
          size: [SHADOW, SHADOW],
          format: "depth32float",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
        this.shadowSun = null;
      }
      const s0 = this.shadowSun;
      if (!s0 || Math.hypot(sunM[0] - s0[0], sunM[1] - s0[1], sunM[2] - s0[2]) > SHADOW_REDRAW_RAD) {
        const sp = enc.beginRenderPass({
          label: "edmunds camp: shadow map",
          colorAttachments: [],
          depthStencilAttachment: { view: this.shadowTex.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
        });
        sp.setPipeline(g.shadowPipe);
        sp.setBindGroup(0, g.shadowBind);
        sp.setVertexBuffer(0, mesh.vbuf);
        sp.setIndexBuffer(mesh.ibuf, "uint32");
        sp.drawIndexed(mesh.count);
        sp.end();
        this.shadowSun = sunM;
        this.stats.shadowDraws++;
      }
    }
    const shadowTex = this.shadowTex ?? g.noShadow;
    if (this.bind?.sceneDepth !== sceneDepth || this.bind.shadow !== shadowTex) {
      this.bind = {
        sceneDepth,
        shadow: shadowTex,
        g: d.createBindGroup({
          layout: g.pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: g.uniform } },
            { binding: 1, resource: { buffer: sceneDepth } },
            { binding: 2, resource: shadowTex.createView() },
            { binding: 3, resource: g.sampler },
          ],
        }),
      };
    }

    const rp = enc.beginRenderPass({ label: "edmunds camp", ...meshBoxPass(box) });
    rp.setPipeline(g.pipe);
    rp.setBindGroup(0, this.bind.g);
    rp.setVertexBuffer(0, mesh.vbuf);
    rp.setIndexBuffer(mesh.ibuf, "uint32");
    rp.drawIndexed(mesh.count);
    rp.end();

    compositeMeshBox(d, enc, "edmunds camp composite", hdr, g.comp, g.uniform, box, bx, by);
    if (shown)
      compositeMeshBox(d, enc, "edmunds camp composite (shown)", hdr, g.comp, g.uniform, box, bx, by, { out: shown, k: shown.width / W });
    this.rect = [bx, by, box.w, box.h];
    this.stats.draws++;
  }
}
