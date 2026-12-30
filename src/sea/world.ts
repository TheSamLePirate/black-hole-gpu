// A world with a sea the near sea can lie on (docs/PLAN-MER-EDMUNDS-AAA.md §2): its figure, its ground and bed, its sea's level — all the near sea asks
// of a planet. The Earth's reads its tiles, its shoreline, its tide (renderer.ts); Edmunds's is its relief alone, whose bed is known everywhere.
// Nothing of one world's is asked with another's places: the Earth's maps answer Edmunds's coordinates as if they were its own.
import { edmundsSample } from "../terrain";
import type { CoastSource } from "./near-coast";

export interface SeaWorld {
  id: "earth" | "edmunds";
  /** its figure: the equator's radius [m], the flattening */
  a: number;
  f: number;
  /** its sea's level now over the mean one [m] */
  tide(): number;
  /** its sea is drawn as its ground at the level 0, no mark of water on it */
  flat: boolean;
  source: CoastSource;
}

/** what stands so high over Edmunds's sea is land [m]: its relief is a formula, no survey's noise — a flat shore's edge lies where it says */
const EXACT_DRY_M = 0.01;

/** Edmunds, a sphere of radius `a` [m]; its places [rad] on its own axes. */
export function edmundsWorld(a: number): SeaWorld {
  const land = (lat: number, lon: number) => {
    const c = Math.cos(lat),
      s = edmundsSample([c * Math.cos(lon), c * Math.sin(lon), Math.sin(lat)], a, 2);
    return s.depth > 0 ? -s.depth : s.h;
  };
  return {
    id: "edmunds",
    a,
    f: 0,
    tide: () => 0,
    flat: true,
    source: { land, tidal: () => true, dry: EXACT_DRY_M, depth: () => ({ depth: 0, sure: 0 }) },
  };
}
