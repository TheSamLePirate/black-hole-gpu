import { describe, expect, test } from "bun:test";
import { clipNotables, doublesNotable, NOTABLE_BRIDGES, notableBridgeAt, onNotableBridge } from "../src/system/bridge-catalogue";

// (3 Dec 2026 — PROBLEMES « Golden Gate : flotteurs noirs, second tablier ») the data's pieces along a famous bridge built are left out,
// beside its deck too; what only crosses its corridor or runs past its ends stays
const gg = NOTABLE_BRIDGES.find((b) => b.id === "golden-gate")!;
const D = Math.PI / 180;
/** a line along the Golden Gate's axis, from t0 to t1 of its length, `off` metres east of it */
const along = (t0: number, t1: number, off: number, n = 12) => {
  const [a, b] = gg.ends;
  const k = 111_320 * Math.cos(a.lat * D);
  const bx = (b.lon - a.lon) * k,
    by = (b.lat - a.lat) * 111_320;
  const L = Math.hypot(bx, by);
  const nx = by / L,
    ny = -bx / L; // (the axis' right side, heading north: east)
  return Array.from({ length: n }, (_, i) => {
    const t = t0 + ((t1 - t0) * i) / (n - 1);
    return { lat: a.lat + (by * t + ny * off) / 111_320, lon: a.lon + (bx * t + nx * off) / k };
  });
};

describe("a famous bridge's doubles in the data", () => {
  test("its sidewalk 20 m off the axis, a mid-span piece, a piece on the axis: doubles (positive witness)", () => {
    expect(doublesNotable(along(0.05, 0.95, 20), [gg])?.id).toBe("golden-gate");
    expect(doublesNotable(along(0.4, 0.55, -18, 3), [gg])?.id).toBe("golden-gate");
    expect(doublesNotable(along(0.1, 0.9, 0), [gg])?.id).toBe("golden-gate");
  });
  test("the same lines with no famous bridge built, a road crossing under its end, an approach past its end: kept (negative witness)", () => {
    expect(doublesNotable(along(0.05, 0.95, 20), [])).toBeNull();
    // (300 m across its axis at 2 % of its length)
    const [a] = gg.ends;
    const cross = [
      { lat: a.lat + 0.0004, lon: a.lon - 150 / (111_320 * Math.cos(a.lat * D)) },
      { lat: a.lat + 0.0004, lon: a.lon + 150 / (111_320 * Math.cos(a.lat * D)) },
    ];
    expect(doublesNotable(cross, [gg])).toBeNull();
    // (an approach viaduct on its line, 90 % of it past the north end)
    expect(doublesNotable(along(0.95, 1.5, 0), [gg])).toBeNull();
    // (a parallel bridge 200 m away)
    expect(doublesNotable(along(0.1, 0.9, 200), [gg])).toBeNull();
  });
  test("an approach along the side span and on past the end: the side span cut out, the approach kept (Sam: « une route sous le pont, au niveau de la mer »)", () => {
    const mk = (lat: number, lon: number) => ({ lat, lon });
    // (from 70 % of the length — between the north tower and the anchorage — to 160 %: 30 % inside the corridor, under doublesNotable's half)
    const line = along(0.7, 1.6, 8, 10);
    expect(doublesNotable(line, [gg])).toBeNull();
    const heights = line.map((_, i) => 10 + i);
    const pieces = clipNotables(line, heights, [gg], mk)!;
    expect(pieces).not.toBeNull();
    expect(pieces.length).toBe(1);
    const p = pieces[0]!;
    // (the kept piece starts past the north end, ends at the line's own end; its heights carried)
    expect(p.ownStart).toBe(false);
    expect(p.ownEnd).toBe(true);
    expect(notableBridgeAt(p.points[0]!.lat, p.points[0]!.lon, 0, 30)).toBeNull();
    expect(doublesNotable(p.points, [gg])).toBeNull();
    expect(p.heights!.length).toBe(p.points.length);
    expect(p.heights!.at(-1)).toBe(19);
    // (a whole double: nothing left)
    expect(clipNotables(along(0.1, 0.9, 0), undefined, [gg], mk)).toEqual([]);
  });
  test("what clipNotables leaves whole: no famous bridge built, a road crossing under its end, a parallel bridge 200 m off (negative witness)", () => {
    const mk = (lat: number, lon: number) => ({ lat, lon });
    expect(clipNotables(along(0.7, 1.6, 8), undefined, [], mk)).toBeNull();
    const [a] = gg.ends;
    const cross = [
      { lat: a.lat + 0.0004, lon: a.lon - 150 / (111_320 * Math.cos(a.lat * D)) },
      { lat: a.lat + 0.0004, lon: a.lon + 150 / (111_320 * Math.cos(a.lat * D)) },
    ];
    expect(clipNotables(cross, undefined, [gg], mk)).toBeNull();
    expect(clipNotables(along(0.1, 0.9, 200), undefined, [gg], mk)).toBeNull();
  });
  test("the corridor test street-far.ts uses, moved here: unchanged", () => {
    expect(onNotableBridge(44.08, 3.0227)).toBe(true);
    expect(onNotableBridge(37.8199, -122.4786)).toBe(true);
    expect(onNotableBridge(48.8566, 2.3522)).toBe(false);
    expect(notableBridgeAt(37.8199, -122.4786)?.id).toBe("golden-gate");
  });
});
