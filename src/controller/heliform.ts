// A helicopter in formation on another craft (docs/PLAN-RESEAU-APPAREILS.md A5): its flight to a place (heli/nav.ts), the place off his wing,
// carried with him — the way it already holds over a ship's deck (controller/heliflight.ts goOn). His velocity taken as he is neared, his climb
// with it; he slows to a hover, it hovers by him.
import type { HeliFlight } from "../heli/flight";
import type { Guide } from "../heli/afcs";
import type { Go } from "../heli/nav";
import type { Vec3 } from "../math/vec3";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { clamp } from "./util";

/** the one led on, now: his place on the Earth's axes [m], his velocity over the ground [m/s], his nose */
export interface HeliLead {
  p: Vec3;
  v: Vec3;
  fwd: Vec3;
}
export interface HeliWing {
  /** his slot in the room, our place on him (2, 3, 4; 0: in trail) */
  slot: number;
  pos: number;
  /** off his right (negative: his left), behind him, above him [m] */
  at: { right: number; back: number; up: number };
  /** null: not there any more, or landed */
  lead(): HeliLead | null;
  /** its first step done: until then his velocity is taken up from its own, not from a stop — it braked and fell 60 m behind (28 Dec 2026) */
  begun?: boolean;
}
/** the fastest it holds with him, itself at the most [m/s]; his changes of velocity taken no faster [m/s²]; no lower than this over the ground
 *  there [m]; its nose his way within [m] */
export const WING = { most: 66, self: 72, eases: 5, low: 12, near: 60 } as const;
/** left behind [m] */
export const WING_LOST = 12_000;

/** The places on a leader, a rotor's width clear: his right, his left, further on his right; in trail, one after the other. */
export function heliSlot(pos: number, clear: number, trail = 1): HeliWing["at"] {
  if (pos === 2) return { right: clear, back: clear, up: 3 };
  if (pos === 3) return { right: -clear, back: clear, up: 3 };
  if (pos === 4) return { right: 2 * clear, back: 2 * clear, up: 6 };
  return { right: 0, back: clear * (2 + trail), up: 6 * trail };
}

/** Where its place on him is now: from it, east and north [m]; its height over the flight's reference [m]; his velocity [m/s: east, north, up]. */
export function wingAt(F: HeliFlight, W: HeliWing, L: HeliLead) {
  const g = cartToGeodetic(WGS84_A, WGS84_F, L.p);
  const v = F.localOf(L.v);
  const f = F.localOf(L.fwd);
  const [e, n] = F.offsetTo(g.lat, g.lon);
  // (behind his way, not his nose, once he flies: a helicopter flies aside; hovering, his nose's)
  const s = Math.hypot(v[0], v[1]);
  const k = clamp((s - 3) / 6, 0, 1);
  const flat = Math.hypot(f[0], f[1]) || 1;
  const a = [(f[0] / flat) * (1 - k) + (v[0] / (s || 1)) * k, (f[1] / flat) * (1 - k) + (v[1] / (s || 1)) * k] as const;
  const l = Math.hypot(...a) || 1;
  const [ax, ay] = [a[0] / l, a[1] / l];
  return {
    east: e + ay * W.at.right - ax * W.at.back,
    north: n - ax * W.at.right - ay * W.at.back,
    height: g.h - F.anchor.h + W.at.up,
    v,
    way: Math.atan2(ax, ay),
  };
}
export type WingNow = ReturnType<typeof wingAt>;

/** The flight set to follow him this step: the velocity it is told from — his, whole —, how fast it may close in — as much as leaves it its own
 *  fastest: across his way it cuts the corner —, the height over the ground there. `up`: it is clear of the ground. */
export function wingSet(F: HeliFlight, G: Go, N: WingNow, there: number | null, up: boolean, dt: number, first = false) {
  const s = Math.hypot(N.v[0], N.v[1]);
  const k = up ? Math.min(1, (WING.self - 6) / Math.max(s, 1)) : 0;
  const from = first && up ? F.state.v : F.ref;
  const was = [from[0]!, from[1]!] as const;
  const to = [N.v[0] * k - was[0], N.v[1] * k - was[1]] as const;
  const e = Math.min(1, (WING.eases * dt) / Math.max(Math.hypot(...to), 1e-6));
  const r = [was[0] + to[0] * e, was[1] + to[1] * e] as const;
  F.follow = [r[0], r[1], 0];
  const d = Math.max(Math.hypot(N.east, N.north), 1e-3);
  const along = (r[0] * N.east + r[1] * N.north) / d;
  G.speed = Math.max(Math.sqrt(Math.max(along ** 2 + WING.self ** 2 - r[0] ** 2 - r[1] ** 2, 0)) - along, 4);
  G.hover = Math.max(N.height - (there ?? N.height - WING.low), WING.low);
  // (never there for good: he goes on)
  if (G.phase !== "climb" && G.phase !== "cruise") G.phase = "slow";
}
/** What its guide asks, with his climb, its nose where they go. */
export function wingGuide(F: HeliFlight, g: Guide, N: WingNow): Guide {
  const d = Math.hypot(N.east, N.north);
  const [ve, vn] = [g.east + (F.follow?.[0] ?? 0), g.north + (F.follow?.[1] ?? 0)];
  const s = Math.hypot(ve, vn);
  return {
    ...g,
    heading: d < WING.near ? N.way : s > 6 ? Math.atan2(ve, vn) : g.heading,
    climb: clamp(g.climb + (d < 400 ? N.v[2] : 0), -7, 8),
  };
}
