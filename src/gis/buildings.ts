// The GIS viewer's game buildings (docs/PLAN-GIS-VIEWER-AAA.md G5): a building of the scene — a J8 cell's, named by its cell and rank
// (near-meshes.ts buildingOfLeaf: a pixel's leaf back to its building) — taken back to its source: its J8 record (building-cells.ts:
// the source key, a 32-bit hash of the BD TOPO's cleabs), then the BD TOPO's own tile (the same z 15 tile the cell was made from,
// through the Service Worker's cache) read again for its full identity — its cleabs, its RNB ids — and its attributes. The hash is
// never trusted alone: the record's rank names the building, its full cleabs hashed must give the record's key (a collision, or the
// tile changed since the cell was made — stale —, is said, never guessed). Pure but for the deps it is given (no DOM, no WebGPU).

import { CellSource, type CellRecord, fromCell, readHeader, readRecord, sourceKey } from "../system/building-cells";
import { bdtopoOwned } from "../system/cell-prep";

/** a game building as the view names it: its J8 cell (z 15), its rank there, the generation it was drawn from, the cell's source */
export interface BuildingPick {
  x: number;
  y: number;
  rank: number;
  generation: number;
  source: number;
}

/**
 * What the source says of it:
 *  - ok: its record's rank and key agree with the tile's building there;
 *  - moved: the tile's building at that rank is another — the tile changed since the cell was made —, found by its key elsewhere (one
 *    building alone has it): its attributes the tile's now, the view's drawing stale;
 *  - ambiguous: found by its key at several places (a hash collision) — none chosen;
 *  - missing: no building of the tile has its key (gone from the source, or the tile not read);
 *  - unsourced: no J8 record (the cell not in the prepared cache) or a source without attributes kept (Overture, OSM, Luxembourg's).
 */
export type BuildingState = "ok" | "moved" | "ambiguous" | "missing" | "unsourced";

export interface BuildingCard {
  pick: BuildingPick;
  state: BuildingState;
  /** the J8 cell's source (CellSource's name) */
  source: string;
  /** its record (heights, materials, usage) — null without the cell */
  record: CellRecord | null;
  /** the record's key, and the cell's generation (YYYYMMDD, the source's newest change in the cell) */
  key: number;
  cellGeneration: number;
  /** the drawn cell older than the prepared one, or the tile newer than both: what is drawn may not be what the source says */
  stale: boolean;
  /** the tile's own generation, when read */
  tileGeneration: number | null;
  /** the BD TOPO's cleabs, its RNB ids (identifiants_rnb), its attributes as given (text) */
  cleabs: string | null;
  rnb: string[];
  props: Record<string, string>;
  /** the ranks in the tile whose cleabs has the record's key (more than one: a collision) */
  keyed: number[];
  /** its footprint box's centre (WGS84 °, from its record) — null without it */
  at: { lat: number; lon: number } | null;
  error?: string;
}

export interface BuildingDeps {
  /** the J8 cell's bytes (the prepared cache), null when absent */
  cell(x: number, y: number): Promise<ArrayBuffer | null>;
  /** the BD TOPO's z 15 tile's bytes */
  tile(x: number, y: number): Promise<ArrayBuffer>;
  /** (a test's injection) the key of an identity — sourceKey by default */
  key?: (id: string) => number;
}

const SOURCE_NAMES: Record<number, string> = {
  [CellSource.BdTopo]: "BD TOPO",
  [CellSource.Overture]: "Overture",
  [CellSource.Osm]: "OSM",
  [CellSource.LuxBati3D]: "BD-L-Bati3D",
};

/** the RNB ids a BD TOPO attribute gives (one or several, separated) */
export function rnbIds(v: unknown): string[] {
  if (v == null) return [];
  return String(v)
    .split(/[\s/,;|]+/)
    .map((s) => s.trim())
    .filter((s) => /^[0-9A-Z]{6,}$/i.test(s));
}

/** a property's text for the card (null and empty left out) */
const text = (v: unknown) => (v == null || v === "" ? null : typeof v === "object" ? JSON.stringify(v) : String(v));

/** A building taken back to its source (see the head). */
export async function resolveBuilding(pick: BuildingPick, deps: BuildingDeps): Promise<BuildingCard> {
  const keyOf = deps.key ?? sourceKey;
  const card: BuildingCard = {
    pick,
    state: "unsourced",
    source: SOURCE_NAMES[pick.source] ?? "?",
    record: null,
    key: 0,
    cellGeneration: 0,
    stale: false,
    tileGeneration: null,
    cleabs: null,
    rnb: [],
    props: {},
    keyed: [],
    at: null,
  };
  const buf = await deps.cell(pick.x, pick.y).catch(() => null);
  const h = buf ? readHeader(buf) : null;
  if (!buf || !h || pick.rank >= h.count) return card;
  card.record = readRecord(buf, pick.rank);
  card.at = fromCell({ lat: h.originLat, lon: h.originLon }, card.record.east, card.record.north);
  card.key = card.record.sourceKey;
  card.cellGeneration = h.generation;
  card.source = SOURCE_NAMES[h.source] ?? card.source;
  card.stale = h.generation !== pick.generation;
  if (h.source !== CellSource.BdTopo) return card;
  let owned: ReturnType<typeof bdtopoOwned>;
  try {
    owned = bdtopoOwned(await deps.tile(pick.x, pick.y));
  } catch (err) {
    card.state = "missing";
    card.error = (err as Error).message;
    return card;
  }
  card.tileGeneration = owned.generation;
  if (owned.generation > h.generation) card.stale = true;
  card.keyed = owned.owned.flatMap((b, i) => (keyOf(b.id) === card.key ? [i] : []));
  const at = owned.owned[pick.rank];
  let found: (typeof owned.owned)[number] | null = null;
  if (at && keyOf(at.id) === card.key) {
    card.state = "ok";
    found = at;
  } else if (card.keyed.length === 1) {
    card.state = "moved";
    card.stale = true;
    found = owned.owned[card.keyed[0]!]!;
  } else card.state = card.keyed.length > 1 ? "ambiguous" : "missing";
  if (found) {
    card.cleabs = found.id;
    card.rnb = rnbIds(found.properties.identifiants_rnb);
    for (const [k, v] of Object.entries(found.properties)) {
      const s = text(v);
      if (s !== null) card.props[k] = s;
    }
  }
  return card;
}

