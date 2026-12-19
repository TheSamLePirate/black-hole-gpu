import { expect, test } from "bun:test";
import { PbfWriter } from "pbf";
import {
  BARRIER_OPEN,
  BARRIER_SKIRT_M,
  BARRIER_TAG,
  BarrierMat,
  barrierMesh,
  barrierOf,
  detailTile,
  POOL_COPING,
  POOL_TAG,
  POOL_WATER,
  poolMesh,
  subdivide,
  tagMetres,
} from "../src/system/barriers";

// PLAN-CLOTURES-PISCINES-AAA CP0: the walls, fences, hedges and pools of Overture's base theme — their specs from OSM's tags, their
// triangles on the ground.

type Feat = { type: 2 | 3; props: Record<string, string>; rings: [number, number][][] };
const zz = (n: number) => (n << 1) ^ (n >> 31);
/** a vector tile (extent 4096): each layer its features, string properties */
function tile(layers: Record<string, Feat[]>): Uint8Array {
  const pbf = new PbfWriter();
  for (const [name, feats] of Object.entries(layers)) {
    const keys: string[] = [],
      values: string[] = [];
    const ix = (a: string[], s: string) => (a.includes(s) ? a.indexOf(s) : a.push(s) - 1);
    const tagsOf = feats.map((f) => Object.entries(f.props).flatMap(([k, v]) => [ix(keys, k), ix(values, v)]));
    pbf.writeMessage(
      3,
      (_: null, p: PbfWriter) => {
        p.writeVarintField(15, 2);
        p.writeStringField(1, name);
        feats.forEach((s, k) =>
          p.writeMessage(
            2,
            (_: null, f: PbfWriter) => {
              f.writePackedVarint(2, tagsOf[k]!);
              f.writeVarintField(3, s.type);
              const g: number[] = [];
              let cx = 0,
                cy = 0;
              for (const r of s.rings) {
                g.push((1 << 3) | 1, zz(r[0]![0] - cx), zz(r[0]![1] - cy));
                [cx, cy] = r[0]!;
                g.push(((r.length - 1) << 3) | 2);
                for (let i = 1; i < r.length; i++) {
                  g.push(zz(r[i]![0] - cx), zz(r[i]![1] - cy));
                  [cx, cy] = r[i]!;
                }
                if (s.type === 3) g.push((1 << 3) | 7);
              }
              f.writePackedVarint(4, g);
            },
            null,
          ),
        );
        for (const key of keys) p.writeStringField(3, key);
        for (const v of values) p.writeMessage(4, (_: null, w: PbfWriter) => w.writeStringField(1, v), null);
        p.writeVarintField(5, 4096);
      },
      null,
    );
  }
  return pbf.finish();
}
const sq = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

test("lengths from OSM's tags: metres, centimetres, feet; nonsense refused", () => {
  expect(tagMetres("2")).toBe(2);
  expect(tagMetres("1,8 m")).toBeCloseTo(1.8);
  expect(tagMetres("180 cm")).toBeCloseTo(1.8);
  expect(tagMetres("6'")).toBeCloseTo(1.83, 2);
  expect(tagMetres("tall")).toBeNull();
  expect(tagMetres("0")).toBeNull();
  expect(tagMetres(undefined)).toBeNull();
});

