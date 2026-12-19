// The lighthouses of the world about the view (docs/PLAN-PHARES-AAA.md PH2): their 5° tiles (scripts/build-lighthouses.ts →
// assets/lighthouses/v1/, served at lighthouses/v1/) fetched on demand and kept (the least recently used dropped), as the
// runways' (world/runways.ts). Each lighthouse read once into what the frame asks: its lights' timelines, intensities and
// sectors. The world owns these data; the renderer and the UI read them. Pure of the simulator.

import { type Character, characterOf, phaseOf } from "./character";
import type { LighthouseIndex, LighthouseRec, LightRec } from "./format";
import { intensityOfNominal } from "./range";

/** a light whose range no source gives: its nominal range assumed [nmi] (said so: `rangeAssumed`) */
export const ASSUMED_RANGE_NMI = 10;
/** a lighthouse whose focal height no source gives: the tower's height over the ground, else this [m] */
export const ASSUMED_FOCAL_M = 20;

export interface Light {
  rec: LightRec;
  ch: Character;
  /** [cd] from the nominal range */
  intensity: number;
  rangeAssumed: boolean;
  /** the sector [°, bearings from seaward]; none: all round */
  sector: [number, number] | null;
  obscured: boolean;
}

export interface Lighthouse {
  id: string;
  name: string;
  lat: number;
  lon: number;
  rec: LighthouseRec;
  lights: Light[];
  /** the focal height [m over the sea] and whether it is the source's (false: from the tower's height, or assumed) */
  focal: number;
  focalKnown: boolean;
  /** the tower's height [m] (the source's, else estimated from the focal height) */
  height: number;
  /** the phase [s] the lights' timelines are read at (Sam: the same for every player) */
  phase: number;
  /** lit (has a light and is not disused) */
  lit: boolean;
}

let base = "lighthouses/v1/";
export function setLighthousesBase(url: string) {
  base = url.endsWith("/") ? url : `${url}/`;
}

/** A record read into what the frame asks. */
export function readLighthouse(r: LighthouseRec): Lighthouse {
  const lights: Light[] = [];
  for (const l of r.L ?? []) {
    const ch = characterOf(l.c, l.q);
    if (!ch) continue;
    const range = l.r ?? (l.x ? 0 : ASSUMED_RANGE_NMI);
    lights.push({
      rec: l,
      ch,
      intensity: intensityOfNominal(range),
      rangeAssumed: l.r === undefined,
      sector: l.a ? [l.a[0], l.a[1]] : null,
      obscured: l.x === 1,
    });
  }
  const focalKnown = r.f !== undefined;
  const focal = r.f ?? (r.h !== undefined ? r.h * 0.9 : ASSUMED_FOCAL_M);
  const height = r.h ?? Math.max(8, Math.min(focal * 0.9, 60));
  const period = lights.find((l) => !l.obscured)?.ch.period ?? 10;
  return {
    id: r.i,
    name: r.n ?? r.i,
    lat: r.la,
    lon: r.lo,
    rec: r,
    lights,
    focal,
    focalKnown,
    height,
    phase: phaseOf(r.i, period),
    lit: !r.d && lights.some((l) => !l.obscured),
  };
}

/** The tile's key of a place (format.ts tileKey, the longitude wrapped). */
export function tileOf(lat: number, lon: number): string {
  const lo = ((((lon + 180) % 360) + 360) % 360) - 180;
  return `t${Math.floor(Math.max(-90, Math.min(89.999, lat)) / 5) * 5}_${Math.floor(lo / 5) * 5}`;
}

/** The tiles' keys within r [m] of a place (a square of tiles about it). */
export function tilesAbout(lat: number, lon: number, r: number): string[] {
  const dLat = r / 111_000;
  const dLon = r / (111_000 * Math.max(Math.cos((lat * Math.PI) / 180), 0.05));
  const out = new Set<string>();
  for (let a = lat - dLat; a <= lat + dLat + 5; a += 5)
    for (let o = lon - dLon; o <= lon + dLon + 5; o += 5) {
      const la = Math.min(a, lat + dLat),
        lo = Math.min(o, lon + dLon);
      out.add(tileOf(la, lo));
    }
  return [...out];
}

