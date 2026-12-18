import { expect, test } from "bun:test";
import type { ScanView } from "../src/scanner/state";
import { scanStripModel } from "../src/ui/scanstrip";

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
