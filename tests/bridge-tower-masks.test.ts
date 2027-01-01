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

// (Overture's, read on 31 Dec 2026: the towers it has as buildings, where ours stand up to 35 m off them; and true neighbours)
test("the data's own towers left out, the neighbours kept", () => {
  for (const [lat, lon] of [
    [49.436116, 0.273808],
    [49.428409, 0.274221],
    [49.428442, 0.274862],
    [49.436081, 0.273151],
    [49.47497, 0.462365],
    [49.47031, 0.467117],
    [44.070638, 3.024207],
    [44.073616, 3.023555],
    [44.076699, 3.022954],
    [40.707269, -73.998335],
    [40.704103, -73.994355],
    [34.609405, 135.01468],
    [34.624018, 135.027241],
  ] as const)
    expect([lat, lon, maskedAt(lat, lon, masks)]).toEqual([lat, lon, true]);
  for (const [lat, lon] of [
    [40.703782, -73.994325],
    [40.703816, -73.994784],
    [49.6175, 6.130693],
    [49.605179, 6.133917],
  ] as const)
    expect([lat, lon, maskedAt(lat, lon, masks)]).toEqual([lat, lon, false]);
});

test("the page joins them to the masks it sets, for the buildings alone", async () => {
  const main = await Bun.file("src/main.ts").text();
  expect(main).toContain("const bridgeTowerRings = notableTowerMaskRings();");
  // (a flag, not toContain: a failure would print the whole of main.ts)
  const call =
    /setBuildingMasks\(\s*\[\.\.\.own, \.\.\.bridgeTowerRings\],\s*overlap,\s*\[\s*\.\.\.own\.map\(\(\) => false\),\s*\.\.\.bridgeTowerRings\.map\(\(\) => true\),?\s*\],?\s*\)/;
  expect(call.test(main)).toBe(true);
});
