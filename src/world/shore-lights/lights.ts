// The shore's lights on the sea by night (Sam, 29 Dec 2026: « les lumieres de la ville sur l'eau la nuit »;
// docs/PLAN-MER-PROCHE-AAA.md MP13): the ring of directions the image's lights are gathered in, on the CPU — shaders/shore-lights.wgsl
// computes the same —, and the frame's figures. Pure.

import type { GlintSea } from "../lighthouses/glints";
import { unitLuminance } from "../lighthouses/lamps";

type V3 = [number, number, number];

/** the ring's directions (0.088° each), its levels, each half as fine as the one before */
export const RING_BINS = 4096;
export const RING_LEVELS = 7;
/** the ships' lamps told at most */
export const MAX_SHIP_LAMPS = 64;
/** the eye over the sea [m]: under the first the ring holds whole, past the second no longer (its lights then lie all the way down the image, not
 *  along the horizon) */
export const RING_HEIGHT: readonly [number, number] = [150, 400];

/** the sea under the eye and its compass, on the camera's axes */
export interface ShoreSea extends GlintSea {
  north: V3;
  east: V3;
  /** how much of the lights is mirrored (0 … 1) */
  share: number;
}
/** a ship's lamp: where, from the view's origin on the camera's axes [m], its colour (its luminance 1), its strength [cd] */
export interface ShipLamp {
  at: readonly number[];
  rgb: V3;
  cd: number;
}

/** How much of the lights the sea shows: none while the Sun is up, whole once the lamps are (−6°); none from high over it. */
export function shoreShare(sunAlt: number, height: number): number {
  const s = (a: number, b: number, x: number) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  };
  return (1 - s(-6, -1, sunAlt)) * (1 - s(RING_HEIGHT[0], RING_HEIGHT[1], height)) * s(0.5, 1, height);
}

/** The north and the east at the eye on the camera's axes, square to its up. */
export function compass(latDeg: number, lonDeg: number, up: V3, toCam: (v: V3) => V3): { north: V3; east: V3 } {
  const la = (latDeg * Math.PI) / 180,
    lo = (lonDeg * Math.PI) / 180;
  const n = toCam([-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)]);
  const along = n[0] * up[0] + n[1] * up[1] + n[2] * up[2];
  const q = n.map((c, k) => c - along * up[k]!) as V3,
    l = Math.hypot(...q);
  const north = q.map((c) => c / l) as V3;
  const e = toCam([-Math.sin(lo), Math.cos(lo), 0]),
    side = e[0] * up[0] + e[1] * up[1] + e[2] * up[2],
    f = e.map((c, k) => c - side * up[k]!) as V3,
    m = Math.hypot(...f);
  return { north, east: f.map((c) => c / m) as V3 };
}

/** where a level begins in the ring (two depths of BINS >> level each) */
export const ringLevelAt = (level: number) => 2 * (2 * RING_BINS - ((2 * RING_BINS) >> level));
/** the ring's bins, all levels */
export const RING_SIZE = ringLevelAt(RING_LEVELS - 1) + 2 * (RING_BINS >> (RING_LEVELS - 1));

/** What a ship's lamps are worth [cd]: COLREG's ranges — a masthead light seen from 6 nautical miles over 50 m, 5 under; the sides' and
 *  the stern's from 3 and 2 — (annex I, § 8: 94, 52, 12, 4.3 cd). `size`: shiptypes.ts shipLights' own. */
export function shipLampCd(size: number): number {
  return size >= 2 ? 94 : size >= 1.8 ? 12 : size >= 1.5 ? 12 : 4.3;
}
/** the overlay's marks that are afloat: a ship of the traffic (seatraffic.ts), a carrier (carriers.ts) */
const AFLOAT = /^(ais|cv):/;
/** The lamps of what floats, from the overlay's marks: the ones that light the eye the most, MAX_SHIP_LAMPS of them. */
export function shipLampsOf(
  marks: readonly { id: string; lights: readonly { at: readonly number[]; colour: string; on: boolean; size: number }[] }[],
): ShipLamp[] {
  const out: (ShipLamp & { e: number })[] = [];
  for (const m of marks) {
    if (!AFLOAT.test(m.id)) continue;
    for (const l of m.lights) {
      if (!l.on) continue;
      const c = (l.colour.match(/[\d.]+/g) ?? []).slice(0, 3).map((x) => (Number(x) / 255) ** 2.2);
      const cd = shipLampCd(l.size);
      out.push({ at: l.at, rgb: unitLuminance(c), cd, e: cd / Math.max(l.at[0]! ** 2 + l.at[1]! ** 2 + l.at[2]! ** 2, 1) });
    }
  }
  return out
    .sort((a, b) => b.e - a.e)
    .slice(0, MAX_SHIP_LAMPS)
    .map(({ at, rgb, cd }) => ({ at, rgb, cd }));
}