test("a barrier's spec from its class and tags: kinds, materials, heights, see-through fences", () => {
  // (a garden wall: rendered, 1.8 m by default; a tagged height kept, held to plausible ones)
  expect(barrierOf("wall", {})).toMatchObject({ kind: "wall", mat: BarrierMat.Render, height: 1.8, open: false });
  expect(barrierOf("wall", { height: "2.4", material: "brick" })).toMatchObject({ mat: BarrierMat.Brick, height: 2.4 });
  expect(barrierOf("wall", { height: "40" })!.height).toBe(8);
  expect(barrierOf("wall", { wall: "dry_stone" })).toMatchObject({ mat: BarrierMat.DryStone, height: 1 });
  expect(barrierOf("wall", { wall: "retaining_wall" })).toMatchObject({ kind: "retaining", height: 0 });
  expect(barrierOf("retaining_wall", {})).toMatchObject({ kind: "retaining", mat: BarrierMat.Stone, height: 0 });
  expect(barrierOf("city_wall", {})).toMatchObject({ kind: "cityWall", height: 7, thickness: 2 });
  expect(barrierOf("hedge", {})).toMatchObject({ kind: "hedge", mat: BarrierMat.Hedge, height: 1.6 });
  // (fences: the French wire mesh by default, see-through; railings, boards; a solid panel not see-through)
  expect(barrierOf("fence", {})).toMatchObject({ kind: "fence", mat: BarrierMat.ChainLink, open: true, thickness: 0 });
  expect(barrierOf("fence", { fence_type: "railing" })).toMatchObject({ mat: BarrierMat.Railing, open: true, height: 1.2 });
  expect(barrierOf("fence", { fence_type: "wood" })).toMatchObject({ mat: BarrierMat.Wood, open: true });
  expect(barrierOf("fence", { fence_type: "concrete" })).toMatchObject({ mat: BarrierMat.Panel, open: false });
  expect(barrierOf("fence", { fence_type: "hedge" })).toMatchObject({ kind: "hedge" });
  expect(barrierOf("fence", { material: "metal", height: "2" })).toMatchObject({ mat: BarrierMat.Railing, height: 2 });
  // (not ours: the roads' guard rails and kerbs, gates, bollards)
  for (const c of ["kerb", "gate", "bollard", "guard_rail", "lift_gate", "ditch"]) expect(barrierOf(c, {})).toBeNull();
});

test("a base tile's barriers and pools decoded; indoor pools and other features left out", () => {
  const t = tile({
    infrastructure: [
      {
        type: 2,
        props: { subtype: "barrier", class: "fence", source_tags: '{"barrier":"fence","fence_type":"chain_link","height":"2"}' },
        rings: [
          [
            [10, 10],
            [500, 10],
            [500, 600],
          ],
        ],
      },
      {
        type: 2,
        props: { subtype: "barrier", class: "wall", source_tags: '{"barrier":"wall","material":"stone"}' },
        rings: [
          [
            [0, 100],
            [300, 100],
          ],
        ],
      },
      {
        type: 2,
        props: { subtype: "barrier", class: "kerb" },
        rings: [
          [
            [0, 0],
            [100, 0],
          ],
        ],
      },
      {
        type: 2,
        props: { subtype: "power", class: "power_line" },
        rings: [
          [
            [0, 0],
            [100, 0],
          ],
        ],
      },
      { type: 3, props: { subtype: "barrier", class: "hedge" }, rings: [sq(1000, 1000, 1200, 1100)] },
    ],
    water: [
      { type: 3, props: { subtype: "human_made", class: "swimming_pool" }, rings: [sq(2000, 2000, 2100, 2050)] },
      {
        type: 3,
        props: { subtype: "human_made", class: "swimming_pool", source_tags: '{"indoor":"yes"}' },
        rings: [sq(3000, 3000, 3100, 3050)],
      },
      { type: 3, props: { subtype: "lake", class: "lake" }, rings: [sq(0, 0, 400, 400)] },
    ],
  });
  const d = detailTile(t);
  expect(d.extent).toBe(4096);
  expect(d.barriers.map((b) => b.spec.kind)).toEqual(["fence", "wall", "hedge"]);
  expect(d.barriers[0]!.spec).toMatchObject({ mat: BarrierMat.ChainLink, height: 2, open: true });
  expect(d.barriers[0]!.points).toHaveLength(3);
  expect(d.barriers[1]!.spec.mat).toBe(BarrierMat.Stone);
  // (the hedge's polygon: its outer ring as its line, closed)
  expect(d.barriers[2]!.points.length).toBeGreaterThanOrEqual(4);
  expect(d.pools).toHaveLength(1);
  expect(d.pools[0]!.rings[0]!.length).toBeGreaterThanOrEqual(4);
  // (an empty or foreign tile: nothing)
  expect(detailTile(new Uint8Array(0))).toMatchObject({ barriers: [], pools: [] });
});

