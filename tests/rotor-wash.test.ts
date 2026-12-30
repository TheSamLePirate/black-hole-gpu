import { expect, test } from "bun:test";
import { washBack, washHold, washReach, washRing, washShare, washTorn } from "../src/sea/rotor-wash";

const file = (f: string) => Bun.file(new URL(`../src/shaders/${f}`, import.meta.url)).text();
const [own, trace] = await Promise.all([file("rotor-wash.wgsl"), file("trace.wgsl")]);

test("the open sea and the near one draw the same wash", () => {
  const at = trace.indexOf("// (rotor wash begin");
  expect(at).toBeGreaterThan(0);
  expect(trace.slice(at, at + own.length)).toBe(own);
  // (a witness: one figure changed is seen)
  expect(trace.slice(at, at + own.length)).not.toBe(own.replace("0.042", "0.043"));
});

/** a WGSL function of numbers, as the card reads it, in JavaScript */
const card = (name: string) => {
  const m = new RegExp(`fn ${name}\\(([^)]*)\\) -> f32 \\{([\\s\\S]*?)\\n?\\}`).exec(own)!;
  const names = [...m[1]!.matchAll(/(\w+): f32/g)].map((a) => a[1]!);
  const body = m[2]!.replaceAll("let ", "const ").replaceAll("min(", "Math.min(");
  return new Function("smoothstep", ...names, body).bind(null, (a: number, b: number, x: number) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  }) as (...v: number[]) => number;
};
test("the spray is thrown where the shader draws the crown", () => {
  const ring = card("rotor_wash_ring"),
    hold = card("rotor_wash_hold"),
    share = card("rotor_wash_share");
  for (const R of [5.3, 8, 11])
    for (const h of [0, 3, 8, 20, 60]) {
      expect(washRing(R, h)).toBeCloseTo(ring(R, h), 9);
      expect(washHold(R, h, 0.8)).toBeCloseTo(hold(R, h, 0.8), 9);
    }
  for (let v = 0; v < 60; v += 3) expect(washShare(v)).toBeCloseTo(share(v), 9);
  expect(own).toContain(`smoothstep(0.38, 0.88, hold)`);
  expect(washTorn(0.63)).toBeCloseTo(0.5, 9);
});

test("less with height and speed, never more; the ring held back before it, drawn out behind", () => {
  let before = 2;
  for (let h = 3; h < 120; h += 3) {
    const now = washHold(5.4, h, 1);
    expect(now).toBeLessThan(before);
    before = now;
  }
  // (3 m over the water it tears it off, at 40 m it only ruffles it, at 150 m nothing shows)
  expect(washTorn(washHold(5.4, 6, 1))).toBeGreaterThan(0.9);
  expect(washTorn(washHold(5.4, 43, 1))).toBe(0);
  expect(washHold(5.4, 43, 1)).toBeGreaterThan(0.1);
  expect(washHold(5.4, 150, 1)).toBeLessThan(0.03);
  expect(washShare(0)).toBe(1);
  expect(washShare(50)).toBe(0);
  // (flying west: the air goes by towards the east, and carries the foot there)
  const past = [8, 0];
  expect(washReach([-1, 0], past)).toBeLessThan(0.85);
  expect(washReach([1, 0], past)).toBeGreaterThan(1.3);
  expect(washReach([1, 0], [0, 0])).toBe(1);
  expect(washBack(10, past)).toEqual([4, 0]);
});
