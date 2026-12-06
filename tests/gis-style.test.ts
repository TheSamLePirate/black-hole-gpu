// E2 of docs/PLAN-GIS-VIEWER-AAA.md §10: a vector layer's look (src/gis/style.ts) and the service giving every reader the features
// as styled and filtered (shownFeatures, pick, search), kept with the project.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { GisFeature } from "../src/gis/model";
import { GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";
import { CLASS_COLOURS, cleanStyle, colourBy, legendOf, passes, styled, toHex, withAlpha } from "../src/gis/style";

const realLocation = (globalThis as { location?: unknown }).location;
beforeAll(() => {
  (globalThis as { location?: unknown }).location = { protocol: "http:", hostname: "localhost", host: "localhost:3000" };
});
afterAll(() => {
  (globalThis as { location?: unknown }).location = realLocation;
});

const feat = (props: Record<string, string>, name = ""): GisFeature =>
  ({ id: `l/x#${name}`, layerId: "l/x", name, props, geom: { type: "Point", c: [6, 45] }, style: {}, box: null }) as unknown as GisFeature;

describe("style.ts", () => {
  test("filters: numbers as numbers, text, contains", () => {
    const f = feat({ pop: "1200", kind: "Refuge" });
    expect(passes(f, { field: "pop", op: ">", value: "1000" })).toBe(true);
    expect(passes(f, { field: "pop", op: "<", value: "999,5" })).toBe(false);
    expect(passes(f, { field: "pop", op: "=", value: "1200.0" })).toBe(true);
    expect(passes(f, { field: "kind", op: "=", value: "refuge" })).toBe(true);
    expect(passes(f, { field: "kind", op: "contains", value: "fug" })).toBe(true);
    expect(passes(f, { field: "kind", op: "!contains", value: "fug" })).toBe(false);
    // (a text compared by < is not kept; an absent attribute is not equal)
    expect(passes(f, { field: "kind", op: "<", value: "5" })).toBe(false);
    expect(passes(f, { field: "nope", op: "=", value: "x" })).toBe(false);
    expect(passes(f, { field: "nope", op: "!=", value: "x" })).toBe(true);
  });
  test("classes by frequency, the ramp over the range", () => {
    const fs = [feat({ k: "b" }, "1"), feat({ k: "a" }, "2"), feat({ k: "b" }, "3"), feat({ v: "10" }, "4"), feat({ v: "30" }, "5")];
    const C = legendOf(fs, { field: "k", mode: "classes" });
    expect(C.classes.map((c) => [c.value, c.count])).toEqual([
      ["b", 2],
      ["a", 1],
    ]);
    expect(colourBy(fs[0]!, C)).toBe(CLASS_COLOURS[0]!);
    expect(colourBy(fs[3]!, C)).toBeNull();
    const R = legendOf(fs, { field: "v", mode: "ramp" });
    expect([R.min, R.max]).toEqual([10, 30]);
    expect(colourBy(fs[3]!, R)).not.toBe(colourBy(fs[4]!, R));
  });
  test("a style laid over a feature's own; colours with an opacity; a style checked", () => {
    const f = feat({ name: "Refuge", alt: "2100" }, "Refuge");
    const s = styled(f, { line: "#ff0000", lineWidth: 5, fill: "#00ff00", fillOpacity: 0.25, pointSize: 9, label: "alt" }, null);
    expect(s.line).toBe("#ff0000");
    expect(s.lineWidth).toBe(5);
    expect(s.fill).toBe("rgba(0, 255, 0, 0.25)");
    expect(s.pointSize).toBe(9);
    expect(s.label).toBe("2100");
    expect(withAlpha("#abc", 0.5)).toBe("rgba(170, 187, 204, 0.5)");
    expect(withAlpha("rgba(1, 2, 3, 0.9)", 0.1)).toBe("rgba(1, 2, 3, 0.1)");
    expect(toHex("rgba(255, 0, 16, 0.4)")).toBe("#ff0010");
    expect(cleanStyle({ lineWidth: 999, pointSize: -3, evil: "x", filter: { field: "a", op: "DROP", value: "1" } })).toEqual({
      lineWidth: 24,
      pointSize: 1,
    });
  });
});

describe("the service", () => {
  const GJ = JSON.stringify({
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { name: "A", pop: 50, kind: "x" }, geometry: { type: "Point", coordinates: [6.87, 45.92] } },
      { type: "Feature", properties: { name: "B", pop: 500, kind: "y" }, geometry: { type: "Point", coordinates: [6.8701, 45.9201] } },
      {
        type: "Feature",
        properties: { name: "C", pop: 5000, kind: "y" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [6.86, 45.91],
              [6.88, 45.91],
              [6.88, 45.93],
              [6.86, 45.93],
              [6.86, 45.91],
            ],
          ],
        },
      },
    ],
  });
  test("a look and a filter seen by every reader, kept with the project", async () => {
    const store = memoryStore();
    const g = new GisService(store, null);
    const id = await g.addFile("villes.geojson", GJ);
    const root = g.sources.get(id)!.layers[0]!;
    expect(g.styleOf(root)).toBeNull();
    expect(g.setStyle(root, { pointColour: "#ff00ff", pointSize: 8, label: "pop", by: { field: "kind", mode: "classes" } })).toBe(true);
    const shown = [...g.shownFeatures()];
    expect(shown.length).toBe(3);
    const a = shown.find((f) => f.name === "A")!;
    expect(a.style.label).toBe("50");
    expect(a.style.pointSize).toBe(8);
    // (colour by kind: « y » the most frequent → the first colour)
    expect(shown.find((f) => f.name === "B")!.style.iconColour).toBe(CLASS_COLOURS[0]!);
    expect(g.legend(root)!.classes.map((c) => c.value)).toEqual(["y", "x"]);
    // (the stored features keep their own style)
    expect(g.features.get(a.id)!.style.label).toBeUndefined();
    // the filter: out of the view, the picker and the search
    g.setStyle(root, { filter: { field: "pop", op: ">=", value: "500" } });
    expect([...g.shownFeatures()].map((f) => f.name).sort()).toEqual(["B", "C"]);
    expect(g.pick(45.92, 6.87, 30).some((f) => f.name === "A")).toBe(false);
    expect(g.search("A").some((f) => f.name === "A")).toBe(false);
    // a key taken off; kept and read back
    g.setStyle(root, { label: null as never });
    expect(g.styleOf(root)!.label).toBeUndefined();
    await g.flush();
    const g2 = new GisService(store, null);
    await g2.load();
    expect(g2.styleOf(root)!.filter).toEqual({ field: "pop", op: ">=", value: "500" });
    expect([...g2.shownFeatures()].length).toBe(2);
    // its own look again
    g2.setStyle(root, null);
    expect([...g2.shownFeatures()].length).toBe(3);
    expect(g2.styleOf(root)).toBeNull();
  });
});
