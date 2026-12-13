import post from "../src/shaders/post.wgsl" with { type: "text" };
import trace from "../src/shaders/trace.wgsl" with { type: "text" };
import { WXGRID_N, sameWeatherSamples } from "../src/system/weather-grid-layout";
import { cloudMotionPx, performanceCloudHistory } from "../src/system/cloud-pass";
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
