import { describe, expect, test } from "bun:test";
import { chainOnward } from "../src/system/bridge-ports";

// (20 Dec 2026 — the Pont Rouge's west end) A famous bridge's link — its deck carried on along the road on the ground from its end until
// its grade reaches the ground — followed only the road's first piece: OpenMapTiles cut the road into a 39 m piece there, and the link
// stopped at its end 2.5 m over the ground (e2e bridges-joints, a step off the deck). chainOnward carries the line on through the pieces
// that continue it.
const LAT = 49.6;
const k = 111_320 * Math.cos((LAT * Math.PI) / 180);
/** a point `e` m east and `n` m north of the origin */
const at = (e: number, n: number) => ({ lat: LAT + n / 111_132, lon: 6.1 + e / k });
const lengthOf = (l: { lat: number; lon: number }[]) => {
  let s = 0;
  for (let i = 1; i < l.length; i++) s += Math.hypot((l[i]!.lon - l[i - 1]!.lon) * k, (l[i]!.lat - l[i - 1]!.lat) * 111_132);
  return s;
};

describe("a link's road carried on through the pieces that continue it", () => {
  test("a short piece is carried on through the next, and the next one's reversed (positive)", () => {
    const first = [at(0, 0), at(39, 0)];
    const next = [at(39, 0), at(120, 5)];
    // (the third drawn the other way: its last point where the second stops)
    const third = [at(300, 10), at(120, 5)];
    const out = chainOnward(first, [third, next], 400);
    expect(out.length).toBe(4);
    expect(out[2]).toEqual(next[1]!);
    expect(out[3]).toEqual(third[0]!);
    expect(lengthOf(out)).toBeGreaterThan(290);
  });

  test("the same road in the next tile: its piece's end within 2.5 m, not on the same point", () => {
    const out = chainOnward([at(0, 0), at(50, 0)], [[at(51.5, 0.8), at(200, 0)]], 400);
    expect(out.length).toBe(3);
  });

  test("a crossing road, a piece too far, a turn over 45° are not continuations (negative)", () => {
    const first = [at(0, 0), at(39, 0)];
    // (a street at a right angle from the same point; a piece 6 m away; a turn of 60°)
    const crossing = [at(39, 0), at(39, 100)];
    const away = [at(45, 0), at(200, 0)];
    const turn = [at(39, 0), at(39 + 50, 50 * Math.tan((60 * Math.PI) / 180))];
    expect(chainOnward(first, [crossing, away, turn], 400)).toEqual(first);
  });

  test("the straightest of two continuations, and no more than the reach", () => {
    const first = [at(0, 0), at(39, 0)];
    const straight = [at(39, 0), at(500, 0)];
    const bend = [at(39, 0), at(200, 60)];
    const out = chainOnward(first, [bend, straight], 400);
    expect(out[2]).toEqual(straight[1]!);
    // (a piece is taken whole: the line may pass the reach by its last piece, then stops)
    expect(chainOnward(first, [straight, [at(500, 0), at(900, 0)]], 400).length).toBe(3);
  });

  test("each piece once: a loop of pieces ends", () => {
    const a = [at(0, 0), at(50, 0)];
    const b = [at(50, 0), at(60, 10)];
    const c = [at(60, 10), at(50.5, 0.5)];
    const out = chainOnward(a, [b, c], 1000, 2.5, 180);
    expect(out.length).toBeLessThanOrEqual(5);
  });
});
