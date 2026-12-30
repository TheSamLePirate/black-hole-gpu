// PLAN-DRONE-SIM-AAA DS4c: the drone's collision set from the game's world (src/drone/world-colliders.ts) — a packed scene (a
// building, a bridge's deck, a tree: the walker's own solids, scenery-contact.ts) and a mesh cell's building (near-meshes.ts's
// leaves through NearSolids) as shapes in the flight's frame, where they are drawn; the drone thrown at them stops there, flies free
// under the deck. The witness: without the world, it goes through.
import { describe, expect, test } from "bun:test";
import { type Collider, newContact, sphereContact } from "../src/drone/colliders";
import { idleRadio } from "../src/drone/fc/controller";
import { DroneFlight } from "../src/drone/flight";
import { FPV5_FREESTYLE as af } from "../src/drone/presets";
import { worldColliders, type WorldSources } from "../src/drone/world-colliders";
import type { Vec3 } from "../src/physics";
import { WGS84_A } from "../src/system/ellipsoid";
import { ForestKind, forestFrame, forestTree, packCell, trunkOf } from "../src/system/forest";
import { localPoint, packScenery, SCENERY_GRID, sceneryFrame } from "../src/system/scenery-data";
import { SceneryContact } from "../src/system/scenery-contact";
import { polygonPrimitive } from "../src/system/scenery-geometry";

const ring = (cx: number, cy: number, r: number): Vec3[] => [
  [cx - r, cy - r, 0],
  [cx + r, cy - r, 0],
  [cx + r, cy + r, 0],
  [cx - r, cy + r, 0],
  [cx - r, cy - r, 0],
];
const frame = sceneryFrame(0, 0);
const reply = { id: 1, lat: 0, lon: 0, bounds: [-0.01, -0.01, 0.01, 0.01] as [number, number, number, number] };
const pixels = new Uint32Array(SCENERY_GRID ** 2).fill(30 << 24);

/** a scene at (0°, 0°): a 20 m building centred 30 m east, 8 m tall; a bridge's deck 4–4.5 m up, 30 m west; a broadleaf ~ the origin */
function scene() {
  const house = polygonPrimitive([ring(30, 0, 10)], 0, 8, 1, [0.5, 0.5, 0.5])!;
  const deck = polygonPrimitive([ring(-30, 0, 5)], 4, 4.5, 2, [0.1, 0.1, 0.1])!;
  const ff = forestFrame(0, 0, 200, (lat, lon) => localPoint(frame, lat, lon, 0));
  const cells = new Uint32Array(ff.w * ff.h);
  const i = Math.floor(ff.a[0]),
    j = Math.floor(ff.b[0]);
  cells[j * ff.w + i] = packCell(0, ForestKind.broadleaf, 12);
  const tree = forestTree(ff, cells[j * ff.w + i]!, i, j)!;
  return { c: new SceneryContact(reply, packScenery([house, deck], pixels, [], { frame: ff, cells, trees: 1 })), tree };
}
/** a scene with one tree of a kind at ~ the origin */
function oneTree(kind: ForestKind) {
  const ff = forestFrame(0, 0, 200, (lat, lon) => localPoint(frame, lat, lon, 0));
  const cells = new Uint32Array(ff.w * ff.h);
  const i = Math.floor(ff.a[0]),
    j = Math.floor(ff.b[0]);
  cells[j * ff.w + i] = packCell(0, kind, 12);
  const tree = forestTree(ff, cells[j * ff.w + i]!, i, j)!;
  return { c: new SceneryContact(reply, packScenery([], pixels, [], { frame: ff, cells, trees: 1 })), tree };
}
/** the drone placed `east` metres east of (0°, 0°), on the ground (the ellipsoid: the scene's ground at 0) */
const at = (east: number) => new DroneFlight(af, () => 0, { lat: 0, lon: east / WGS84_A, heading: Math.PI / 2 });
const touches = (list: readonly Collider[], p: Vec3, r = 0.15) => list.some((c) => sphereContact(c, p[0], p[1], p[2], r, newContact()));

describe("the scene's solids in the flight's frame", () => {
  test("the building where it is drawn: its west wall at 20 m east, its roof at 8 m; within reach only", () => {
    const { c } = scene();
    const d = at(18);
    const src: WorldSources = { scenery: () => c, near: () => null };
    const list = worldColliders(d.anchor, d.state.p, 5, src);
    const house = list.find((k) => k.kind === "prism" && k.top > 7)!;
    expect(house).toBeDefined();
    // (the drone's frame: its origin under it, 18 m east of the scene's — the wall 2 m east of it)
    expect(house.box[0]).toBeCloseTo(2, 2);
    expect(house.box[5]).toBeCloseTo(8, 2);
    expect(touches(list, [1.9, 0, 3])).toBe(true);
    expect(touches(list, [1.7, 0, 3])).toBe(false);
    // (out of reach: the drone 60 m west, the house not in its set)
    const far = at(-60);
    expect(worldColliders(far.anchor, far.state.p, 5, src).some((k) => k.kind === "prism" && k.top > 7)).toBe(false);
  });
  test("the deck: free under it, solid from 4 to 4.5 m", () => {
    const { c } = scene();
    const d = at(-30);
    const list = worldColliders(d.anchor, d.state.p, 5, { scenery: () => c, near: () => null });
    expect(touches(list, [0, 0, 2])).toBe(false);
    expect(touches(list, [0, 0, 4.25])).toBe(true);
    expect(touches(list, [0, 0, 4.7])).toBe(false);
  });
  test("the tree: its trunk and its crown, where the walker meets them", () => {
    const { c, tree } = scene();
    const d = at(tree.x);
    const list = worldColliders(d.anchor, d.state.p, 15, { scenery: () => c, near: () => null });
    expect(list.some((k) => k.kind === "cyl" && k.mat === "wood")).toBe(true);
    expect(list.some((k) => (k.kind === "ell" || k.kind === "cone") && k.mat === "foliage")).toBe(true);
    const trunk = trunkOf(tree);
    expect(touches(list, [0, tree.y, 0.5], 0.1)).toBe(true);
    expect(touches(list, [trunk.radius + 0.5, tree.y, 0.5], 0.1)).toBe(false);
  });
});

