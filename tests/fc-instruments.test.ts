import { describe, expect, test } from "bun:test";
import { GLYPH, radial, rosette } from "../src/ui/fc/instruments";

// The flight computer's instruments (docs/PLAN-CARTES-AAA.md C8): how a radius is drawn — the drawing itself is seen on the maps' bench.
const R = 6_378_137;

describe("the orbit's picture", () => {
  test("a low orbit's heights are enlarged, and by how much is told; the ground and the top keep their places", () => {
    const s = radial(R, R + 660e3, 100);
    expect(s.k).toBeGreaterThan(3);
    expect(s.at(R)).toBeCloseTo(66, 6);
    expect(s.at(R + 660e3)).toBeCloseTo(100, 6);
    // (even: 330 km halfway up)
    expect(s.at(R + 330e3)).toBeCloseTo(83, 6);
    // (under the ground, an impact's periapsis: inside the disc, never behind the centre)
    expect(s.at(R - 200e3)).toBeLessThan(66);
    expect(s.at(0)).toBe(0);
  });

  test("a wide orbit is true to scale", () => {
    const s = radial(R, 42_164e3, 100);
    expect(s.k).toBe(1);
    expect(s.at(R) / s.at(42_164e3)).toBeCloseTo(R / 42_164e3, 9);
  });

  test("higher is always drawn farther", () => {
    for (const top of [R + 200e3, 2.3 * R, 2.5 * R, 60 * R]) {
      const s = radial(R, top, 90);
      let was = -1;
      for (let k = 0; k <= 20; k++) {
        const d = s.at((top * k) / 20);
        expect(d).toBeGreaterThanOrEqual(was);
        was = d;
      }
    }
  });

  test("every operation has its sign", () => {
    for (const g of Object.values(GLYPH)) expect(g).toContain("<svg");
  });

  test("about Gargantua: a turn's rosette keeps between its apsides, and its periapsis advances", () => {
    const adv = 0.9;
    const L = rosette(8, 20, adv, 0, 2, 400);
    const r = L.map(([x, y]) => Math.hypot(x, y));
    expect(Math.min(...r)).toBeCloseTo(8, 6);
    expect(Math.max(...r)).toBeCloseTo(20, 2);
    // (now at the periapsis; one radial period back, the periapsis stood `adv` behind)
    const [x, y] = L.at(-1)!;
    expect(Math.atan2(y, x)).toBeCloseTo(0, 9);
    const [x1, y1] = L[200]!;
    expect(Math.hypot(x1, y1)).toBeCloseTo(8, 6);
    expect(Math.atan2(y1, x1)).toBeCloseTo(-adv, 9);
  });
});
