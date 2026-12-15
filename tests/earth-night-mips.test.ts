import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { LIGHTS_FLOOR, LIGHTS_POW, lightsDown, lightsDrawn } from "../src/system/earth-maps";

// The night map's mips keep the light the tracer draws (15 Dec 2026, Sam's view from 59 445 km: the cities faded with the
// distance at the same exposure — the map's level was averaged, the floor and the power applied after).

/** a level's mip chain by a down function: n levels of 4 → 1 over a square of 4^k texels, the town one texel lit */
function chain(down: (r: number[]) => number, lit: number, dark: number, k: number) {
  let lv = Array.from({ length: 4 ** k }, (_, i) => (i === 0 ? lit : dark));
  while (lv.length > 1) {
    const next: number[] = [];
    for (let i = 0; i < lv.length; i += 4) next.push(down(lv.slice(i, i + 4)));
    lv = next;
  }
  return lv[0]!;
}
const plain = (r: number[]) => r.reduce((a, b) => a + b, 0) / r.length;

test("a town alone in the dark: its light kept at every level (positive witness: the plain mean loses it)", () => {
  // (a town's texel at 0.8, the countryside at the map's dark blue 0.04)
  for (const k of [1, 2, 3, 4]) {
    const want = (lightsDrawn(0.8) + (4 ** k - 1) * lightsDrawn(0.04)) / 4 ** k;
    const got = lightsDrawn(chain(lightsDown, 0.8, 0.04, k));
    expect(got / want).toBeGreaterThan(0.97);
    expect(got / want).toBeLessThan(1.03);
    // (averaged plainly: from 4×4 texels on, under a tenth of its light — 8.6 % at 4×4, none from 8×8)
    if (k >= 2) expect(lightsDrawn(chain(plain, 0.8, 0.04, k)) / want).toBeLessThan(0.1);
  }
});

test("dark ground stays dark, lit ground stays as lit (negative witness)", () => {
  expect(lightsDown([0.03, 0.05, 0.04, 0.06])).toBeCloseTo(0.045, 6);
  expect(lightsDown([0.6, 0.6, 0.6, 0.6])).toBeCloseTo(0.6, 6);
  expect(lightsDrawn(lightsDown([0.2, 0.9, 0.5, 0.3]))).toBeCloseTo(
    (lightsDrawn(0.2) + lightsDrawn(0.9) + lightsDrawn(0.5) + lightsDrawn(0.3)) / 4,
    6,
  );
});

test("the twin's law is the tracer's: its floor and power in trace.wgsl", () => {
  const src = readFileSync("src/shaders/trace.wgsl", "utf8");
  expect(src).toContain(`let lamp = max(lights - ${LIGHTS_FLOOR}, 0.0) / ${(1 - LIGHTS_FLOOR).toFixed(2)};`);
  expect(src).toContain(`pow(lamp, ${LIGHTS_POW})`);
});
