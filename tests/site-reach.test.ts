import { afterEach, expect, test } from "bun:test";
import { STALL_MACH } from "../src/aero";
import { CAPSULE, DESCENT_REACH, PLANE_REACH, siteReach } from "../src/entry";
import { shownHeight } from "../src/ui/hud/model";
import { resetFlights } from "./helpers/flight";

// One reach for a landing site, whoever says it (the flight computer's list, the entry's plan, the powered descent), and one height near a
// ground, whichever instrument shows it (the guides' findings, 29 Dec 2026).

afterEach(resetFlights);

test("a site's reach: the entry's own figure in the air, the powered descent's without", () => {
  expect(siteReach("lander", true)).toBe(CAPSULE.reach);
  expect(siteReach("ranger", true)).toBe(PLANE_REACH.ranger);
  expect(siteReach("shuttle", true)).toBe(PLANE_REACH.shuttle);
  for (const v of ["lander", "ranger", "shuttle"] as const) expect(siteReach(v, false)).toBe(DESCENT_REACH);
  // (Tranquility, 147.8 km aside of the Lander's track: out of it)
  expect(siteReach("lander", false)).toBeLessThan(147.8e3);
});

type Shown = Parameters<typeof shownHeight>[0];
const over = (vessel: string, altKm: number, alt: number | null) =>
  shownHeight({
    vessel,
    status: { altKm, kerr: null },
    surface: alt === null ? null : { alt },
  } as unknown as Shown);

test("near a ground, a spacecraft's height is over the ground and says so; far from it, over the body", () => {
  expect(over("ranger", -0.6, 1300)).toEqual({ m: 1300, ground: true });
  expect(over("ranger", 400, 400_000)).toEqual({ m: 400_000, ground: false });
  expect(over("ranger", 12, null).ground).toBe(false);
  // (a giant's clouds: no ground under them)
  expect(over("ranger", 12, Number.POSITIVE_INFINITY)).toEqual({ m: 12_000, ground: false });
  // (an aeroplane's stays its altitude)
  expect(over("a320", 11, 9500)).toEqual({ m: 11_000, ground: false });
});

test("the stall's alarm keeps out of the entry: its hand-over is past the fastest a stall is told", () => {
  // (the hand-over: 2.5, controller/piloting.ts)
  expect(STALL_MACH).toBeLessThan(2.5);
  // (and over what the F-35, the fastest of the aeroplanes, flies)
  expect(STALL_MACH).toBeGreaterThan(1.7);
});
