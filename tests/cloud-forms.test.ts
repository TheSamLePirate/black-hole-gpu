import { cloudStability } from "./e2e/lib/cloud-stability";
import { CSM_N, withCloudShadow } from "../src/system/cloud-shadow";
import post from "../src/shaders/post.wgsl" with { type: "text" };
import trace from "../src/shaders/trace.wgsl" with { type: "text" };
import { WXGRID_N, sameWeatherSamples } from "../src/system/weather-grid-layout";
import { cloudDiagonal, cloudDriftJump, cloudMotionPx, performanceCloudHistory } from "../src/system/cloud-pass";
import { expect, test } from "bun:test";
import { CLOUD_DETAILS, CLOUD_FORMS, cloudStyle, defaultSettings, type Settings } from "../src/settings";
import { FORM_COUNT, FORM_LEVELS, FORM_Z, NOISE_DEPTH } from "../src/noise3d";
import { verifySettingsGraph } from "../src/settings/graph/verify";

test("weather style is a bounded grid record, including legacy saves", () => {
  expect(cloudStyle(defaultSettings())).toEqual({ form: 0, detail: 1 });
  expect(cloudStyle({} as Settings)).toEqual({ form: 0, detail: 1 });
  expect(CLOUD_FORMS.length - 1).toBe(FORM_COUNT);
  for (const [form, cloudForm] of CLOUD_FORMS.entries())
    for (const [detail, cloudDetail] of CLOUD_DETAILS.entries()) {
      expect(cloudStyle({ cloudForm, cloudDetail })).toEqual({ form, detail });
    }
  const defaults = { ...defaultSettings(), cloudForm: "not-a-cloud", cloudDetail: "invalid" };
  const graph = verifySettingsGraph({ defaults, skipConsumerScan: true });
  for (const key of ["cloudForm", "cloudDetail"]) expect(graph.violations.some((v) => v.id.includes(key))).toBe(true);
});

test("linear filtering never enters the adjacent formation or the blue noise slice", () => {
  const fits = (bias: number) => {
    for (let i = 0; i < FORM_COUNT; i++)
      for (const h of [0, 0.001, 0.5, 0.999, 1]) {
        const start = FORM_Z + i * FORM_LEVELS;
        const z = Math.fround(Math.fround((start + bias + h * (FORM_LEVELS - 1)) / NOISE_DEPTH) * NOISE_DEPTH) - 0.5;
        if (z < start - 0.00005 || z > start + FORM_LEVELS - 1 + 0.00005) return false;
      }
    return true;
  };
  expect(fits(0.5)).toBe(true);
  expect(fits(0)).toBe(false);
});

test("performance may reuse a valid slow view only, and never an off-camera probe", () => {
  expect(performanceCloudHistory("performance", 3.99, true, false)).toBe(true);
  for (const style of CLOUD_DETAILS.slice(1)) expect(performanceCloudHistory(style, 0, true, false)).toBe(false);
  expect(performanceCloudHistory("performance", 4, true, false)).toBe(false);
  expect(performanceCloudHistory("performance", 0, false, false)).toBe(false);
  expect(performanceCloudHistory("performance", 0, true, true)).toBe(false);
  expect(performanceCloudHistory("performance", Number.NaN, true, false)).toBe(false);
});

test("a weather change beyond the first row invalidates the upload, an identical forecast does not", () => {
  const data = new Float32Array(WXGRID_N * WXGRID_N * 4);
  const next = data.slice();
  expect(sameWeatherSamples(data, next)).toBe(true);
  next[next.length - 4] = 0.7;
  expect(sameWeatherSamples(data, next)).toBe(false);
  expect(sameWeatherSamples(data, undefined)).toBe(false);
  expect(sameWeatherSamples(undefined, undefined)).toBe(true);
});

test("weather animation translates the noise without scaling the planet with the clock", () => {
  const shape = trace.slice(trace.indexOf("fn wxShape("), trace.indexOf("let n = cloudNoise(x);", trace.indexOf("fn wxShape(")));
  const stable = (source: string) => {
    const field = source.match(/let x = wxAt\(q,1600\.0\)([^;]+);/)?.[1] ?? "";
    const radial = field.split("+ vec3f")[0] ?? "";
    return radial.includes("hn") && !/tev|phase|time/.test(radial) && field.includes(",phase)");
  };
  expect(stable(shape)).toBe(true);
  expect(stable(shape.replace("hn*(L.y-L.x)/1600.0", "hn*(L.y-L.x)/1600.0-0.25*tev"))).toBe(false);
});

