// E5 of docs/PLAN-GIS-VIEWER-AAA.md §10 — sketches written and read back (src/gis/sketch.ts), the export of a layer in GeoJSON and
// KML read again by the viewer's own readers: the same WGS84 coordinates (to the double here, the criterion is 1 cm).

import { describe, expect, test } from "bun:test";
import { parseGeoJson } from "../src/gis/geojson";
import { parseKml } from "../src/gis/kml";
import { featuresToGeoJson, featuresToKml, geoJsonToSketch, nearestVertex, type SketchItem, sketchToGeoJson } from "../src/gis/sketch";

const ITEMS: SketchItem[] = [
  { kind: "point", pts: [[6.869412345678901, 45.923712345678901]], props: { name: "Église", note: 'un "mot" <b>&</b>' } },
  {
    kind: "line",
    pts: [
      [6.85, 45.9],
      [6.860000000000001, 45.910000000000004],
      [6.87, 45.92],
    ],
    props: { name: "Sentier" },
  },
  {
    kind: "area",
    pts: [
      [6.84, 45.88],
      [6.9, 45.88],
      [6.9, 45.92],
    ],
    props: { name: "Zone", type: "pâture" },
  },
];

/** every vertex of a read layer, in order, [lon, lat] */
const vertices = (fs: { geom: unknown }[]) =>
  fs.flatMap((f) => {
    const g = f.geom as { type: string; c: unknown };
    if (g.type === "Point") return [g.c as number[]];
    if (g.type === "LineString") return g.c as number[][];
    return (g.c as number[][][])[0]!.slice(0, -1);
  });

describe("sketches", () => {
  test("written as GeoJSON and read back: the same doubles, attributes, kinds", () => {
    const text = sketchToGeoJson(ITEMS);
    expect(geoJsonToSketch(text)).toEqual(ITEMS);
    const r = parseGeoJson(text, "sketch");
    expect(r.features.map((f) => f.geom?.type)).toEqual(["Point", "LineString", "Polygon"]);
    expect(r.features[0]!.name).toBe("Église");
    expect(geoJsonToSketch("nope")).toEqual([]);
  });
  test("the vertex nearest a place, within a tolerance", () => {
    expect(nearestVertex(ITEMS, 45.91, 6.86, 50)).toMatchObject({ item: 1, vertex: 1 });
    expect(nearestVertex(ITEMS, 45.8801, 6.9001, 50)).toMatchObject({ item: 2, vertex: 1 });
    expect(nearestVertex(ITEMS, 45.5, 6.5, 50)).toBeNull();
  });
});

describe("the export of a layer", () => {
  const read = parseGeoJson(sketchToGeoJson(ITEMS), "s").features;
  test("GeoJSON, read again: identical", () => {
    const again = parseGeoJson(featuresToGeoJson(read, "Mes croquis"), "t").features;
    expect(vertices(again)).toEqual(vertices(read));
    expect(again.map((f) => f.props)).toEqual(read.map((f) => f.props));
  });
  test("KML, read again: the same coordinates (to the double), names and attributes escaped and back", () => {
    const kml = featuresToKml(read, "Mes <croquis>");
    expect(kml).toContain("<name>Mes &lt;croquis&gt;</name>");
    const again = parseKml(kml, "k").features;
    expect(vertices(again)).toEqual(vertices(read));
    const worst = Math.max(...vertices(again).map((p, i) => Math.hypot(p[0]! - vertices(read)[i]![0]!, p[1]! - vertices(read)[i]![1]!)));
    expect(worst * 111_195).toBeLessThan(0.01);
    expect(again[0]!.name).toBe("Église");
    expect(again[0]!.props.note).toBe('un "mot" <b>&</b>');
    expect(again[2]!.props.type).toBe("pâture");
  });
  test("multi geometries and holes", () => {
    const fs = parseGeoJson(
      JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "Trouée" },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [6, 45],
                  [7, 45],
                  [7, 46],
                  [6, 45],
                ],
                [
                  [6.5, 45.2],
                  [6.7, 45.2],
                  [6.7, 45.4],
                  [6.5, 45.2],
                ],
              ],
            },
          },
          {
            type: "Feature",
            properties: {},
            geometry: {
              type: "MultiPoint",
              coordinates: [
                [6, 45],
                [7, 46],
              ],
            },
          },
        ],
      }),
      "m",
    ).features;
    const gj = JSON.parse(featuresToGeoJson(fs, "m"));
    expect(gj.features[0].geometry.coordinates.length).toBe(2);
    expect(gj.features[1].geometry.type).toBe("MultiPoint");
    const k = parseKml(featuresToKml(fs, "m"), "k").features;
    expect((k[0]!.geom as { c: unknown[] }).c.length).toBe(2);
    expect(k[1]!.geom?.type).toBe("Multi");
  });
});

