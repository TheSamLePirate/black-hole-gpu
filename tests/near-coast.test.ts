import { expect, test } from "bun:test";
import { bedDepth, CELL, Coast, coastAnchor, nearest, shut, toGeodetic, toLocal } from "../src/sea/near-coast";

const A = coastAnchor(0.75, 0.1);
/** a straight shore along x at z = 0: land to the south, rising at `slope` from `edge` */
const shore = (slope: number, edge = 0.7, depth = 0, sure = 0) =>
  new Coast(A, {
    land: (lat, lon) => {
      const [, z] = toLocal(A, lat, lon);
      return z > 0 ? edge + slope * z : 0;
    },
    depth: () => ({ depth, sure }),
  });
const settle = (c: Coast, x = 0, z = 0) => {
  for (let i = 0; i < 1000 && !c.follow(x, z, 1e9); i++);
};

test("the anchor's metres go there and back, on the ellipsoid", () => {
  const [x, z] = toLocal(A, ...toGeodetic(A, 1234, -987));
  expect(x).toBeCloseTo(1234, 6);
  expect(z).toBeCloseTo(-987, 6);
  // (one degree of latitude at 43°: 111.1 km)
  expect((A.north * Math.PI) / 180).toBeCloseTo(111_100, -2);
});

test("the nearest set cell, exact against the plain search", () => {
  const n = 40,
    mask = new Uint8Array(n * n);
  for (const c of [5, 777, 1201, 1599]) mask[c] = 1;
  const got = nearest(mask, n);
  for (let c = 0; c < n * n; c++) {
    let best = 1e9;
    for (const s of [5, 777, 1201, 1599]) best = Math.min(best, Math.hypot((c % n) - (s % n), Math.floor(c / n) - Math.floor(s / n)));
    expect(got.distance[c]!).toBeCloseTo(best, 4);
    expect(mask[got.cell[c]!]).toBe(1);
  }
});

test("a gentle shore: a bed that falls away, a bar where the swell breaks", () => {
  expect(bedDepth(0, 1)).toBe(0);
  expect(bedDepth(88, 1)).toBeLessThan(bedDepth(50, 1));
  expect(bedDepth(300, 1)).toBeGreaterThan(5);
  // (a cliff's foot: deeper at once, no bar)
  expect(bedDepth(20, 30)).toBeGreaterThan(2 * bedDepth(20, 1));
  expect(bedDepth(88, 30)).toBeGreaterThan(bedDepth(50, 30));
});

test("an inland water is the sea's where it joins it, and no sea behind its dyke", () => {
  // (the sea north of z = 0; two canals 24 m wide run south from it, the west one shut off by a dyke of 40 m)
  const canal = (x: number, z: number) => Math.abs(Math.abs(x) - 200) < 12 && z > (x < 0 ? 40 : 0) && z < 400;
  const at = (inland: boolean) => {
    const c = new Coast(A, {
      land: (lat, lon) => {
        const [x, z] = toLocal(A, lat, lon);
        return z < 0 || canal(x, z) ? 0 : 1.5;
      },
      ...(inland && { inland: (lat: number, lon: number) => canal(...toLocal(A, lat, lon)) }),
      depth: () => ({ depth: 0, sure: 0 }),
    });
    settle(c);
    return [c.toShore(-200, 200) > 0, c.toShore(200, 200) > 0, c.toShore(0, -100) > 0, c.toShore(0, 100) > 0, c.height(-200, 200) > 0];
  };
  expect(at(true)).toEqual([false, true, true, false, true]);
  // (not told which waters are inland, the shut canal was the sea: waves in it, sand along it)
  expect(at(false)).toEqual([true, true, true, false, false]);
  const mask = Uint8Array.from([0, 0, 1, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0]),
    lake = Uint8Array.from([0, 1, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0]);
  // (the last row's end is wet and no lake: the sea's, alone)
  expect(shut(mask, lake, 4)).toEqual([3, 7, 8, 12, 13]);
});

test("land, strand and bed meet without a step", () => {
  const c = shore(0.05);
  settle(c);
  expect(c.ready).toBe(true);
  expect(c.sea).toBeGreaterThan(0.4);
  expect(c.toShore(0, -200)).toBeCloseTo(200, -1);
  let last = c.height(3, -120);
  for (let z = -120; z < 60; z += 0.25) {
    const h = c.height(3, z);
    expect(Math.abs(h - last)).toBeLessThan(0.12);
    last = h;
  }
  expect(c.height(0, 50)).toBeCloseTo(0.7 + 2.5, 1);
  // the water's edge lies off the land's: a strand to run up
  expect(c.height(0, -2)).toBeGreaterThan(0);
  expect(c.height(0, -40)).toBeLessThan(-1);
});

