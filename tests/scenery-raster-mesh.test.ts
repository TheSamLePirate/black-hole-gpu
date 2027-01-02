// The raster's tree proxies (system/scenery-raster.ts) hold the shapes they stand for: a point of the unit sphere, the
// unit cone or the unit cylinder is never outside its proxy — a proxy too narrow would lose a tree's edge.
import { expect, test } from "bun:test";
import { fanReach, sceneryRasterMeshes } from "../src/system/scenery-raster";

type V = [number, number, number];
/** the proxy's faces (part p) as outward planes; true when every point is inside all of them */
function holds(mesh: Float32Array, part: number, points: V[]) {
  const tris: [V, V, V][] = [];
  const at = (i: number): V => [mesh[i]!, mesh[i + 1]!, mesh[i + 2]!];
  for (let i = 0; i < mesh.length; i += 12) {
    if (mesh[i + 3] !== part) continue;
    tris.push([at(i), at(i + 4), at(i + 8)]);
  }
  // (the proxy's centre: its vertices' mean, inside a convex shape — the planes turned outwards from it)
  const all = tris.flat();
  const c = [0, 1, 2].map((k) => all.reduce((s, p) => s + p[k]!, 0) / all.length) as V;
  let worst = Infinity;
  for (const [a, b, d] of tris) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const ln = Math.hypot(...n);
    if (ln < 1e-9) continue;
    n = n.map((x) => x / ln);
    const side = (p: V) => n[0]! * (p[0] - a[0]) + n[1]! * (p[1] - a[1]) + n[2]! * (p[2] - a[2]);
    if (side(c) > 0) n = n.map((x) => -x);
    for (const p of points) worst = Math.min(worst, -(n[0]! * (p[0] - a[0]) + n[1]! * (p[1] - a[1]) + n[2]! * (p[2] - a[2])));
  }
  return worst;
}
const sphere: V[] = [];
for (let i = 0; i < 400; i++) {
  const z = 1 - (2 * (i + 0.5)) / 400,
    r = Math.sqrt(1 - z * z),
    f = i * 2.399963;
  sphere.push([r * Math.cos(f), r * Math.sin(f), z]);
}
const cone: V[] = [];
for (let i = 0; i <= 20; i++)
  for (let k = 0; k < 64; k++) {
    const z = -i / 20,
      a = (k / 64) * 2 * Math.PI;
    cone.push([-z * Math.cos(a), -z * Math.sin(a), z]);
  }
const cylinder: V[] = [];
for (let i = 0; i <= 10; i++)
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * 2 * Math.PI;
    cylinder.push([Math.cos(a), Math.sin(a), i / 10]);
  }

test("the round crowns' proxies hold the unit sphere", () => {
  const [nearRound, , farRound] = sceneryRasterMeshes();
  expect(holds(nearRound!, 0, sphere)).toBeGreaterThanOrEqual(0);
  expect(holds(farRound!, 0, sphere)).toBeGreaterThanOrEqual(0);
});
test("the cones' proxies hold the unit cone and its base", () => {
  const [, nearCone, , farCone] = sceneryRasterMeshes();
  expect(holds(nearCone!, 1, cone)).toBeGreaterThanOrEqual(0);
  expect(holds(farCone!, 1, cone)).toBeGreaterThanOrEqual(0);
});
test("the trunks' proxies hold the unit cylinder", () => {
  const [nearRound, nearCone] = sceneryRasterMeshes();
  expect(holds(nearRound!, 2, cylinder)).toBeGreaterThanOrEqual(0);
  expect(holds(nearCone!, 2, cylinder)).toBeGreaterThanOrEqual(0);
});
test("the lighter proxies (20 faces near, octahedra and 4-sided pyramids far) hold their shapes too", () => {
  const [nearRound, nearCone, farRound, farCone] = sceneryRasterMeshes({ nearM: 150, near: "ico20", far: "octa" });
  expect(holds(nearRound!, 0, sphere)).toBeGreaterThanOrEqual(0);
  expect(holds(nearCone!, 1, cone)).toBeGreaterThanOrEqual(0);
  expect(holds(farRound!, 0, sphere)).toBeGreaterThanOrEqual(0);
  expect(holds(farCone!, 1, cone)).toBeGreaterThanOrEqual(0);
});

