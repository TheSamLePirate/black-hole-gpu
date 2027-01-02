// PLAN-J8 J8-4 — the far buildings' layer in the page (docs/PLAN-J8-BATIMENTS.md §2): the cells round the eye asked of the preparation
// pool (cell-workers.ts cellPool — J8-3: the BD TOPO's z 15 tiles decoded into the contract's records, from the prepared cache first),
// in the order of residence (building-layer.ts: in view and near, on the track, a reserve behind, the rest); each cell handed put into
// the GPU's record pool by blocks (building-layer.ts RecordPool) under its declared budget — the farthest of the least wanted let go
// when a nearer one does not fit —, its frame in the scene's written (moved with the scene); drawn by SceneryRaster (culled by the
// GPU, boxes and quads, the shadow map). The near scene keeps its own buildings: those within its reach are left out (maskR).
import { CELL_Z, cellKey, cellOf, RECORD_WORDS, readHeader, recordWords } from "./building-cells";
import { maskedBuildings } from "./building-masks";
import { cellFrameInScene, cellPriority, type EyeState, POOL_RECORD_BYTES, RecordPool } from "./building-layer";
import type { CellPool, CellPrepared, CellWant } from "./cell-pool";
import type { DrawnGrid, NodeHeight } from "./drawn-ground";
import { FarFeet, type ReliefChange } from "./far-feet";
import { type Region, regionOf } from "./roofs";
import { sceneryFrame } from "./scenery-data";
import type { SceneryRaster } from "./scenery-raster";
import type { BuildingTint } from "./near-meshes";

/** the layer's reach round the eye [m] (the pixel's limit: ~15 km for a 10 m building, ~30 km for 20 m — §0; the first lot's) */
export const FAR_REACH_M = 20000;
/** the reach on a small machine (PLAN-REGLAGES-MACHINES M2, lightScenery — Sam's decision of 9 Dec 2026, small machines only) [m] */
export const FAR_REACH_LIGHT_M = 8000;
/** the pool's budget on a small machine (lightScenery) [MiB] */
export const FAR_BUDGET_LIGHT_MIB = 32;
/** its pool's budget [bytes] — 72 MiB (Sam's decision of 16 Nov 2026 ~18:45 UTC, « ok 72 »: all Paris resident — 1 947 cells, 1,12 M
 *  buildings — for +1.9 ms on the M1 Max, +3.7 ms on kerr-mini; the nearest first, the flight's corridor first, past it) */
export const FAR_BUDGET_BYTES = 72 * 1024 * 1024;
/** the cells' frames held at once */
export const FAR_SLOTS = 4096;
/** under this projected size [px] a building one quad facing the camera (Sam's decision of 16 Nov 2026) */
export const FAR_QUAD_PX = 8;

interface Resident {
  x: number;
  y: number;
  slot: number;
  blocks: number[];
  records: number;
  /** when it was put [ms]: its fade-in over FAR_FADE_MS (its frame's origin.w, farFs's scatter) */
  at: number;
  /** its buildings left out under imported objects (building-masks.ts) */
  masked?: number;
  /** (G5, 2nd lot) its J8 cell's generation and source: a record named back to its building, a tint of another generation not drawn */
  generation?: number;
  source?: number;
}

/** (PLAN-GIS-VIEWER-AAA G5, 2nd lot) a building's tint as the far record's last word reads it (scenery-raster.ts farMat): bit 31, its roof's
 *  colour (else its walls') in 3-3-2 bits — linear rgb 0…1; 0 none */
export function farTintWord(tint: BuildingTint | null | undefined): number {
  const c = tint?.roof ?? tint?.wall;
  if (!c) return 0;
  const q = (v: number, n: number) => Math.min(n, Math.max(0, Math.round(v * n)));
  return (0x80000000 | (q(c[0], 7) << 5) | (q(c[1], 7) << 2) | q(c[2], 3)) >>> 0;
}
/** the regions in the order trace.wgsl's farRoofAlbedo / farWallAlbedo read them (roofs.ts Region: their roofs' default, their colours) */
export const FAR_REGIONS: readonly Region[] = [
  "paris",
  "france-west",
  "france-north",
  "france-south",
  "alpine",
  "mediterranean",
  "north",
  "temperate",
];
/** a cell refused for the budget asked again once the eye moved this far [m] */
export const REFUSED_MOVE_M = 2000;
/** a cell's fade-in once put [ms] */
export const FAR_FADE_MS = 1000;