test("the first yaw, roll or translation above the limit gets a complete cloud frame", () => {
  const view = { fwd: [0, 0, 1], up: [0, 1, 0] } as const;
  const reuse = (next: Parameters<typeof cloudMotionPx>[0], parallax = 0) =>
    performanceCloudHistory("performance", cloudMotionPx(next, view, 0.001, parallax), true, false);
  expect(reuse(view)).toBe(true);
  expect(reuse({ ...view, fwd: [0.005, 0, 0.9999875] })).toBe(false);
  expect(reuse({ ...view, up: [0.005, 0.9999875, 0] })).toBe(false);
  expect(reuse(view, 0.004)).toBe(false);
  expect(reuse({ ...view, fwd: [0.002, 0, 0.999998] }, 0.0021)).toBe(false);
});

test("checkerboard history uses several fresh samples even in a marched lane", () => {
  const body = post.slice(post.indexOf("fn cloudTemporal("), post.indexOf("// Temporal upsampling"));
  expect(body).toContain("offset - vec2i(2)");
  expect(body).toContain("let stride = select(1, 2, amort)");
  expect(body).toContain("j += stride");
  expect(body).toContain("i += stride");
  // Exercise every phase and edge including odd-sized dispatches. A
  // 3x3 neighbourhood in a marched lane is the regression witness.
  function valid(radius: number) {
    for (let n = 6; n <= 9; n++)
      for (let phase = 0; phase < 2; phase++)
        for (let p = 0; p < n; p++) {
          const first = p + ((p & 1) ^ phase) - radius;
          let count = 0;
          for (let x = first; x <= p + radius; x += 2) {
            if (x < 0 || x >= n) continue;
            if ((x & 1) !== phase) return false;
            count++;
          }
          if (!count || ((p & 1) === phase && count < 2)) return false;
        }
    return true;
  }
  expect(valid(2)).toBe(true);
  expect(valid(1)).toBe(false);
});

test("a light cache read inverts its encoding, including on both sides of 900 m", () => {
  const coherent = (source: string) =>
    source.includes("vec4f(sqrt(max(tau,0.0))") &&
    source.includes("return root * root;") &&
    !source.includes("if (j >= nN && (TUNE_GSKIP & 4194304u)");
  expect(coherent(trace)).toBe(true);
  expect(coherent(trace.replace("return root * root;", "return root;"))).toBe(false);
});

test("moderate motion uses diagonal rays only within the angle and parallax limits", () => {
  for (const d of ["performance", "balanced"]) {
    expect(cloudDiagonal(d, 19, 4, 0.0015, 800)).toBe(true);
    expect(cloudDiagonal(d, 19, 4, 0.0025, 800)).toBe(false);
    expect(cloudDiagonal(d, 19, 9, 0.0015, 800)).toBe(false);
    expect(cloudDiagonal(d, 32, 1, 0.001, 800)).toBe(false);
    expect(cloudDiagonal(d, 16, 1, 0.001, 400)).toBe(false);
    expect(cloudDiagonal(d, Number.POSITIVE_INFINITY, 0, 0.001, 800)).toBe(false);
  }
  for (const d of ["ultra", "cinematic"]) expect(cloudDiagonal(d, 0, 0, 0.001, 800)).toBe(false);
});

test("each two-phase lane gets one fresh march and a fresh cross in the complementary phase", () => {
  expect(trace).toContain("2u*gid0.x + ((gid0.y ^ ph) & 1u)");
  expect(post).toContain("((qq.x ^ qq.y ^ phase) & 1)");
  const matches = (flip: number) => {
    for (const w of [6, 7, 16, 17])
      for (const h of [6, 7, 16, 17]) {
        const visits = new Uint8Array(w * h);
        for (const phase of [0, 1]) {
          const fresh = new Set<number>();
          for (let y = 0; y < h; y++)
            for (let lane = 0; lane < Math.ceil(w / 2); lane++) {
              const x = 2 * lane + ((y ^ phase ^ flip) & 1);
              if (x >= w) continue;
              fresh.add(y * w + x);
              visits[y * w + x] = visits[y * w + x]! + 1;
            }
          for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++) {
              if (((x ^ y ^ phase) & 1) === 0) {
                if (!fresh.has(y * w + x)) return false;
              } else {
                for (const [a, b] of [
                  [x - 1, y],
                  [x + 1, y],
                  [x, y - 1],
                  [x, y + 1],
                ] as const) {
                  if (a >= 0 && a < w && b >= 0 && b < h && !fresh.has(b * w + a)) return false;
                }
              }
            }
        }
        if (visits.some((n) => n !== 1)) return false;
      }
    return true;
  };
  expect(matches(0)).toBe(true);
  expect(matches(1)).toBe(false);
});

