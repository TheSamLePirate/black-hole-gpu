// The Space Shuttle's launch aborts flown to their runways (docs/PLAN-NAVETTE-HELICOPTERES.md, N6f), on the real controller from the pad to
// the stop: back to Kennedy with an engine lost twenty seconds up, back with its three engines on the crew's word, across the Atlantic.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { fleet } from "../src/fleet";
import { ECAL_SITES, runwayFrame, setWorldRunways, TAL_SITES } from "../src/game/sites";
import { launched } from "./helpers/climb";
import { resetFlights, touchdown } from "./helpers/flight";

setDefaultTimeout(110_000);
afterEach(() => {
  setWorldRunways([]);
  resetFlights();
});

for (const [name, lost, at, mode, site] of [
  ["an engine lost at T+20 s: back to Kennedy by itself", 1, 20, "rtls", "Kennedy"],
  ["three engines, the crew's word at T+2 min 30: back to Kennedy", null, 150, "rtls", "Kennedy"],
  ["an engine lost at T+2 min 40: across the Atlantic by itself", 0, 160, "tal", "Istres"],
] as const)
  test(`${name}: landed, stopped on the runway`, async () => {
    // (the world's runways as the page has them near its eye)
    setWorldRunways(TAL_SITES.map((s) => ({ ...runwayFrame(s, s.len, s.hw), world: { field: s.icao!, measuring: false } })));
    const w = launched();
    const { c } = w;
    await w.at(at);
    if (lost !== null) c.ascentOut(lost);
    else expect(c.ascentAbort(mode)).toContain(site);
    const legs = new Set<string>();
    let cut: { t: number; h: number; v: number; tank: number } | null = null;
    let shut: unknown = null;
    expect(
      await w.on(1500, () => {
        const n = c.ascentNow();
        if (n?.abort) legs.add(n.abort.leg);
        if (n?.abort) expect(n.abort).toMatchObject({ mode });
        if (n?.stage === "coast") cut ??= { t: n.t, h: n.height, v: n.speed, tank: n.tank };
        if (!n && c.entryRun) shut ??= c.entryRun.site?.name;
        return !!c.ourLanded;
      }),
    ).toBe(true);
    const C = cut as unknown as { t: number; h: number; v: number; tank: number };
    const td = touchdown(w.msgs);
    const s = c.entryLog!.summary();
    console.log(
      `    cut ${C.t.toFixed(0)} s, ${(C.h / 1e3).toFixed(0)} km, ${C.v.toFixed(0)} m/s, ${(100 * C.tank).toFixed(1)} % left · ${w.seen.g.toFixed(2)} g · ${(w.seen.q / 1e3).toFixed(0)} kPa · ${td.sink} m/s, ${s.touchdown!.along.toFixed(0)} m past the threshold, ${s.touchdown!.across.toFixed(1)} m off`,
    );
    expect(c.airFlight.failure).toBeNull();
    expect(fleet.stack).toBeNull();
    expect(shut).toContain(site);
    expect([...legs]).toEqual(mode === "rtls" ? ["out", "turn", "back"] : ["out"]);
    // (the return's cut-off 70 km up near Mach 6, its tank nearly dry; the crossing's short of an orbit)
    if (mode === "rtls") {
      expect(C.h).toBeWithin(68e3, 72e3);
      expect(C.v).toBeWithin(1600, 2300);
      expect(C.tank).toBeWithin(0.005, 0.04);
    } else {
      expect(C.h).toBeWithin(103e3, 108e3);
      expect(C.v).toBeWithin(6700, 7200);
    }
    expect(w.seen.g).toBeLessThan(3.05);
    expect(w.seen.q).toBeLessThan(33e3);
    expect(td.sink!).toBeLessThanOrEqual(1.5);
    expect(s.touchdown!.along).toBeWithin(100, 1500);
    expect(Math.abs(s.touchdown!.across)).toBeLessThan(15);
  });

test("two engines lost at T+4 min 10: up on the last one, then the glide to a runway of the coast, landed", async () => {
  setWorldRunways(ECAL_SITES.map((s) => ({ ...runwayFrame(s, s.len, s.hw), world: { field: s.icao!, measuring: false } })));
  const w = launched();
  const { c } = w;
  await w.at(250);
  c.ascentOut();
  c.ascentOut();
  expect(c.ascentNow()!.enginesOut).toEqual([1, 2]);
  let top = 0,
    site: string | undefined;
  expect(
    await w.on(1500, () => {
      const n = c.ascentNow();
      if (n) top = Math.max(top, n.height);
      if (n?.abort) expect(n.abort).toMatchObject({ mode: "contingency", site: null });
      site ??= c.entryRun?.site?.name;
      return !!c.ourLanded || !!c.ejection;
    }),
  ).toBe(true);
  const s = c.entryLog!.summary();
  console.log(
    `    ${site}: ${(top / 1e3).toFixed(0)} km at most, ${w.seen.g.toFixed(2)} g, ${(w.seen.q / 1e3).toFixed(0)} kPa, ${s.touchdown!.along.toFixed(0)} m past the threshold`,
  );
  expect(c.ejection ?? null).toBeNull();
  expect(site).toMatch(/Oceana/);
  expect(c.airFlight.failure).toBeNull();
  // (its limit 3.8 g: the pull-up out of so steep a fall is the hardest of its flights)
  expect(w.seen.g).toBeLessThan(3.65);
  expect(s.touchdown!.along).toBeWithin(100, 1500);
  expect(Math.abs(s.touchdown!.across)).toBeLessThan(15);
});
