// V1 of docs/PLAN-GIS-VIEWER-AAA.md §10 — the GIS in flight: each layer's ✈ (drawn with a craft or not), read by `shown()` only
// while a craft flies, kept with the project.

import { expect, test } from "bun:test";

test("a layer's ✈: hidden in flight only, its group's for its layers, kept across a reload", async () => {
  const { GisService } = await import("../src/gis/service");
  const { memoryStore } = await import("../src/gis/store");
  const store = memoryStore();
  const g = new GisService(store, null);
  g.setDraw("line");
  g.drawAdd(45.9, 6.85);
  g.drawAdd(45.91, 6.86);
  g.drawFinish();
  g.setDraw(null);
  expect(g.shown("sketch/g")).toBe(true);
  expect(g.setLayerFlight("sketch/g", false)).toBe(true);
  expect(g.shown("sketch/g")).toBe(true); // (free camera: the ✈ reads nothing)
  const rev = g.rev;
  g.setFlying(true);
  expect(g.rev).toBeGreaterThan(rev);
  expect(g.shown("sketch/g")).toBe(false);
  g.setLayerFlight("sketch/g", true);
  expect(g.shown("sketch/g")).toBe(true);
  g.setLayerFlight("sketch/g", false);
  g.setFlying(false);
  expect(g.shown("sketch/g")).toBe(true);
  expect(g.setLayerFlight("nope", false)).toBe(false);
  await g.flush();
  const g2 = new GisService(store, null);
  await g2.load();
  expect(g2.layers.get("sketch/g")?.flight).toBe(false);
  g2.setFlying(true);
  expect(g2.shown("sketch/g")).toBe(false);
});