test("the solar map's partial refresh preserves the entire anchored light frame", () => {
  const block = trace.slice(trace.indexOf("fn cloudShadow(@"), trace.indexOf("let O = C + right", trace.indexOf("fn cloudShadow(@")));
  const intact = (shader: string) =>
    [
      "length(prevC.xyz - up) < half*0.5",
      "C = prevC.xyz;",
      "right = prevR.xyz;",
      "upP = bodies[TABLE_CSM_OFF + 2u].xyz;",
      "toward = prevT.xyz;",
      "abs(prevR.w - csmWeatherKey())",
    ].every((part) => shader.includes(part));
  expect(intact(block)).toBe(true);
  expect(intact(block.replace("C = prevC.xyz;", ""))).toBe(false);
});

test("wind crosses grid and period seams without flushing, jumps refresh both caches", () => {
  expect(cloudDriftJump([99, 0, 0], [101, 0, 0], 204800)).toBe(false);
  expect(cloudDriftJump([204799, 0, 0], [1, 0, 0], 204800)).toBe(false);
  expect(cloudDriftJump([0, 0, 0], [9, 9, 0], 204800)).toBe(true);
  expect(cloudDriftJump([0, 0, 0], [NaN, 0, 0], 204800)).toBe(true);
  expect(trace.match(/let still = .*FLAG_CLOUD_WIND_JUMP/g)).toHaveLength(2);
  expect(trace).not.toContain("P.wx[4].yzw / 100.0");
});

test("shadow drift scales with the slant range and keeps the grazing and reference limits", () => {
  const limit = (sun: number, detail: number) =>
    detail < 2 ? Math.max(0.00035, 80000 / 384 / 4 / Math.max(40000, 13000 / Math.max(sun, 0.01))) : 0.00035;
  expect(limit(1, 1) * 40000).toBeCloseTo(80000 / 384 / 4);
  expect(limit(0.15, 0)).toBeLessThan(limit(1, 0));
  expect(limit(0, 1)).toBe(0.00035);
  expect(limit(1, 2)).toBe(0.00035);
  const bounded = (s: string) => s.includes("0.25*texel*EARTH_RM/lever") && s.includes("length(prevT.xyz - toward) < tolerance");
  expect(bounded(trace)).toBe(true);
  expect(bounded(trace.replace("0.25*texel", "2.5*texel"))).toBe(false);
});

