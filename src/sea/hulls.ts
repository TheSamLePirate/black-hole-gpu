// Each craft as the water sees it (docs/PLAN-CE-QUI-FLOTTE.md): its length and beam on the water, its waterplane — what bears it —, how long
// it stays up, what it takes as it comes down. Their reference point is their belly (gear.ts): the lowest of the hull.
import type { Hull } from "./float";

const SEA_WATER = 1025;

interface Shape {
  len: number;
  beam: number;
  /** the area that bears it: the hull's planform, and the wing's where it lies on the water [m²]; how full it is under that */
  area: number;
  full: number;
  /** minutes afloat (none: a tight hull) */
  minutes?: number;
  skim: number;
  rub: number;
  trim: number;
  sink: number;
  along: number;
  bank: number;
}

/**
 * The Ranger and the Lander: pressure hulls — the film sets them down on Miller's sea. The A320 : US Airways 1549 (NTSB AAR-10/03) met the
 * Hudson at 3.8 m/s down and 64 m/s, its tail opened, and it stayed up long enough for everyone to get out — its time here, and every figure
 * of the F-35 and of the Shuttle (its crew's way out was the parachute: no ditching was held survivable), ESTIMATES.
 */
const SHAPES: Record<string, Shape> = {
  ranger: { len: 14, beam: 8, area: 91, full: 0.7, skim: 900, rub: 2, trim: 0.15, sink: 6, along: 110, bank: 0.3 },
  lander: { len: 20, beam: 15, area: 304, full: 0.8, skim: 200, rub: 2, trim: 0.06, sink: 6, along: 50, bank: 0.35 },
  a320: { len: 34, beam: 20, area: 230, full: 0.4, minutes: 25, skim: 170, rub: 1, trim: 0.05, sink: 4, along: 82, bank: 0.1 },
  f35: { len: 14, beam: 8, area: 65, full: 0.5, minutes: 3, skim: 120, rub: 1.5, trim: 0.05, sink: 3, along: 75, bank: 0.12 },
  shuttle: { len: 32, beam: 18, area: 300, full: 0.5, minutes: 4, skim: 190, rub: 1, trim: 0.05, sink: 3, along: 95, bank: 0.1 },
};

/** The hull a craft of `mass` [kg] is on the water; null: none that floats is known of it. */
export function hullOf(id: string, mass: number): Hull | null {
  const S = SHAPES[id];
  if (!S) return null;
  const { len, beam, skim, rub, trim, sink, along, bank } = S;
  const draught = mass / (SEA_WATER * S.area * S.full);
  return { len, beam, draught, foot: 0, afloat: (S.minutes ?? Infinity) * 60, skim, rub, trim, sink, along, bank };
}
/** once broken it goes down in so long [s] */
export const BROKEN_S = 40;