export class BuildingFar {
  private pool: RecordPool;
  private residents = new Map<string, Resident>();
  /** (PLAN-J8 §0 criterion 1, the drawn side) the cells drawn here: resident, put, not left to the near meshes */
  drawnCells(): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = [];
    for (const [k, r] of this.residents) if (r.slot >= 0 && !this.hidden.has(k) && !this.feet.waits(k)) out.push({ x: r.x, y: r.y });
    return out;
  }
  private freeSlots: number[];
  private wantedAt: { lat: number; lon: number; heading: number; t: number } | null = null;
  private wanted = new Map<string, CellWant>();
  /** cells refused for the budget, and where the eye was then: not asked again until it moved REFUSED_MOVE_M (a city past the pool
   *  asked its refused cells every 2 s — Paris: 3 735 refusals, the preparation pool kept busy for nothing, 16 Nov 2026) */
  private refused = new Map<string, { lat: number; lon: number }>();
  private sceneKey = "";
  private frame: ReturnType<typeof sceneryFrame> | null = null;
  private unlisten: (() => void) | null = null;
  private initing = false;
  /** under this projected size [px] one quad facing the camera (FAR_QUAD_PX; 0: boxes all — a lever to compare their looks) */
  quadPx = FAR_QUAD_PX;
  /** the far buildings drawn with their own materials (PLAN-J8 J8-A: their roof's and walls' from the record, farMat — the near mesh's
   *  colours); false: the look of a near building without a leaf (generic) — a lever to compare */
  materials = true;
  /** PLAN-J8 J8-8: the cells drawn as the near meshes' (near-meshes.ts residents) — theirs not drawn here (their frame's share −1) */
  private hidden = new Set<string>();
  /** the cells now drawn as the near meshes': those changed have their frame written again */
  setHidden(keys: ReadonlySet<string>, now: number) {
    const changed: string[] = [];
    for (const k of keys) if (!this.hidden.has(k)) changed.push(k);
    for (const k of this.hidden) if (!keys.has(k)) changed.push(k);
    if (!changed.length) return;
    this.hidden = new Set(keys);
    for (const k of changed) {
      const r = this.residents.get(k);
      if (r && r.slot >= 0) this.writeFrame(r, now);
    }
  }
  /** the region the eye is in (FAR_REGIONS' index) */
  private region = 0;
  /** the counts: cells handed, put, let go, too big to fit */
  /** `evictedWanted`: of the evicted, those still wanted — let go for a nearer one, kept as refused (RV8) */
  readonly counts = { handed: 0, put: 0, evicted: 0, refused: 0, empty: 0, evictedWanted: 0 };

  /** the buildings whose records give no ground (Overture's, OSM's — building-cells.ts, GroundKnown absent): each set on the ground as it is
   *  drawn at its distance (far-feet.ts) */
  readonly feet = new FarFeet();
  /** what draws the ground now — the renderer's, each frame: its grids (the finest first), a node's height, the relief's changes, a pixel's
   *  angle [rad], whether everything must be placed at once (a film). Null: no ground yet — those buildings wait */
  ground: { grids: readonly DrawnGrid[]; node: NodeHeight; changes: readonly ReliefChange[]; pixel: number; whole: boolean } | null = null;

  /** the cells asked round the eye [m]: FAR_REACH_M, FAR_REACH_LIGHT_M with lightScenery (renderer.ts) — taken at the next want */
  reachM = FAR_REACH_M;
  constructor(
    private raster: SceneryRaster,
    private cells: () => CellPool,
    budgetBytes = FAR_BUDGET_BYTES,
  ) {
    this.pool = new RecordPool(budgetBytes);
    this.freeSlots = Array.from({ length: FAR_SLOTS }, (_, i) => FAR_SLOTS - 1 - i);
  }

  /**
   * Each frame the layer may draw: the eye (null: away — nothing asked), the drawn scene's centre (the frame the GPU draws in) and the
   * reach its own buildings keep [m] from its corridor (its end at the eye from the centre, m east and north — null: from the centre),
   * a building's leaf (the material, for now).
   */
  update(
    eye: EyeState | null,
    scene: { lat: number; lon: number } | null,
    maskR: number,
    leaf: number,
    now: number,
    corridor: readonly [number, number] | null = null,
  ) {
    if (!this.raster.farReady) {
      if (!this.initing) {
        this.initing = true;
        void this.raster.farInit(this.pool.blocks, FAR_SLOTS).then(() => {
          this.unlisten = this.cells().listen((c) => this.put(c));
        });
      }
      return;
    }
    // (the scene moved — a new one published —: every resident cell's frame in the new scene's)
    const key = scene ? `${scene.lat.toFixed(6)}:${scene.lon.toFixed(6)}` : "";
    if (key !== this.sceneKey) {
      this.sceneKey = key;
      this.frame = scene ? sceneryFrame(scene.lat, scene.lon) : null;
      if (this.frame) for (const r of this.residents.values()) if (r.slot >= 0) this.writeFrame(r, now);
    }
    // (the cells fading in: their share written each frame until whole)
    if (this.frame) for (const r of this.residents.values()) if (r.slot >= 0 && now - r.at < FAR_FADE_MS + 100) this.writeFrame(r, now);
    this.raster.farOn = !!this.frame;
    this.raster.farParams(maskR, leaf, this.quadPx, this.materials ? 0.5 : 0, corridor, this.region);
    if (!eye) return;
    const G = this.ground;
    // (a cell the near meshes draw: after the others — right when it is this layer's again)
    if (G)
      this.feet.step(G.grids, G.changes, G.node, (k) => (this.wanted.get(k)?.d ?? 1e6) + (this.hidden.has(k) ? 1e5 : 0), G.pixel, G.whole);
    this.region = Math.max(0, FAR_REGIONS.indexOf(regionOf(eye.lat, eye.lon)));
    // (the cells wanted asked again when the eye moved 300 m, turned 10°, or 2 s on)
    const w = this.wantedAt;
    const cosL = Math.cos((eye.lat * Math.PI) / 180);
    const moved = !w || Math.hypot((eye.lat - w.lat) * 111320, (eye.lon - w.lon) * 111320 * cosL) > 300;
    const turned = !!w && Math.abs(Math.atan2(Math.sin(eye.heading - w.heading), Math.cos(eye.heading - w.heading))) > 0.17;
    if (moved || turned || now - (w?.t ?? 0) > 2000) {
      this.wantedAt = { lat: eye.lat, lon: eye.lon, heading: eye.heading, t: now };
      this.want(eye);
    }
  }

  /** the cells within reach, their order, asked of the preparation pool; those resident not asked again */
  private want(eye: EyeState) {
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
        const want = { x, y, priority: priority as CellWant["priority"], d };
        this.wanted.set(cellKey(x, y), want);
        const r = this.refused.get(cellKey(x, y));
        if (r && Math.hypot((eye.lat - r.lat) * 111320, (eye.lon - r.lon) * 111320 * Math.cos((eye.lat * Math.PI) / 180)) < REFUSED_MOVE_M)
          continue;
        if (r) this.refused.delete(cellKey(x, y));
        if (!this.residents.has(cellKey(x, y))) list.push(want);
      }
    this.cells().want(list);
    // (resident cells past the reach and a margin let go: their blocks for the nearer)
    for (const [key, r] of this.residents) if (!this.wanted.has(key) && cellPriority(r.x, r.y, eye)[1] > this.reachM * 1.3) this.evict(key);
  }

  /** a cell handed: into the pool's blocks — the least wanted farthest let go first when it does not fit */
  private put(c: CellPrepared) {
    this.counts.handed++;
    const key = cellKey(c.x, c.y);
    if (this.residents.has(key)) return;
    // (not taken — no scene's frame yet, not wanted any more, not a cell —: asked again when next wanted)
    const h = readHeader(c.buf);
    const want = this.wanted.get(key);
    if (!this.frame || !h || !want) {
      this.cells().forget(c.x, c.y);
      return;
    }
    if (h.count === 0) {
      this.counts.empty++;
      this.residents.set(key, { x: c.x, y: c.y, slot: -1, blocks: [], records: 0, at: 0 });
      return;
    }
    let blocks = this.pool.alloc(key, h.count);
    while (!blocks) {
      // (the worst resident — its order's class, then its distance — let go if worse than this one)
      let worst: [string, number, number] | null = null;
      for (const [k2, r] of this.residents) {
        if (!r.blocks.length) continue;
        const p = this.wanted.get(k2);
        const rank = p ? p.priority : 4,
          d = p ? p.d : Number.POSITIVE_INFINITY;
        if (!worst || rank > worst[1] || (rank === worst[1] && d > worst[2])) worst = [k2, rank, d];
      }
      if (!worst || worst[1] < want.priority || (worst[1] === want.priority && worst[2] <= want.d)) {
        this.counts.refused++;
        if (this.wantedAt) this.refused.set(key, { lat: this.wantedAt.lat, lon: this.wantedAt.lon });
        this.cells().forget(c.x, c.y);
        return;
      }
      this.evict(worst[0]);
      // (RV8, 5 Dec 2026: a cell let go for a better one while still wanted lost its place to the budget — refused, as one handed
      // that does not fit: asked again once the eye moved REFUSED_MOVE_M. Left « missing », it held a film's frame — the readiness
      // waits for wanted cells not resident — until the next `want` asked it again, only to refuse it: 2–6 s at each of six frames of
      // a 252-frame film over Paris, studio-rv8)
      if (this.wanted.has(worst[0]) && this.wantedAt) {
        this.refused.set(worst[0], { lat: this.wantedAt.lat, lon: this.wantedAt.lon });
        this.counts.evictedWanted++;
      }
      blocks = this.pool.alloc(key, h.count);
    }
    const slot = this.freeSlots.pop();
    if (slot === undefined) {
      this.pool.release(blocks);
      this.counts.refused++;
      this.cells().forget(c.x, c.y);
      return;
    }
    const r: Resident = {
      x: c.x,
      y: c.y,
      slot,
      blocks,
      records: h.count,
      at: performance.now(),
      generation: h.generation,
      source: h.source,
    };
    this.writeFrame(r, r.at);
    // (the buildings under an imported object — building-masks.ts: their box's centre in a mask —: their walls, roof and sides 0,
    // nothing drawn of them)
    let words = recordWords(c.buf);
    const f32 = new Float32Array(words.buffer, words.byteOffset, words.length);
    // (and its oriented box's half-sides — bytes 20, 22 [dm], its heading at 24 (0 … π over 0 … 65535): a drone scan masks by overlap)
    const centres = new Float32Array(2 * h.count),
      axes = new Float32Array(4 * h.count);
    for (let i = 0; i < h.count; i++) {
      centres[2 * i] = f32[i * RECORD_WORDS]!;
      centres[2 * i + 1] = f32[i * RECORD_WORDS + 1]!;
      const sides = words[i * RECORD_WORDS + 5]!,
        hl = (sides & 0xffff) / 10,
        hw = (sides >>> 16) / 10;
      const a = ((words[i * RECORD_WORDS + 6]! & 0xffff) / 65535) * Math.PI;
      axes[4 * i] = hl * Math.cos(a);
      axes[4 * i + 1] = hl * Math.sin(a);
      axes[4 * i + 2] = -hw * Math.sin(a);
      axes[4 * i + 3] = hw * Math.cos(a);
    }
    const masked = maskedBuildings({ lat: h.originLat, lon: h.originLon }, centres, undefined, axes);
    if (masked) {
      words = words.slice();
      for (let i = 0; i < h.count; i++) if (masked[i]) words.fill(0, i * RECORD_WORDS + 3, i * RECORD_WORDS + 6);
      r.masked = masked.reduce((s, v) => s + v, 0);
    }
    // (G5, 2nd lot: its tinted buildings — a selection, a join — their last word set: the tint outlives the cell's eviction)
    const tinted = this.tints.get(key);
    if (tinted?.size) {
      if (!masked) words = words.slice();
      for (const [rank, t] of tinted)
        if (rank < h.count && (t.generation === undefined || t.generation === h.generation))
          words[rank * RECORD_WORDS + 11] = farTintWord(t);
    }
    this.residents.set(key, r);
    this.counts.put++;
    const shown = !FarFeet.missing(words);
    if (shown) this.raster.farUpload(blocks, words, slot);
    if (!FarFeet.needed(words)) return;
    // (shown once its buildings stand on the ground drawn: its fade-in from then — at once where they all have an altitude)
    this.feet.add({
      key,
      origin: { lat: h.originLat, lon: h.originLon },
      words: words.slice(),
      write: (w, first) => {
        this.raster.farUpload(blocks, w, slot);
        if (!first) return;
        r.at = performance.now();
        this.writeFrame(r, r.at);
      },
    });
  }

  /** a resident cell's frame in the scene's, its fade-in's share in its origin's w (its axes' w, a plane's height and slopes for a record without
   *  its own ground — farEnv —: 0, every record drawn has one) */
  private writeFrame(r: Resident, now: number) {
    if (!this.frame) return;
    const f = cellFrameInScene(r.x, r.y, this.frame);
    // (its fade-in share; −1: drawn as the near meshes' — hidden, none of it culled in)
    f[3] = this.hidden.has(cellKey(r.x, r.y)) ? -1 : Math.min(Math.max((now - r.at) / FAR_FADE_MS, 0), 1);
    this.raster.farFrame(r.slot, f);
  }

  /** (G5, 2nd lot) the tints by cell key, then rank — the renderer's own map, shared with the near meshes (near-meshes.ts setTint) */
  tints: Map<string, Map<number, BuildingTint>> = new Map();
  /** (G5) a building's tint as the map holds it now written into its record (its cell resident); whether it is drawn now */
  applyTint(x: number, y: number, rank: number): boolean {
    const key = cellKey(x, y);
    const r = this.residents.get(key);
    if (!r || rank >= r.records || !r.blocks.length) return false;
    const t = this.tints.get(key)?.get(rank);
    const ok = !!t && (t.generation === undefined || t.generation === r.generation);
    const k = r.blocks[Math.floor(rank / 256)]! * 256 + (rank % 256);
    this.raster.farWord(k, 11, ok ? farTintWord(t) : 0);
    this.feet.word(key, rank * RECORD_WORDS + 11, ok ? farTintWord(t) : 0);
    return ok && r.slot >= 0 && !this.hidden.has(key);
  }
  /** (G5) the tints drawn here now (their cell resident and not left to the near meshes, of their generation) */
  tintsDrawn(): number {
    let n = 0;
    for (const [key, m] of this.tints) {
      const r = this.residents.get(key);
      if (!r || r.slot < 0 || this.hidden.has(key)) continue;
      for (const [rank, t] of m) if (rank < r.records && (t.generation === undefined || t.generation === r.generation)) n++;
    }
    return n;
  }
  /** (G5, 2nd lot) the building a far pixel's record names (surface-id.ts farRecordOf): its cell, its rank, its generation, source */
  buildingOfRecord(k: number): { x: number; y: number; rank: number; generation: number; source: number; leafAt: number } | null {
    const b = Math.floor(k / 256);
    for (const r of this.residents.values()) {
      const i = r.blocks.indexOf(b);
      if (i < 0) continue;
      const rank = i * 256 + (k % 256);
      return rank < r.records ? { x: r.x, y: r.y, rank, generation: r.generation ?? 0, source: r.source ?? 0, leafAt: -1 } : null;
    }
    return null;
  }

  /** the masks under imported objects changed (building-masks.ts): the resident cells they touch let go — asked again, put with the
   *  masks now (from the preparation pool's cache) */
  remask(keys: ReadonlySet<string>) {
    for (const k of keys) if (this.residents.has(k)) this.evict(k);
  }
  /** (PLAN-REGLAGES-MACHINES D1) the buildings resident round the eye — the city's density, an environment's signal */
  recordsResident(): number {
    let n = 0;
    for (const r of this.residents.values()) if (r.slot >= 0) n += r.records;
    return n;
  }
  /** the buildings left out under imported objects in the resident cells */
  maskedCount(): number {
    let n = 0;
    for (const r of this.residents.values()) n += r.masked ?? 0;
    return n;
  }

  private evict(key: string) {
    const r = this.residents.get(key);
    if (!r) return;
    if (r.blocks.length) {
      this.raster.farClear(r.blocks);
      this.pool.release(r.blocks);
    }
    if (r.slot >= 0) this.freeSlots.push(r.slot);
    this.residents.delete(key);
    this.feet.drop(key);
    this.cells().forget(r.x, r.y);
    this.counts.evicted++;
  }

  /** what is resident: cells, their records, the pool's blocks free, its budget [bytes]; the cells wanted, those still missing */
  stats() {
    let records = 0;
    for (const r of this.residents.values()) records += r.records;
    return {
      cells: this.residents.size,
      records,
      freeBlocks: this.pool.freeBlocks,
      blocks: this.pool.blocks,
      budgetBytes: this.pool.bytes,
      recordBytes: POOL_RECORD_BYTES,
      wanted: this.wanted.size,
      /** the cells wanted not resident yet (the empty ones count as resident; those refused for the budget stay missing: a city past the
       *  pool is not « all in ») — __bh.sys.flightReady (J8-A) */
      missing: [...this.wanted.keys()].filter((k) => !this.residents.has(k) || this.feet.waits(k)).length,
      /** the buildings without an altitude of their own: the cells waiting for their first place, moving, and the page's time spent */
      feet: this.feet.stats(),
      /** of those, refused for the budget (the pool full of nearer ones — the farthest go first) */
      missingRefused: [...this.wanted.keys()].filter((k) => !this.residents.has(k) && this.refused.has(k)).length,
      /** the nearest cell wanted and not resident [m] (null: none missing) — whether a missing one can be seen (J8-A, Paris: 20 km past
       *  72 MiB, 16 Nov 2026) */
      missingNearestM: (() => {
        let d = Number.POSITIVE_INFINITY;
        for (const [k, w] of this.wanted) if (!this.residents.has(k)) d = Math.min(d, w.d);
        return Number.isFinite(d) ? Math.round(d) : null;
      })(),
      ...this.counts,
    };
  }

  dispose() {
    this.unlisten?.();
    this.unlisten = null;
    this.residents.clear();
    this.feet.clear();
    this.raster.farRelease();
  }
}
