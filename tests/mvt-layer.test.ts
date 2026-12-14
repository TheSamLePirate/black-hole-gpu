import { expect, test } from "bun:test";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { mvtLayer } from "../src/system/mvt-layer";
test("selecting a layer preserves real geometry, attributes, identity and extent", async () => {
  for (const path of ["tests/fixtures/overture/2026-10-21.0-14-7936-6432.mvt", "tests/fixtures/bdtopo/15-16971-12014.pbf"]) {
    const bytes = await Bun.file(path).bytes();
    const all = new VectorTile(new PbfReader(bytes)).layers;
    expect(Object.keys(all).length).toBeGreaterThan(0);
    for (const [name, layer] of Object.entries(all)) {
      const actual = mvtLayer(bytes, name)!;
      expect([actual.length, actual.extent, actual.version]).toEqual([layer.length, layer.extent, layer.version]);
      for (let i = 0; i < layer.length; i++) {
        const a = actual.feature(i),
          b = layer.feature(i);
        expect([a.id, a.type, a.properties, a.loadGeometry()]).toEqual([b.id, b.type, b.properties, b.loadGeometry()]);
      }
    }
    expect(mvtLayer(bytes, "absent")).toBeUndefined();
  }
});
test("an unrelated dictionary is skipped even with a late layer name, and a truncated layer fails", () => {
  const tile = new Uint8Array([26, 5, 10, 1, 65, 34, 0, 26, 5, 18, 0, 10, 1, 66]);
  expect(mvtLayer(tile, "B")?.length).toBe(1);
  expect(() => mvtLayer(tile, "A")).toThrow();
  expect(() => mvtLayer(tile.subarray(0, 10), "B")).toThrow();
});
