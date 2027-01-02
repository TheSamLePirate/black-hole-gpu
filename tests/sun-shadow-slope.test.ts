// A slope never shadows its own triangles in the relief's shadow map (trace.wgsl liteSun, terrain-raster-hint.ts sunCascadeRead): the Mont
// Blanc's glaciers in waves and triangles, 2 Jan 2027 — the reach was the one a level ground asks. The rule's own figures read from the shaders,
// put through a bare slope seen from the Sun: what the map holds there, its 3 × 3 texels, and how far ahead of the point each one stands.
import { expect, test } from "bun:test";
import traceWGSL from "../src/shaders/trace.wgsl" with { type: "text" };
import { withSunShadow } from "../src/system/terrain-raster-hint";

const trace = withSunShadow(traceWGSL, true);
const num = (re: RegExp) => {
  const m = re.exec(trace);
  if (!m) throw new Error(`not in the shader: ${re}`);
  return m.slice(1).map(Number);
};
const [FLOOR] = num(/var reach = max\(base, ([\d.]+) \* H \/ f32\(N\)\);/) as [number];
const [SPAN] = num(/reach = max\(reach, ([\d.]+) \* H \/ f32\(N\) \* sqrt\(1\.0 - cl \* cl\) \/ cl\);/) as [number];
const [LEAST, MOST] = num(/SUN_LEAST = clamp\(up, ([\d.]+), ([\d.]+)\);/) as [number, number];
const [H, N] = [10_000, 2048];

/** liteSun's reach [m]: `slope`, `up` — the sines of the Sun's height over the slope and over a level ground */
const reachOf = (slope: number, up: number, old = false) => {
  const by = !old && slope > 0 && slope < up,
    cl = Math.min(Math.max(by ? slope : up, by ? Math.min(Math.max(up, LEAST), MOST) : LEAST), 1);
  return Math.max((FLOOR * H) / N, ((SPAN * H) / N) * (Math.sqrt(1 - cl * cl) / cl));
};
/** the farthest a 3 × 3 of texels stands ahead of a point of a bare slope towards the Sun [m]: the point anywhere in its texel */
const ahead = (slope: number) => {
  const texel = (2 * H) / N;
  return 1.5 * Math.SQRT2 * texel * (Math.sqrt(1 - slope * slope) / slope);
};

test("a slope the Sun stands 20° over or more never shadows itself, whatever the Sun's height; the level ground's rule did", () => {
  let before = 0;
  for (let up = 20; up <= 85; up += 5)
    for (let over = 20; over <= up; over += 1) {
      const s = Math.sin((over * Math.PI) / 180),
        u = Math.sin((up * Math.PI) / 180);
      // (the corner of the 3 × 3 is 6 % past the rule's round 4)
      expect(ahead(s)).toBeLessThan(1.07 * reachOf(s, u));
      if (ahead(s) > 1.07 * reachOf(s, u, true)) before++;
    }
  // (the witness: the Mont Blanc's slopes, the Sun 45° up and 25° over them)
  expect(before).toBeGreaterThan(100);
  expect(ahead(Math.sin(0.44))).toBeGreaterThan(2 * reachOf(Math.sin(0.44), Math.SQRT1_2, true));
});

test("the reach is never shorter than the level ground's, nor long enough to let the light through a cliff", () => {
  for (let up = 1; up <= 89; up++)
    for (let over = -60; over <= 89; over++) {
      const s = Math.sin((over * Math.PI) / 180),
        u = Math.sin((up * Math.PI) / 180),
        now = reachOf(s, u),
        was = reachOf(s, u, true);
      expect(now).toBeGreaterThanOrEqual(was - 1e-9);
      // (Yosemite at dawn: with no bound it was 390 m, a wall in the shade lit)
      if (now > was) expect(now).toBeLessThan(65);
    }
});

test("the ground's slope is the one its light reads, set by both kernels that light it", () => {
  // (shadeLiteLight, the deferred's; liteSurface, the kernel that lights as it goes)
  expect(trace).toMatch(/tn = terrainRasterNormal\(centre\); \}\n\s*SUN_GROUND = tn;/);
  expect(trace).toMatch(/SUN_GROUND = tn;\n\s*return liteLight\(/);
  expect(trace).toContain("let cl = clamp(dot(SUN_N, L.xyz), SUN_LEAST, 1.0);");
  expect(trace).toContain(`var<private> SUN_LEAST: f32 = ${LEAST};`);
  expect(trace).toMatch(/if \(!mesh && over > 0\.0 && over < up\) \{\s*SUN_N = SUN_GROUND;/);
});
