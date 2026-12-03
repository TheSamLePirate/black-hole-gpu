import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { NOTABLE_BRIDGES } from "../src/system/bridge-catalogue";
import { notableDeckAxis } from "../src/system/bridge-notable";
import { LUX_SURVEYED, SURVEYED_IDS } from "../src/system/bridge-survey-lux";
import { metresPerDegree, parseNotableMeshes, placeNotableMesh, writeNotableMeshes } from "../src/system/notable-mesh";

// (3 Dec 2026) The Luxembourg viaducts' surveyed meshes (scripts/build-lux-bridges.ts — the ACT's LOD3, CC0): the asset the page hands
// the scenery worker, read back and placed.

const asset = readdirSync("assets/lux/bridges").find((f) => /^lux-bridges-[0-9a-f]{8}\.bin$/.test(f));
const read = async () => parseNotableMeshes(await Bun.file(`assets/lux/bridges/${asset}`).arrayBuffer());

test("the KNM1 asset: the catalogue's three and the survey's structures, every piece sound (finite, indices in range, a box over its triangles)", async () => {
  expect(asset).toBeDefined();
  const list = await read();
  expect(list.map((m) => m.id).sort()).toEqual([...SURVEYED_IDS].sort());
  expect(list.length).toBeGreaterThan(40);
  for (const m of list) {
    const nb = [...NOTABLE_BRIDGES, ...LUX_SURVEYED].find((b) => b.id === m.id)!;
    expect(nb).toBeDefined();
    // (its origin within 200 m of the axis's middle — half the structure's length more for the long ones)
    const [kLat, kLon] = metresPerDegree(m.lat);
    const mid = { lat: (nb.ends[0].lat + nb.ends[1].lat) / 2, lon: (nb.ends[0].lon + nb.ends[1].lon) / 2 };
    const half = Math.hypot((nb.ends[1].lat - nb.ends[0].lat) * kLat, (nb.ends[1].lon - nb.ends[0].lon) * kLon) / 2;
    expect(Math.hypot((m.lat - mid.lat) * kLat, (m.lon - mid.lon) * kLon)).toBeLessThan(200 + half);
    // (Luxembourg's lowest ground — the Moselle, 130 m — to the Vianden upper reservoir, 534 m)
    let tris = 0;
    for (const p of m.pieces) {
      expect(p.ring).toHaveLength(4);
      expect(p.top).toBeGreaterThan(p.bottom);
      expect(p.bottom).toBeGreaterThan(120);
      expect(p.top).toBeLessThan(560);
      const nv = p.positions.length / 3;
      expect(p.triangles.length % 3).toBe(0);
      expect(p.triangles.length).toBeGreaterThan(0);
      for (const i of p.triangles) expect(i).toBeLessThan(nv);
      for (let i = 0; i < p.positions.length; i += 3) {
        expect(Math.hypot(p.positions[i]!, p.positions[i + 1]!)).toBeLessThan(800);
        expect(p.positions[i + 2]!).toBeGreaterThan(120);
        expect(p.positions[i + 2]!).toBeLessThan(560);
      }
      tris += p.triangles.length / 3;
    }
    expect(tris).toBeGreaterThan(NOTABLE_BRIDGES.includes(nb) ? 5000 : 0);
  }
});

test("LU-V V6: the Pont Rouge's glass screens cut at its railing — nothing over 1.2 m above its roadway", async () => {
  const m = (await read()).find((x) => x.id === "pont-grande-duchesse-charlotte")!;
  let top = -Infinity;
  for (const p of m.pieces) for (let i = 2; i < p.positions.length; i += 3) top = Math.max(top, p.positions[i]!);
  // (its roadway 312.2 m at its west end, falling to 309.6 m: the railing at most 312.2 + 1.1)
  expect(top).toBeLessThan(313.4);
});

