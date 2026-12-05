// (G5, 5th lot — docs/PLAN-GIS-VIEWER-AAA.md) The game's building selected and the layers joined kept with the GIS project: written as
// they change, read back after a reload (the service's project), put back — the selection again, the joins again — without writing a
// half-restored state; the way back to the building from its place. The scenes in the game: tests/e2e/gis-buildings.e2e.test.ts.

import { describe, expect, test } from "bun:test";
import type { BuildingJoins } from "../src/gis/building-join";
import { BuildingKeep, type KeepHost } from "../src/gis/building-keep";
import type { BuildingPick, BuildingSelection } from "../src/gis/buildings";
import type { GisBuildingsKept } from "../src/gis/model";
import { GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";

const A: BuildingPick = { x: 16597, y: 11271, rank: 237, generation: 20251129, source: 1 };
const AT = { lat: 48.8686, lon: 2.3437 };

function fakes() {
  const selEars = new Set<() => void>(),
    joinEars = new Set<() => void>();
  const sel = {
    pick: null as BuildingPick | null,
    card: null as { at: { lat: number; lon: number } | null } | null,
    listen: (f: () => void) => (selEars.add(f), () => selEars.delete(f)),
    async select(p: BuildingPick | null) {
      sel.pick = p;
      sel.card = null;
      for (const f of selEars) f();
      if (p) {
        sel.card = { at: { ...AT } };
        for (const f of selEars) f();
      }
      return null;
    },
  };
  const joins = {
    joins: new Map<string, { layerId: string; opts: { by?: string; field?: string | null } }>(),
    asked: [] as string[],
    listen: (f: () => void) => (joinEars.add(f), () => joinEars.delete(f)),
    async join(layerId: string, opts: { by?: string; field?: string | null }) {
      joins.asked.push(layerId);
      joins.joins.set(layerId, { layerId, opts });
      for (const f of joinEars) f();
      return joins.joins.get(layerId);
    },
    clear(layerId: string) {
      joins.joins.delete(layerId);
      for (const f of joinEars) f();
    },
  };
  const writes: GisBuildingsKept[] = [];
  const looks: [object, object][] = [];
  const host: KeepHost = {
    buildings: { selected: null, joins: [] },
    keepBuildings(k) {
      host.buildings = k;
      writes.push(k);
    },
    layers: new Set(["s/a", "s/b"]),
    look: (from, aim) => (looks.push([from, aim]), null),
  };
  const keep = new BuildingKeep(host, sel as unknown as BuildingSelection, joins as unknown as BuildingJoins);
  return { sel, joins, host, writes, looks, keep };
}

describe("the buildings kept with the project", () => {
  test("written as the selection and the joins change; its place kept once read", async () => {
    const { sel, joins, host, keep } = fakes();
    expect(keep.goBack()).toBe("no building selected");
    await sel.select(A);
    expect(host.buildings.selected).toEqual({ ...A, at: AT });
    await joins.join("s/a", { by: "cleabs", field: "score" });
    expect(host.buildings.joins).toEqual([{ layerId: "s/a", by: "cleabs", field: "score" }]);
    joins.clear("s/a");
    expect(host.buildings.joins).toEqual([]);
    await sel.select(null);
    expect(host.buildings.selected).toBeNull();
  });

  test("put back after a reload: the selection, the joins of the layers still there; nothing written half-way", async () => {
    const { sel, joins, host, writes, looks, keep } = fakes();
    host.buildings = {
      selected: { ...A, at: AT },
      joins: [
        { layerId: "s/a", by: "rnb", field: null },
        { layerId: "gone", by: "auto", field: null },
      ],
    };
    await keep.restore();
    expect(sel.pick).toEqual(A);
    expect(joins.asked).toEqual(["s/a"]);
    expect(keep.restored).toEqual({ selected: true, joins: 1, failed: 0 });
    // (one write, at the end — the joins of a layer gone left out)
    expect(writes.length).toBe(1);
    expect(host.buildings.joins).toEqual([{ layerId: "s/a", by: "rnb", field: null }]);
    // the way back: 200 m south, 120 m up, looking at it
    expect(keep.goBack()).toBeNull();
    const [from, aim] = looks[0] as [{ lat: number; lon: number; agl: number }, { lat: number; lon: number; agl: number }];
    expect(aim).toEqual({ lat: AT.lat, lon: AT.lon, agl: 10 });
    expect((AT.lat - from.lat) * 111_132).toBeCloseTo(200, -1);
    expect(from.agl).toBe(120);
  });

  test("the service writes it with the project and reads it back", async () => {
    const store = memoryStore();
    const host = { why: () => null, goto: () => null, view: () => ({ fovV: 60, aspect: 1 }), ground: () => 35 };
    const g = new GisService(store, host);
    const k: GisBuildingsKept = { selected: { ...A, at: AT }, joins: [{ layerId: "s/a", by: "space", field: "score" }] };
    g.keepBuildings(k);
    await g.flush();
    const g2 = new GisService(store, host);
    await g2.load();
    expect(g2.buildings).toEqual(k);
  });
});
