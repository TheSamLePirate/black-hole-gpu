import { expect, test } from "bun:test";
import { SCAN_LABELS_MAX, scanLabelClass, scanLabels } from "../src/scanner/labels";
import type { ScanView } from "../src/scanner/state";

// PLAN-SCANNER-AAA SC5 — the ident labels (scanner/labels.ts): which marks the scan has reached, their look as the fronts pass, their
// class, the nearest SCAN_LABELS_MAX.

const view = (o: Partial<ScanView>): ScanView => ({ mode: "ident", wave: null, held: 0, heldPhase: null, active: true, ...o });
const marks = [
  { id: "a1", dist: 900, label: "AFR123", seen: 1 },
  { id: "sea:9", dist: 4000, label: "CMA CGM", seen: 1 },
  { id: "gis:p", dist: 12_000, label: "Pylône", seen: 1 },
  { id: "a2", dist: 20_000, label: "EZY42", seen: 0 },
];

test("the classes by the id's prefix: a ship, a map's object, else an aircraft", () => {
  expect(scanLabelClass("sea:1")).toBe("ship");
  expect(scanLabelClass("gis:x")).toBe("object");
  expect(scanLabelClass("4ca7b1")).toBe("aircraft");
});

test("the pulse's labels: those its front passed, the front's flash on the one it reaches, faded at its end; none for another mode", () => {
  const f = { waveR: 5000, waveWidth: 150, heldR: 0 };
  const l = scanLabels(marks, view({ wave: { k: 0.4, mode: "ident" } }), f);
  expect(l.map((x) => x.id)).toEqual(["a1", "sea:9"]);
  expect(l.map((x) => x.cls)).toEqual(["aircraft", "ship"]);
  expect(l[0]!.alpha).toBe(1);
  // (the front just past the ship: it flashes; the aircraft passed long ago: no more)
  expect(l[1]!.flash).toBeGreaterThan(0.1);
  expect(l[0]!.flash).toBeLessThan(1e-3);
  // (the pulse's end: half-faded at k 0.91, gone at 1)
  expect(scanLabels(marks, view({ wave: { k: 0.91, mode: "ident" } }), f)[0]!.alpha).toBeCloseTo(0.5, 6);
  expect(scanLabels(marks, view({ wave: { k: 1, mode: "ident" } }), f)).toEqual([]);
  // (a pulse of another mode, no held scan: nothing)
  expect(scanLabels(marks, view({ wave: { k: 0.4, mode: "topo" } }), f)).toEqual([]);
});

test("the held scan's labels: within its front easing in, all held but the hidden, dissolved with its level; none in another mode", () => {
  const f = { waveR: 0, waveWidth: 4, heldR: 2000 };
  expect(scanLabels(marks, view({ held: 0.4, heldPhase: "in" }), f).map((x) => x.id)).toEqual(["a1"]);
  const on = scanLabels(marks, view({ held: 1, heldPhase: "on" }), { ...f, heldR: 1e9 });
  expect(on.map((x) => x.id)).toEqual(["a1", "sea:9", "gis:p"]); // (a2 hidden behind the scene)
  const out = scanLabels(marks, view({ held: 0.3, heldPhase: "out" }), { ...f, heldR: 1e9 });
  expect(out[0]!.alpha).toBeCloseTo(0.3, 9);
  expect(scanLabels(marks, view({ held: 1, heldPhase: "on", mode: "load" }), { ...f, heldR: 1e9 })).toEqual([]);
  // (half-hidden: half its look)
  expect(scanLabels([{ ...marks[0]!, seen: 0.5 }], view({ held: 1, heldPhase: "on" }), f)[0]!.alpha).toBe(0.5);
});

test("the nearest SCAN_LABELS_MAX, nearest first", () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, dist: 1000 * (30 - i), label: `X${i}`, seen: 1 }));
  const l = scanLabels(many, view({ held: 1, heldPhase: "on" }), { waveR: 0, waveWidth: 4, heldR: 1e9 });
  expect(l.length).toBe(SCAN_LABELS_MAX);
  expect(l[0]!.dist).toBe(1000);
  expect(l.every((x, i) => i === 0 || x.dist >= l[i - 1]!.dist)).toBe(true);
});
