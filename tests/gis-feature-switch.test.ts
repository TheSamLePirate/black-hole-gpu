// A document's objects shown or hidden one by one in the GIS explorer (Sam, 10 Dec 2026: « afficher/cacher chaque objet dans le
// kmz… avec tout affiché, c'est très touffu »): a drone package's track, photos and scan each have their own switch — the panel's
// checkbox, `__bh.gis.show`, TARS's show, one action (GisService.show) —; a feature hidden is not drawn (shownFeatures: the lines,
// the photos' frames, the 3D objects, the tracks to play), kept with the project, forgotten with its source. On the workshop's
// synthetic packages (tests/fixtures/drone: no real flight).

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { type GameHost, gameTools } from "../src/ai/game-tools";
import { gisApi } from "../src/gis/api";
import { GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";

const dir = join(import.meta.dir, "fixtures/drone");
const eiffel = new Uint8Array(await Bun.file(join(dir, "eiffel.kmz")).arrayBuffer());
const scan = new Uint8Array(await Bun.file(join(dir, "eiffel-scan.kmz")).arrayBuffer());

async function world() {
  const store = memoryStore();
  const g = new GisService(store, null);
  const sid = await g.addFile("eiffel.kmz", eiffel);
  const sid2 = await g.addFile("eiffel-scan.kmz", scan);
  const api = gisApi(g, { isOpen: false, show() {}, hide() {} }, { why: () => null, marks: () => 0 });
  const host = { gis: api, log: () => [], camera: {}, settings: {}, tools: {} } as unknown as GameHost;
  const tool = gameTools(host).find((t) => t.name === "gis")!;
  const tars = async (a: Record<string, unknown>) => (await tool.run(a, new AbortController().signal)) as Record<string, unknown>;
  const drawn = () => new Set([...g.shownFeatures()].map((f) => f.id));
  return { store, g, sid, sid2, api, tars, drawn };
}

describe("a document's objects, each with its own switch", () => {
  test("hidden: not drawn, not a photo nor a track shown; its layer and the others untouched", async () => {
    const { g, drawn } = await world();
    const photos = g.photoFeatures();
    const track = g.trackFeatures()[0]!;
    const model = [...g.shownFeatures()].find((f) => f.model)!;
    expect(photos.length).toBe(3);
    expect(model).toBeDefined();
    const all = drawn();
    expect(g.setFeatureVisible(photos[0]!.id, false)).toBe(true);
    expect(drawn().has(photos[0]!.id)).toBe(false);
    expect(drawn().size).toBe(all.size - 1);
    expect(g.photoFeatures().map((f) => f.id)).toEqual(photos.slice(1).map((f) => f.id));
    expect(g.featureShown(photos[0]!.id)).toBe(false);
    expect(g.layers.get(photos[0]!.layerId)!.visible).toBe(true);
    // (the track: not among the tracks shown, not given to a playback)
    g.setFeatureVisible(track.id, false);
    expect(g.trackFeatures().some((f) => f.id === track.id)).toBe(false);
    expect(g.trackOf(track.id, () => 50)).toBeNull();
    g.setFeatureVisible(track.id, true);
    expect(g.trackOf(track.id, () => 50)).not.toBeNull();
    // (the scan: its 3D object not drawn)
    g.setFeatureVisible(model.id, false);
    expect([...g.shownFeatures()].some((f) => f.model)).toBe(false);
    // (an unknown id: refused, nothing changed)
    const before = [...g.hiddenFeatures];
    expect(g.setFeaturesVisible([photos[1]!.id, "nope#1"], false)).toBe(false);
    expect([...g.hiddenFeatures]).toEqual(before);
  });

  test("all of a kind at once; a feature shown again turns its layer on", async () => {
    const { g, drawn } = await world();
    const ids = g.photoFeatures().map((f) => f.id);
    g.setFeaturesVisible(ids, false);
    expect(g.photoFeatures()).toEqual([]);
    const layer = g.features.get(ids[0]!)!.layerId;
    g.setVisible(layer, false);
    expect(g.setFeatureVisible(ids[1]!, true)).toBe(true);
    expect(g.layers.get(layer)!.visible).toBe(true);
    expect(drawn().has(ids[1]!)).toBe(true);
    expect(g.photoFeatures().map((f) => f.id)).toEqual([ids[1]!]);
  });

  test("kept with the project; forgotten with its source", async () => {
    const { store, g, sid, drawn } = await world();
    const p = g.photoFeatures()[2]!.id;
    g.setFeatureVisible(p, false);
    await g.flush();
    const g2 = new GisService(store, null);
    await g2.load();
    // (the documents read again: their objects come back with the same ids)
    for (let k = 0; k < 50 && !g2.features.has(p); k++) await Bun.sleep(10);
    expect(g2.features.has(p)).toBe(true);
    expect(g2.hiddenFeatures.has(p)).toBe(true);
    expect([...g2.shownFeatures()].some((f) => f.id === p)).toBe(false);
    expect(drawn().has(p)).toBe(false);
    g.remove(sid);
    expect([...g.hiddenFeatures].some((id) => id.startsWith(`${sid}/`))).toBe(false);
  });

  test("the same action through the panel's member, __bh and TARS", async () => {
    const { g, api, tars } = await world();
    const [a, b, c] = g.photoFeatures().map((f) => f.id) as [string, string, string];
    expect(api.show(a, false)).toBe(true);
    expect(await tars({ action: "show", id: b, on: false })).toEqual({ ok: true });
    expect(api.hiddenFeatures().sort()).toEqual([a, b].sort());
    // (several at once: TARS's ids, __bh's array)
    expect(await tars({ action: "show", ids: [a, b, c], on: true })).toEqual({ ok: true });
    expect(api.hiddenFeatures()).toEqual([]);
    expect(api.show([a, c], false)).toBe(true);
    expect(
      api
        .find("")
        .filter((f) => !f.shown)
        .map((f) => f.id)
        .sort(),
    ).toEqual([a, c].sort());
    // (a layer's id still shows or hides the layer)
    const layer = g.features.get(a)!.layerId;
    expect(await tars({ action: "show", id: layer, on: false })).toEqual({ ok: true });
    expect(g.layers.get(layer)!.visible).toBe(false);
    expect(await tars({ action: "show", id: "nope#3", on: false })).toEqual({ ok: false });
  });
});
