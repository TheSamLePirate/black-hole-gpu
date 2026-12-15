// PLAN-J8 J8-3 — the building cells' pool in the page (cell-pool.ts): its executor a bounded set of workers (cell-worker.js, each one
// cell at a time), its store the prepared cache (Cache Storage, CELL_CACHE). The workers' count: two, three on a machine with eight
// cores or more — the scenery's worker, the CPU worker and the page's own thread keep theirs.
import { CellPool, type CellExecutor, type CellPrepared, type CellStore, CELL_CACHE, cellCacheUrl } from "./cell-pool";
import { cellOrigin, readHeader } from "./building-cells";
import { initLuxManifest, type LuxCellKind, luxCellCurrent } from "./lux-manifest";
import { inLuxembourg } from "./national-borders";
import { geoidMap } from "./geoid-grid";
import { FOREST_CACHE, forestCacheUrl } from "./forest-cells";
import { MESH_CACHE, meshCacheUrl } from "./mesh-cells";
import { STREET_CACHE, streetCacheUrl, streetCellComplete } from "./street-cells";
import { prepareZoneCells, type ZoneCells } from "./zone-cells";

type Reply = { id: number; buf?: ArrayBuffer; ms?: number; error?: string; cancelled?: boolean };

/** PLAN-REGLAGES-MACHINES M2 (lightSceneryStream, Sam's decision of 9 Dec 2026: small machines only): the game's cell pools — near
 *  meshes, buildings, forests, streets — share a bound on the cells prepared at once. Unbounded (the standard): each pool runs its
 *  workers as before. Bounded: a job waits for its turn, the near meshes' first (rank 0), then the buildings', the forests', the
 *  streets'; a turn is held until the worker has really ended the job — a cancelled one's decode included. (On the iPad, arriving over
 *  Los Angeles, seven cell jobs and the scene's worker decoded Overture's tiles at once, each in its own heap: the page went from 1.9 to
 *  3.2 GiB in 8 s and iOS closed Safari's GPU process — 9 Dec 2026.) */
