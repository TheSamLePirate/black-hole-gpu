// CPU queries over the exact packed scenery, no GPU readback and no second collision geometry.
import type { Vec3 } from "../physics";
import { dot, sub } from "../math/vec3";
import { cartToGeodetic, WGS84_A, WGS84_F } from "./ellipsoid";
import { crownOf, ForestKind, type ForestFrame, forestTreesNear, readForest, shapeOf, trunkOf } from "./forest";
import { BarrierSolids } from "./barrier-solids";
import { D, DECK_PLANE, SCENERY_GRID, sceneryFrame, wrapLon, type SceneryReply } from "./scenery-data";

export class SceneryContact {
  readonly f: Float32Array;
  readonly u: Uint32Array;
  readonly frame: ReturnType<typeof sceneryFrame>;
  /** the procedural forest's grid (forest.ts), null when the scenery has none */
  readonly forest: { frame: ForestFrame; cells: Uint32Array } | null;
  /** (PLAN-CLOTURES-PISCINES-AAA CP5) the walls', fences' and hedges' solids, null when the scene has none */
  readonly walls: BarrierSolids | null;
  constructor(
    readonly reply: SceneryReply,
    buffer: ArrayBuffer,
  ) {
    this.f = new Float32Array(buffer);
    this.u = new Uint32Array(buffer);
    this.frame = sceneryFrame(reply.lat, reply.lon);
    this.forest = readForest(this.f, this.u);
    this.walls = reply.barrierSolids?.length ? new BarrierSolids(reply.barrierSolids) : null;
  }
  /** the trees whose trunk or crown may reach within `radius` of a frame point */
  private trees(p: Vec3, radius: number) {
    return this.forest ? forestTreesNear(this.forest.frame, this.forest.cells, p[0], p[1], radius) : [];
  }
  get bytes() {
    return this.f.byteLength;
  }
  local(qMetres: Vec3): Vec3 {
    const d = sub(qMetres, this.frame.origin);
    return [dot(d, this.frame.east), dot(d, this.frame.north), dot(d, this.frame.up)];
  }
  private visit(p: Vec3, radius: number, surface: boolean | "water", fn: (base: number) => void) {
    const f = this.f;
    const start = surface === "water" ? f[9]! * 4 : surface ? f[4]! * 4 : 16;
    const count = surface === "water" ? f[10]! : surface ? f[5]! : f[0]!;
    const geom = surface ? f[6]! : f[1]!;
    let i = 0;
    while (i < count) {
      const n = start + i * 8;
      if (p[0] + radius < f[n]! || p[0] - radius > f[n + 4]! || p[1] + radius < f[n + 1]! || p[1] - radius > f[n + 5]!) {
        i = f[n + 3]!;
        continue;
      }
      const leaf = f[n + 7]!;
      if (leaf >= 0) fn((geom + leaf) * 4);
      i++;
    }
  }
  private polygon(p: Vec3, base: number, radius = 0, edges = this.f[base + 2]!) {
    const f = this.f;
    let inside = false,
      edge = false;
    for (let i = base + 12; i < base + 12 + edges * 4; i += 4) {
      const x = f[i]!,
        y = f[i + 1]!,
        dx = f[i + 2]! - x,
        dy = f[i + 3]! - y;
      const t = Math.max(0, Math.min(1, ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy || 1)));
      edge ||= (p[0] - x - t * dx) ** 2 + (p[1] - y - t * dy) ** 2 < radius * radius;
      if (y > p[1] !== f[i + 3]! > p[1] && p[0] < x + ((p[1] - y) * dx) / dy) inside = !inside;
    }
    return inside || edge;
  }
  /** A leaf's top over a frame point: a building's roof there (its planes after its edges — roofs.ts, the least of them),
   *  the others' flat top. */
  topAt(base: number, x: number, y: number) {
    const f = this.f,
      top = f[base + 1]!;
    // (review A2: a deck's or a parapet's slice — its drawn top's plane after its edges, DECK_PLANE —: the surface the mesh draws, not
    // its box's top — a 10 m slice on a 10 % grade was a 1 m step)
    if (f[base + 11] === DECK_PLANE) {
      const at = base + 12 + f[base + 2]! * 4;
      return f[at]! * x + f[at + 1]! * y + f[at + 2]!;
    }
    if (f[base + 3] !== 1) return top;
    const planes = (f[base + 11]! >>> 14) & 15,
      at = base + 12 + f[base + 2]! * 4 + 4;
    let z = top;
    for (let k = 0; k < planes; k++) z = Math.min(z, f[at + k * 4]! * x + f[at + k * 4 + 1]! * y + f[at + k * 4 + 2]!);
    return z;
  }
  /** The scenery raster's pixel under q (WorldCover class << 24 | satellite sRGB), 0 outside it. */
  private pixel(q: Vec3) {
    const geo = cartToGeodetic(WGS84_A, WGS84_F, q),
      b = this.reply.bounds;
    if (!b) return 0;
    const lon = b[0] + wrapLon(geo.lon / D - b[0]);
    // (its side the scene's: 512 px, more for a farther reach — packScenery's f[3])
    const N = this.f[3]! || SCENERY_GRID;
    const x = Math.floor(((lon - b[0]) / (b[2] - b[0])) * N),
      y = Math.floor(((b[3] - geo.lat / D) / (b[3] - b[1])) * N);
    if (x < 0 || y < 0 || x >= N || y >= N) return 0;
    return this.u[this.f[2]! * 4 + y * N + x]!;
  }
  cover(q: Vec3) {
    return this.pixel(q) >>> 24;
  }
  /** Is q under a road, a railway, a paved or water surface, or a building's footprint (with margins [m])? */
  excluded(q: Vec3, line = 0.25, area = 0.25, volume = 0.3) {
    const p = this.local(q);
    let out = false;
    this.visit(p, Math.max(line, area, 0.15), true, (b) => {
      const f = this.f;
      if (f[b + 11]! < 0.5) {
        // (review A5: a deck's road — road-markings.ts ROAD_ON_BRIDGE — is not the ground's)
        if (f[b + 5]! <= 2 && (f[b + 6]! & 32768) !== 0) return;
        const dx = f[b + 2]! - f[b]!,
          dy = f[b + 3]! - f[b + 1]!;
        const t = Math.max(0, Math.min(1, ((p[0] - f[b]!) * dx + (p[1] - f[b + 1]!) * dy) / (dx * dx + dy * dy || 1)));
        out ||= Math.hypot(p[0] - f[b]! - t * dx, p[1] - f[b + 1]! - t * dy) < f[b + 4]! + line;
      } else out ||= this.polygon(p, b, area);
    });
    this.visit(p, volume, false, (b) => {
      if (this.f[b + 3]! > 0.5 && this.polygon(p, b, volume)) out = true;
    });
    return out;
  }
  /** Is q on water: a river's, a lake's, the sea's polygon or a stream's line, but an island's in it (trace.wgsl sceneryWaterAt), or the
   *  satellite's water class (docs/PLAN-NAVETTE-HELICOPTERES.md H6: what a helicopter comes down on). */
  water(q: Vec3) {
    const p = this.local(q),
      f = this.f;
    let water = false,
      island = false,
      bank = false;
    this.visit(p, 0.12, "water", (b) => {
      if (f[b + 11]! > 0.5) {
        if (f[b + 3] !== 3 && f[b + 3] !== 4) return;
        if (this.polygon(p, b)) {
          water = true;
          bank ||= f[b + 3] === 4;
        } else if (f[b + 3] === 4 && this.polygon(p, b, 0, f[b + 11])) island = true;
      } else if (f[b + 5] === 3 || f[b + 5] === 4) {
        const dx = f[b + 2]! - f[b]!,
          dy = f[b + 3]! - f[b + 1]!;
        const t = Math.max(0, Math.min(1, ((p[0] - f[b]!) * dx + (p[1] - f[b + 1]!) * dy) / (dx * dx + dy * dy || 1)));
        water ||= Math.hypot(p[0] - f[b]! - t * dx, p[1] - f[b + 1]! - t * dy) < f[b + 4]!;
      }
    });
    return island && !bank ? false : water || this.cover(q) === 80;
  }
  /**
   * What grows at q: its WorldCover class (0: outside the raster or excluded — a road, a building, water,
   * pavement), and the satellite's sRGB there (0xbbggrr; 0: none). The grass field's cells (grass-ground.ts).
   */
  vegetation(q: Vec3): { cover: number; rgb: number } {
    const px = this.pixel(q),
      cover = px >>> 24;
    if (!cover || cover === 50 || cover === 70 || cover === 80 || this.excluded(q)) return { cover: 0, rgb: px & 0xffffff };
    return { cover, rgb: this.reply.rgbPixels ? px & 0xffffff : 0 };
  }
  grass(q: Vec3) {
    return this.cover(q) === 30 && !this.excluded(q);
  }
  /** Diagnostic wireframe of the actual CPU colliders, in this cache's east/north/up metres. */
  collisionLines(q: Vec3, range = 60, maxSegments = 16384) {
    const p = this.local(q),
      f = this.f,
      bases: number[] = [],
      lines: number[] = [];
    this.visit(p, range, false, (b) => bases.push(b));
    const line = (a: Vec3, b: Vec3) => {
      if (lines.length < maxSegments * 6) lines.push(...a, ...b);
    };
    let trees = 0,
      buildings = 0,
      walls = 0;
    // (the nearest first, if a dense forest reaches the diagnostic budget: the trunks the astronaut meets)
    for (const t of this.trees(p, range)) {
      if (lines.length >= maxSegments * 6) break;
      trees++;
      const trunk = trunkOf(t);
      const ring = (z: number, r: number, cx = t.x, cy = t.y) => {
        for (let i = 0; i < 12; i++) {
          const a0 = (i * Math.PI) / 6,
            a1 = ((i + 1) * Math.PI) / 6;
          line([cx + r * Math.cos(a0), cy + r * Math.sin(a0), z], [cx + r * Math.cos(a1), cy + r * Math.sin(a1), z]);
        }
      };
      if (trunk.radius > 0) {
        ring(t.z, trunk.radius);
        ring(trunk.top, trunk.radius);
        for (let i = 0; i < 4; i++) {
          const a0 = (i * Math.PI) / 2;
          line(
            [t.x + trunk.radius * Math.cos(a0), t.y + trunk.radius * Math.sin(a0), t.z],
            [t.x + trunk.radius * Math.cos(a0), t.y + trunk.radius * Math.sin(a0), trunk.top],
          );
        }
      }
      // the crown's outline: its widest ring, and its top
      const sh = shapeOf(t);
      const low = sh.cone ? sh.c[2] - sh.r[1] : sh.c[2] - sh.r[2];
      ring(sh.cone ? low : sh.c[2], sh.r[0]);
      line([t.x, t.y, low], [t.x, t.y, sh.cone ? sh.c[2] : sh.c[2] + sh.r[2]]);
    }
    for (const b of bases) {
      if (lines.length >= maxSegments * 6) break;
      buildings++;
      for (let i = 0; i < f[b + 2]!; i++) {
        const e = b + 12 + i * 4,
          low = f[b]!,
          high = f[b + 1]!;
        const a: Vec3 = [f[e]!, f[e + 1]!, low],
          c: Vec3 = [f[e + 2]!, f[e + 3]!, low];
        line(a, c);
        line([a[0], a[1], high], [c[0], c[1], high]);
        line(a, [a[0], a[1], high]);
      }
    }
    // (CP5: the walls', fences' and hedges' boxes)
    for (const w of this.walls?.near(p[0], p[1], range) ?? []) {
      if (lines.length >= maxSegments * 6) break;
      walls++;
      const c = w.corners;
      for (let i = 0; i < 4; i++) {
        const a = c[i]!,
          b = c[(i + 1) % 4]!;
        line([a[0], a[1], w.bottom], [b[0], b[1], w.bottom]);
        line([a[0], a[1], w.top], [b[0], b[1], w.top]);
        line([a[0], a[1], w.bottom], [a[0], a[1], w.top]);
      }
    }
    return { vertices: new Float32Array(lines), trees, buildings, walls, truncated: lines.length >= maxSegments * 6 };
  }
  /** This scenery's east-north-up frame (ECEF origin and axes): its local metres' (PLAN-DRONE-SIM-AAA DS4). */
  get enu() {
    return this.frame;
  }
  /**
   * PLAN-DRONE-SIM-AAA DS4 (the drone's local collision set, drone/world-colliders.ts): the solids within `reach` [m] of q (ECEF) in
   * this scenery's frame — the trees whose trunk or crown reaches it, and each building's or deck's leaf: its edges (x0 y0 x1 y1),
   * its bottom and its top over q (a roof's planes there; a deck's slice its drawn plane, its intrados that less its thickness). `above`: only
   * the buildings and decks whose top is over that height of the frame.
   */
  solidsNear(
    q: Vec3,
    reach: number,
    above = -Infinity,
  ): { trees: ReturnType<typeof forestTreesNear>; leaves: { seg: Float32Array; bottom: number; top: number }[] } {
    const p = this.local(q);
    const f = this.f;
    const leaves: { seg: Float32Array; bottom: number; top: number }[] = [];
    // (a far look for what is tall: the buildings only, by their highest)
    const high = above > -Infinity;
    this.visit(p, reach, false, (b) => {
      if (high && f[b + 1]! < above) return;
      const top = high ? f[b + 1]! : this.topAt(b, p[0], p[1]);
      const bottom = f[b + 11] === DECK_PLANE ? top - f[b + 12 + f[b + 2]! * 4 + 3]! : f[b]!;
      leaves.push({ seg: f.subarray(b + 12, b + 12 + f[b + 2]! * 4), bottom, top });
    });
    if (high) return { trees: [], leaves };
    // (CP5: each wall's, fence's or hedge's piece a box: its four edges)
    for (const w of this.walls?.near(p[0], p[1], reach) ?? []) {
      const c = w.corners,
        seg = new Float32Array(16);
      for (let i = 0; i < 4; i++) seg.set([c[i]![0], c[i]![1], c[(i + 1) % 4]![0], c[(i + 1) % 4]![1]], i * 4);
      leaves.push({ seg, bottom: w.bottom, top: w.top });
    }
    return { trees: this.trees(p, reach), leaves };
  }
  /** Capsule occupancy and highest reachable support: preserves polygon holes and bridge undersides. */
  at(q: Vec3, radius = 0.3, height = 1.8, step = 0.25) {
    const own = this.atScene(q, radius, height, step);
    // (PLAN-J8 J8-8 lot 3: the buildings drawn from their mesh cells — out of the scene — as solid: near-meshes.ts contactAt)
    if (own.blocked || !nearBuildings) return own;
    const g = cartToGeodetic(WGS84_A, WGS84_F, q);
    const n = nearBuildings(g.lat / D, g.lon / D, g.h, radius, height, step);
    return { blocked: n.blocked, support: Math.max(own.support, n.support) };
  }
  private atScene(q: Vec3, radius: number, height: number, step: number) {
    const p = this.local(q);
    let blocked = false,
      support = -Infinity;
    // the trunks (vertical cylinders) and the crowns that come down to the ground (shrubs, mangroves)
    for (const t of this.trees(p, radius + 1)) {
      const trunk = trunkOf(t);
      const r = trunk.radius + radius;
      if (trunk.radius > 0 && (p[0] - t.x) ** 2 + (p[1] - t.y) ** 2 < r * r && p[2] < trunk.top && p[2] + height > t.z) blocked = true;
      if (t.kind === ForestKind.shrub) {
        // (its plain dome, as drawn from afar: the leaves' carving on average)
        const crown = crownOf(t);
        const rx = crown.r[0],
          rz = crown.r[2],
          cz = crown.c[2];
        // (the capsule's axis point nearest the dome's centre, inside the dome grown by the capsule's radius)
        const z = Math.max(p[2] + radius, Math.min(p[2] + height - radius, cz));
        if (((p[0] - t.x) / (rx + radius)) ** 2 + ((p[1] - t.y) / (rx + radius)) ** 2 + ((z - cz) / (rz + radius)) ** 2 < 1) blocked = true;
      }
      if (blocked) break;
    }
    this.visit(p, radius, false, (b) => {
      const f = this.f;
      if (this.polygon(p, b, radius)) {
        const top = this.topAt(b, p[0], p[1]);
        // (a deck's slice: its intrados its plane less its thickness, there)
        const bottom = f[b + 11] === DECK_PLANE ? top - f[b + 12 + f[b + 2]! * 4 + 3]! : f[b]!;
        if (top <= p[2] + step && top >= p[2] - 2) support = Math.max(support, top - p[2]);
        else if (bottom < p[2] + height - 0.02 && top > p[2] + 0.02) blocked = true;
      }
    });
    // (CP5: a wall, a fence, a hedge — a low wall within a step stood on, a higher one in the way)
    if (!blocked && this.walls) {
      const w = this.walls.at(p, radius, height, step);
      blocked = w.blocked;
      support = Math.max(support, w.support);
    }
    return { blocked, support };
  }
}

