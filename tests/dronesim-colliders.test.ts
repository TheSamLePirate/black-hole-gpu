// PLAN-DRONE-SIM-AAA DS4a: the drone's local collision set (src/drone/colliders.ts) — a sphere against a building's prism (outside,
// on its roof, under a deck, inside it), a trunk, a broadleaf's crown, a conifer's cone; the deepest of a set; a frame's map.
import { describe, expect, test } from "bun:test";
import {
  type Collider,
  cone,
  cylinder,
  deepestContact,
  ellipsoid,
  floorUnder,
  frameMap,
  newContact,
  prism,
  sphereContact,
} from "../src/drone/colliders";

/** a 10 × 10 m square from (0, 0), as the scenery's edges */
const square = (x0: number, y0: number, s: number) => [
  x0,
  y0,
  x0 + s,
  y0,
  x0 + s,
  y0,
  x0 + s,
  y0 + s,
  x0 + s,
  y0 + s,
  x0,
  y0 + s,
  x0,
  y0 + s,
  x0,
  y0,
];

describe("the floor under a point (DS5: the roof or deck a rotor's ground effect sees — floorUnder)", () => {
  // (a building with a courtyard 15 m high; a deck 6–7 m over a low shed 3 m high; a tower 50 m high; a trunk, a crown, a cone)
  const list: Collider[] = [
    prism([...square(0, 0, 30), ...square(10, 10, 10)], 0, 15),
    prism(square(40, 0, 10), 6, 7),
    prism(square(40, 0, 10), 0, 3),
    prism(square(0, 40, 10), 0, 50),
    cylinder(65, 5, 0.3, 0, 4),
    ellipsoid(65, 5, 6, 2, 2, 2),
    cone(65, 25, 12, 8, 2),
  ];
  const under = (x: number, y: number, z: number) => floorUnder(list, x, y, z);
  test("over a roof, its top; just under the top (10 cm), still it; lower, inside the building, none", () => {
    expect(under(5, 5, 20)).toBe(15);
    expect(under(5, 5, 14.95)).toBe(15);
    expect(under(5, 5, 14.8)).toBe(Number.NEGATIVE_INFINITY);
  });
  test("over the courtyard, the street or a notch of its box: none", () => {
    expect(under(15, 15, 20)).toBe(Number.NEGATIVE_INFINITY);
    expect(under(35, 15, 20)).toBe(Number.NEGATIVE_INFINITY);
  });
  test("stacked: the highest under it — the deck over the shed, the shed under the deck", () => {
    expect(under(45, 5, 10)).toBe(7);
    expect(under(45, 5, 5)).toBe(3);
    // (the order of the set changes nothing)
    expect(floorUnder([...list].reverse(), 45, 5, 10)).toBe(7);
    expect(floorUnder([...list].reverse(), 45, 5, 5)).toBe(3);
  });
  test("a tower above it is not its floor; trunks, crowns and cones never are (their tops are not a surface the air meets)", () => {
    expect(under(5, 45, 20)).toBe(Number.NEGATIVE_INFINITY);
    expect(under(65, 5, 10)).toBe(Number.NEGATIVE_INFINITY);
    expect(under(65, 25, 15)).toBe(Number.NEGATIVE_INFINITY);
    // (the witness: over the tower, its roof)
    expect(under(5, 45, 60)).toBe(50);
  });
});