export class CellGate {
  private limit = Number.POSITIVE_INFINITY;
  private used = 0;
  private seq = 0;
  private waiting: { rank: number; seq: number; alone: boolean; go: () => void }[] = [];
  /** a turn taken alone — the scene's build (lightSceneryBuild) —: no other until it is given back */
  private aloneHeld = false;
  /** (lightSceneryBuild, PLAN-REGLAGES-MACHINES M2, Sam's decision of 9 Dec 2026: small machines only) the scene's build and the
   *  cells never at once: the pools' jobs take their turns here even unbounded, the scene's build its own alone. (On the iPad over
   *  KLAX, the quick scene in, the full scene's build and the near and far cells starting together took 1.6 GiB of the device's
   *  memory in ~6 s and iOS closed Safari's GPU process — three runs of three, 9 Dec 2026.) */
  alone = false;
  /** (lightCellsFlow, PLAN-REGLAGES-MACHINES M2, Sam's decision of 9 Dec 2026: small machines only) a pause after each turn given back
   *  before the next one is given [ms; 0: none]. (On the iPad over KLAX, without the cells' layers the GPU process held 330 s, twice;
   *  with the far cells' flow — 15 cells in 5 s — the device's available memory fell by 500 MiB and iOS closed it.) */
  private spacing = 0;
  private coolUntil = 0;
  private coolTimer: ReturnType<typeof setTimeout> | null = null;
  /** turns given since the page started, and those that waited for theirs (a gauge) */
  readonly counts = { entered: 0, waited: 0 };
  /** whether the bound is on */
  get bounded() {
    return Number.isFinite(this.limit);
  }
  /** whether the pools' jobs take their turns here: bounded, or the scene's build alone */
  get gated() {
    return this.bounded || this.alone;
  }
  /** the cells prepared at once at most (Infinity: unbounded — those waiting go at once) */
  setLimit(n: number) {
    this.limit = n > 0 ? n : Number.POSITIVE_INFINITY;
    this.wake();
  }
  /** the pause after each turn given back before the next is given [ms; 0: none] (lightCellsFlow) */
  setSpacing(ms: number) {
    this.spacing = Math.max(0, ms);
    if (!this.spacing) this.coolUntil = 0;
    this.wake();
  }
  get spacingMs() {
    return this.spacing;
  }
  private cooling() {
    return this.spacing > 0 && performance.now() < this.coolUntil;
  }
  private fits(alone: boolean) {
    return alone ? this.used === 0 : !this.aloneHeld && this.used < this.limit && !this.cooling();
  }
  private take(alone: boolean) {
    this.used++;
    if (alone) this.aloneHeld = true;
  }
  /** a turn: at once if one is free and nobody waits, else in rank order; rejected (« cancelled ») if `signal` aborts first.
   *  `alone`: the turn waits until no other is held, and no other is given until it is back (`leave(true)`). */
  enter(rank: number, signal: AbortSignal, alone = false): Promise<void> {
    this.counts.entered++;
    if (this.fits(alone) && !this.waiting.length) {
      this.take(alone);
      return Promise.resolve();
    }
    this.counts.waited++;
    return new Promise<void>((ok, no) => {
      const w = {
        rank,
        seq: this.seq++,
        alone,
        go: () => {
          signal.removeEventListener("abort", off);
          ok();
        },
      };
      const off = () => {
        const i = this.waiting.indexOf(w);
        if (i >= 0) this.waiting.splice(i, 1);
        no(new Error("cancelled"));
      };
      if (signal.aborted) return off();
      signal.addEventListener("abort", off, { once: true });
      const at = this.waiting.findIndex((o) => o.rank > rank);
      if (at < 0) this.waiting.push(w);
      else this.waiting.splice(at, 0, w);
    });
  }
  /** a turn given back (`alone`: the one taken alone) */
  leave(alone = false) {
    this.used = Math.max(0, this.used - 1);
    if (alone) this.aloneHeld = false;
    else if (this.spacing > 0) this.coolUntil = performance.now() + this.spacing;
    this.wake();
  }
  private wake() {
    // (in rank order: the first waiting that does not fit — a turn alone while others are held — holds those behind it)
    while (this.waiting.length && this.fits(this.waiting[0]!.alone)) {
      const w = this.waiting.shift()!;
      this.take(w.alone);
      w.go();
    }
    // (cooling, someone waiting: woken again when the pause ends)
    if (this.waiting.length && this.cooling() && !this.coolTimer)
      this.coolTimer = setTimeout(
        () => {
          this.coolTimer = null;
          this.wake();
        },
        Math.max(1, this.coolUntil - performance.now()),
      );
  }
  stats() {
    return {
      limit: this.limit,
      used: this.used,
      waiting: this.waiting.length,
      alone: this.aloneHeld,
      spacingMs: this.spacing,
      ...this.counts,
    };
  }
}
/** the game's gate (its bound set by renderer.ts from settings.lightSceneryStream) */
export const cellGate = new CellGate();
/** a bounded gate's workers ended after this long without a job: their heaps — Overture's tiles decoded, the archives' directories —
 *  given back (made again at the next job) */
export const CELL_WORKER_IDLE_MS = 15_000;
/** the cells prepared at once by the game's pools on a small machine (lightSceneryStream): unbounded, up to 3 + 2 + 2 (+ 2 forests) */
export const CELL_JOBS_LIGHT = 2;
/** lightCellsFlow: the cells prepared at once by the game's pools, and the pause after each before the next [ms] */
export const CELL_JOBS_FLOW = 1;
export const CELL_FLOW_SPACING_MS = 250;
/** the scene worker's network cache on a small machine (lightSceneryStream) [MiB]: 96 else on the iPad (Safari gives no deviceMemory) */
export const SCENE_FETCH_CACHE_LIGHT_MIB = 32;

type Slot = { w: Worker; busy: boolean; idleSince: number };
type Call = { ok: (r: { buf: ArrayBuffer; ms: number }) => void; no: (e: Error) => void; slot: Slot; held: boolean; settled: boolean };

/** the workers: each `run` given to an idle one; an abort cancels its fetch. With a bounded gate (lightSceneryStream) each job waits for
 *  its turn, its worker kept busy until it answers, the workers made as needed and ended when idle. */