/** the selection's colour on a building (the GIS selection's amber), walls and roof */
export const BUILDING_SELECTED: readonly [number, number, number] = [1.0, 0.42, 0.05];

/**
 * The building selected in the view (G5): its pick, its card once read; kept until another is chosen or it is let go — its tint the
 * view's to keep (the renderer's, drawn whenever its near cell is resident). `listen` hears each change.
 */
export class BuildingSelection {
  pick: BuildingPick | null = null;
  card: BuildingCard | null = null;
  private seq = 0;
  private ears = new Set<() => void>();
  constructor(
    private deps: BuildingDeps,
    private tint: (p: BuildingPick, on: boolean) => void,
  ) {}
  listen(f: () => void) {
    this.ears.add(f);
    return () => this.ears.delete(f);
  }
  private told() {
    for (const f of this.ears) f();
  }
  /** a building chosen (null: let go): tinted at once, its card read after */
  async select(p: BuildingPick | null): Promise<BuildingCard | null> {
    const n = ++this.seq;
    if (this.pick) this.tint(this.pick, false);
    this.pick = p;
    this.card = null;
    if (p) this.tint(p, true);
    this.told();
    if (!p) return null;
    const c = await resolveBuilding(p, this.deps);
    if (n !== this.seq) return c;
    this.card = c;
    this.told();
    return c;
  }
}

/** a building's tint as the renderer takes it (near-meshes.ts BuildingTint's shape) */
export interface PaintTint {
  wall?: readonly [number, number, number];
  roof?: readonly [number, number, number];
  generation?: number;
}
const pickKey = (p: { x: number; y: number; rank: number }) => `${p.x}/${p.y}#${p.rank}`;

/**
 * The colours put on the game's buildings (G5, 3rd lot): the selection's over the joins', a later join's over an earlier one's — each
 * building given the colour that wins for it, written once to the renderer (`apply`, null: its own colours back).
 */
export class BuildingPaint {
  private sel: { key: string; pick: BuildingPick; tint: PaintTint } | null = null;
  private joins = new Map<string, Map<string, { pick: BuildingPick; tint: PaintTint }>>();
  constructor(private apply: (p: BuildingPick, tint: PaintTint | null) => void) {}
  private winner(key: string): { pick: BuildingPick; tint: PaintTint } | null {
    if (this.sel?.key === key) return this.sel;
    let w: { pick: BuildingPick; tint: PaintTint } | null = null;
    for (const m of this.joins.values()) w = m.get(key) ?? w;
    return w;
  }
  private refresh(key: string, pick: BuildingPick) {
    const w = this.winner(key);
    this.apply(w?.pick ?? pick, w?.tint ?? null);
  }
  /** the selection's colour on a building (on) or taken off it */
  select(p: BuildingPick, tint: PaintTint | null) {
    const key = pickKey(p);
    const was = this.sel;
    this.sel = tint ? { key, pick: p, tint } : this.sel?.key === key ? null : this.sel;
    if (was && was.key !== key && this.sel !== was) this.refresh(was.key, was.pick);
    this.refresh(key, p);
  }
  /** a join's colours set (null: taken off): its buildings coloured, the ones it no longer colours given back what else wins */
  setJoin(id: string, entries: readonly { pick: BuildingPick; tint: PaintTint }[] | null) {
    const before = this.joins.get(id);
    const next = new Map<string, { pick: BuildingPick; tint: PaintTint }>();
    for (const e of entries ?? []) next.set(pickKey(e.pick), e);
    // (insertion order is the order of wins: a join set again goes last — over the others)
    this.joins.delete(id);
    if (next.size) this.joins.set(id, next);
    const touched = new Map<string, BuildingPick>();
    for (const [k, e] of before ?? []) touched.set(k, e.pick);
    for (const [k, e] of next) touched.set(k, e.pick);
    for (const [k, p] of touched) this.refresh(k, p);
  }
  /** the buildings coloured now: by the selection, by the joins */
  counts() {
    const keys = new Set<string>();
    for (const m of this.joins.values()) for (const k of m.keys()) keys.add(k);
    return { selected: this.sel ? 1 : 0, joined: keys.size, joins: this.joins.size };
  }
}
