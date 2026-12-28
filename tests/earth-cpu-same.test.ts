import { expect, test } from "bun:test";
import { blackbodyXYZ, cie1931, planck } from "../src/physics";
import { NOTABLE_BRIDGES } from "../src/system/bridge-catalogue";
import { nearEndOf, type Wgs84 } from "../src/system/bridge-notable";
import { apexDistance, orientedBox, type Pt, type Side } from "../src/system/roofs";

// The Earth's CPU work made cheaper on 28 Dec 2026 without changing a result: each function against the plain version it replaced, kept
// here as the reference, to the bit; and a witness, a version slightly wrong, that is seen. (The lakes' and rivers' fill, the largest of
// them: tests/water-mask.test.ts.)

const D = Math.PI / 180;
function random(seed: number) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test("a famous bridge's end near a place: the same answer as every end measured — an end 1 % nearer is seen", () => {
  const rnd = random(11);
  const plain = (g: Wgs84, within: number, scale = 1) =>
    NOTABLE_BRIDGES.some((nb) =>
      nb.ends.some((e) => Math.hypot((g.lat - e.lat) * 111_132, (g.lon - e.lon) * 111_320 * Math.cos(e.lat * D)) * scale < within),
    );
  const near = nearEndOf(NOTABLE_BRIDGES);
  const asked = Array.from({ length: 20_000 }, () => {
    const e = NOTABLE_BRIDGES[Math.floor(rnd() * NOTABLE_BRIDGES.length)]!.ends[rnd() < 0.5 ? 0 : 1];
    const reach = rnd() < 0.5 ? 0.0012 : 0.02;
    return { g: { lat: e.lat + (rnd() - 0.5) * reach, lon: e.lon + (rnd() - 0.5) * reach }, within: rnd() < 0.5 ? 40 : 450 };
  });
  const answers = asked.map(({ g, within }) => plain(g, within));
  expect(answers.filter(Boolean).length).toBeGreaterThan(1000);
  expect(answers.filter((a) => !a).length).toBeGreaterThan(1000);
  expect(asked.filter(({ g, within }, i) => near(g, within) !== answers[i]).length).toBe(0);
  expect(asked.filter(({ g, within }, i) => plain(g, within, 0.99) !== answers[i]).length).toBeGreaterThan(0);
});

test("a black body's colour: the sum over its spectrum, whatever was asked before, and the caller's own to change", () => {
  const plain = (T: number) => {
    const out: [number, number, number] = [0, 0, 0];
    for (let l = 360; l <= 830; l += 1) {
      const b = planck(l, T);
      const c = cie1931(l);
      for (let k = 0; k < 3; k++) out[k]! += b * c[k]!;
    }
    return out;
  };
  for (const T of [5772, 5772, 3000, 5772, 12_000]) expect(blackbodyXYZ(T)).toEqual(plain(T));
  const mine = blackbodyXYZ(5772);
  mine[0] = -1;
  expect(blackbodyXYZ(5772)).toEqual(plain(5772));
});

test("a roof's apex: the same height as with the sloped sides looked up at each step — another set of sloped sides is seen", () => {
  const plain = (sides: Side[], sloped: Side[], box: ReturnType<typeof orientedBox>) => {
    if (!sloped.length) return 0;
    const f = (u: number, v: number) => {
      const x = box.cx + u * box.ux + v * -box.uy,
        y = box.cy + u * box.uy + v * box.ux;
      const d = (s: Side) => s.q - x * s.nx - y * s.ny;
      const inside = Math.min(...sides.map(d));
      return inside < 0 ? inside * 1e3 : Math.min(...sides.filter((s) => sloped.includes(s)).map(d));
    };
    const g = 0.381966;
    const golden = (lo: number, hi: number, fn: (x: number) => number) => {
      let [a, b] = [lo, hi];
      let c = a + g * (b - a),
        d = b - g * (b - a);
      let fc = fn(c),
        fd = fn(d);
      for (let i = 0; i < 40; i++) {
        if (fc < fd) {
          [a, c, fc] = [c, d, fd];
          d = b - g * (b - a);
          fd = fn(d);
        } else {
          [b, d, fd] = [d, c, fc];
          c = a + g * (b - a);
          fc = fn(c);
        }
      }
      return Math.max(fc, fd);
    };
    return Math.max(
      0,
      golden(-box.hu, box.hu, (u) => golden(-box.hv, box.hv, (v) => f(u, v))),
    );
  };
  const rnd = random(7);
  let other = 0;
  for (let i = 0; i < 150; i++) {
    const n = 3 + Math.floor(rnd() * 6),
      R = 4 + rnd() * 12;
    const ring: Pt[] = Array.from({ length: n }, (_, j) => {
      const a = (2 * Math.PI * (j + 0.6 * rnd())) / n;
      return [R * Math.cos(a), R * Math.sin(a)];
    });
    const sides: Side[] = ring.map((a, j) => {
      const b = ring[(j + 1) % n]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nx = (b[1] - a[1]) / length,
        ny = -(b[0] - a[0]) / length;
      return { a, b, nx, ny, q: a[0] * nx + a[1] * ny, length, party: false };
    });
    const sloped = sides.filter(() => rnd() < 0.7);
    const box = orientedBox(ring);
    const want = plain(sides, sloped, box);
    expect(apexDistance(sides, sloped, box)).toBe(want);
    if (apexDistance(sides, sides, box) !== want) other++;
  }
  expect(other).toBeGreaterThan(20);
});
