// PLAN-J8 J8-L — the far street lamps and cars (Sam, 16 Nov 2026: « idem pour les lampadaires, charger toute la vue »; the analysis session: the far
// lamps take the night's grey's place): the street cells round the eye (cell-workers.ts streetPool — the approaches session's: their lamps,
// street-cells.ts) asked within LAMP_FAR_REACH_M, the nearest first (building-layer.ts cellPriority); each cell's lamps put into a GPU pool
// by blocks of 256 (building-layer.ts RecordPool, its blocks counted for 16-byte lamps), its frame in the scene's written (its drawn ground's
// plane in its axes' w — the cells give no ground); drawn by SceneryRaster (farLampVs: a head as the near ones', lit at night by shadeLite).
// The near scene keeps its own lamps and cars (streetlamps.ts, traffic.ts — within their kept reach round its centre, scenery-worker.ts
// lampReachM, trafficReachM): none of ours drawn within it. By day the far cars are drawn as their bodies.
import { CELL_Z, cellBounds, cellKey, cellOf, cellOrigin, fromCell, toCell } from "./building-cells";
import { BLOCK_RECORDS, cellFrameInScene, cellPriority, type EyeState, POOL_RECORD_BYTES, RecordPool } from "./building-layer";
import type { CellPool, CellPrepared, CellWant } from "./cell-pool";
import type { GradeRunway } from "../game/runway-grade";
import { EARTH_RUNWAYS } from "../game/sites";
import { sceneryFrame } from "./scenery-data";
import type { SceneryRaster } from "./scenery-raster";
import { nearRoadCells, BridgeFlag, readBridges, readLamp, readSegment, readStreetHeader, SegmentFlag } from "./street-cells";
import { onNotableBridge } from "./bridge-catalogue";
import { geoidDeg } from "./geoid";
import { LAMP_REACH_M } from "./streetlamps";
import { buildingMasks, maskedAt, objectMasksOf } from "./building-masks";
import { ROAD_TRAFFIC, TRAFFIC_REACH_M, trafficRunwayMask } from "./traffic";

/** the far lamps' reach round the eye [m] (agreed with the approaches session: 12 km — past it night-roads' baked points) */
export const LAMP_FAR_REACH_M = 12000;
/** the reach on a small machine (PLAN-REGLAGES-MACHINES M2, lightScenery) [m]: outside France each street cell reads four building cells */
export const LAMP_FAR_REACH_LIGHT_M = 4000;
/** the lamps the pool holds (in blocks of 256) */
export const LAMP_FAR_CAPACITY = 262144;
/** the cells' frames held at once */
export const LAMP_FAR_SLOTS = 2048;
/** the far cars the pool holds (in blocks of 256 — a cell's few take a block: as many blocks as cells' frames; 512 refused Paris's 650
 *  cells, 16 Nov 2026) */
export const CAR_FAR_CAPACITY = LAMP_FAR_SLOTS * 256;
const CAR_CELL_REACH = 2500;

/**
 * A street cell's far cars (8 floats each: the lane's start xy, its run xy [m] in the cell's frame, its phase 0…1, its speed [m/s]):
 * on its busy roads' segments (traffic.ts ROAD_TRAFFIC's classes — the near scene's —, no tunnel), each way the road allows, spaced by
 * its class (a segment shorter than the spacing: a car now and then, by its seed), their phases and speeds by the road's identity
 */