describe("a sphere against a building's prism", () => {
  const wall = prism(square(0, 0, 10), 0, 20);
  test("outside: touching a wall, pushed straight out of it; clear of it, nothing", () => {
    const c = newContact();
    // (0.1 m from the west wall, radius 0.15: 5 cm in)
    expect(sphereContact(wall, -0.1, 5, 8, 0.15, c)).toBe(true);
    expect(c.depth).toBeCloseTo(0.05, 9);
    expect([c.nx, c.ny, c.nz]).toEqual([-1, 0, 0]);
    expect(c.mat).toBe("concrete");
    expect(sphereContact(wall, -0.2, 5, 8, 0.15, c)).toBe(false);
  });
  test("on its roof: pushed up; above it, nothing; at a roof's edge, along the corner's diagonal", () => {
    const c = newContact();
    expect(sphereContact(wall, 5, 5, 20.1, 0.15, c)).toBe(true);
    expect(c.depth).toBeCloseTo(0.05, 9);
    expect([c.nx, c.ny, c.nz]).toEqual([0, 0, 1]);
    expect(sphereContact(wall, 5, 5, 20.2, 0.15, c)).toBe(false);
    // (beside the roof's west edge, above it: the edge's top the nearest point)
    expect(sphereContact(wall, -0.05, 5, 20.05, 0.15, c)).toBe(true);
    expect(c.nx).toBeCloseTo(-Math.SQRT1_2, 9);
    expect(c.nz).toBeCloseTo(Math.SQRT1_2, 9);
  });
  test("under a bridge's deck (a prism off the ground): free beneath it, pushed down at its intrados", () => {
    const deck = prism(square(0, 0, 10), 6, 7);
    const c = newContact();
    expect(sphereContact(deck, 5, 5, 3, 0.15, c)).toBe(false);
    expect(sphereContact(deck, 5, 5, 5.9, 0.15, c)).toBe(true);
    expect([c.nx, c.ny, c.nz]).toEqual([0, 0, -1]);
    expect(c.depth).toBeCloseTo(0.05, 9);
  });
  test("inside it (a fast step through a wall): out by the nearest face, the depth the way out plus the radius", () => {
    const c = newContact();
    expect(sphereContact(wall, 0.4, 5, 8, 0.15, c)).toBe(true);
    expect([c.nx, c.ny, c.nz]).toEqual([-1, 0, 0]);
    expect(c.depth).toBeCloseTo(0.55, 9);
    // (near the top inside: up)
    expect(sphereContact(wall, 5, 5, 19.8, 0.15, c)).toBe(true);
    expect([c.nx, c.ny, c.nz]).toEqual([0, 0, 1]);
  });
  test("a courtyard (a hole: its edges inside the outline) is free", () => {
    const ring = prism([...square(0, 0, 30), ...square(10, 10, 10)], 0, 15);
    const c = newContact();
    expect(sphereContact(ring, 15, 15, 5, 0.15, c)).toBe(false);
    expect(sphereContact(ring, 5, 5, 5, 0.15, c)).toBe(true);
  });
});

describe("a sphere against a tree", () => {
  test("a trunk: from the side, out radially; above its top, free", () => {
    const t = cylinder(0, 0, 0.2, 0, 4);
    const c = newContact();
    expect(sphereContact(t, 0.3, 0, 2, 0.15, c)).toBe(true);
    expect(c.depth).toBeCloseTo(0.05, 9);
    expect([c.nx, c.ny, c.nz]).toEqual([1, 0, 0]);
    expect(c.mat).toBe("wood");
    expect(sphereContact(t, 0.3, 0, 4.3, 0.15, c)).toBe(false);
  });
  test("a broadleaf's crown: inside it grown by the radius, along its gradient; outside, nothing", () => {
    const e = ellipsoid(0, 0, 10, 3, 3, 2);
    const c = newContact();
    expect(sphereContact(e, 3.1, 0, 10, 0.15, c)).toBe(true);
    expect([c.nx, c.ny, c.nz]).toEqual([1, 0, 0]);
    expect(c.depth).toBeCloseTo(0.05, 6);
    expect(c.mat).toBe("foliage");
    expect(sphereContact(e, 3.2, 0, 10, 0.15, c)).toBe(false);
    expect(sphereContact(e, 0, 0, 12.1, 0.15, c)).toBe(true);
    expect(c.nz).toBeCloseTo(1, 9);
  });
  test("a conifer's cone: wide at its base, narrow at its apex", () => {
    const k = cone(0, 0, 20, 10, 3);
    const c = newContact();
    // (its base at 10 m: 3 m wide; half-way up: 1.5 m)
    expect(sphereContact(k, 3.1, 0, 10, 0.15, c)).toBe(true);
    expect(sphereContact(k, 2, 0, 15, 0.15, c)).toBe(false);
    expect(sphereContact(k, 1.6, 0, 15, 0.15, c)).toBe(true);
    expect(c.nx).toBeCloseTo(1, 9);
  });
});

describe("the set", () => {
  test("the deepest of the contacts; none for a sphere in the open", () => {
    const list: Collider[] = [prism(square(0, 0, 10), 0, 20), cylinder(-0.4, 5, 0.25, 0, 4)];
    const c = newContact();
    // (touching the wall by 5 cm and the trunk by 10 cm: the trunk's)
    expect(deepestContact(list, -0.1, 5, 2, 0.15, c)).toBe(true);
    expect(c.mat).toBe("wood");
    expect(c.depth).toBeCloseTo(0.1, 9);
    expect(deepestContact(list, -5, -5, 2, 0.15, c)).toBe(false);
  });
});

describe("the set's deepest, every component", () => {
  test("its normal is the deepest contact's, whatever came before it (a wall facing south deeper than a trunk listed first)", () => {
    const list: Collider[] = [cylinder(5, -0.4, 0.25, 0, 4), prism(square(0, 0, 10), 0, 20)];
    const c = newContact();
    // (the trunk by 5 cm, the wall's south face by 10 cm: out southwards)
    expect(deepestContact(list, 5.4, 0.05, 2, 0.15, c)).toBe(true);
    expect(c.mat).toBe("concrete");
    expect(c.nx).toBeCloseTo(0, 9);
    expect(c.ny).toBeCloseTo(-1, 9);
    expect(c.nz).toBeCloseTo(0, 9);
  });
});

