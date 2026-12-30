// The worlds the near sea lies on (src/sea/world.ts): Edmunds's shore where its relief has it, on its own sphere.
import { expect, test } from "bun:test";
import { Coast, coastAnchor, toGeodetic, toLocal } from "../src/sea/near-coast";
import { edmundsWorld } from "../src/sea/world";
import { edmundsSample } from "../src/terrain";

const R = 6_371_000,
  D = Math.PI / 180;
const W = edmundsWorld(R);
/** the study's shore A (docs/ETUDE-MER-EDMUNDS.md §2): its water's edge, the way to the water */
const A = { lat: 2.5 * D, lon: 136.98103 * D, to: 225 * D };

test("a sphere's places go there and back, as far from the Earth's ellipsoid as the two differ", () => {
  const s = coastAnchor(45 * D, 1, W.a, W.f);
  expect(s.north).toBeCloseTo(R, 3);
  expect(s.east).toBeCloseTo(R * Math.cos(45 * D), 3);
  const [x, z] = toLocal(s, ...toGeodetic(s, 1200, -700));
  expect([x, z].map((v) => Math.round(v * 1e3) / 1e3)).toEqual([1200, -700]);
  // (the negative witness: the ellipsoid's own metres a radian are others, by kilometres a radian)
  expect(Math.abs(coastAnchor(45 * D, 1).north - s.north)).toBeGreaterThan(3000);
});

test("the land is the relief's, the bed its depth, the same everywhere the game reads it", () => {
  for (let k = 0; k < 400; k++) {
    const lat = Math.asin(((k * 0.61803) % 1) * 2 - 1),
      lon = ((k * 0.7548) % 1) * 2 * Math.PI,
      c = Math.cos(lat);
    const s = edmundsSample([c * Math.cos(lon), c * Math.sin(lon), Math.sin(lat)], R, 2),
      h = W.source.land(lat, lon);
    expect(h).toBe(s.depth > 0 ? -s.depth : s.h);
  }
  expect([W.tide(), W.source.tidal?.(), W.source.depth(0, 0).sure]).toEqual([0, true, 0]);
});

test("the shore of A lies where the relief crosses the sea, its bed the relief's own", () => {
  const a = coastAnchor(A.lat, A.lon, W.a, W.f),
    c = new Coast(a, W.source);
  for (let i = 0; i < 1000 && !c.follow(0, 0, 1e9); i++);
  const out = (m: number): [number, number] => [Math.sin(A.to) * m, -Math.cos(A.to) * m];
  expect(Math.abs(c.toShore(...out(0)))).toBeLessThan(8);
  expect(c.toShore(...out(60))).toBeGreaterThan(30);
  expect(c.toShore(...out(-60))).toBeLessThan(-20);
  for (const m of [20, 50, 100]) expect(c.height(...out(m))).toBeCloseTo(W.source.land(...toGeodetic(a, ...out(m))), 0);
});
