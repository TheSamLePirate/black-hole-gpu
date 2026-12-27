// A world runway's level never measured again under the wheels (src/world/runways3d.ts `runwaysHeldFor`, src/controller/netcraft.ts
// `movingAt`): the Shuttle's gear broke at White Sands, 26 Dec 2026, the strip brought 18 m down as it touched — the relief's finer tiles
// come during its final. On the real field (assets/runways/v1), with a relief that changes as those tiles do.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { movingAt } from "../src/controller/netcraft";
import { runwayGrade, setWorldRunways, type RunwayFrame } from "../src/game/sites";
import { geodeticNormal, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { setGroundHeights } from "../src/system/our-surface";
import { loadTile } from "../src/world/runways";
import { HELD, overRunway, runwaysHeldFor, worldRunwaysNow, worldRunwaysUpdate } from "../src/world/runways3d";
import { overPlace, resetFlights } from "./helpers/flight";

const real = globalThis.fetch;
const KHMN = { lat: 32.8462, lon: -106.125 };
beforeAll(async () => {
  globalThis.fetch = (async (u: string) => new Response(readFileSync(`assets/${u}`, "utf8"))) as unknown as typeof fetch;
  await loadTile("6_-22");
  await loadTile("9_0");
  globalThis.fetch = real;
});
afterAll(() => {
  globalThis.fetch = real;
  runwaysHeldFor(null);
  setGroundHeights("earth", null);
  setWorldRunways([]);
  resetFlights();
});

const strip = () => worldRunwaysNow().find((r) => r.world!.field === "KHMN" && r.site.des?.[0] === "07") as RunwayFrame;
const on = (f: RunwayFrame, along: number, across: number, up: number) =>
  [0, 1, 2].map((i) => f.origin[i]! + f.along[i]! * along + f.across[i]! * across + f.p[i]! * (f.elev - 24 + up));

/** the ground's direction `a` metres down a strip (geodetic, as a relief is asked) */
const unitAt = (f: RunwayFrame, a: number) =>
  geodeticNormal(WGS84_A, WGS84_F, f.origin.map((v, i) => v + f.along[i]! * a) as [number, number, number]);

test("held from the short final to the stop, a craft aside of it, over it or far from it letting it go", () => {
  setGroundHeights("earth", () => 1230);
  worldRunwaysUpdate(KHMN.lat, KHMN.lon, 1000, true);
  const f = strip();
  expect(f.len).toBeGreaterThan(3500);
  for (const [along, across, up, held] of [
    [-1500, 0, 60, true],
    [500, 5, 3, true],
    [f.len + 1000, -20, 20, true],
    [-HELD.along - 500, 0, 60, false],
    [500, f.halfWidth + HELD.across + 50, 3, false],
    [500, 0, HELD.over + 60, false],
  ] as const)
    expect([along, across, up, overRunway(f, on(f, along, across, up))]).toEqual([along, across, up, held]);
});

test("the finer relief come during the final: the strip stays under the craft, and is measured once it has gone", () => {
  let down = false;
  setGroundHeights("earth", () => (down ? 1210 : 1230));
  let landing = true;
  runwaysHeldFor(() => (landing ? on(strip(), 500, 0, 3) : null));
  const before = strip().elev;
  const cross = () => worldRunwaysNow().filter((r) => r.world!.field === "KHMN" && r !== strip());
  expect(cross().length).toBeGreaterThan(1);
  down = true;
  worldRunwaysUpdate(KHMN.lat, KHMN.lon, 7000);
  expect(strip().elev).toBe(before);
  worldRunwaysUpdate(KHMN.lat, KHMN.lon, 27_000);
  expect(strip().elev).toBe(before);
  // (its other strips cross it: held with it; the airfields about it are not — the witness that the relief did move)
  for (const r of cross()) expect(r.elev).toBeCloseTo(before, 0);
  expect(worldRunwaysNow().some((r) => r.world!.field !== "KHMN" && r.elev < before - 15)).toBe(true);
  landing = false;
  worldRunwaysUpdate(KHMN.lat, KHMN.lon, 27_100);
  expect(strip().elev).toBeCloseTo(before - 20, 0);
});

test("strips that cross share one level, no step where they do; two pairs three kilometres apart keep their own", () => {
  // (a ground that rises 1 % to the north: each strip's own median metres from the others')
  runwaysHeldFor(null);
  const lay = (icao: string, lat: number, lon: number, now: number) => {
    setGroundHeights("earth", (q) => {
      const g = runwayGrade(q);
      const h = 300 + ((Math.asin(q[2]) * 180) / Math.PI - lat) * 1110;
      return h + (g.elev - 24 - h) * g.level;
    });
    worldRunwaysUpdate(lat, lon, now, true);
    return worldRunwaysNow().filter((r) => r.world!.field === icao);
  };
  const cross = lay("KHMN", KHMN.lat, KHMN.lon, 60_000);
  expect(cross.length).toBeGreaterThan(2);
  expect(new Set(cross.map((r) => r.elev)).size).toBe(1);
  // (all along the 07, its ground is one: it stepped 15 m where the others cross it)
  const f = strip();
  for (let a = 0; a <= f.len; a += 50) expect(runwayGrade(unitAt(f, a)).elev).toBe(f.elev);
  const cdg = lay("LFPG", 49.0097, 2.5479, 90_000);
  expect(cdg.length).toBeGreaterThan(3);
  const levels = cdg.map((r) => [r.site.des!.join("/"), r.elev] as const);
  const of = (d: string) => levels.find(([x]) => x.startsWith(d))![1];
  expect(of("08L")).toBe(of("08R"));
  expect(of("09L")).toBe(of("09R"));
  expect(Math.abs(of("08L") - of("09L"))).toBeGreaterThan(10);
});

test("the flown craft holds the strip it comes down to, not one it is parked by", () => {
  setGroundHeights("earth", () => 1230);
  worldRunwaysUpdate(KHMN.lat, KHMN.lon, 200_000, true);
  const f = strip();
  const { c } = overPlace("earth", KHMN.lat, KHMN.lon, 0.04, false, "f35");
  expect(overRunway(f, movingAt(c)!)).toBe(true);
  c.ourLanded = { body: "earth" } as typeof c.ourLanded;
  expect(movingAt(c)).toBeNull();
  c.rolling = { body: "earth" };
  expect(overRunway(f, movingAt(c)!)).toBe(true);
  resetFlights();
  expect(overRunway(f, movingAt(overPlace("earth", KHMN.lat + 0.2, KHMN.lon, 0.04, false, "f35").c)!)).toBe(false);
});
