// The boats at anchor off the beaches and in the coves (docs/PLAN-CE-QUI-FLOTTE.md F4): sailing boats and small motor boats, where a skipper
// would drop the anchor — some 3 to 12 m of water, the land near and about it —, the same for everyone: each 0.01° cell its own seed. Fewer out
// of the season, none in a heavy sea. No buoys (Sam, 30 Dec 2026). Pure; the depth and the land are asked of the world as it is known.
import type { SimShip } from "./seasim";

const D = Math.PI / 180;
const R = 6_371_000;
export const MOOR_CELL = 0.01;
/** the water they lie in [m]; how near the land is, how much of the horizon it closes: of 12 ways, so many meet it */
const DEPTH = [3, 12] as const;
const NEAR = 380;
const ABOUT = 750;
const CLOSED = 4;
/** tried in a cell; between two of them [m] */
const TRIES = 48;
const APART = 45;
/** over this sea none is left out there: they went in [m] */
export const MOOR_SEA = 1.6;

export interface Mooring {
  mmsi: number;
  type: number;
  len: number;
  lat: number;
  lon: number;
  /** 0 … 1: it is there while the season's share is over it */
  rank: number;
}
/** What is known of a place [°]: metres of water, 0 or less on land; "sea": water, its depth not known yet; null: nothing yet. */
export type Depth = (lat: number, lon: number) => number | "sea" | null;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A cell's boats, those that are sure; `whole`: all of its water and its land were known — else it is to be asked again. */
export function moorCell(iy: number, ix: number, depth: Depth): { list: Mooring[]; whole: boolean } {
  const r = rng(Math.imul(iy, 83492791) ^ Math.imul(ix, 19349663) ^ 0x3a0c1b);
  const out: Mooring[] = [];
  let whole = true;
  for (let k = 0; k < TRIES; k++) {
    const lat = (iy + r()) * MOOR_CELL,
      lon = (ix + r()) * MOOR_CELL,
      sail = r() < 0.6,
      size = r(),
      rank = r();
    const h = depth(lat, lon);
    if (h === null || h === "sea") {
      whole = false;
      continue;
    }
    if (h < DEPTH[0] || h > DEPTH[1]) continue;
    const at = (m: number, a: number) => depth(lat + (m * Math.cos(a)) / R / D, lon + (m * Math.sin(a)) / (R * D * Math.cos(lat * D)));
    let near = false,
      known = true,
      closed = 0;
    for (let j = 0; j < 12; j++) {
      const a = (j / 12) * 2 * Math.PI;
      let met = false;
      for (const m of [90, 180, NEAR, 560, ABOUT]) {
        const x = at(m, a);
        if (x === null) known = false;
        if (x === null || x === "sea" || x > 0) continue;
        met = true;
        near ||= m <= NEAR;
        break;
      }
      closed += met ? 1 : 0;
    }
    if (!known) whole = false;
    if (!known || !near || closed < CLOSED) continue;
    const far = out.every((q) => Math.hypot((q.lat - lat) * D * R, (q.lon - lon) * D * R * Math.cos(lat * D)) > APART);
    if (!far) continue;
    const cellNo = ((((iy + 9000) * 36_000 + (ix + 18_000)) % 99_000) + 99_000) % 99_000;
    // (98xxxxxxx: a craft of a parent ship — no real report bears these)
    out.push({ mmsi: 980_000_000 + cellNo * 100 + k, type: sail ? 36 : 37, len: sail ? 8 + 6 * size : 5.5 + 5 * size, lat, lon, rank });
  }
  return { list: out, whole };
}

/** One of these boats, by its number. */
export const isMoored = (mmsi: number) => mmsi >= 980_000_000 && mmsi < 990_000_000;

/** How many of them are out: a summer afternoon all, a winter's night a few — the northern summer north of the line, the other south. */
export function moorShare(lat: number, day: number, hs: number): number {
  if (hs > MOOR_SEA || Math.abs(lat) > 62) return 0;
  const summer = 0.5 + 0.5 * Math.cos(((day - 205) / 365.25) * 2 * Math.PI) * (lat >= 0 ? 1 : -1);
  const season = Math.abs(lat) < 20 ? 0.6 : 0.12 + 0.88 * summer;
  return season * Math.min(1, Math.max(0, (MOOR_SEA - hs) / 0.6));
}

/** As a ship of the sea's own life: lying to its anchor, its bow to the wind (`from`: where it comes from [rad]), swinging to it. */
export function moored(M: Mooring, from: number, t: number): SimShip {
  const w = (from + 0.3 * Math.sin((t / 95) * 2 * Math.PI + M.mmsi) + 0.12 * Math.sin((t / 37) * 2 * Math.PI + 2 * M.mmsi)) / D;
  const h = ((w % 360) + 360) % 360;
  return { mmsi: M.mmsi, type: M.type, len: M.len, beam: M.len * 0.32, name: "", lat: M.lat, lon: M.lon, cog: h, hdg: h, sog: 0 };
}