test("the measured depth offshore, not at the shore", () => {
  const c = shore(0.05, 0.7, 35, 1);
  settle(c);
  expect(c.height(0, -900)).toBeCloseTo(-35, 0);
  expect(c.height(0, -30)).toBeGreaterThan(-4);
});

test("the window follows the eye, and gives the same heights from one to the next", () => {
  const c = shore(0.05);
  settle(c);
  const before = [-400, -100, -10, 5, 80].map((z) => c.height(200, z));
  settle(c, 700, 0);
  [-400, -100, -10, 5, 80].forEach((z, i) => expect(c.height(200, z)).toBeCloseTo(before[i]!, 2));
  expect(c.follow(700 + CELL, 0, 1e9)).toBe(false);
});

test("a lagoon at a mountain's foot is as shallow as it was measured; a cape's foot falls to what was", () => {
  const lagoon = shore(1.2, 0.7, 1.5, 1),
    cape = shore(1.2, 0.7, 40, 1);
  settle(lagoon);
  settle(cape);
  for (const z of [-60, -100, -300]) expect(lagoon.height(0, z)).toBeGreaterThan(-3.2);
  expect(cape.height(0, -60)).toBeLessThan(-14);
  expect(cape.height(0, -300)).toBeCloseTo(-40, 0);
});

test("depths that come in after the land are told, and taken; out of the window, the land and the depths as given", () => {
  let depth = 0;
  const c = new Coast(A, {
    land: (lat, lon) => (toLocal(A, lat, lon)[1] > 0 ? 3 : 0),
    depth: () => ({ depth, sure: depth ? 1 : 0 }),
  });
  settle(c);
  expect(c.height(0, -500)).toBeGreaterThan(-20);
  expect(c.height(0, -2500)).toBe(-3);
  expect(c.height(0, 2500)).toBe(3);
  depth = 30;
  c.again();
  settle(c);
  expect(c.height(0, -500)).toBeCloseTo(-30, 3);
  expect(c.height(0, -2500)).toBe(-30);
  expect(c.changed.some(([x0, z0, x1, z1]) => x0 <= 0 && x1 >= 0 && z0 <= -500 && z1 >= -500)).toBe(true);
});

test("a window that has moved tells what it holds that the old one did not; one read again unchanged, nothing", () => {
  const c = new Coast(coastAnchor(0.75, 0.1), { land: () => 0, depth: () => ({ depth: 8, sure: 1 }) });
  const read = (x: number) => {
    for (let i = 0; i < 5000; i++) if (c.follow(x, 0, 1e9)) return;
  };
  read(0);
  expect(c.changed).toEqual([]);
  c.again();
  read(0);
  expect(c.changed).toEqual([]);
  read(600);
  const told = (x: number, z: number) => c.changed.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
  expect(told(1500, 0)).toBe(true);
  expect(told(1500, 900)).toBe(true);
  // (further than either: read from the source itself, before as after)
  expect(told(4000, 0)).toBe(false);
  expect(told(600, 0)).toBe(false);
});

test("a cove the coarse measure has for land is no deeper than what is measured off it; a cape's foot stays deep", () => {
  // (a steep shore, land south of z = 0; the measure begins 150 m out: `off` metres deep there)
  const about = (off: number) => {
    const c = new Coast(A, {
      land: (lat, lon) => {
        const [, zz] = toLocal(A, lat, lon);
        return zz > 0 ? 0.7 + 0.8 * zz : 0;
      },
      depth: (lat, lon) => {
        const [, zz] = toLocal(A, lat, lon);
        return zz < -150 ? { depth: off, sure: 1 } : { depth: 0, sure: 0 };
      },
    });
    settle(c);
    return (z: number) => c.height(0, z);
  };
  // (without any measure, the guess such a shore makes: what the cove had)
  expect(about(0)(-80)).toBeLessThan(-6);
  const cove = about(1.5);
  expect(cove(-80)).toBeWithin(-2.4, -0.8);
  expect(about(20)(-80)).toBeLessThan(-6);
  // (no step where the measure begins)
  let step = 0;
  for (let z = -60; z > -260; z -= 4) step = Math.max(step, Math.abs(cove(z) - cove(z - 4)));
  expect(step).toBeLessThan(0.4);
});