describe("the service's sketches", () => {
  test("drawn, vertices moved, attributes edited, deleted, undone, kept across a reload, exported and read back to 1 cm", async () => {
    const { GisService } = await import("../src/gis/service");
    const { memoryStore } = await import("../src/gis/store");
    const store = memoryStore();
    const g = new GisService(store, null);
    // (a point, made at once; a line and an area by their vertices, ✓)
    g.setDraw("point");
    expect(g.drawAdd(45.9237, 6.8694)).toBe(0);
    g.setDraw("line");
    g.drawAdd(45.9, 6.85);
    expect(g.drawFinish()).toBeNull(); // (one vertex: not yet)
    g.drawAdd(45.91, 6.86);
    g.drawAdd(45.92, 6.87);
    g.drawUndo();
    g.drawAdd(45.925, 6.875);
    expect(g.drawFinish()).toBe(1);
    g.setDraw("area");
    for (const [la, lo] of [
      [45.88, 6.84],
      [45.88, 6.9],
      [45.92, 6.9],
    ])
      g.drawAdd(la!, lo!);
    expect(g.drawFinish()).toBe(2);
    g.setDraw(null);
    expect(g.sketch.map((s) => [s.kind, s.pts.length, s.props.name])).toEqual([
      ["point", 1, "Point 1"],
      ["line", 3, "Line 1"],
      ["area", 3, "Area 1"],
    ]);
    expect(g.sources.get("sketch")?.title).toBe("Mes croquis");
    expect(g.features.get("sketch/g#2")?.geom?.type).toBe("Polygon");
    expect(g.selected).toBe("sketch/g#2");
    // (a vertex grabbed by a click near it, put by the next)
    g.setVertexMode(true);
    expect(g.vertexClick(45.9201, 6.8999, 30)).toBe("grabbed");
    expect(g.grab).toEqual({ item: 2, vertex: 2 });
    expect(g.overlayFeatures().filter((f) => f.id.startsWith("vertex#")).length).toBe(3);
    expect(g.vertexClick(45.93, 6.91, 30)).toBe("moved");
    expect(g.sketch[2]!.pts[2]).toEqual([6.91, 45.93]);
    expect(g.vertexClick(10, 10, 30)).toBe("none");
    // (attributes, then undo: back as they were; delete, undo: back)
    g.setSketchProps(1, { name: "Sentier", difficulté: "T2" });
    expect(g.features.get("sketch/g#1")?.name).toBe("Sentier");
    g.undoSketch();
    expect(g.sketch[1]!.props).toEqual({ name: "Line 1" });
    g.setSketchProps(1, { name: "Sentier", difficulté: "T2" });
    g.deleteSketch(0);
    expect(g.sketch.length).toBe(2);
    g.undoSketch();
    expect(g.sketch.length).toBe(3);
    expect(g.sketch[0]!.props.name).toBe("Point 1");
    // (kept: read back by another session)
    await g.flush();
    const g2 = new GisService(store, null);
    await g2.load();
    expect(g2.sketch).toEqual(g.sketch);
    expect(g2.features.get("sketch/g#1")?.props.difficulté).toBe("T2");
    // (exported in GeoJSON and KML, read back by the viewer: the same vertices to 1 cm)
    const kml = g2.exportLayer("sketch/g", "kml")!;
    const gj = g2.exportLayer("sketch/g", "geojson")!;
    expect([kml.name, gj.name]).toEqual(["Mes croquis.kml", "Mes croquis.geojson"]);
    const back = [await g2.addText(kml.text), await g2.addText(gj.text)];
    const mine = [...g2.features.values()].filter((f) => f.layerId === "sketch/g");
    for (const id of back) {
      const fs = [...g2.features.values()].filter((f) => g2.layers.get(f.layerId)?.sourceId === id);
      expect(vertices(fs).length).toBe(vertices(mine).length);
      const worst = Math.max(
        ...vertices(fs).map((p, i) => Math.hypot((p[0]! - vertices(mine)[i]![0]!) * 0.7, p[1]! - vertices(mine)[i]![1]!) * 111_195),
      );
      expect(worst).toBeLessThan(0.01);
      expect(fs[1]!.props.difficulté).toBe("T2");
    }
    // (the source removed: the sketches with it)
    g2.remove("sketch");
    expect(g2.sketch).toEqual([]);
  });
});