// ---- an oracle: the contact by its definition, written apart (winding number, every edge's nearest point), on random spheres
// round concave shapes — a building with a courtyard and a notch, a deck off the ground, a trunk, a cone, an ellipsoid —: the same
// contact or none, its depth and its normal. Ties (two faces at the same distance) are left out: either answer is right there.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** a ring's edges, as the scenery gives them (x0 y0 x1 y1 each) */
const ringEdges = (pts: [number, number][]) => pts.flatMap((p, i) => [...p, ...pts[(i + 1) % pts.length]!]);
/** a vertical solid's section at a height: inside or not, the nearest outline point, a tie between two nearest points */
type Section = (x: number, y: number) => { inside: boolean; ex: number; ey: number; d: number; tie: boolean };
function polygonSection(seg: number[]): Section {
  return (x, y) => {
    // (winding number: the signed angles each edge sweeps seen from the point)
    let wind = 0;
    let best = Infinity,
      second = Infinity,
      ex = x,
      ey = y;
    for (let i = 0; i < seg.length; i += 4) {
      const [x0, y0, x1, y1] = [seg[i]!, seg[i + 1]!, seg[i + 2]!, seg[i + 3]!];
      wind += Math.atan2((x0 - x) * (y1 - y) - (y0 - y) * (x1 - x), (x0 - x) * (x1 - x) + (y0 - y) * (y1 - y));
      const L = (x1 - x0) ** 2 + (y1 - y0) ** 2;
      const t = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / L));
      const qx = x0 + t * (x1 - x0),
        qy = y0 + t * (y1 - y0);
      const d = Math.hypot(x - qx, y - qy);
      if (d < best - 1e-12) {
        if (Math.hypot(qx - ex, qy - ey) > 1e-9) second = best;
        best = d;
        ex = qx;
        ey = qy;
      } else if (Math.hypot(qx - ex, qy - ey) > 1e-9) second = Math.min(second, d);
    }
    return { inside: Math.abs(wind) > Math.PI, ex, ey, d: best, tie: second - best < 1e-6 };
  };
}
const discSection =
  (cx: number, cy: number, R: (z: number) => number) =>
  (z: number): Section =>
  (x, y) => {
    const rho = Math.hypot(x - cx, y - cy);
    const rr = R(z);
    return { inside: rho < rr, ex: cx + ((x - cx) / rho) * rr, ey: cy + ((y - cy) / rho) * rr, d: Math.abs(rr - rho), tie: rho < 1e-6 };
  };
/** the contact by its definition (null: none; undefined: a tie, not judged) */
function vertical(sec: Section, bottom: number, top: number, p: number[], r: number) {
  const [px, py, pz] = p as [number, number, number];
  const s = sec(px, py);
  if (s.tie) return undefined;
  if (s.inside) {
    const ways = [
      { depth: s.d + r, n: [(s.ex - px) / s.d, (s.ey - py) / s.d, 0] },
      { depth: top - pz + r, n: [0, 0, 1] },
      { depth: pz - bottom + r, n: [0, 0, -1] },
    ].sort((a, b) => a.depth - b.depth);
    if (ways[1]!.depth - ways[0]!.depth < 1e-6) return undefined;
    return ways[0]!.depth > 0 ? ways[0]! : null;
  }
  const zc = Math.max(bottom, Math.min(top, pz));
  const v = [px - s.ex, py - s.ey, pz - zc];
  const d = Math.hypot(...v);
  return d < r ? { depth: r - d, n: v.map((k) => k / d) } : null;
}
function judge(c: Collider, ref: (p: number[], r: number) => { depth: number; n: number[] } | null | undefined, seed: number) {
  const rand = rng(seed);
  const [x0, y0, z0, x1, y1, z1] = c.box;
  const out = newContact();
  let met = 0,
    judged = 0;
  for (let k = 0; k < 6000; k++) {
    const r = 0.03 + 0.37 * rand();
    const p = [
      x0 - r - 1 + (x1 - x0 + 2 * r + 2) * rand(),
      y0 - r - 1 + (y1 - y0 + 2 * r + 2) * rand(),
      z0 - r - 1 + (z1 - z0 + 2 * r + 2) * rand(),
    ];
    const want = ref(p, r);
    if (want === undefined) continue;
    judged++;
    const got = sphereContact(c, p[0]!, p[1]!, p[2]!, r, out);
    if (got !== (want !== null))
      throw new Error(`${c.kind} at ${p.map((v) => v.toFixed(3))} r ${r.toFixed(3)}: ${got} vs ${want !== null}`);
    if (!want) continue;
    met++;
    expect(out.depth).toBeCloseTo(want.depth, 9);
    expect(out.nx).toBeCloseTo(want.n[0]!, 9);
    expect(out.ny).toBeCloseTo(want.n[1]!, 9);
    expect(out.nz).toBeCloseTo(want.n[2]!, 9);
  }
  return { met, judged };
}