test("LU-V V2: the survey's structures — each surveyed alone, reached 1.5–15 km, a deck only where its roadway was found straight", () => {
  expect(LUX_SURVEYED.length).toBeGreaterThan(40);
  for (const nb of LUX_SURVEYED) {
    expect(SURVEYED_IDS.has(nb.id)).toBe(true);
    expect(nb.surveyedOnly).toBe(true);
    expect(nb.reachM).toBeGreaterThanOrEqual(1500);
    expect(nb.reachM).toBeLessThanOrEqual(15_000);
    expect(nb.ends[0].lat).toBeGreaterThan(49.4);
    expect(nb.ends[0].lat).toBeLessThan(50.2);
    expect(nb.ends[0].lon).toBeGreaterThan(5.7);
    expect(nb.ends[0].lon).toBeLessThan(6.6);
    if (nb.deck !== false) {
      expect(nb.deckWidth).toBeGreaterThanOrEqual(4);
      expect(nb.deckProfile!.length).toBeGreaterThanOrEqual(2);
    }
  }
  // (the Grund's rue du Pont: a straight stone bridge, its deck drawn; the Vianden dam: whole, no deck, no data deck left out)
  expect(LUX_SURVEYED.find((b) => b.id === "act-luxembourg-ville-pont-rue-du-pont")!.deck).toBeUndefined();
  const vianden = LUX_SURVEYED.find((b) => b.id === "act-vianden-barrage")!;
  expect(vianden.deck).toBe(false);
  expect(vianden.clips).toBe(false);
});

test("write → parse round trip, and a truncated asset refused", async () => {
  const list = await read();
  const bytes = writeNotableMeshes(list);
  const again = parseNotableMeshes(bytes.slice().buffer);
  expect(again.length).toBe(list.length);
  expect(again[0]!.pieces[0]!.positions).toEqual(list[0]!.pieces[0]!.positions);
  expect(() => parseNotableMeshes(bytes.slice(0, bytes.length - 4).buffer)).toThrow();
});

test("placed in a scene frame: the flat map back to WGS84 exact, heights over the sea plus the geoid's N", async () => {
  const m = (await read()).find((x) => x.id === "pont-adolphe")!;
  // (a frame: east/north metres about the origin by the same flat map, z the height over the ellipsoid — the inverse is exact)
  const [kLat, kLon] = metresPerDegree(m.lat);
  const local = (lat: number, lon: number, h: number): [number, number, number] => [(lon - m.lon) * kLon, (lat - m.lat) * kLat, h];
  const placed = placeNotableMesh(m, local, () => 47.5);
  expect(placed.length).toBe(m.pieces.length);
  const p = m.pieces[0]!,
    q = placed[0]!;
  for (let i = 0; i < 9; i++) expect(q.positions[i]!).toBeCloseTo(p.positions[i]! + (i % 3 === 2 ? 47.5 : 0), 3);
  expect(q.ring).toHaveLength(5);
  expect(q.bottom).toBeCloseTo(p.bottom + 47.5, 3);
});

test("the surveyed deck profiles drive the drivable deck: the Passerelle level for 45 m then rising, the Pont Rouge straight", () => {
  const f = {
    local: (lat: number, lon: number, h: number) => [lon * 72_000, lat * 111_200, h] as [number, number, number],
    geoid: () => 0,
    ground: () => 250,
  };
  const pas = notableDeckAxis(NOTABLE_BRIDGES.find((b) => b.id === "viaduc-petrusse-passerelle")!, f);
  expect(pas[0]![2]).toBeCloseTo(287.5, 1);
  expect(pas[pas.length - 1]![2]).toBeCloseTo(290.1, 1);
  const rouge = notableDeckAxis(NOTABLE_BRIDGES.find((b) => b.id === "pont-grande-duchesse-charlotte")!, f);
  const midZ = rouge[rouge.length >> 1]![2];
  expect(midZ).toBeGreaterThan(310.6);
  expect(midZ).toBeLessThan(311.1);
});
