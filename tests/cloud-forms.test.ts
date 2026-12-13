import trace from "../src/shaders/trace.wgsl" with { type: "text" };
import { WXGRID_N, sameWeatherSamples } from "../src/system/weather-grid-layout";
import { performanceCloudHistory } from "../src/system/cloud-pass";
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
