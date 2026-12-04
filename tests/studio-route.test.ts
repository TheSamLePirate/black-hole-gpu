// A film's route (studio/route.ts, PLAN-RENDU-VIDEO-AAA RV8): a recording's places thinned to a track, and the cells the world wants
// along it — the selection the readiness checks and the Studio prepares, one owner.
import { expect, test } from "bun:test";
import { routeCells, trackOf } from "../src/studio/route";
import { inBdtopoBox } from "../src/system/bdtopo";
import { MESH_NEAR_M } from "../src/system/building-cells";
import { tilesWithin } from "../src/system/ign-canopy";
import { cellsAlong } from "../src/system/zone-cells";
import { ZONE_FAR_REACH_M } from "../src/system/zones";

test("a track: a point every step along the way, the first and the last kept, the frames without a place left out", () => {
  // (220 m/s over Paris at 30 frames/s: 7.3 m a frame, 300 frames, 2.2 km eastward)
  const lat = 48.86;
  const dLon = 7.33 / (111_320 * Math.cos((lat * Math.PI) / 180));
  const places = Array.from({ length: 300 }, (_, i) => (i === 10 ? null : ([lat, 2.3 + i * dLon] as const)));
  const t = trackOf(places, 250);
  expect(t[0]).toEqual([lat, 2.3]);
  expect(t.at(-1)).toEqual([lat, 2.3 + 299 * dLon]);
  // (2.19 km in steps of 250 m: 9 points, the last one besides)
  expect(t.length).toBe(10);
  expect(trackOf([null, undefined, [Number.NaN, 2]])).toEqual([]);
});

test("a still view: one point", () => {
  expect(trackOf([[45, 6] as const, [45, 6] as const, [45, 6] as const])).toEqual([[45, 6]]);
});

test("the route's cells: the far layer's within its reach of the track, the meshes' within MESH_NEAR_M in the BD TOPO's box", () => {
  const pts = [
    [48.86, 2.3],
    [48.86, 2.33],
  ] as const;
  const r = routeCells(pts);
  const far = new Set<string>();
  for (const [la, lo] of [
    [48.86, 2.3],
    [48.86, 2.315],
    [48.86, 2.33],
  ] as const)
    for (const t of tilesWithin(15, la, lo, ZONE_FAR_REACH_M)) far.add(`${t.x}/${t.y}`);
  expect(new Set(r.far.map((t) => `${t.x}/${t.y}`))).toEqual(far);
  expect(r.mesh).toEqual(cellsAlong(pts, MESH_NEAR_M).filter((t) => inBdtopoBox(t.x, t.y)));
  expect(r.street.length).toBeLessThan(r.far.length);
  expect(r.forest.length).toBeGreaterThan(r.mesh.length);
  expect(routeCells([])).toEqual({ far: [], street: [], mesh: [], forest: [] });
});