describe("the kinds of trees", () => {
  test("a conifer's crown is a cone (wide low, narrow high); a shrub has no trunk, its leaves only", () => {
    const fir = oneTree(ForestKind.conifer);
    const d = at(fir.tree.x);
    const list = worldColliders(d.anchor, d.state.p, 15, { scenery: () => fir.c, near: () => null });
    expect(list.some((k) => k.kind === "cone")).toBe(true);
    expect(list.some((k) => k.kind === "ell")).toBe(false);
    const bush = oneTree(ForestKind.shrub);
    const b = at(bush.tree.x);
    const shrub = worldColliders(b.anchor, b.state.p, 15, { scenery: () => bush.c, near: () => null });
    expect(trunkOf(bush.tree).radius).toBe(0);
    expect(shrub.some((k) => k.kind === "cyl")).toBe(false);
    expect(shrub.length).toBe(1);
  });
});

describe("a mesh cell's building", () => {
  test("its north and its base where they are: a leaf 20–30 m north, its base 12 m over the ellipsoid", () => {
    const seg = Float32Array.from([-5, 20, 5, 20, 5, 20, 5, 30, 5, 30, -5, 30, -5, 30, -5, 20]);
    const near = () => [{ origin: { lat: 0, lon: 0 }, leaves: [{ seg, bottom: 12, top: 30 }] }];
    const d = at(0);
    const [k] = worldColliders(d.anchor, d.state.p, 40, { scenery: () => null, near: () => near });
    expect(k!.box[1]).toBeCloseTo(20, 1);
    expect(k!.box[4]).toBeCloseTo(30, 1);
    expect(k!.box[2]).toBeCloseTo(12, 1);
    expect(k!.box[5]).toBeCloseTo(30, 1);
  });
  test("a far look for what stands over a height: a mesh's building lower than it left out, a taller one kept; without it, both", () => {
    const seg = Float32Array.from([10, -5, 20, -5, 20, -5, 20, 5, 20, 5, 10, 5, 10, 5, 10, -5]);
    const near = () => [
      {
        origin: { lat: 0, lon: 0 },
        leaves: [
          { seg, bottom: 0, top: 30 },
          { seg, bottom: 0, top: 8 },
        ],
      },
    ];
    const d = at(5);
    const src: WorldSources = { scenery: () => null, near: () => near };
    expect(worldColliders(d.anchor, d.state.p, 10, src, 12).map((k) => Math.round(k.box[5]!))).toEqual([30]);
    expect(worldColliders(d.anchor, d.state.p, 10, src).length).toBe(2);
  });
  test("its leaf (the cell's east/north, heights over the ellipsoid) where it stands", () => {
    // (a cell whose origin is (0°, 0°): a 10 m square 10–20 m east, 0–30 m over the ellipsoid)
    const seg = Float32Array.from([10, -5, 20, -5, 20, -5, 20, 5, 20, 5, 10, 5, 10, 5, 10, -5]);
    const near = () => [{ origin: { lat: 0, lon: 0 }, leaves: [{ seg, bottom: 0, top: 30 }] }];
    const d = at(5);
    const list = worldColliders(d.anchor, d.state.p, 10, { scenery: () => null, near: () => near });
    expect(list.length).toBe(1);
    expect(list[0]!.box[0]).toBeCloseTo(5, 2);
    expect(list[0]!.box[5]).toBeCloseTo(30, 2);
  });
});

describe("the drone in that world", () => {
  test("thrown at the building at 8 m/s: stopped at its wall; witness — without the world, through", () => {
    const { c } = scene();
    const src: WorldSources = { scenery: () => c, near: () => null };
    const throwAt = (s: WorldSources | null) => {
      const d = at(16);
      if (s) d.collect = (f, reach) => worldColliders(f.anchor, f.state.p, reach, s);
      d.state.p.set([0, 0, 4]);
      d.state.v.set([8, 0, 0]);
      let xMax = -Infinity;
      let first: string | null = null;
      const r = idleRadio();
      for (let i = 0; i < 240; i++) {
        d.advance(1 / 240, r);
        xMax = Math.max(xMax, d.state.p[0]!);
        first ??= d.hits.last?.mat ?? null;
      }
      return { d, xMax, first };
    };
    const hit = throwAt(src);
    // (its wall 4 m east of its start)
    expect(hit.xMax).toBeLessThan(4);
    // (its first strike the wall's; it then falls and its props' rims meet the ground)
    expect(hit.first).toBe("concrete");
    expect(throwAt(null).xMax).toBeGreaterThan(6);
  });
});
