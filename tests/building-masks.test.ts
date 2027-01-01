// PLAN-GIS-VIEWER-AAA G4-3D: the game's buildings under an imported object (system/building-masks.ts) — a building whose footprint's
// centre is inside an object's outline is left out; the cells touched by a change returned (put again), nothing when unchanged.
import { afterEach, expect, test } from "bun:test";
import { CELL_Z, cellOf, fromCell } from "../src/system/building-cells";
import {
  buildingMasks,
  convexHull,
  maskedAt,
  maskedBuildings,
  maskRequest,
  objectMasksOf,
  overgroundCut,
  resetBuildingMasks,
  setBuildingMasks,
  tileBox,
} from "../src/system/building-masks";

afterEach(() => resetBuildingMasks());

// the Eiffel Tower's base as the example's hull puts it (a square on its tips N, E, S, W 86 m from 48.858256° N 2.2945° E)
const C = { lat: 48.858256, lon: 2.2945 };
const at = (e: number, n: number): [number, number] => {
  const p = fromCell(C, e, n);
  return [p.lon, p.lat];
};
const tower = [at(0, 86), at(86, 0), at(0, -86), at(-86, 0)];

test("inside the outline: masked; outside, or past a corner: not", () => {
  setBuildingMasks([tower]);
  const m = buildingMasks().masks;
  expect(maskedAt(C.lat, C.lon, m)).toBe(true);
  const [lon1, lat1] = at(40, 40);
  expect(maskedAt(lat1, lon1, m)).toBe(true);
  // (the BD TOPO's kiosk by the north pillar — BATIMENT0000000000162164, its centre 7.7 E 83.1 N —: past the square's side, kept)
  const [lon2, lat2] = at(7.7, 83.1 + 0.45);
  expect(maskedAt(lat2, lon2, m)).toBe(false);
  const [lon3, lat3] = at(50, 50);
  expect(maskedAt(lat3, lon3, m)).toBe(false);
});

test("a cell's buildings by their centres: those inside masked, null when none", () => {
  setBuildingMasks([tower]);
  const o = { lat: C.lat + 0.001, lon: C.lon };
  // (centres in the cell's frame: the tower's centre — 111 m south of this origin — and a building 400 m east)
  const centres = [0, -111.2, 400, 0, Number.NaN, Number.NaN];
  expect(Array.from(maskedBuildings(o, centres)!)).toEqual([1, 0, 0]);
  expect(maskedBuildings(o, [400, 0])).toBeNull();
  resetBuildingMasks();
  expect(maskedBuildings(o, centres)).toBeNull();
});

test("the cells touched: the old masks' and the new ones'; the same masks again: nothing", () => {
  const first = setBuildingMasks([tower])!;
  const c = cellOf(C.lat, C.lon);
  expect(first.has(`${CELL_Z}/${c.x}/${c.y}`)).toBe(true);
  expect(setBuildingMasks([tower])).toBeNull();
  const r0 = buildingMasks().revision;
  // (moved 2 km east: both places' cells touched)
  const far = tower.map(([lon, lat]) => [lon + 0.027, lat] as [number, number]);
  const moved = setBuildingMasks([far])!;
  const c2 = cellOf(C.lat, C.lon + 0.027);
  expect(moved.has(`${CELL_Z}/${c.x}/${c.y}`)).toBe(true);
  expect(moved.has(`${CELL_Z}/${c2.x}/${c2.y}`)).toBe(true);
  expect(buildingMasks().revision).toBe(r0 + 1);
  // (none: the last cells touched again — their buildings back)
  expect(setBuildingMasks([])!.has(`${CELL_Z}/${c2.x}/${c2.y}`)).toBe(true);
});

test("the convex hull: anticlockwise, inner points left out", () => {
  const h = convexHull([
    [0, 0],
    [2, 0],
    [1, 1],
    [2, 2],
    [0, 2],
    [1, 0.5],
  ]);
  expect(h).toEqual([
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
  ]);
});

