// (G5, 4th lot — docs/PLAN-GIS-VIEWER-AAA.md) What a layer is draped on: the ground, the roofs, the decks — its own setting or its
// parent's, kept with the project and across a reload; the atlas's pictures made per target, each holding its own layers only.
// The pass's classification of the pixels (shaders/gis-drape.wgsl) is the e2e's (tests/e2e/gis-buildings.e2e.test.ts step 9).

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { DrapeAtlas } from "../src/gis/drape-atlas";
import { DRAPE_LEVELS } from "../src/gis/drape-math";
import { GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";

const host = {
  why: () => null,
  goto: () => null,
  view: () => ({ fovV: 60, aspect: 16 / 9 }),
  ground: () => 35,
};

// Paris, a road and a footprint a few metres apart
const doc = (name: string, lon: number) =>
  JSON.stringify({
    type: "FeatureCollection",
    name,
    features: [
      {
        type: "Feature",
        properties: { name: `${name} line`, stroke: "#ff00ff" },
        geometry: {
          type: "LineString",
          coordinates: [
            [lon, 48.8566],
            [lon + 0.001, 48.8567],
          ],
        },
      },
    ],
  });

/** A 2D context that only counts what it is asked to draw. */
class FakeCtx {
  strokes = 0;
  fills = 0;
  globalAlpha = 1;
  imageSmoothingEnabled = true;
  stroke() {
    this.strokes++;
  }
  fill() {
    this.fills++;
  }
  measureText() {
    return { width: 10 };
  }
}
const ctxs: FakeCtx[] = [];
const realCanvas = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
beforeAll(() => {
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class {
    ctx = new Proxy(new FakeCtx(), {
      get(t, k) {
        if (k in t) return (t as unknown as Record<string | symbol, unknown>)[k];
        return () => undefined;
      },
      set(t, k, v) {
        (t as unknown as Record<string | symbol, unknown>)[k] = v;
        return true;
      },
    });
    constructor() {
      ctxs.push(this.ctx);
    }
    getContext() {
      return this.ctx;
    }
  };
});
afterAll(() => {
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = realCanvas;
});

describe("a layer's drape target", () => {
  test("the ground by default, its own else its parent's; unknown targets refused; kept across a reload", async () => {
    const store = memoryStore();
    const g = new GisService(store, host);
    const sid = await g.addFile("roads.geojson", doc("roads", 2.35));
    const top = g.sources.get(sid)!.layers[0]!;
    const all = [...g.layers.keys()].filter((id) => id.startsWith(`${sid}/`) || id === top);
    for (const id of all) expect(g.drapeTarget(id)).toBe("ground");
    expect(g.setDrapeTarget(top, "decks")).toBe(true);
    for (const id of all) expect(g.drapeTarget(id)).toBe("decks");
    expect(g.setDrapeTarget(top, "walls" as never)).toBe(false);
    expect(g.setDrapeTarget("nope", "roofs")).toBe(false);
    await g.flush();
    const g2 = new GisService(store, host);
    await g2.load();
    expect(g2.drapeTarget(top)).toBe("decks");
  });
});

describe("the atlas per target", () => {
  test("a roofs layer drawn in the roofs' pictures only; the ground's made empty beside them", async () => {
    const g = new GisService(memoryStore(), host);
    const a = await g.addFile("roads.geojson", doc("roads", 2.35));
    const b = await g.addFile("roofs.geojson", doc("roofs", 2.3502));
    g.setDrapeTarget(g.sources.get(b)!.layers[0]!, "roofs");
    g.setVisible(g.sources.get(a)!.layers[0]!, false);
    const atlas = new DrapeAtlas(g, 64);
    const D = Math.PI / 180;
    expect(atlas.update({ lat: 48.8566 * D, lon: 2.3505 * D, footM: 0.5 })).toBe(true);
    expect(atlas.targets).toEqual(["ground", "roofs"]);
    const pics = atlas.take();
    const by = (t: string) => pics.filter((p) => p.target === t);
    expect(by("ground").length).toBe(atlas.levels.length);
    expect(by("roofs").length).toBe(atlas.levels.length);
    expect(by("decks").length).toBe(0);
    const strokes = (t: string) => by(t).reduce((n, p) => n + (p.canvas as unknown as { ctx: FakeCtx }).ctx.strokes, 0);
    expect(strokes("ground")).toBe(0);
    expect(strokes("roofs")).toBeGreaterThan(0);
    // (nothing changed: nothing made again; the roads shown again: the ground's pictures made again, the roofs' as well — the project's
    // state is in their key)
    atlas.update({ lat: 48.8566 * D, lon: 2.3505 * D, footM: 0.5 });
    expect(atlas.take().length).toBe(0);
    g.setVisible(g.sources.get(a)!.layers[0]!, true);
    atlas.update({ lat: 48.8566 * D, lon: 2.3505 * D, footM: 0.5 });
    const again = atlas.take();
    expect(again.filter((p) => p.target === "ground").length).toBe(atlas.levels.length);
    expect(again.every((p) => p.k >= 0 && p.k < DRAPE_LEVELS)).toBe(true);
  });
});