export function farCars(
  buf: ArrayBuffer,
  segments: number,
  onRunway?: ReturnType<typeof trafficRunwayMask>,
  lift?: (east: number, north: number) => number,
): Float32Array {
  const out: number[] = [];
  for (let i = 0; i < segments; i++) {
    const g = readSegment(buf, i);
    const t = ROAD_TRAFFIC[g.cls];
    if (!t || g.flags & SegmentFlag.Tunnel) continue;
    // (3 Dec 2026: none on a bridge's segment — its deck's height not the ground's; past the near scene, a speck: Millau's viaduct
    // carried a row of them at mid-valley, the cell's plane's, under its deck)
    if (g.flags & SegmentFlag.Bridge) continue;
    if (onRunway?.(g.a, g.b)) continue;
    const dx = g.b[0] - g.a[0],
      dy = g.b[1] - g.a[1];
    const L = Math.hypot(dx, dy);
    if (L < 1) continue;
    // (its ground's height over the cell's plane at the segment's middle — the car's last float, carAt: on the relief, not on the
    // plane — a valley's cars no longer in the air, a hill's no longer under it)
    const up = lift ? lift((g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2) : 0;
    const h = (k: number) => {
      const v = Math.sin((g.roadId % 100003) * 12.9898 + (i + k) * 78.233) * 43758.5453;
      return v - Math.floor(v);
    };
    const ways: (1 | -1)[] = [];
    if (!(g.flags & SegmentFlag.OnewayAgainst)) ways.push(1);
    if (!(g.flags & SegmentFlag.OnewayAlong)) ways.push(-1);
    for (const w of ways) {
      let n = Math.floor(L / t.spacing);
      if (n === 0 && h(w * 7) < L / t.spacing) n = 1;
      for (let c = 0; c < n; c++) {
        const [sx, sy, rx, ry] = w > 0 ? [g.a[0], g.a[1], dx, dy] : [g.b[0], g.b[1], -dx, -dy];
        out.push(sx, sy, rx, ry, (c + h(w * 13 + c)) / n, t.speed * (0.85 + 0.3 * h(w * 17 + c)), 0, up);
      }
    }
  }
  return new Float32Array(out);
}

/**
 * PLAN-J8 J8-RP RP7 — a street cell's bridges as far records among its cars (the same 8 floats, scenery-raster.ts carAt): each of a deck's
 * segments its start xy, its run xy [m] in the cell's frame, its phase 0.5 (its middle), its speed 0, its half-width (> 0: a bridge's,
 * not a car's), its deck's height over the cell's drawn ground [m] (its clearance and its thickness's half — the far deck a level slab).
 * A bridge spanning cells is in each that carries it (readBridges): kept by the cell holding its first point alone — `inCell` — drawn once.
 * (25 Nov 2026, street cells' format 6) A surveyed deck (BridgeFlag.Measured): each segment's slab at its survey — `overGround(east,
 * north, hSea)` the height over the cell's drawn ground of a height over the sea there — less its thickness's half, the near deck's
 * height seen from afar (Cheviré's crest 60 m, not its 9 m clearance).
 */
export function farBridges(
  buf: ArrayBuffer,
  inCell: (east: number, north: number) => boolean,
  overGround?: (east: number, north: number, hSea: number) => number,
  lift?: (east: number, north: number) => number,
  notable?: (east: number, north: number) => boolean,
): Float32Array {
  const out: number[] = [];
  for (const br of readBridges(buf)) {
    const p0 = br.points[0];
    if (!p0 || !inCell(p0[0], p0[1])) continue;
    // (3 Dec 2026: a famous bridge's deck its own structure's — bridge-notable.ts, drawn with its towers —: no far slab under it. The
    // Golden Gate's and Millau's far slabs hung dark under their decks, at the cell's plane's height, promo-poi and promo-bridges)
    const mid = br.points[br.points.length >> 1]!;
    if (notable?.(mid[0], mid[1])) continue;
    const half = Math.max(1.5, br.width / 2);
    const h = (br.clearance > 0 ? br.clearance : 5.5) + 0.6;
    const surveyed = overGround && br.flags & BridgeFlag.Measured ? filled(br.points, br.heights) : null;
    // (not surveyed: its deck from one end's ground to the other's — its abutments on the banks, a viaduct's on the valley's rims —,
    // its clearance over that line; before 3 Dec 2026 over the cell's plane: at mid-valley under a viaduct, in the air over a hill's foot)
    const pN = br.points[br.points.length - 1]!;
    const e0 = lift ? lift(p0[0], p0[1]) : 0,
      e1 = lift ? lift(pN[0], pN[1]) : 0;
    let run = 0;
    const total = br.points.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - br.points[i - 1]![0], p[1] - br.points[i - 1]![1]) : 0), 0);
    for (let i = 0; i + 1 < br.points.length; i++) {
      const a = br.points[i]!,
        b = br.points[i + 1]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const at = total > 0 ? (run + len / 2) / total : 0.5;
      run += len;
      if (len < 1) continue;
      const hs = surveyed
        ? overGround!((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (surveyed[i]! + surveyed[i + 1]!) / 2) - 0.6
        : h + e0 + (e1 - e0) * at;
      out.push(a[0], a[1], b[0] - a[0], b[1] - a[1], 0.5, 0, half, hs);
    }
  }
  return new Float32Array(out);
}