test("the far levels' overground cut under a mask: the tower's texels, none elsewhere, none without a mask", () => {
  const tower = [at(0, 86), at(-86, 0), at(0, -86), at(86, 0)];
  // (the z 13 tile over the tower: 12 m texels at Paris)
  const z = 13,
    n = 2 ** z;
  const x = Math.floor(((C.lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.asinh(Math.tan((C.lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  // (negative witness: no mask, nothing cut)
  expect(overgroundCut(z, x, y, 256)).toBeNull();
  setBuildingMasks([tower]);
  const cut = overgroundCut(z, x, y, 256)!;
  expect(cut).not.toBeNull();
  const b = tileBox(z, x, y);
  const texel = (lat: number, lon: number) => {
    const c = Math.floor(((lon - b.w) / (b.e - b.w)) * 256);
    const yy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
    return Math.floor((yy - y) * 256) * 256 + c;
  };
  // (the centre and near the tips cut; 200 m away not)
  expect(cut[texel(C.lat, C.lon)]).toBe(1);
  const tipN = fromCell(C, 0, 80);
  expect(cut[texel(tipN.lat, tipN.lon)]).toBe(1);
  const away = fromCell(C, 200, 0);
  expect(cut[texel(away.lat, away.lon)]).toBe(0);
  // (a cut the size of the base: (172 m / 12.6 m)² / 2 ≈ 90 texels for a square on its corner, plus the edges')
  const count = cut.reduce((s, v) => s + v, 0);
  expect(count).toBeGreaterThan(80);
  expect(count).toBeLessThan(260);
  // (a tile away from the mask: none)
  expect(overgroundCut(z, x + 3, y, 256)).toBeNull();
  // (a mask smaller than a texel — z 9, 200 m texels —: its centre's texel)
  const small = [at(0, 3), at(-3, 0), at(0, -3), at(3, 0)];
  setBuildingMasks([small]);
  const z9 = overgroundCut(9, Math.floor(x / 16), Math.floor(y / 16), 256);
  expect(z9?.reduce((s, v) => s + v, 0)).toBeGreaterThanOrEqual(1);
});

// PLAN-DRONE-AAA D4 (Sam, 10 Dec 2026): a drone scan's footprint masks by overlap — a building with OVERLAP_SHARE of its box inside
// goes though its centre is outside; a plain object's mask keeps the centre's rule (the negative witness); a neighbour touching it
// by a metre stays.
test("a scan's mask by overlap: half inside goes, a touching neighbour stays; a plain mask keeps the centre's rule", () => {
  // (a 20 m square scan footprint about C)
  const scan = [at(-10, -10), at(10, -10), at(10, 10), at(-10, 10)];
  // three buildings 10 m × 6 m (half-sides 5, 3), east-west: centre 11.5 E (6.5…16.5 E: 35 % inside, two of its five sample
  // columns), 14.5 E (9.5…19.5 E: half a metre in, none of its columns), and one at the middle
  const centres = [11.5, 0, 14.5, 0, 0, 0];
  const axes = [5, 0, 0, 3, 5, 0, 0, 3, 5, 0, 0, 3];
  setBuildingMasks([scan], [true]);
  const m = maskedBuildings(C, centres, undefined, axes);
  expect(m ? [...m] : null).toEqual([1, 0, 1]);
  // (the same outline as a plain object's: only the centre's)
  setBuildingMasks([scan], [false]);
  expect([...maskedBuildings(C, centres, undefined, axes)!]).toEqual([0, 0, 1]);
  // (without the boxes' sides — a caller that has none —: the centre's rule)
  setBuildingMasks([scan], [true]);
  expect([...maskedBuildings(C, centres)!]).toEqual([0, 0, 1]);
});

test("a scan's mask by overlap: an oriented box (a far record's heading) turned with it", () => {
  const scan = [at(-10, -10), at(10, -10), at(10, 10), at(-10, 10)];
  setBuildingMasks([scan], [true]);
  // (a 20 m × 4 m building, its centre (11, 11) just past the square's north-east corner: along the diagonal toward C it reaches in —
  // two of its five rows —; turned across it, it does not)
  const a = Math.PI / 4,
    hl = 10,
    hw = 2;
  const along = [hl * Math.cos(a), hl * Math.sin(a), -hw * Math.sin(a), hw * Math.cos(a)];
  const across = [
    hl * Math.cos(a + Math.PI / 2),
    hl * Math.sin(a + Math.PI / 2),
    -hw * Math.sin(a + Math.PI / 2),
    hw * Math.cos(a + Math.PI / 2),
  ];
  const c = [11, 11];
  expect(maskedBuildings(C, c, undefined, along)).not.toBeNull();
  expect(maskedBuildings(C, c, undefined, across)).toBeNull();
});

// PLAN-NAVETTE N5 (25 Dec 2026): the scene's worker draws its own buildings while the near cells load; it read the masks for its trees and lamps
// only, and today's towers stood over the launch pads. Each of its three sources (BD TOPO, Overture, OpenFreeMap) asks them now.
test("the scene's worker leaves the masked buildings out, whatever their source", async () => {
  const src = await Bun.file(`${import.meta.dir}/../src/system/scenery-worker.ts`).text();
  const loops = src.split("\n").filter((l) => /if \(index\(lat, lon\) < 0 \|\| excluded\(lat, lon\)/.test(l));
  expect(loops.length).toBe(3);
  for (const l of loops) expect(l).toContain("buildingMasked(lat, lon)");
});

// (31 Dec 2026: the famous bridges' towers masked their buildings, and with them the trees at their foot and the deck's lamps)
test("a mask for the buildings alone: the building goes, the trees and the lamps inside stay", () => {
  const [lon, lat] = at(0, 0);
  setBuildingMasks([tower], [], [true]);
  const origin = fromCell({ lat, lon }, 0, 0);
  expect(maskedBuildings(origin, [0, 0])?.[0]).toBe(1);
  expect(objectMasksOf(buildingMasks().masks)).toEqual([]);
  expect(maskedAt(lat, lon, objectMasksOf(buildingMasks().masks))).toBe(false);
  expect(maskRequest(buildingMasks().masks)).toEqual({ buildingMasks: [tower] });
  // the same outline for an object standing there: all of it goes, and the change is seen
  expect(setBuildingMasks([tower])).not.toBeNull();
  expect(maskedAt(lat, lon, objectMasksOf(buildingMasks().masks))).toBe(true);
  expect(maskRequest(buildingMasks().masks)).toEqual({ masks: [tower] });
});

test("the readers of what is not a building ask the objects' masks alone", async () => {
  const src = (f: string) => Bun.file(`src/system/${f}`).text();
  expect(await src("street-far.ts")).toContain("objectMasksOf(buildingMasks().masks)");
  expect(await src("scenery.ts")).toContain("...maskRequest(buildingMasks().masks)");
  const worker = await src("scenery-worker.ts");
  expect(worker).toContain("maskedAt(lat, lon, allMasks)");
  // (the buildings' reader alone takes both kinds)
  expect(worker.split("allMasks)").length - 1).toBe(1);
});
