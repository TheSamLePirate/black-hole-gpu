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
