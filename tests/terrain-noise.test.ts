import { expect, test } from "bun:test";
import { gnoise, type V3 } from "../src/terrain";

// The CPU relief's gradient noise (src/terrain.ts gnoise), rewritten without allocation (28 Dec 2026): the same number, to the bit, as the
// version it replaced — kept here as the reference —, or the ground under a craft would leave the ground drawn, and Edmunds' trees move.

const pcg = (v: number): number => {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
const hash3u = (x: number, y: number, z: number) => pcg((x ^ pcg((y ^ pcg(z)) >>> 0)) >>> 0);

/** the version before 28 Dec 2026; `grid`: the gradients' last step (1 023), another for the witness */
function reference(p: V3, grid = 1023): number {
  const i = p.map(Math.floor);
  const f = p.map((x, a) => x - i[a]!);
  const u = f.map((x) => x * x * x * (x * (x * 6 - 15) + 10));
  const n: number[] = [];
  for (let c = 0; c < 8; c++) {
    const o = [c & 1, (c >> 1) & 1, (c >> 2) & 1];
    const h = hash3u((i[0]! + o[0]!) >>> 0, (i[1]! + o[1]!) >>> 0, (i[2]! + o[2]!) >>> 0);
    const g = [h & 0x3ff, (h >>> 10) & 0x3ff, (h >>> 20) & 0x3ff].map((k) => (k * 2) / grid - 1);
    n.push(g[0]! * (f[0]! - o[0]!) + g[1]! * (f[1]! - o[1]!) + g[2]! * (f[2]! - o[2]!));
  }
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return (
    1.6 *
    mix(
      mix(mix(n[0]!, n[1]!, u[0]!), mix(n[2]!, n[3]!, u[0]!), u[1]!),
      mix(mix(n[4]!, n[5]!, u[0]!), mix(n[6]!, n[7]!, u[0]!), u[1]!),
      u[2]!,
    )
  );
}

/** the relief's domains: a planet's continents (±3) to its pebbles (±300 000), lattice corners and edges among them */
const points = (() => {
  let s = 20261228;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const out: V3[] = [
    [0, 0, 0],
    [-0, 1, -1],
    [-1, -1, -1],
    [2.5, -3, 7],
    [-1e-17, 1e-17, -1e-17],
  ];
  for (const reach of [3, 40, 2600, 60_000, 300_000])
    for (let i = 0; i < 8000; i++) out.push([(rnd() * 2 - 1) * reach, (rnd() * 2 - 1) * reach, (rnd() * 2 - 1) * reach]);
  return out;
})();
const differ = (g: (p: V3) => number) => points.filter((p) => g(p) !== reference(p)).length;

test("gnoise is the noise it replaced, to the bit, from the continents' scale to the pebbles' — another gradient grid is seen", () => {
  expect(differ(gnoise)).toBe(0);
  expect(differ((p) => reference(p, 1024))).toBeGreaterThan(points.length * 0.99);
});
