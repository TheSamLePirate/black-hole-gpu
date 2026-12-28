import { expect, test } from "bun:test";
import { CANIGOU, ETOILE, GARDE, MISTRAL_AIR, STD_AIR, canigouSeen, crossingOn } from "./e2e/lib/canigou-marseille";

test("the Canigou from Notre-Dame-de-la-Garde: under the sea's horizon geometrically, over it once lifted by the game's air", () => {
  const std = canigouSeen(GARDE, STD_AIR);
  expect(std.distKm).toBeGreaterThan(252);
  expect(std.distKm).toBeLessThan(254);
  expect(std.az).toBeGreaterThan(251);
  expect(std.az).toBeLessThan(251.7);
  // (geometry alone: the summit ~8′ under the horizon; the standard air's lift, k ≈ 0.16, raises it just over)
  expect(std.marginGeoArcmin).toBeLessThan(-7);
  expect(std.marginArcmin).toBeGreaterThan(0);
  expect(std.k).toBeGreaterThan(0.13);
  expect(std.k).toBeLessThan(0.2);
  // (the colder, drier air after the mistral bends more: more of the massif over the sea)
  const mis = canigouSeen(GARDE, MISTRAL_AIR);
  expect(mis.liftM).toBeGreaterThan(std.liftM);
  expect(mis.aboveM).toBeGreaterThan(std.aboveM);
  // (from the Étoile, 670 m, the summit stands over the horizon even without the air)
  expect(canigouSeen(ETOILE, STD_AIR).marginGeoArcmin).toBeGreaterThan(0);
});

test("the Sun sets behind the summit twice a year: 10 February and 31 October 2027 from the Garde", () => {
  const seen = canigouSeen(GARDE, MISTRAL_AIR);
  // (the azimuth's offset changes sign over those nights — about 0.46° a day —, the best night within the disc's radius;
  // the whole year's scan, alignments(), takes seconds: e2e only)
  const dAz = (day: string) => crossingOn(day, GARDE, MISTRAL_AIR, CANIGOU, seen)!.dAz;
  for (const [best, other] of [
    ["2027-02-10", "2027-02-11"],
    ["2027-10-31", "2027-10-30"],
  ] as const) {
    expect(Math.sign(dAz(best))).not.toBe(Math.sign(dAz(other)));
    expect(Math.abs(dAz(best))).toBeLessThan(Math.abs(dAz(other)));
    expect(Math.abs(dAz(best))).toBeLessThan(0.27);
  }
  // (the shots before the alignment: the Sun higher, earlier, the same day)
  const before = crossingOn("2027-02-10", GARDE, MISTRAL_AIR, CANIGOU, seen, 0.5)!;
  const at = crossingOn("2027-02-10", GARDE, MISTRAL_AIR, CANIGOU, seen, 0)!;
  expect(before.ms).toBeLessThan(at.ms);
  expect(Math.abs(at.sunAppAlt - seen.appAlt)).toBeLessThan(0.01);
}, 30_000);
