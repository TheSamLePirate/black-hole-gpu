import { expect, test } from "bun:test";
import { type F35Mesh, parseF35 } from "../src/f35/model";

// The F-35's lift fan stays inside its hull, its doors shut (scripts/build-f35.py): its well, a cylinder level with the spine, stood 40 cm out of the
// shoulders behind the canopy — seen by Sam in flight, 28 Dec 2026.
const mesh = async () => {
  const gz = await Bun.file(`${import.meta.dir}/../assets/f35/f35.bin`).bytes();
  const u = Bun.gunzipSync(gz);
  return parseF35(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer);
};
/** what of the well stands over the skin or under the belly there [m]; the front, open under the canopy's rear, left out */
function out(m: F35Mesh, lift = 0): number {
  const part = (i: number) => Math.floor(m.verts[10 * i + 7]!);
  const id = (n: string) => m.parts.findIndex((p) => p.name === n);
  const well = id("lift fan well");
  const hull = new Set(["airframe", "lift fan door", "lift fan lower door left", "lift fan lower door right"].map(id));
  for (const n of ["left", "right"]) hull.add(id(`auxiliary inlet door ${n}`));
  const V = (i: number) => [m.verts[10 * i]!, m.verts[10 * i + 1]!, m.verts[10 * i + 2]!] as const;
  type P = readonly [number, number, number];
  const tris: [P, P, P][] = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    if (!hull.has(part(m.idx[t]!))) continue;
    const T: [P, P, P] = [V(m.idx[t]!), V(m.idx[t + 1]!), V(m.idx[t + 2]!)];
    if (T.some((v) => Math.abs(v[0]) < 1.2 && v[2] > 0.6 && v[2] < 3.6)) tris.push(T);
  }
  let worst = 0,
    seen = 0;
  for (let i = 0; i < m.verts.length / 10; i++) {
    if (part(i) !== well) continue;
    const [x, y, z] = V(i);
    if (z > 3.15) continue;
    const at: number[] = [];
    for (const [a, b, c] of tris) {
      const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
      const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
      if (u >= 0 && v >= 0 && u + v <= 1) at.push(u * a[1] + v * b[1] + (1 - u - v) * c[1]);
    }
    if (at.length < 2) continue;
    seen++;
    worst = Math.max(worst, y + (y > 1.2 ? lift : 0) - Math.max(...at), Math.min(...at) - y);
  }
  expect(seen).toBeGreaterThan(50);
  return worst;
}

test("the lift fan's well and the inlets' floor: under the skin all round; lifted 30 cm, seen out of it", async () => {
  const m = await mesh();
  expect(out(m)).toBe(0);
  expect(out(m, 0.3)).toBeGreaterThan(0.2);
});
