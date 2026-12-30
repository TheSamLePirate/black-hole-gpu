import { type Collider, floorUnder, newContact, sphereContact } from "../drone/colliders";
import type { Anchor } from "../drone/flight";
import type { Vec3 } from "../physics";
import type { V3 } from "./machine";

// What a helicopter meets that is not the plain ground (docs/PLAN-NAVETTE-HELICOPTERES.md, H6): roofs and bridges to stand on, walls, trees
// and ships' upperworks to break a rotor on, decks that move under it. The solids are the drone's (drone/colliders.ts, world-colliders.ts):
// the ones the picture is drawn from. Pure: the world is spoken to through HeliWorld, places are in the flight's local frame (east, north, up).

export interface HeliWorld {
  /** the solids within `reach` metres of a place of the flight's frame; only those higher than `above` there */
  solids?(anchor: Anchor, p: ArrayLike<number>, reach: number, above?: number): Collider[];
  /** a ship's deck under a point fixed to the Earth [m]: its height over it, the deck's normal, its velocity there; null: none */
  deck?(q: Vec3): { h: number; n: Vec3; v: Vec3 } | null;
  /** a point fixed to the Earth inside a ship: its hull, its island */
  hull?(q: Vec3): boolean;
  /** water there: the sea, a lake (rad) */
  wet?(lat: number, lon: number): boolean;
  /** its waves this instant: the surface over the still water there [m] (rad) */
  swell?(lat: number, lon: number): number;
  /** what is round there is in: its fine relief, its buildings (rad) */
  here?(lat: number, lon: number): boolean;
}

/** What a skid may stand on, for a frame: where the skid was, the surface's height under it, its normal, its velocity */
export interface Stand {
  what: "roof" | "deck";
  at: V3;
  /** the skid's height over it then [m, along its normal] */
  over: number;
  n: V3;
  v: V3;
}
/** what was struck, said */
export type Struck = "ground" | "tree" | "structure" | "ship" | "water";

/** the rotor's disc: twigs it cuts through before it breaks [m]; how far under a roof's edge a skid is still said on it [m] */
export const DISC = { clip: 0.5 } as const;
export const STEP_UP = 0.5;
/** a skid's clearance under a bridge for it to stand below it [m] */
export const HEADROOM = 3.9;

const K = newContact();
/** How deep the turning rotor is in a solid [m]; 0: clear. `hub` its centre, `up` its axis (local). The disc's point nearest the solid's
 *  middle, or its nearest wall, says it: a pole is not missed between two blades. */
export function discDepth(c: Collider, hub: V3, up: V3, r = 5.4): number {
  const b = c.box;
  if (hub[0] + r < b[0] || hub[0] - r > b[3] || hub[1] + r < b[1] || hub[1] - r > b[4] || hub[2] + r < b[2] || hub[2] - r > b[5]) return 0;
  let x = hub[0],
    y = hub[1];
  if (c.kind === "prism") {
    const s = c.seg;
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < s.length; i += 4) {
      const ax = s[i]!,
        ay = s[i + 1]!,
        dx = s[i + 2]! - ax,
        dy = s[i + 3]! - ay;
      const L = dx * dx + dy * dy;
      const t = L > 0 ? Math.max(0, Math.min(1, ((hub[0] - ax) * dx + (hub[1] - ay) * dy) / L)) : 0;
      const qx = ax + t * dx,
        qy = ay + t * dy;
      const d = (hub[0] - qx) ** 2 + (hub[1] - qy) ** 2;
      if (d < best) (best = d), (x = qx), (y = qy);
    }
    // (a hair past the wall: its face itself is neither in nor out)
    const l = Math.sqrt(best);
    if (l > 1e-6) (x += ((x - hub[0]) / l) * 0.01), (y += ((y - hub[1]) / l) * 0.01);
  } else (x = c.x), (y = c.y);
  const at = (e: number, n: number) => {
    const l = Math.hypot(e, n);
    const k = l > r ? r / l : 1;
    const dx = e * k,
      dy = n * k;
    const z = hub[2] - (up[0] * dx + up[1] * dy) / Math.max(up[2], 0.2);
    return sphereContact(c, hub[0] + dx, hub[1] + dy, z, 0.05, K) ? K.depth : 0;
  };
  const [e, n] = [x - hub[0], y - hub[1]];
  if (c.kind !== "prism") return at(e, n);
  // (as far past a wall as its tips go; over a wide roof its middle may be in while its edge is not)
  const l = Math.hypot(e, n) || 1;
  return Math.max(at(e, n), l < r ? at((e / l) * r, (n / l) * r) : 0, at(0, 0));
}

/** How deep a point of the craft is in a solid [m]; 0: clear. */
export const pointDepth = (c: Collider, p: V3) => (sphereContact(c, p[0], p[1], p[2], 0.05, K) ? K.depth : 0);
export const isTree = (c: Collider) => c.mat === "foliage" || c.mat === "wood";

/** The solids one can stand under or on: a roof high enough over the ground to be under it is not a floor. */
const floors = (list: readonly Collider[], z: number, ground: number | null) =>
  list.filter((c) => c.kind === "prism" && (c.top <= z || ground === null || c.bottom - ground < HEADROOM));

/** The highest roof one would be set down on at a place, from above (−Infinity: none), over a ground at `ground`. */
export const roofFor = (list: readonly Collider[], x: number, y: number, ground: number | null) =>
  floorUnder(floors(list, Number.NEGATIVE_INFINITY, ground), x, y, Number.POSITIVE_INFINITY);

/** The highest thing within `r` metres of a place (−Infinity: nothing): what a way over it must clear. */
export function topNear(list: readonly Collider[], x: number, y: number, r: number): number {
  let top = Number.NEGATIVE_INFINITY;
  for (const c of list) {
    const b = c.box;
    if (b[5] > top && x + r > b[0] && x - r < b[3] && y + r > b[1] && y - r < b[4]) top = b[5];
  }
  return top;
}

/** what a landing needs about it: nothing higher than its skids within this [m]; a slope no steeper than this */
export const CLEAR = { r: 8, slope: Math.tan((8 * Math.PI) / 180), reach: 42, ring: 6 } as const;

/** The nearest place to (x, y) where it can be set down — nothing standing over its floor within the rotor's reach, near level —, null: none
 *  within CLEAR.reach. `floor`: the floor's height at a place (null: not known, or water). */
export function clearSpot(
  list: readonly Collider[],
  x: number,
  y: number,
  floor: (x: number, y: number) => number | null,
): [number, number] | null {
  const free = (px: number, py: number) => {
    const h = floor(px, py);
    if (h === null) return false;
    for (const [dx, dy] of [
      [2.5, 0],
      [-2.5, 0],
      [0, 2.5],
      [0, -2.5],
    ] as const) {
      const k = floor(px + dx, py + dy);
      if (k === null || Math.abs(k - h) > 2.5 * CLEAR.slope) return false;
    }
    return topNear(list, px, py, CLEAR.r) < h + 0.4;
  };
  if (free(x, y)) return [x, y];
  for (let r = CLEAR.ring; r <= CLEAR.reach; r += CLEAR.ring) {
    const n = Math.ceil((2 * Math.PI * r) / CLEAR.ring);
    for (let k = 0; k < n; k++) {
      const a = (k * 2 * Math.PI) / n;
      const q: [number, number] = [x + r * Math.cos(a), y + r * Math.sin(a)];
      if (free(...q)) return q;
    }
  }
  return null;
}