/** PLAN-J8 J8-8 lot 3: the buildings drawn from their mesh cells (near-meshes.ts contactAt — the renderer sets it while they are on):
 *  at a place [°] and its height over the ellipsoid [m], the capsule blocked, its support */
type NearBuildings = (
  lat: number,
  lon: number,
  hM: number,
  radius: number,
  height: number,
  step: number,
) => { blocked: boolean; support: number };
let nearBuildings: NearBuildings | null = null;
export function setNearBuildingsContact(f: NearBuildings | null) {
  nearBuildings = f;
}

/** PLAN-DRONE-SIM-AAA DS4: the mesh cells' buildings near a place [°] as solids (near-meshes.ts solidsNear): each cell's frame
 *  (its origin, building-cells.ts toCell's map) and its leaves — edges in that frame [m], bottom and top over the ellipsoid [m] */
export type NearSolids = (
  lat: number,
  lon: number,
  reach: number,
) => { origin: { lat: number; lon: number }; leaves: { seg: Float32Array; bottom: number; top: number }[] }[];
let nearSolids: NearSolids | null = null;
export function setNearBuildingsSolids(f: NearSolids | null) {
  nearSolids = f;
}
export const nearBuildingsSolids = () => nearSolids;

/** The scenery the game stands in now (main.ts sets it: the Earth's near the camera, when drawn), for what is not
 *  the walker's — a tripod's stand. */