test("the far crowns the eye sees are of the crown's own size (B9: no lozenge of ground about them)", () => {
  const [, , farRound, , fan, cone] = sceneryRasterMeshes();
  // (the area seen, its triangles projected on the plane across the view: the fan's once, a solid's twice — front and back)
  const area = (m: Float32Array, at: (i: number) => [number, number]) => {
    let a = 0;
    for (let i = 0; i < m.length; i += 12) {
      const [p, q, r] = [at(i), at(i + 4), at(i + 8)];
      a += Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2;
    }
    return a;
  };
  const polar =
    (m: Float32Array) =>
    (i: number): [number, number] => [m[i + 1]! * Math.cos(m[i]!), m[i + 1]! * Math.sin(m[i]!)];
  expect(area(fan!, polar(fan!)) / Math.PI).toBeCloseTo(1, 5);
  expect(fanReach(8)).toBeLessThan(1.06);
  // (the witness: the octahedron it replaces, seen from above)
  expect(area(farRound!, (i) => [farRound![i]!, farRound![i + 1]!]) / 2 / Math.PI).toBeGreaterThan(1.8);
  // (the cone's outline: two of its base's corners square to the eye's bearing)
  const side = [...Array(cone!.length / 4).keys()]
    .filter((k) => cone![4 * k + 1]! > 0)
    .map((k) => Math.abs(Math.sin(cone![4 * k]!)) * cone![4 * k + 1]!);
  expect(Math.max(...side)).toBeCloseTo(1.03, 5);
});

test("a far tree the eye sees has its trunk, two triangles of its own width; the Sun's has none", async () => {
  // (2 Jan 2027: a 31 m tree at Étretat, its crown 8 m up, hung in the sky over the cliff — its foot on the ground, its bole not drawn)
  const [, , farRound, farCone, fan, cone] = sceneryRasterMeshes();
  const plate = (m: Float32Array) => {
    const at: number[][] = [];
    for (let i = 0; i < m.length; i += 4) if (m[i + 3] === 5) at.push([m[i]!, m[i + 2]!]);
    return at;
  };
  for (const m of [fan!, cone!]) {
    const p = plate(m);
    expect(p.length).toBe(6);
    expect([...new Set(p.map(String))].sort()).toEqual(["-1,0", "-1,1", "1,0", "1,1"]);
  }
  expect(plate(farRound!).length + plate(farCone!).length).toBe(0);
  const raster = await Bun.file(new URL("../src/system/scenery-raster.ts", import.meta.url)).text();
  expect(raster).toMatch(/part == 5u\) \{[\s\S]{0,420}lo \+ m\.z \* \(t\.trunkTop - lo\)/);
});

test("a far facade keeps the source's colour when a cell changes slot or crosses a 25 m boundary", async () => {
  const raster = await Bun.file(new URL("../src/system/scenery-raster.ts", import.meta.url)).text();
  const shader = await Bun.file(new URL("../src/shaders/trace.wgsl", import.meta.url)).text();
  const stable = (r: string, s: string) =>
    r.includes("var seed = farRec[12u * k + 9u] & 255u;") && r.includes("seed = t & 255u;") && s.includes("A = farWallAlbedo(fwm);");
  expect(stable(raster, shader)).toBe(true);
  expect(stable(raster.replace("farRec[12u * k + 9u]", "k"), shader)).toBe(false);
  expect(stable(raster, shader.replace("farWallAlbedo(fwm);", "farWallAlbedo(fwm) * block;"))).toBe(false);
});

test("the near facade consumes the skirt, excludes party walls and keeps the orthophoto off close dormers", async () => {
  const shader = await Bun.file(new URL("../src/shaders/trace.wgsl", import.meta.url)).text();
  const guards = [
    // (the skirt consumed: its first plane's w added to the standard metre — base = head.x + skirt since acd245501)
    "skirt+=scenery[roofRecord+1u].w",
    "height>=0.0 && p.z<eave-0.3",
    "!=5u && !blindWall",
    "mix(1.0, clamp(luminance(photo) / max(luminance(alb), 0.02), 0.6, 1.5), photoWeight)",
  ];
  const holds = (s: string) => guards.every((g) => s.includes(g));
  expect(holds(shader)).toBe(true);
  for (const guard of guards) expect(holds(shader.replace(guard, ""))).toBe(false);
});
