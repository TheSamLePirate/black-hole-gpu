import { expect, test } from "bun:test";
import { linearOf, METALS } from "../src/metals";

// The metals' colours in the shaders are the table's (src/metals.ts): one authority, written linear in each shader that draws one.
const FILES = ["ship", "jwst"];
const found = async (f: string) => {
  const src = await Bun.file(`src/shaders/${f}.wgsl`).text();
  return [...src.matchAll(/^const (\w+) = vec3f\(([\d., ]+)\);/gm)]
    .filter((m) => m[1]! in METALS)
    .map((m) => [m[1] as keyof typeof METALS, m[2]!.split(",").map(Number)] as const);
};
test("each metal's constant is its measured reflectance, linear", async () => {
  const all = (await Promise.all(FILES.map(found))).flat();
  expect(new Set(all.map(([n]) => n))).toEqual(new Set(Object.keys(METALS) as (keyof typeof METALS)[]));
  for (const [name, v] of all) linearOf(METALS[name]).forEach((x, i) => expect(Math.abs(x - v[i]!)).toBeLessThan(0.002));
});
test("the witness: the gold the JWST had (0.96, 0.62, 0.09) is not gold's", () => {
  expect(Math.abs(linearOf(METALS.GOLD)[2] - 0.09)).toBeGreaterThan(0.15);
});
