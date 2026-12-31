import { expect, test } from "bun:test";
import { NOTABLE_BRIDGES, notableTowerMaskRings } from "../src/system/bridge-catalogue";
import { maskedAt, masksOf } from "../src/system/building-masks";

// The famous bridges' towers stand in the data as buildings: boxes with windows over the Golden Gate's orange steel (31 Dec 2026, its film).
// Their outlines join the buildings' masks (main.ts gisMask). What stands beside or under the deck stays.
const masks = masksOf(notableTowerMaskRings());
const at = (c: { lat: number; lon: number }, e: number, n: number) =>
  [c.lat + n / 111_320, c.lon + e / (111_320 * Math.cos((c.lat * Math.PI) / 180))] as const;

test("a building on a tower of a suspension or cable-stayed bridge is left out", () => {
  for (const nb of NOTABLE_BRIDGES)
    for (const t of nb.towers) expect([nb.id, maskedAt(t.lat, t.lon, masks)]).toEqual([nb.id, nb.family !== "viaduct"]);
});

test("the Golden Gate: each leg and its pier; not Fort Point under the deck, nor the deck itself, nor 60 m off a tower", () => {
  const [south, north] = NOTABLE_BRIDGES.find((b) => b.id === "golden-gate")!.towers as [
    { lat: number; lon: number },
    { lat: number; lon: number },
  ];
  for (const t of [south, north]) for (const e of [-14.6, 0, 14.6]) expect(maskedAt(...at(t, e, 0), masks)).toBe(true);
  expect(maskedAt(37.8106, -122.4771, masks)).toBe(false);
  expect(maskedAt((south.lat + north.lat) / 2, (south.lon + north.lon) / 2, masks)).toBe(false);
  for (const [e, n] of [
    [60, 0],
    [-60, 0],
    [0, 60],
    [0, -60],
  ] as const)
    expect(maskedAt(...at(south, e, n), masks)).toBe(false);
});

test("the page joins them to the masks it sets", async () => {
  const main = await Bun.file("src/main.ts").text();
  expect(main).toContain("...bridgeTowerRings]");
  expect(main).toContain("const bridgeTowerRings = notableTowerMaskRings();");
});