test("scrolling solar map preserves overlap, updates entering strips and clamps before wrapping", () => {
  const full = withCloudShadow(trace, true);
  expect(full).toContain("let a = clamp(p,vec2i(0),n-1)+origin;");
  expect(full).toContain("!entering && (dest.y / 8u)");
  expect(full).toContain("textureStore(csmOut, vec2i(dest), outv)");
  expect(full.match(/= csmAddress\(/g)).toHaveLength(2);
  expect(full).toContain("vec2i(hi.x, lo.y)");
  expect(full).toContain("vec2i(lo.x, hi.y)");
  expect(full).toContain("/(8.0*texel)))*8");
  const n = CSM_N;
  expect(n % 8).toBe(0);
  for (let d = -n / 4; d <= n / 4; d++) {
    const shift = Math.round(d / 8) * 8;
    expect(Math.abs(d - shift)).toBeLessThanOrEqual(4);
    expect((shift + n) % 8).toBe(0);
  }
  const continuous = (sign: number) => {
    for (const old of [0, 1, n - 1])
      for (const shift of [-96, -12, -8, -1, 0, 1, 8, 13, 96]) {
        const offset = (old + n + sign * shift) % n;
        const writes = new Set<number>();
        let entered = 0;
        for (let x = 0; x < n; x++) {
          const source = x + shift;
          const dest = (x + offset) % n;
          writes.add(dest);
          if (source < 0 || source >= n) entered++;
          else if ((source + old) % n !== dest) return false;
        }
        if (writes.size !== n || entered !== Math.abs(shift)) return false;
        const packed = Math.fround(offset | (old << 12));
        if ((packed & 4095) !== offset || packed >>> 12 !== old) return false;
      }
    return true;
  };
  expect(continuous(1)).toBe(true);
  expect(continuous(-1)).toBe(false);
});

test("Atmosphere gates the world shadow fetch and cloud lighting shares layer coordinates", () => {
  const gated = (wgsl: string) => /if \(shafts && s1 > 0\.0\) \{\s*let sunlight = cloudShadowAt\(p\)/.test(wgsl);
  expect(gated(trace)).toBe(true);
  expect(gated(trace.replace("shafts && s1", "s1"))).toBe(false);
  expect(trace).toContain("wxLayerDensity(q,r,weight,i,true)");
});

test("The fused gather reconstructs the original footprint, including odd borders, without stale raw lanes", () => {
  const kernel = post.slice(post.indexOf("fn cloudTemporal("), post.indexOf("// Temporal upsampling"));
  expect(kernel.match(/cloudLoad\(cloudCurA,\s*qq\)/g)).toHaveLength(1);
  expect(kernel).toContain("abs(i)<=radius.x && abs(j)<=radius.y");
  function matches(widen: boolean) {
    for (const n of [6, 7, 8, 9])
      for (const mode of [0, 1, 2])
        for (let phase = 0; phase < 4; phase++) {
          const fresh = (x: number, y: number) =>
            mode === 0 || (mode === 1 ? (x & 1) + 2 * (y & 1) === phase : ((x ^ y ^ phase) & 1) === 0);
          for (let y = 0; y < n; y++)
            for (let x = 0; x < n; x++) {
              const skip = !fresh(x, y);
              const stride = mode === 1 ? 2 : 1;
              const ox = (x ^ phase) & 1,
                oy = (y ^ (phase >> 1)) & 1;
              const actual: number[] = [],
                expected: number[] = [];
              for (let j = mode === 1 ? oy - 2 : -1; j <= stride; j += stride)
                for (let i = mode === 1 ? ox - 2 : -1; i <= stride; i += stride) {
                  const u = x + i,
                    v = y + j;
                  if (u < 0 || v < 0 || u >= n || v >= n) continue;
                  if (mode === 2 && !fresh(u, v)) continue;
                  if (!fresh(u, v)) return false;
                  if (skip ? widen || (Math.abs(i) <= (mode === 2 ? 1 : ox) && Math.abs(j) <= (mode === 2 ? 1 : oy)) : !i && !j)
                    actual.push(v * n + u);
                }
              for (let v = Math.max(0, y - 1); v <= Math.min(y + 1, n - 1); v++)
                for (let u = Math.max(0, x - 1); u <= Math.min(x + 1, n - 1); u++)
                  if (fresh(u, v) && (skip || (x === u && y === v))) expected.push(v * n + u);
              if (!expected.length || actual.join() !== expected.join()) return false;
            }
        }
    return true;
  }
  expect(matches(false)).toBe(true);
  expect(matches(true)).toBe(false);
});

test("An isolated hit or hole does not get the fast disocclusion weight", () => {
  expect(post).toContain("smoothstep(0.12,0.48,agreement)");
  const fast = (cur: number, history: number, mean: number, confirm = true) =>
    Math.abs(cur - history) >= 0.65 && (!confirm || (mean - history) * Math.sign(cur - history) >= 0.48);
  for (const a of [0, 1]) {
    expect(fast(a, 1 - a, a)).toBe(true);
    expect(fast(a, 1 - a, 0.8 - 0.6 * a)).toBe(false);
    expect(fast(a, 1 - a, 0.8 - 0.6 * a, false)).toBe(true);
  }
  const layer = trace.slice(trace.indexOf("fn wxCloud("), trace.indexOf("fn flashAt("));
  expect(layer.indexOf("lightFrame = clvFrame()")).toBeGreaterThan(0);
  expect(layer.indexOf("lightFrame = clvFrame()")).toBeLessThan(layer.indexOf("for (var j = 0u; j < N + nN"));
  expect(layer).toContain("clvTau(lightFrame,q,r)");
});

test("The tower probe distinguishes temporal variation, isolated grain and contrast", () => {
  const a = new Float32Array(81).fill(100);
  const flat = cloudStability([a, a], 9, 9);
  expect(flat).toEqual({ temporal: 0, spatial: 0, mean: 100, contrast: 0 });
  expect(cloudStability([a, a.map((v) => v + 10)], 9, 9).temporal).toBe(10);
  const spot = a.slice();
  spot[40] = 150;
  const noisy = cloudStability([spot, spot], 9, 9);
  expect(noisy.temporal).toBe(0);
  expect(noisy.spatial).toBe(4);
  expect(noisy.contrast).toBeGreaterThan(0);
  expect(() => cloudStability([a, a], 8, 9)).toThrow();
});