export class CellWorkers implements CellExecutor {
  readonly size: number;
  private workers: Slot[] = [];
  private next = 1;
  /** the geoid's grid given to the workers (it may come in after them: given at the first run once it is) */
  private geoidGiven = false;
  private calls = new Map<number, Call>();
  private reaper: ReturnType<typeof setInterval> | null = null;

  constructor(
    size = (navigator.hardwareConcurrency ?? 4) >= 8 ? 3 : 2,
    private url = "cell-worker.js",
    /** the cells it prepares: the buildings' (J8-3), the streets' (J8-L), the near meshes' (J8-8) */
    private kind: "building" | "street" | "mesh" | "forest" = "building",
    /** the game's pools' shared bound (null: the zones' own preparations, never bounded) and this pool's rank in it */
    private gate: CellGate | null = null,
    private rank = 0,
  ) {
    this.size = size;
    // (bounded at its making: its workers made as its jobs come)
    if (!gate?.bounded) for (let i = 0; i < size; i++) this.spawn();
  }

  private spawn(): Slot {
    const w = new Worker(new URL(this.url, location.href), { type: "module" });
    const slot: Slot = { w, busy: false, idleSince: performance.now() };
    w.onmessage = (e: MessageEvent<Reply>) => this.answer(e.data);
    // (a worker that died: its jobs failed, their turns given back — never a turn held for ever)
    w.onerror = () => {
      for (const [id, c] of this.calls) if (c.slot === slot) this.settle(id, c, null, new Error("the cell worker failed"));
    };
    if (this.geoidGiven) {
      const geoid = geoidMap();
      if (geoid) w.postMessage({ geoid });
    }
    this.workers.push(slot);
    return slot;
  }

  private answer(r: Reply) {
    const c = this.calls.get(r.id);
    if (!c) return;
    if (r.buf) this.settle(r.id, c, { buf: r.buf, ms: r.ms ?? 0 }, null);
    else this.settle(r.id, c, null, new Error(r.cancelled ? "cancelled" : (r.error ?? "the cell worker failed")));
  }

  private settle(id: number, c: Call, ok: { buf: ArrayBuffer; ms: number } | null, no: Error | null) {
    this.calls.delete(id);
    c.slot.busy = false;
    c.slot.idleSince = performance.now();
    if (c.held) this.gate?.leave();
    if (c.settled) return;
    c.settled = true;
    if (ok) c.ok(ok);
    else c.no(no ?? new Error("the cell worker failed"));
  }

  async run(x: number, y: number, signal: AbortSignal): Promise<{ buf: ArrayBuffer; ms: number }> {
    const held = !!this.gate?.gated;
    if (held) {
      await this.gate!.enter(this.rank, signal);
      if (signal.aborted) {
        this.gate!.leave();
        throw new Error("cancelled");
      }
      this.reap();
    }
    if (!this.geoidGiven) this.geoidIn();
    const slot =
      this.workers.find((s) => !s.busy) ?? (this.workers.length < this.size || !this.workers.length ? this.spawn() : this.workers[0]!);
    slot.busy = true;
    const id = this.next++;
    return new Promise<{ buf: ArrayBuffer; ms: number }>((ok, no) => {
      const c: Call = { ok, no, slot, held, settled: false };
      this.calls.set(id, c);
      signal.addEventListener("abort", () => {
        // (an abort after the answer: nothing under way — the slot may already run another job)
        if (c.settled || this.calls.get(id) !== c) return;
        slot.w.postMessage({ cancel: id });
        if (held) {
          // (bounded: the job's promise fails now, its worker and its turn kept until the worker says it has ended)
          if (!c.settled) {
            c.settled = true;
            no(new Error("cancelled"));
          }
          return;
        }
        this.calls.delete(id);
        slot.busy = false;
        no(new Error("cancelled"));
      });
      slot.w.postMessage({ id, x, y, kind: this.kind });
    });
  }

  /** (bounded) the workers idle past CELL_WORKER_IDLE_MS ended, checked every 5 s while some live */
  private reap() {
    if (this.reaper) return;
    this.reaper = setInterval(() => {
      const now = performance.now();
      const bounded = !!this.gate?.bounded;
      this.workers = this.workers.filter((s) => {
        if (!bounded || s.busy || now - s.idleSince < CELL_WORKER_IDLE_MS) return true;
        s.w.terminate();
        return false;
      });
      if (!bounded || !this.workers.length) {
        clearInterval(this.reaper!);
        this.reaper = null;
      }
    }, 5_000);
  }