test("a line cut into steps, its points kept", () => {
  const s = subdivide(
    [
      [0, 0],
      [10, 0],
      [10, 1],
    ],
    3,
  );
  expect(s[0]).toEqual([0, 0]);
  expect(s).toContainEqual([10, 0]);
  expect(s.at(-1)).toEqual([10, 1]);
  for (let i = 1; i < s.length; i++) expect(Math.hypot(s[i]![0] - s[i - 1]![0], s[i]![1] - s[i - 1]![1])).toBeLessThanOrEqual(3 + 1e-9);
});

// a slope: the ground rising 0.1 m a metre eastwards from 50 m
const slope = (x: number, _y: number) => 50 + 0.1 * x;
const zs = (m: { positions: number[] }) => m.positions.filter((_, i) => i % 3 === 2);

test("a wall stands on the ground: its top at its height over the higher side, its foot under the lower, a skirt", () => {
  const spec = barrierOf("wall", {})!;
  const m = barrierMesh(
    [
      [0, 0],
      [30, 0],
    ],
    spec,
    slope,
  )!;
  expect(m.tag).toBe((BARRIER_TAG | BarrierMat.Render) >>> 0);
  expect(m.positions.length / 3).toBe(4 * 11); // 30 m in 3 m steps: 11 points, four vertices each
  expect((m.positions.length / 3) % 2).toBe(0);
  // (each point's foot under its ground by the skirt, its top 1.8 m over it)
  for (let v = 0; v < m.positions.length / 3; v++) {
    const [x, y, z] = m.positions.slice(3 * v, 3 * v + 3) as [number, number, number];
    const top = v % 2 === 1;
    if (top) expect(z).toBeCloseTo(slope(x, y) + 1.8, 1);
    else expect(z).toBeLessThanOrEqual(slope(x, y) - BARRIER_SKIRT_M + 1e-9);
  }
  // (two faces, its top: six triangles a step; its two ends four)
  expect(m.triangles.length / 3).toBe(10 * 6 + 4);
  for (const k of m.triangles) expect(k).toBeLessThan(m.positions.length / 3);
});

test("a see-through fence: one plane in (foot, top) pairs from an even vertex, tagged open", () => {
  const m = barrierMesh(
    [
      [0, 0],
      [0, 9],
    ],
    barrierOf("fence", {})!,
    slope,
  )!;
  expect(m.tag & BARRIER_OPEN).toBe(BARRIER_OPEN);
  expect(m.tag & 15).toBe(BarrierMat.ChainLink);
  const z = zs(m);
  for (let i = 0; i < z.length; i += 2) {
    expect(z[i + 1]! - z[i]!).toBeCloseTo(1.5 + BARRIER_SKIRT_M);
    expect(z[i + 1]!).toBeCloseTo(50 + 1.5);
  }
  expect(m.triangles.length / 3).toBe(2 * 3);
});

test("a retaining wall holds the step of the ground it stands on", () => {
  // (a step: 40 m to the north, 43 m to the south — the wall along x at y = 0)
  const step = (_x: number, y: number) => (y > 0 ? 40 : 43);
  const m = barrierMesh(
    [
      [0, 0],
      [6, 0],
    ],
    barrierOf("retaining_wall", {})!,
    step,
  )!;
  const z = zs(m);
  expect(Math.max(...z)).toBeCloseTo(43.3);
  expect(Math.min(...z)).toBeCloseTo(40 - BARRIER_SKIRT_M);
});

test("a hedge: its top uneven and narrower than its foot", () => {
  const m = barrierMesh(
    [
      [0, 0],
      [20, 0],
    ],
    barrierOf("hedge", {})!,
    () => 0,
  )!;
  const tops = zs(m).filter((_, i) => i % 2 === 1);
  expect(Math.max(...tops) - Math.min(...tops)).toBeGreaterThan(0.05);
  for (const t of tops) expect(Math.abs(t - 1.6)).toBeLessThanOrEqual(1.6 * 0.14 + 1e-9);
  // (the left foot's y and the left top's: narrower at the top)
  expect(Math.abs(m.positions[4]!)).toBeLessThan(Math.abs(m.positions[1]!));
});

