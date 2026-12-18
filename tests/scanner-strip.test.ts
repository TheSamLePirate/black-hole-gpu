import { expect, test } from "bun:test";
import type { ScanView } from "../src/scanner/state";
import { ScanLoadRate, scanStripModel } from "../src/ui/scanstrip";

// PLAN-SCANNER-AAA SC7 — the scanner's strip (ui/scanstrip.ts): shown while the scan shows, the held scan's mode over the pulse's,
// the load mode's tiles counted.

const view = (o: Partial<ScanView>): ScanView => ({ mode: "structure", wave: null, held: 0, heldPhase: null, active: true, ...o });

test("none while the scan is off", () => {
  expect(scanStripModel(null, null)).toBeNull();
  expect(scanStripModel(view({ active: false }), null)).toBeNull();
});

test("the pulse's mode while only it shows; the held scan's while it shows", () => {
  expect(scanStripModel(view({ wave: { k: 0.3, mode: "topo" } }), null)).toMatchObject({ mode: "topo", how: "pulse" });
  expect(scanStripModel(view({ mode: "ident", held: 0.5, heldPhase: "in", wave: { k: 0.3, mode: "topo" } }), null)).toMatchObject({
    mode: "ident",
    how: "held",
  });
});

test("the load mode's legend: its five states, their tiles counted (none: 0)", () => {
  const m = scanStripModel(view({ mode: "load", held: 1, heldPhase: "on" }), { fine: 120, coarse: 4, waiting: 3, inFlight: 2, failed: 1 })!;
  expect(m.legend.map((i) => i.count)).toEqual([120, 4, 3, 2, 1]);
  expect(m.legend.every((i) => i.colour?.startsWith("rgb("))).toBe(true);
  expect(scanStripModel(view({ mode: "load", held: 1, heldPhase: "on" }), null)!.legend.map((i) => i.count)).toEqual([0, 0, 0, 0, 0]);
});

test("each mode its legend", () => {
  for (const mode of ["structure", "topo", "ident", "space"] as const) {
    const m = scanStripModel(view({ mode, held: 1, heldPhase: "on" }), null)!;
    expect(m.legend.length).toBeGreaterThan(2);
    expect(m.legend.every((i) => i.count === undefined)).toBe(true);
  }
});

test("the strip's facts: the load's cells, forest, sources, rate and time; the relief's ground; the hole's outlines in the legend", () => {
  const load = scanStripModel(view({ mode: "load", held: 1, heldPhase: "on" }), null, {
    cells: { resident: 12, wanted: 14 },
    forest: { status: "ready", trees: 3400 },
    sources: ["IGN", "Mapterhorn"],
    rate: 4.25,
    etaS: 7.2,
  })!;
  expect(load.facts.length).toBe(5);
  expect(load.facts[0]).toContain("12/14");
  expect(load.facts[2]).toContain("IGN · Mapterhorn");
  expect(load.facts[3]).toContain("4.3");
  expect(load.facts[4]).toContain("8 s");
  expect(scanStripModel(view({ mode: "load", held: 1, heldPhase: "on" }), null, { etaS: 0 })!.facts).toEqual([expect.any(String)]);
  const topo = scanStripModel(view({ mode: "topo", held: 1, heldPhase: "on" }), null, { ground: "12 m", craft: "486 m" })!;
  expect(topo.facts.join(" ")).toContain("12 m");
  expect(topo.facts.join(" ")).toContain("486 m");
  const n = scanStripModel(view({ mode: "space", held: 1, heldPhase: "on" }), null)!.legend.length;
  expect(scanStripModel(view({ mode: "space", held: 1, heldPhase: "on" }), null, { hole: true })!.legend.length).toBe(n + 3);
  expect(scanStripModel(view({ mode: "space", held: 1, heldPhase: "on" }), null, { field: true })!.legend.length).toBe(n + 1);
  // (SC6: the orbit's figures, the HUD's; an unbound path has no apoapsis, dτ/dt only near the hole)
  const orbit = { speed: "7671 m/s", pe: "396 km", ap: null, dtau: 0.96284 };
  const sp = scanStripModel(view({ mode: "space", held: 1, heldPhase: "on" }), null, { orbit })!.facts;
  expect(sp).toEqual(["speed 7671 m/s", "periapsis 396 km", "dτ/dt 0.9628"]);
  expect(scanStripModel(view({ mode: "topo", held: 1, heldPhase: "on" }), null, { orbit })!.facts).toEqual([]);
});

test("the tiles' rate: drawn tiles over time, smoothed; the time left at that rate; none known before a rate", () => {
  const r = new ScanLoadRate();
  expect(r.update(0, 50, 0)).toEqual({ rate: 0, etaS: null });
  let o = { rate: 0, etaS: null as number | null };
  for (let t = 1; t <= 30; t++) o = r.update(t * 5, 50, t * 1000);
  expect(o.rate).toBeGreaterThan(4);
  expect(o.rate).toBeLessThan(5.01);
  expect(o.etaS!).toBeCloseTo(50 / o.rate, 9);
  expect(r.update(150, 0, 31_000).etaS).toBe(0);
});
