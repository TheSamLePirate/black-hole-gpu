import { expect, test } from "bun:test";
import { SCAN_LABELS_MAX, scanLabelClass, scanLabels, scanModeAlpha } from "../src/scanner/labels";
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
  expect(scanLabelClass("lh:w282723238")).toBe("lighthouse");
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

test("each mark its mode (a summit the relief's, ident by default), its class given; the radar's own first, tagged", () => {
  const f = { waveR: 0, waveWidth: 10, heldR: 1e9 };
  const m = [
    { id: "scan:summit:0", dist: 8000, label: "▲ 1 234 m", seen: 1, cls: "summit" as const, mode: "topo" as const },
    { id: "a1", dist: 900, label: "AFR123", seen: 1 },
    { id: "a9", dist: 30_000, label: "BAW9", seen: 1, tag: "lock" as const },
    { id: "scan:building:7", dist: 400, label: "↕ 36 m", seen: 1, cls: "building" as const },
  ];
  const ident = scanLabels(m, view({ mode: "ident", held: 1, heldPhase: "on" }), f);
  expect(ident.map((x) => x.id)).toEqual(["a9", "scan:building:7", "a1"]);
  expect(ident[0]!.tag).toBe("lock");
  expect(ident[1]!.cls).toBe("building");
  const topo = scanLabels(m, view({ mode: "topo", held: 1, heldPhase: "on" }), f);
  expect(topo.map((x) => [x.id, x.cls])).toEqual([["scan:summit:0", "summit"]]);
});

test("a mode's presence: its pulse's, faded at its end, or its held scan's level; another mode's none", () => {
  expect(scanModeAlpha(view({ wave: { k: 0.3, mode: "structure" } }), "structure")).toBe(1);
  expect(scanModeAlpha(view({ wave: { k: 0.99, mode: "structure" } }), "structure")).toBeLessThan(0.05);
  expect(scanModeAlpha(view({ mode: "structure", held: 0.4, heldPhase: "in" }), "structure")).toBeCloseTo(0.4, 9);
  expect(scanModeAlpha(view({ mode: "topo", held: 1, heldPhase: "on" }), "structure")).toBe(0);
});