describe("an oracle: every contact by its definition, on random spheres", () => {
  test("a building with a courtyard and a notch (concave), 0–12 m", () => {
    // (an L: a 20 × 20 m block, its north-east 8 × 8 m quarter cut out; a 4 × 4 m courtyard in its south-west)
    const seg = [
      ...ringEdges([
        [0, 0],
        [20, 0],
        [20, 12],
        [12, 12],
        [12, 20],
        [0, 20],
      ]),
      ...ringEdges([
        [4, 4],
        [4, 8],
        [8, 8],
        [8, 4],
      ]),
    ];
    const sec = polygonSection(seg);
    const k = judge(prism(seg, 0, 12), (p, r) => vertical(sec, 0, 12, p, r), 1);
    expect(k.met).toBeGreaterThan(300);
    expect(k.judged - k.met).toBeGreaterThan(300);
  });
  test("a bridge's deck off the ground (4–4.6 m): from below, from above, from its sides", () => {
    const seg = ringEdges([
      [-30, -3],
      [30, -3],
      [30, 3],
      [-30, 3],
    ]);
    const sec = polygonSection(seg);
    expect(judge(prism(seg, 4, 4.6), (p, r) => vertical(sec, 4, 4.6, p, r), 2).met).toBeGreaterThan(100);
  });
  test("a trunk and a conifer's cone (the section at the sphere's height)", () => {
    const disc = discSection(2, -1, () => 0.3);
    expect(judge(cylinder(2, -1, 0.3, 0, 6), (p, r) => vertical(disc(p[2]!), 0, 6, p, r), 3).met).toBeGreaterThan(300);
    const conic = discSection(-3, 2, (z) => (2.5 * (12 - Math.max(4, Math.min(12, z)))) / 8);
    expect(judge(cone(-3, 2, 12, 8, 2.5), (p, r) => vertical(conic(p[2]!), 4, 12, p, r), 4).met).toBeGreaterThan(300);
  });
  test("a broadleaf's crown (an ellipsoid grown by the radius: its gradient, its depth along its ray); at its very centre, up", () => {
    const [cx, cy, cz, rx, ry, rz] = [1, 2, 8, 3, 2, 2.5];
    const ref = (p: number[], r: number) => {
      const a = [rx + r, ry + r, rz + r];
      const q = [(p[0]! - cx) / a[0]!, (p[1]! - cy) / a[1]!, (p[2]! - cz) / a[2]!];
      const Q = Math.hypot(...q);
      if (Math.abs(Q - 1) < 1e-9) return undefined;
      if (Q >= 1) return null;
      const g = q.map((v, i) => v / a[i]!);
      const G = Math.hypot(...g);
      return { depth: ((1 - Q) * Math.hypot(p[0]! - cx, p[1]! - cy, p[2]! - cz)) / Q, n: g.map((v) => v / G) };
    };
    expect(judge(ellipsoid(cx, cy, cz, rx, ry, rz), ref, 5).met).toBeGreaterThan(300);
    const out = newContact();
    expect(sphereContact(ellipsoid(cx, cy, cz, rx, ry, rz), cx, cy, cz, 0.1, out)).toBe(true);
    expect([out.nx, out.ny, out.nz]).toEqual([0, 0, 1]);
    expect(Number.isFinite(out.depth) && out.depth > 0).toBe(true);
  });
});

describe("another frame into the flight's", () => {
  test("the same frame: the identity; one 100 m east, turned: its points where they are", () => {
    const f = { origin: [0, 0, 0], east: [1, 0, 0], north: [0, 1, 0], up: [0, 0, 1] };
    expect(frameMap(f, f)(1, 2, 3)).toEqual([1, 2, 3]);
    // (a frame 100 m east of the flight's, its east the flight's north: its (1, 0, 0) is the flight's (100, 1, 0))
    const g = { origin: [100, 0, 0], east: [0, 1, 0], north: [-1, 0, 0], up: [0, 0, 1] };
    const p = frameMap(g, f)(1, 0, 0);
    expect(p[0]).toBeCloseTo(100, 9);
    expect(p[1]).toBeCloseTo(1, 9);
    expect(p[2]).toBeCloseTo(0, 9);
  });
});
