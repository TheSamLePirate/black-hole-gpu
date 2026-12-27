import { FORM_BAKE, GIANT_FORM_BAKE } from "../src/noise3d";
import { expect, test } from "bun:test";
import trace from "../src/shaders/trace.wgsl" with { type: "text" };
import { hash3u } from "../src/system/giant-clouds";

// Static contracts plus numerical witnesses. Actual pixels are checked separately by
// materials-ab (rooms) and detail-scans on a WebGPU device.
test("ground scans stay periodic after a scenery rebase and rotate their slopes back to the surface", () => {
  const ground = trace.slice(trace.indexOf("fn groundDetail(")).split("\n}")[0]!;
  const rotations = [...ground.matchAll(/vec2f\((\d+), (\d+)\)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
  const freq = ground
    .match(/let freq = vec3f\(([^)]+)\)/)![1]!
    .split(",")
    .map(Number);
  expect(rotations).toHaveLength(3);
  expect(ground).toContain("rot * (xy / 4096.0)");
  expect(ground).toContain("slope * rot");
  expect(ground).toContain("0.5 - d.b");
  expect(ground).toContain("xy / 16.0");
  expect(ground.match(/& vec2u\(255u\)/g)).toHaveLength(2);
  const periodic = (c: number, s: number) => Number.isInteger(c) && Number.isInteger(s);
  expect(periodic(128 * Math.cos(0.6458), 128 * Math.sin(0.6458))).toBe(false);
  for (const [i, [c, s]] of rotations.entries()) {
    expect(periodic(c, s)).toBe(true);
    expect(Math.hypot(c, s) / 4096).toBeCloseTo(freq[i]!, 8);
    // A slope along texture u follows the gradient of u, not the unrotated east axis.
    const right = (x: number, y: number) => Math.abs(s * x + c * y) < 1e-6;
    expect(right(c, -s)).toBe(true);
    if (s) expect(right(1, 0)).toBe(false);
  }
});

test("rooms correlate neighbours without increasing the expected lit fraction", () => {
  const windows = trace.slice(trace.indexOf("let share=select(select(0.28"), trace.indexOf("// (a mansard's brisis:"));
  expect(windows).toContain("select(1u,2u,work||shop)");
  expect(windows).toContain("select(groupSeed,hsh,(hsh&3u)==0u)");
  expect(windows).toContain("intensity*cov,occupied");
  expect(windows).toContain("if(occupied){WS_E+=lamp*intensity");
  const pcg = (v: number) => {
    const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
    const w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0;
    return ((w >>> 22) ^ w) >>> 0;
  };
  for (const [share, bits] of [
    [0.28, 1],
    [0.08, 2],
    [0.55, 2],
  ] as const) {
    let lit = 0,
      paired = 0,
      independent = 0;
    const count = 65536;
    for (let id = 0; id < count; id++) {
      const floor = id % 7;
      const cell = 516 - ((id ^ floor) & 3);
      const group = hash3u(id, floor, (cell + ((id ^ floor) & 3)) >>> bits);
      const on = (x: number) => (x >>> 8) / 16777216 < share;
      const room = (x: number) => {
        const h = pcg(group ^ x);
        return on((h & 3) === 0 ? h : group);
      };
      if (room(cell)) lit++;
      if (room(cell) && room(cell + 1)) paired++;
      if (on(hash3u(id, floor, cell)) && on(hash3u(id, floor, cell + 1))) independent++;
    }
    expect(Math.abs(lit / count - share)).toBeLessThan(0.01);
    expect(paired / count).toBeGreaterThan(independent / count + 0.025);
  }
});

test("only cumulus and anvils receive the extra vertical relief, with a fixed condensation level", () => {
  const shape = FORM_BAKE.slice(FORM_BAKE.indexOf("switch family"), FORM_BAKE.indexOf("column[k] = d"));
  expect(shape.match(/crestOffset/g)).toHaveLength(2);
  expect(shape.slice(shape.indexOf("case 3u:"))).not.toContain("crestOffset");
  expect(shape).toContain("band(h,0.13+turret,0.10+turret)");
  expect(GIANT_FORM_BAKE).not.toContain("crestOffset");
  // A positive displacement of the top alone would lift or lower the base if applied
  // to the centre without the matching change to half-height.
  for (const turret of [0.05, 0.22, 0.39]) {
    const base = (radius: number) => Math.abs(0.13 + turret - radius - 0.03) < 1e-6;
    expect(base(0.1 + turret)).toBe(true);
    expect(base(0.1)).toBe(false);
  }
});