test("a pool: flat water at the higher ground about it, a coping band over it and its side down to the lowest", () => {
  const ring: [number, number][] = [
    [0, 0],
    [10, 0],
    [10, 5],
    [0, 5],
  ];
  const p = poolMesh([ring], slope)!;
  expect(p.water.tag).toBe((POOL_TAG | POOL_WATER) >>> 0);
  expect(p.coping.tag).toBe((POOL_TAG | POOL_COPING) >>> 0);
  const zw = zs(p.water);
  for (const z of zw) expect(z).toBeCloseTo(51 + 0.03);
  expect(p.water.triangles.length / 3).toBe(2);
  expect((p.water.positions.length / 3) % 2).toBe(0);
  const zc = zs(p.coping);
  expect(Math.max(...zc)).toBeCloseTo(51.08);
  expect(Math.min(...zc)).toBeLessThan(50);
  // (the coping outside the water: its mitred outer corners past the ring by its width along each side)
  const xs = p.coping.positions.filter((_, i) => i % 3 === 0),
    ys = p.coping.positions.filter((_, i) => i % 3 === 1);
  expect(Math.min(...xs)).toBeCloseTo(-0.35, 5);
  expect(Math.max(...ys)).toBeCloseTo(5.35, 5);
  // (the same pool clockwise: its coping outside still)
  const cw = poolMesh([[...ring].reverse()], slope)!;
  expect(Math.min(...cw.coping.positions.filter((_, i) => i % 3 === 0))).toBeLessThan(-0.3);
  // (too small, too large)
  expect(poolMesh([sq(0, 0, 1, 1)], slope)).toBeNull();
  expect(poolMesh([sq(0, 0, 100, 100)], slope)).toBeNull();
});

test("CP1: packed after the scene's other meshes — each piece's vertices from an even one (a fence's (foot, top) pairs), its tag a triangle", async () => {
  const { packScenery, SCENERY_BYTES, SCENERY_GRID, structCableTag } = await import("../src/system/scenery-data");
  const wall = barrierMesh(
    [
      [0, 0],
      [6, 0],
    ],
    barrierOf("wall", {})!,
    () => 0,
  )!;
  const fence = barrierMesh(
    [
      [0, 5],
      [9, 5],
    ],
    barrierOf("fence", {})!,
    () => 0,
  )!;
  const pool = poolMesh([sq(20, 0, 30, 5)], () => 0)!;
  // (a structure's cable of three vertices before them — an odd count: the details padded to an even vertex)
  const odd = { positions: [0, 0, 0, 1, 0, 0, 2, 0, 0], triangles: [0, 1, 2], tag: structCableTag(0.5, false, 1) };
  const pieces = [wall, fence, pool.water, pool.coping];
  const packed = packScenery(
    [],
    new Uint32Array(SCENERY_GRID ** 2),
    [],
    undefined,
    SCENERY_GRID,
    SCENERY_BYTES,
    undefined,
    [],
    [],
    [],
    [],
    [],
    undefined,
    [odd],
    pieces,
  );
  const f = new Float32Array(packed),
    u = new Uint32Array(packed);
  const meshOffset = f[12]!,
    vertices = f[13]!,
    triangleOffset = f[14]!,
    triangles = f[11]!;
  expect(triangles).toBe(1 + pieces.reduce((n, m) => n + m.triangles.length / 3, 0));
  expect(vertices).toBe(3 + 1 + pieces.reduce((n, m) => n + m.positions.length / 3, 0));
  const tags = Array.from(u.subarray(triangleOffset * 4 + triangles * 3, triangleOffset * 4 + triangles * 3 + triangles));
  expect(tags[0]).toBe(odd.tag);
  let at = 1;
  for (const m of pieces) {
    expect(tags.slice(at, at + m.triangles.length / 3).every((t) => t === m.tag)).toBe(true);
    at += m.triangles.length / 3;
  }
  // (the fence's first vertex even, its (foot, top) pairs — read back from the packed positions)
  const firstFence = 3 + 1 + wall.positions.length / 3;
  expect(firstFence % 2).toBe(0);
  const z = (k: number) => f[meshOffset * 4 + k * 3 + 2]!;
  expect(z(firstFence + 1) - z(firstFence)).toBeCloseTo(1.5 + BARRIER_SKIRT_M, 5);
  // (its triangles index into its own vertices)
  const tri0 = triangleOffset * 4 + 3 * (1 + wall.triangles.length / 3);
  expect(u[tri0]).toBe(firstFence + fence.triangles[0]!);
});