let current: () => SceneryContact | null = () => null;
export function setSceneryContact(f: () => SceneryContact | null) {
  current = f;
}
export const sceneryContact = () => current();

/**
 * A stand clear of what is there — `free(p)`: a person can stand at p (no building, no tree, no craft parked) —:
 * the feet [m, body-fixed] themselves if free, else the nearest free place in rings of `step` metres out to `reach`
 * along the ground (`ground`: a point set down on it), or null — none (a city block wider than the reach).
 * A tripod set by its coordinates in a city stood inside a building, or by the craft it came in, in its hull.
 */
export function clearStand(
  free: (p: Vec3) => boolean,
  feet: Vec3,
  up: Vec3,
  ground: (p: Vec3) => Vec3,
  o: { reach?: number; step?: number } = {},
): Vec3 | null {
  if (free(feet)) return feet;
  // (the ground's own two directions there)
  const ref: Vec3 = Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const k = dot(ref, up);
  const n0 = [ref[0] - k * up[0], ref[1] - k * up[1], ref[2] - k * up[2]];
  const nl = Math.hypot(n0[0]!, n0[1]!, n0[2]!) || 1;
  const north: Vec3 = [n0[0]! / nl, n0[1]! / nl, n0[2]! / nl];
  const east: Vec3 = [north[1] * up[2] - north[2] * up[1], north[2] * up[0] - north[0] * up[2], north[0] * up[1] - north[1] * up[0]];
  const reach = o.reach ?? 250,
    step = o.step ?? 2;
  for (let r = step; r <= reach; r += step) {
    // (a sample every ~2 m round the ring)
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 2));
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      const ca = Math.cos(a) * r,
        sa = Math.sin(a) * r;
      const p = ground([
        feet[0] + north[0] * ca + east[0] * sa,
        feet[1] + north[1] * ca + east[1] * sa,
        feet[2] + north[2] * ca + east[2] * sa,
      ]);
      if (free(p)) return p;
    }
  }
  return null;
}
