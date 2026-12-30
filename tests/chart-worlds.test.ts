import { describe, expect, test } from "bun:test";
import { edmundsSample, millerTrains, millerWave, relief, SURF, type V3 } from "../src/terrain";
import { contourStep, crestsNear, groundOf, isTheirs, nextWall, sampleTile } from "../src/ui/chart/worlds";

// The chart of Gargantua's worlds (docs/PLAN-CARTES-AAA.md C7): the ground drawn is the ground flown; Miller's walls where the sea says.
const R = 6.371e6;
const dir = (lat: number, lon: number): V3 => {
  const a = (lat * Math.PI) / 180,
    b = (lon * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)];
};

describe("the ground of the chart", () => {
  test("its heights are the tracer's own function's, at the pixel's footprint", () => {
    for (const [la, lo] of [
      [-4, 123],
      [-54, 174],
      [12, -35],
    ] as const) {
      const q = dir(la, lo);
      const e = edmundsSample(q, R, 50);
      expect(groundOf("edmunds", q, R, 50).h).toBe(e.depth > 0 ? -e.depth : e.h);
      expect(groundOf("mann", q, R, 50).h).toBe(relief(SURF.ice, q, R, 50));
    }
    expect(groundOf("miller", dir(0, 20), R, 50).h).toBe(0);
  });

  test("a tile's pixel stands at its own place: Brand's camp, level, at 380 m", () => {
    const z = 14,
      n = 2 ** z;
    const X = ((123 + 180) / 360) * n,
      a = (-4 * Math.PI) / 180;
    const Y = ((1 - Math.asinh(Math.tan(a)) / Math.PI) / 2) * n;
    const T = sampleTile("edmunds", z, Math.floor(X), Math.floor(Y), 64, R);
    const i = 1 + Math.floor((X % 1) * 64),
      j = 1 + Math.floor((Y % 1) * 64);
    expect(T.h[j * T.N + i]!).toBeCloseTo(380, 0);
  });

  test("the contours: none from afar, their step growing with the pixel", () => {
    expect(contourStep(1000)).toBeNull();
    expect(contourStep(0.4)).toBe(5);
    expect(contourStep(1.5)).toBe(10);
    expect(contourStep(30)).toBe(200);
  });

  test("water is blue, sand is not; the worlds known", () => {
    const wet: number[] = [],
      dry: number[] = [];
    for (let k = 0; k < 400; k++) {
      const g = groundOf("edmunds", dir(((k * 37) % 120) - 60, (k * 53) % 360), R, 5000);
      (g.h < 0 ? wet : dry).push(g.col[2] - g.col[0]);
    }
    expect(wet.length).toBeGreaterThan(20);
    expect(Math.min(...wet)).toBeGreaterThan(0);
    expect(dry.length).toBeGreaterThan(20);
    expect([isTheirs("miller"), isTheirs("moon"), isTheirs(undefined)]).toEqual([true, false, false]);
  });
});

describe("Miller's walls", () => {
  const places = [
    [0, 20],
    [35, -120],
    [-50, 77],
  ] as const;

  test("the next wall comes when it is said: the sea stands high there then, and not before", () => {
    for (const [la, lo] of places)
      for (const t of [0, 40_000, 1.7e6]) {
        const w = nextWall(la, lo, t, R);
        const q = dir(la, lo);
        expect(w.inS).toBeGreaterThanOrEqual(0);
        const then = millerWave(q, t + w.inS, R, 100);
        expect(Math.abs(then.front)).toBeLessThan(30);
        expect(then.h).toBeGreaterThan(0.95 * w.height);
        // (the face is 2.5 km: ten minutes at 24 m/s is 14 km ahead of it — calm, but for another train's long back)
        if (w.inS > 1200)
          expect(millerWave(q, t + w.inS - 600, R, 100).crest === 0 || millerWave(q, t + w.inS - 600, R, 100).front < 0).toBe(true);
      }
  });

  test("each crest drawn is a crest of the sea, all along; it goes the way it is said to", () => {
    for (const [la, lo] of places) {
      const L = crestsNear(la, lo, 90_000, R, 3e6);
      expect(L.length).toBeGreaterThan(1);
      for (const c of L) {
        for (const p of [c.line[0]!, c.line[20]!, c.line.at(-1)!]) {
          const near = Math.min(...millerTrains(dir(p[0], p[1]), 90_000, R, 1e6).map((w) => Math.abs(w.s)));
          expect(near).toBeLessThan(30);
        }
        // a step the way it goes, at its nearest point: later, the crest is there
        const a = (c.way * Math.PI) / 180,
          step = 0.2;
        const ahead = dir(c.at[0] + step * Math.cos(a), c.at[1] + (step * Math.sin(a)) / Math.cos((c.at[0] * Math.PI) / 180));
        const s = (t: number) => millerWave(ahead, t, R, 1e6).h;
        const best = [0, 200, 400, 600, 800, 1000, 1200].map((k) => s(90_000 + k));
        expect(Math.max(...best)).toBeGreaterThan(best[0]! + 100);
      }
    }
  });
});