  /** the workers alive (a gauge: bounded, they come and go) */
  alive() {
    return this.workers.length;
  }

  /** the geoid's grid given to the workers once it is in (the page loads it with the Earth's maps) */
  geoidIn() {
    const geoid = geoidMap();
    if (!geoid) return;
    for (const s of this.workers) s.w.postMessage({ geoid });
    this.geoidGiven = true;
  }

  /** the workers ended — their calls under way failed (« disposed »), not left pending: a zone's preparation stopped mid-way never
   *  waits on a worker gone */
  dispose() {
    if (this.reaper) clearInterval(this.reaper);
    this.reaper = null;
    for (const s of this.workers) s.w.terminate();
    this.workers = [];
    const pending = [...this.calls.entries()];
    for (const [id, c] of pending) this.settle(id, c, null, new Error("the cell workers were disposed"));
  }
}

async function readBuildingCell(store: Cache, x: number, y: number): Promise<ArrayBuffer | null> {
  try {
    const response = await store.match(cellCacheUrl(location.origin, x, y));
    const buf = response ? await response.arrayBuffer() : null;
    return buf && (await luxKeptCurrent("buildings", x, y, buf)) ? buf : null;
  } catch {
    return null;
  }
}

/** (LU-V, 3 Dec 2026) a Luxembourg cell kept from an earlier pack is not a hit (lux-manifest.ts luxCellCurrent): prepared again from the
 *  published one, its entry replaced (same key). Only cells whose corner is in Luxembourg; the manifest awaited once (≤ 5 s, its own
 *  timeout); a cell found current is not hashed again this session. */
const luxCurrent = new Set<string>();
/** the cells found stale this session: one miss each — the worker replaces the entry; read again, it is taken (a border cell merged
 *  with Overture is never the published file: without this, a miss at every read) */
const luxRefreshed = new Set<string>();
async function luxKeptCurrent(kind: LuxCellKind, x: number, y: number, buf: ArrayBuffer): Promise<boolean> {
  const o = cellOrigin(x, y);
  if (!inLuxembourg(o.lat, o.lon)) return true;
  const cell = `${kind}/${x}/${y}`;
  if (luxRefreshed.has(cell) || luxCurrent.has(`${cell}/${buf.byteLength}`)) return true;
  await initLuxManifest();
  const ok = await luxCellCurrent(kind, x, y, buf);
  if (ok) luxCurrent.add(`${cell}/${buf.byteLength}`);
  else luxRefreshed.add(cell);
  return ok;
}

/** the prepared cache, read by the page */
export const cellStore: CellStore = {
  async get(x, y) {
    try {
      return await readBuildingCell(await caches.open(CELL_CACHE), x, y);
    } catch {
      return null;
    }
  },
};

/** Read a census from the prepared cache with a bounded group of reads in flight. */
export async function readBuildingCells(tiles: readonly { x: number; y: number }[]) {
  const cells: { x: number; y: number; buf: ArrayBuffer }[] = [];
  const store = await globalThis.caches?.open(CELL_CACHE).catch(() => null);
  if (!store) return cells;
  const batchSize = 16;
  for (let i = 0; i < tiles.length; i += batchSize) {
    const batch = await Promise.all(
      tiles.slice(i, i + batchSize).map(async (tile) => {
        const buf = await readBuildingCell(store, tile.x, tile.y);
        return buf ? { ...tile, buf } : null;
      }),
    );
    for (const cell of batch) if (cell) cells.push(cell);
  }
  return cells;
}

/** the game's pool (made at its first use) */
let pool: CellPool | null = null;
export function cellPool(): CellPool {
  pool ??= new CellPool(new CellWorkers(undefined, "cell-worker.js", "building", cellGate, 1), cellStore);
  return pool;
}

/** the prepared streets' cache, read by the page (PLAN-J8 J8-L) */
export const streetStore: CellStore = {
  async get(x, y) {
    try {
      const r = await (await caches.open(STREET_CACHE)).match(streetCacheUrl(location.origin, x, y));
      const buf = r ? await r.arrayBuffer() : null;
      // (review A3: an incomplete cell — prepared without its building cell — not a hit: prepared again, its entry replaced)
      return buf && streetCellComplete(buf) ? buf : null;
    } catch {
      return null;
    }
  },
};

