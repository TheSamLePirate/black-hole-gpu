import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// The Shuttle's re-entry seen from its deck (ship.wgsl shuttleShock): the hot gas swept up before the windshield in gusts lights the whole
// image, so it must swell and sink, not beat from a frame to the next (seen in the film ATLANTIS, 28 Dec 2026: the deck's light up or down
// by a third within a frame or two). The shader's own line is read and run here over a minute of flight.
const wgsl = readFileSync(new URL("../src/shaders/ship.wgsl", import.meta.url), "utf8");

const hash3 = (x: number, y: number, z: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2246822519 | 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const vnoise = ([x, y, z]: readonly [number, number, number]) => {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (f: number) => f * f * (3 - 2 * f);
  const [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  const at = (c: number) =>
    mix(mix(hash3(i, j, k + c), hash3(i + 1, j, k + c), u), mix(hash3(i, j + 1, k + c), hash3(i + 1, j + 1, k + c), u), v);
  return mix(at(0), at(1), w);
};

/** the light before the windshield over a minute, 24 times a second: the gusts' own lines, summed over one pane and up the flow */
function light(gust: string, amp: string): number[] {
  const g = new Function("vnoise", "vec3f", "p", "past", "tm", `return ${gust}`);
  const a = new Function("pow", "gust", `return ${amp}`);
  const out: number[] = [];
  for (let f = 0; f < 24 * 60; f++) {
    let s = 0;
    for (let x = 0; x <= 0.8; x += 0.2)
      for (let past = 0.5; past < 4; past += 0.25) {
        const v = g(vnoise, (...q: number[]) => q, { x }, past, 100 + f / 24);
        s += a(Math.pow, v) * Math.exp(-past / 9);
      }
    out.push(s);
  }
  return out;
}
/** how fast it beats: the largest change within a twelfth of a second — two film frames —, against its brightest */
const beat = (l: number[]) => {
  let most = 0;
  for (let i = 2; i < l.length; i++) most = Math.max(most, Math.abs(l[i]! - l[i - 2]!));
  return most / Math.max(...l);
};

const gustOf = wgsl.match(/let gust = ([^;]+);/)![1]!;
const ampOf = wgsl.match(/wash = bow \* exp\(-past \/ 9\.0\) \* (\(0\.07 \+ [\d.]+ \* pow\(gust, [\d.]+\)\))/)![1]!;
const mean = (l: number[]) => l.reduce((s, v) => s + v, 0) / l.length;
// (as it was until 28 December 2026)
const OLD = light(
  "vnoise(vec3f(p.x * 0.8 + 7.0, past * 0.22 - tm * 6.0, tm * 1.3)) * 0.65 + vnoise(vec3f(p.x * 2.1, past * 0.5 - tm * 13.0, 4.0)) * 0.35",
  "(0.07 + 14.0 * pow(gust, 5.0))",
);

test("the gusts of plasma before the windshield swell and sink, no beat", () => {
  const now = light(gustOf, ampOf);
  expect(beat(now)).toBeLessThan(0.15);
  // (still alive: it swells and sinks by a quarter at least)
  expect(Math.min(...now) / Math.max(...now)).toBeLessThan(0.75);
  // (as bright in the mean as it was)
  expect(mean(now) / mean(OLD)).toBeGreaterThan(0.8);
  expect(mean(now) / mean(OLD)).toBeLessThan(1.25);
});

test("the measure sees a beat: the gusts as they were", () => {
  expect(beat(OLD)).toBeGreaterThan(0.4);
});