/** (3 Dec 2026) LIFT_N² samples of the relief over a far cell: its drawn ground's height over the cell's plane, between them bilinear */
export const LIFT_N = 9;
/**
 * The height of the ground over a cell's plane at a place of its frame [m] — the relief sampled (`ground`, over the cell's frame) on
 * LIFT_N × LIFT_N points over its bounds, between them bilinear —; the plane its height and slopes at the cell's origin.
 */
export function liftOver(
  ground: (east: number, north: number) => number,
  plane: readonly [number, number, number],
  e0: number,
  n0: number,
  e1: number,
  n1: number,
): (east: number, north: number) => number {
  const N = LIFT_N,
    g = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const e = e0 + ((e1 - e0) * i) / (N - 1),
        n = n0 + ((n1 - n0) * j) / (N - 1);
      const h = ground(e, n);
      g[j * N + i] = Number.isFinite(h) ? h - (plane[0] + plane[1] * e + plane[2] * n) : 0;
    }
  return (east, north) => {
    const u = Math.min(N - 1, Math.max(0, ((east - e0) / (e1 - e0 || 1)) * (N - 1))),
      v = Math.min(N - 1, Math.max(0, ((north - n0) / (n1 - n0 || 1)) * (N - 1)));
    const i = Math.min(N - 2, Math.floor(u)),
      j = Math.min(N - 2, Math.floor(v));
    const fu = u - i,
      fv = v - j;
    const at = (a: number, b: number) => g[b * N + a]!;
    return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
  };
}

// (3 Dec 2026: the famous bridges' corridor — bridge-catalogue.ts, the near scene's dedupe uses it too)
export { onNotableBridge };