/** the streets' pool (PLAN-J8 J8-L: the lamps and the cars' roads in cells — street-cells.ts), its own workers (two): made at its
 *  first use; the far layer asks it as it asks cellPool, its reach its own (the lamps' ~12 km — the render session's parameter) */
let streets: CellPool | null = null;
/** the streets' pool if it was made (null: never asked — flightReady reads it without making its workers) */
export const streetPoolMade = () => streets;
/** (25 Nov 2026) who hears the street cells handed — the relief's levelling (renderer.ts → EarthTiles.streetCellsArrived) —, the
 *  pool made or not yet: held here, listening once it is */
const streetHearers = new Set<(c: CellPrepared) => void>();
export function onStreetCell(fn: (c: CellPrepared) => void): () => void {
  streetHearers.add(fn);
  const off = streets?.listen(fn);
  return () => {
    streetHearers.delete(fn);
    off?.();
  };
}
export function streetPool(): CellPool {
  if (!streets) {
    void sweepStreetCaches();
    streets = new CellPool(new CellWorkers(2, "cell-worker.js", "street", cellGate, 3), streetStore, {
      group: (x, y) => `${x >> 1}/${y >> 1}`,
    });
    for (const fn of streetHearers) streets.listen(fn);
  }
  return streets;
}

/** the older formats' street caches (kerr-street-v1, -v2: never read again — the format is in the name) deleted, once a page asks */
async function sweepStreetCaches() {
  try {
    for (const n of await caches.keys()) if (/^kerr-street-v\d+$/.test(n) && n !== STREET_CACHE) await caches.delete(n);
  } catch {
    /* (no Cache Storage: nothing kept to sweep) */
  }
}

/** the near meshes' prepared cache, read by the page (PLAN-J8 J8-8, mesh-cells.ts): a mesh cell is keyed by its building cell's
 *  generation — read first: no building cell, no mesh cell — and whether the canopy served it (that one first) */
export const meshStore: CellStore = {
  async get(x, y) {
    try {
      const cell = await cellStore.get(x, y);
      const h = cell ? readHeader(cell) : null;
      if (!h) return null;
      const c = await caches.open(MESH_CACHE);
      const r =
        (await c.match(meshCacheUrl(location.origin, x, y, h.generation, true))) ??
        (await c.match(meshCacheUrl(location.origin, x, y, h.generation, false)));
      const buf = r ? await r.arrayBuffer() : null;
      return buf && (await luxKeptCurrent("meshes", x, y, buf)) ? buf : null;
    } catch {
      return null;
    }
  },
};
/** the near meshes' pool (PLAN-J8 J8-8: made at its first use — the render session's GPU reserve asks it, lot 2 —), its own workers */
let meshes: CellPool | null = null;
/** the meshes' pool if it was made (null: never asked — flightReady reads it without making its workers) */
export const meshPoolMade = () => meshes;
export function meshPool(): CellPool {
  meshes ??= new CellPool(new CellWorkers(2, "cell-worker.js", "mesh", cellGate, 0), meshStore);
  return meshes;
}

/** the forest cells' prepared cache, read by the page (PLAN-J8 J8-8b, forest-cells.ts): keyed by its building cell's generation (read
 *  first) and whether the canopy served it (that one first) */
export const forestStore: CellStore = {
  async get(x, y) {
    try {
      const cell = await cellStore.get(x, y);
      const h = cell ? readHeader(cell) : null;
      if (!h) return null;
      const c = await caches.open(FOREST_CACHE);
      const r =
        (await c.match(forestCacheUrl(location.origin, x, y, h.generation, true))) ??
        (await c.match(forestCacheUrl(location.origin, x, y, h.generation, false)));
      return r ? await r.arrayBuffer() : null;
    } catch {
      return null;
    }
  },
};
/** the forest cells' pool (PLAN-J8 J8-8b: made at its first use — the render session's scene asks it, lot 2 —), its own workers */
let forests: CellPool | null = null;
/** the forests' pool if it was made (null: never asked) */
export const forestPoolMade = () => forests;
export function forestPool(): CellPool {
  forests ??= new CellPool(new CellWorkers(2, "cell-worker.js", "forest", cellGate, 2), forestStore);
  return forests;
}