let index: LighthouseIndex | null = null;
let indexP: Promise<LighthouseIndex | null> | null = null;
const tiles = new Map<string, { items: Lighthouse[]; used: number }>();
const pending = new Map<string, Promise<Lighthouse[]>>();
let clock = 0;
const RETRY_MS = 30_000;
const failedAt = new Map<string, number>();
const resting = (k: string) => {
  const t = failedAt.get(k);
  return t !== undefined && performance.now() - t < RETRY_MS;
};
/** a tile arrived (the map, the lamps redraw) */
export const lighthouseEvents = { onLoad: (_key: string) => {} };
/** how many tiles arrived since the start (the loads' debugger, the tests) */
export let lighthouseTilesLoaded = 0;

/** The index (its sources' dates, the attribution, the tiles' counts); null until fetched or when it failed. */
export function lighthouseIndex(): LighthouseIndex | null {
  return index;
}

async function getIndex(): Promise<LighthouseIndex | null> {
  if (index) return index;
  if (resting("index")) return null;
  indexP ??= fetch(`${base}index.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((j: LighthouseIndex | null) => (index = j))
    .catch(() => {
      failedAt.set("index", performance.now());
      indexP = null;
      return null;
    });
  return indexP;
}

/** A tile's lighthouses: kept ones at once; else fetched (null meanwhile — the frame never waits). */
export function tileNow(key: string): Lighthouse[] | null {
  const t = tiles.get(key);
  if (t) {
    t.used = ++clock;
    return t.items;
  }
  void loadTile(key);
  return null;
}

/** A tile's lighthouses (fetched once; an empty square: none, nothing fetched). */
export async function loadTile(key: string): Promise<Lighthouse[]> {
  const t = tiles.get(key);
  if (t) return t.items;
  const I = await getIndex();
  if (!I?.tiles[key] || resting(key)) {
    // (a square with no lighthouse: kept empty, never asked again)
    if (I && !I.tiles[key]) tiles.set(key, { items: [], used: ++clock });
    return [];
  }
  let p = pending.get(key);
  if (!p) {
    p = fetch(`${base}${key}.json`)
      .then((r) => (r.ok ? r.json() : { v: 1, items: [] }))
      .then((j: { items: LighthouseRec[] }) => {
        const items = j.items.map(readLighthouse);
        tiles.set(key, { items, used: ++clock });
        pending.delete(key);
        if (tiles.size > 48) {
          const old = [...tiles.entries()].sort((a, b) => a[1].used - b[1].used)[0]!;
          tiles.delete(old[0]);
        }
        lighthouseTilesLoaded++;
        lighthouseEvents.onLoad(key);
        return items;
      })
      .catch(() => {
        pending.delete(key);
        failedAt.set(key, performance.now());
        return [];
      });
    pending.set(key, p);
  }
  return p;
}

/** The lighthouses kept within r [m] of a place, nearest first, with their distance [m] (flat: for the cull; the frame measures
 *  exactly). Tiles not yet in are asked for. */
export function lighthousesAbout(lat: number, lon: number, r: number): { l: Lighthouse; d: number }[] {
  const out: { l: Lighthouse; d: number }[] = [];
  const c = Math.cos((lat * Math.PI) / 180);
  for (const k of tilesAbout(lat, lon, r)) {
    const items = tileNow(k);
    if (!items) continue;
    for (const l of items) {
      let dlo = l.lon - lon;
      if (dlo > 180) dlo -= 360;
      if (dlo < -180) dlo += 360;
      const d = Math.hypot((l.lat - lat) * 111_195, dlo * 111_195 * c);
      if (d <= r) out.push({ l, d });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

/** Every lighthouse kept (the search, TARS): the tiles in memory only. */
export function lighthousesKept(): Lighthouse[] {
  return [...tiles.values()].flatMap((t) => t.items);
}

/** One by its id among the kept tiles. */
export function lighthouseById(id: string): Lighthouse | null {
  for (const t of tiles.values()) for (const l of t.items) if (l.id === id) return l;
  return null;
}

/** The failed fetches forgotten (the network back; a test). */
export function lighthousesRetry() {
  failedAt.clear();
}