/** a bridge's surveyed heights, their gaps filled along its axis (cell frame); null: fewer than two */
function filled(points: readonly [number, number][], heights: readonly number[] | undefined): number[] | null {
  if (!heights || heights.length !== points.length) return null;
  const known = heights.map((v, i) => (Number.isFinite(v) ? i : -1)).filter((i) => i >= 0);
  if (known.length < 2) return null;
  const s = [0];
  for (let i = 1; i < points.length; i++)
    s.push(s[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  return heights.map((v, i) => {
    if (Number.isFinite(v)) return v;
    const a = [...known].reverse().find((k) => k < i),
      b = known.find((k) => k > i);
    if (a === undefined) return heights[b!]!;
    if (b === undefined) return heights[a]!;
    return heights[a]! + ((heights[b]! - heights[a]!) * (s[i]! - s[a]!)) / Math.max(1e-6, s[b]! - s[a]!);
  });
}

interface Resident {
  x: number;
  y: number;
  slot: number;
  blocks: number[];
  lamps: number;
  carBlocks: number[];
  cars: number;
  plane?: [number, number, number];
  /** its lamps left out under the GIS objects (building-masks.ts) */
  masked?: number;
}

export class StreetFar {
  private pool = new RecordPool((LAMP_FAR_CAPACITY / BLOCK_RECORDS) * BLOCK_RECORDS * POOL_RECORD_BYTES);
  private carPool = new RecordPool((CAR_FAR_CAPACITY / BLOCK_RECORDS) * BLOCK_RECORDS * POOL_RECORD_BYTES);
  private residents = new Map<string, Resident>();
  private freeSlots = Array.from({ length: LAMP_FAR_SLOTS }, (_, i) => LAMP_FAR_SLOTS - 1 - i);
  private wanted = new Map<string, CellWant>();
  private wantedAt: { lat: number; lon: number; heading: number; t: number } | null = null;
  private sceneKey = "";
  private frame: ReturnType<typeof sceneryFrame> | null = null;
  private unlisten: (() => void) | null = null;
  private initing = false;
  readonly counts = { handed: 0, put: 0, evicted: 0, refused: 0, empty: 0, lamps: 0, cars: 0, bridges: 0 };
  /** the ground as drawn at a place [°] → its height over the ellipsoid [m] (the renderer's: groundBare) */
  groundAt: ((lat: number, lon: number) => number) | null = null;

  /** the street cells asked round the eye, the far lamps and cars drawn within it [m]: LAMP_FAR_REACH_M, LAMP_FAR_REACH_LIGHT_M with
   *  lightScenery (renderer.ts) */
  reachM = LAMP_FAR_REACH_M;
  constructor(
    private raster: SceneryRaster,
    private cells: () => CellPool,
  ) {}

  trafficRunwaysChanged(runways: readonly GradeRunway[]) {
    for (const [key, cell] of this.residents) {
      const o = cellOrigin(cell.x, cell.y);
      if (trafficRunwayMask(sceneryFrame(o.lat, o.lon), runways, CAR_CELL_REACH)) this.evict(key);
    }
    this.wantedAt = null;
  }

  /** each frame: the eye (null: away), the drawn scene's centre (its frame), whether it is night (the heads drawn), the reach round
   *  that centre the scene keeps its own lamps and cars within [m] (scenery-worker.ts lampReachM, trafficReachM: none of ours there) */
  update(
    eye: EyeState | null,
    scene: { lat: number; lon: number } | null,
    night: boolean,
    now: number,
    near: { lamps: number; cars: number } = { lamps: LAMP_REACH_M, cars: TRAFFIC_REACH_M },
  ) {
    if (!this.raster.lampsReady) {
      if (!this.initing) {
        this.initing = true;
        void this.raster.lampInit(this.pool.blocks, LAMP_FAR_SLOTS, this.carPool.blocks).then(() => {
          this.unlisten = this.cells().listen((c) => this.put(c));
        });
      }
      return;
    }
    const key = scene ? `${scene.lat.toFixed(6)}:${scene.lon.toFixed(6)}` : "";
    const previousScene = this.sceneKey;
    if (key !== this.sceneKey) {
      this.sceneKey = key;
      this.frame = scene ? sceneryFrame(scene.lat, scene.lon) : null;
      if (this.frame) for (const r of this.residents.values()) if (r.slot >= 0) this.writeFrame(r);
    }
    // (by day too: the cars' bodies)
    this.raster.lampsOn = !!this.frame;
    this.raster.lampParams(near.lamps, this.reachM, night, near.cars);
    if (!eye) return;
    const w = this.wantedAt;
    const cosL = Math.cos((eye.lat * Math.PI) / 180);
    const moved = !w || Math.hypot((eye.lat - w.lat) * 111320, (eye.lon - w.lon) * 111320 * cosL) > 300;
    if (moved || key !== previousScene || now - (w?.t ?? 0) > 2000) {
      this.wantedAt = { lat: eye.lat, lon: eye.lon, heading: eye.heading, t: now };
      this.want(eye, scene);
    }
  }

  private want(eye: EyeState, scene: { lat: number; lon: number } | null) {
    // All four sides feed the near road replacement, including those behind the eye.
    const near = nearRoadCells(
      scene
        ? [
            [eye.lat, eye.lon],
            [scene.lat, scene.lon],
          ]
        : [[eye.lat, eye.lon]],
    );
    const c = cellOf(eye.lat, eye.lon);
    const side = (40075016 * Math.cos((eye.lat * Math.PI) / 180)) / 2 ** CELL_Z;
    const k = Math.ceil(this.reachM / side) + 1;
    const list: CellWant[] = [];
    const n = 2 ** CELL_Z;
    this.wanted.clear();
    for (let j = -k; j <= k; j++)
      for (let i = -k; i <= k; i++) {
        const x = (((c.x + i) % n) + n) % n,
          y = c.y + j;
        if (y < 0 || y >= n) continue;
        const [priority, d] = cellPriority(x, y, eye);
        if (d > this.reachM) continue;
        const want = { x, y, priority: (near.has(`${x}/${y}`) ? 0 : priority) as CellWant["priority"], d };
        this.wanted.set(cellKey(x, y), want);
        if (!this.residents.has(cellKey(x, y))) list.push(want);
      }
    this.cells().want(list);
    for (const [key, r] of this.residents) if (!this.wanted.has(key) && cellPriority(r.x, r.y, eye)[1] > this.reachM * 1.3) this.evict(key);
  }

  private put(c: CellPrepared) {
    this.counts.handed++;
    const key = cellKey(c.x, c.y);
    if (this.residents.has(key)) return;
    const h = readStreetHeader(c.buf);
    if (!this.frame || !h || !this.wanted.has(key)) {
      this.cells().forget(c.x, c.y);
      return;
    }
    // (RP7: the cell's bridges among its far records — the far decks past the near scene's reach)
    const b = cellBounds(c.x, c.y);
    const o = cellOrigin(c.x, c.y);
    const sw = toCell(o, b.south, b.west),
      ne = toCell(o, b.north, b.east);
    // (format 6: a surveyed deck's height over the cell's drawn plane — the one its frame carries, taken now —, the geoid's N added)
    const plane = this.groundAt ? this.groundPlane(c.x, c.y) : null;
    // (3 Dec 2026: the ground over that plane — the cars, the lamps and the unsurveyed decks on the relief, not on the plane)
    const groundAt = this.groundAt;
    const lift =
      plane && groundAt
        ? liftOver(
            (e, n) => {
              const p = fromCell(o, e, n);
              return groundAt(p.lat, p.lon);
            },
            plane,
            Math.min(sw.east, ne.east),
            Math.min(sw.north, ne.north),
            Math.max(sw.east, ne.east),
            Math.max(sw.north, ne.north),
          )
        : undefined;
    const decks = farBridges(
      c.buf,
      (e, n) =>
        e >= Math.min(sw.east, ne.east) &&
        e < Math.max(sw.east, ne.east) &&
        n >= Math.min(sw.north, ne.north) &&
        n < Math.max(sw.north, ne.north),
      plane
        ? (e, n, hSea) => {
            const g = fromCell(o, e, n);
            return hSea + geoidDeg(g.lat, g.lon) - (plane[0] + plane[1] * e + plane[2] * n);
          }
        : undefined,
      lift,
      (e, n) => {
        const g = fromCell(o, e, n);
        return onNotableBridge(g.lat, g.lon);
      },
    );
    const onRunway = trafficRunwayMask(sceneryFrame(o.lat, o.lon), EARTH_RUNWAYS, CAR_CELL_REACH);
    const carsOnly = farCars(c.buf, h.segmentCount, onRunway, lift);
    const cars = new Float32Array(carsOnly.length + decks.length);
    cars.set(carsOnly, 0);
    cars.set(decks, carsOnly.length);
    this.counts.bridges += decks.length / 8;
    const nCars = cars.length / 8;
    if (h.lampCount === 0 && nCars === 0) {
      this.counts.empty++;
      this.residents.set(key, { x: c.x, y: c.y, slot: -1, blocks: [], lamps: 0, carBlocks: [], cars: 0 });
      return;
    }
    const blocks = h.lampCount ? this.pool.alloc(key, h.lampCount) : [];
    const carBlocks = nCars ? this.carPool.alloc(key, nCars) : [];
    const slot = blocks && carBlocks ? this.freeSlots.pop() : undefined;
    if (!blocks || !carBlocks || slot === undefined) {
      if (blocks) this.pool.release(blocks);
      if (carBlocks) this.carPool.release(carBlocks);
      this.counts.refused++;
      this.cells().forget(c.x, c.y);
      return;
    }
    const data = new Float32Array(h.lampCount * 4);
    // (G4-3D, 5 Dec 2026: a lamp under an imported object standing on the ground — Sam: « ya 2 lampadaires au milieu de la tour » —
    // buried 10 km under its cell's plane: drawn nowhere, its slot kept; the masks touching the cell's box asked alone)
    const masks = objectMasksOf(buildingMasks().masks).filter(
      (m) => m.box.e >= b.west && m.box.w <= b.east && m.box.n >= b.south && m.box.s <= b.north,
    );
    let masked = 0;
    for (let i = 0; i < h.lampCount; i++) {
      const l = readLamp(c.buf, i);
      data[4 * i] = l.east;
      data[4 * i + 1] = l.north;
      data[4 * i + 2] = l.height + (lift ? lift(l.east, l.north) : 0);
      if (masks.length) {
        const p = fromCell(o, l.east, l.north);
        if (maskedAt(p.lat, p.lon, masks)) {
          data[4 * i + 2] = -1e4;
          masked++;
        }
      }
    }
    const r: Resident = {
      x: c.x,
      y: c.y,
      slot,
      blocks,
      lamps: h.lampCount,
      carBlocks,
      cars: nCars,
      ...(plane ? { plane } : {}),
      ...(masked ? { masked } : {}),
    };
    this.writeFrame(r);
    if (blocks.length) this.raster.lampUpload(blocks, data, slot);
    if (carBlocks.length) this.raster.carUpload(carBlocks, cars, slot);
    this.counts.cars += nCars;
    this.residents.set(key, r);
    this.counts.put++;
    this.counts.lamps += h.lampCount;
  }

  /** a resident cell's frame in the scene's, its drawn ground's plane in its axes' w (five samples, as the far buildings') */
  private writeFrame(r: Resident) {
    if (!this.frame || r.slot < 0) return;
    const f = cellFrameInScene(r.x, r.y, this.frame);
    f[3] = 1;
    r.plane ??= this.groundPlane(r.x, r.y);
    f[7] = r.plane[0];
    f[11] = r.plane[1];
    f[15] = r.plane[2];
    this.raster.lampFrame(r.slot, f);
  }
  private groundPlane(x: number, y: number): [number, number, number] {
    const g = this.groundAt;
    if (!g) return [0, 0, 0];
    const o = cellOrigin(x, y);
    const D = 300;
    const at = (e: number, n: number) => {
      const p = fromCell(o, e, n);
      return g(p.lat, p.lon);
    };
    return [at(0, 0), (at(D, 0) - at(-D, 0)) / (2 * D), (at(0, D) - at(0, -D)) / (2 * D)];
  }

  /** (G4-3D) the masks changed: the resident cells they touch (CELL_Z keys — setBuildingMasks) evicted, asked again from the pool's
   *  cache — their lamps put again under the new masks */
  remask(keys: ReadonlySet<string>) {
    for (const k of keys) if (this.residents.has(k)) this.evict(k);
  }
  /** the far lamps left out under the GIS objects in the resident cells */
  maskedCount(): number {
    let n = 0;
    for (const r of this.residents.values()) n += r.masked ?? 0;
    return n;
  }
  private evict(key: string) {
    const r = this.residents.get(key);
    if (!r) return;
    if (r.blocks.length) {
      this.raster.lampClear(r.blocks);
      this.pool.release(r.blocks);
      this.counts.lamps -= r.lamps;
    }
    if (r.carBlocks.length) {
      this.raster.carClear(r.carBlocks);
      this.carPool.release(r.carBlocks);
      this.counts.cars -= r.cars;
    }
    if (r.slot >= 0) this.freeSlots.push(r.slot);
    this.residents.delete(key);
    this.cells().forget(r.x, r.y);
    this.counts.evicted++;
  }

  /** what is resident: cells, lamps, the pool's free blocks; the cells wanted, those missing */
  stats() {
    return {
      cells: this.residents.size,
      freeBlocks: this.pool.freeBlocks,
      blocks: this.pool.blocks,
      wanted: this.wanted.size,
      missing: [...this.wanted.keys()].filter((k) => !this.residents.has(k)).length,
      ...this.counts,
    };
  }

  dispose() {
    this.unlisten?.();
    this.unlisten = null;
    this.residents.clear();
    this.raster.lampRelease();
  }
}