/** an offline zone's cells (PLAN-J8 J8-6, pwa-zones.ts): prepared by a worker of their own — the download runs behind the game —,
 *  dropped from the prepared cache (the game's pool told: a cell dropped is prepared again when next wanted) */
/** how a preparation runs: its progress told, stopped by `signal` (those made kept), on `workers` workers of its own (default one: a
 *  zone's download runs behind the game; a film's route before its first frame — RV8 — takes more) */
export type PrepareOpts = { progress?: (done: number, total: number) => void; signal?: AbortSignal; workers?: number };
const prepareWith = async (
  tiles: { x: number; y: number }[],
  kind: "building" | "street" | "mesh" | "forest",
  store: CellStore,
  o: PrepareOpts = {},
): Promise<ZoneCells> => {
  const w = new CellWorkers(Math.max(1, o.workers ?? 1), "cell-worker.js", kind);
  try {
    return await prepareZoneCells(tiles, w, store, { progress: o.progress, signal: o.signal });
  } finally {
    w.dispose();
  }
};
export const zoneCellsIO = {
  prepare: (tiles: { x: number; y: number }[], o?: PrepareOpts): Promise<ZoneCells> => prepareWith(tiles, "building", cellStore, o),
  /** its street cells (J8-L): street workers of their own */
  prepareStreets: (tiles: { x: number; y: number }[], o?: PrepareOpts): Promise<ZoneCells> => prepareWith(tiles, "street", streetStore, o),
  /** its mesh cells (J8-8): mesh workers of their own */
  prepareMeshes: (tiles: { x: number; y: number }[], o?: PrepareOpts): Promise<ZoneCells> => prepareWith(tiles, "mesh", meshStore, o),
  /** its forest cells (J8-8b): forest workers of their own */
  prepareForests: (tiles: { x: number; y: number }[], o?: PrepareOpts): Promise<ZoneCells> => prepareWith(tiles, "forest", forestStore, o),
  async dropForests(tiles: { x: number; y: number }[]): Promise<void> {
    try {
      const c = await caches.open(FOREST_CACHE);
      const gone = new Set(tiles.map((t) => `/${t.x}/${t.y}.kfc`));
      for (const k of await c.keys()) {
        const p = new URL(k.url).pathname;
        if (gone.has(p.slice(p.lastIndexOf("/", p.lastIndexOf("/") - 1)))) await c.delete(k);
      }
      for (const t of tiles) forests?.forget(t.x, t.y);
    } catch {
      /* no Cache Storage: nothing kept */
    }
  },
  /** (every generation's and canopy's key of these cells: the cache's keys listed once) */
  async dropMeshes(tiles: { x: number; y: number }[]): Promise<void> {
    try {
      const c = await caches.open(MESH_CACHE);
      const gone = new Set(tiles.map((t) => `/${t.x}/${t.y}.kmc`));
      for (const k of await c.keys()) {
        const p = new URL(k.url).pathname;
        if (gone.has(p.slice(p.lastIndexOf("/", p.lastIndexOf("/") - 1)))) await c.delete(k);
      }
      for (const t of tiles) meshes?.forget(t.x, t.y);
    } catch {
      /* no Cache Storage: nothing kept */
    }
  },
  async dropStreets(tiles: { x: number; y: number }[]): Promise<void> {
    try {
      const c = await caches.open(STREET_CACHE);
      for (const t of tiles) {
        await c.delete(streetCacheUrl(location.origin, t.x, t.y));
        streets?.forget(t.x, t.y);
      }
    } catch {
      /* no Cache Storage: nothing kept */
    }
  },
  async drop(tiles: { x: number; y: number }[]): Promise<void> {
    try {
      const c = await caches.open(CELL_CACHE);
      for (const t of tiles) {
        await c.delete(cellCacheUrl(location.origin, t.x, t.y));
        pool?.forget(t.x, t.y);
      }
    } catch {
      /* no Cache Storage: nothing kept */
    }
  },
};
