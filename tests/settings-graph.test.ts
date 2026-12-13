import { describe, expect, test } from "bun:test";
import { SCHEMA, WEATHER_CONTROLS } from "../src/ui/schema";
import { defaultSettings } from "../src/settings";
import { verifySettingsGraph } from "../src/settings/graph/verify";

describe("Settings Graph (Pilier 3 — 401 keys, SET-1..SET-6)", () => {
  test("negative witness: real Settings graph passes ALL 6 invariants with 0 violations", () => {
    const r = verifySettingsGraph();
    expect(r.totalKeys).toBe(Object.keys(defaultSettings()).length);
    expect(r.violations).toEqual([]);
    for (const s of Object.values(r.summary)) expect(s.pass).toBe(true);
    expect(r.counts["player-settings"]).toBeGreaterThan(190);
    expect(r.counts.lab).toBeGreaterThan(180);
  });

  test("positive witness (règle 3): detects orphan setting, out-of-bounds default, and ungrounded dedicated UI", () => {
    const mutatedDefaults = { ...(defaultSettings() as unknown as Record<string, unknown>), secretOrphanFlag: true, walkSpeed: 99999 };
    const r = verifySettingsGraph({
      defaults: mutatedDefaults,
      dedicatedUi: [{ key: "quality", surface: "Broken", file: "src/ui/does-not-exist.ts", note: "test" }],
      skipConsumerScan: true,
    });
    expect(r.summary["SET-1:EXHAUSTIVE-UI-COVERAGE"].pass).toBe(false);
    expect(r.violations.some((v) => v.id === "set1-orphan:secretOrphanFlag")).toBe(true);
    expect(r.summary["SET-3:DEFAULT-BOUNDS-AND-TYPES"].pass).toBe(false);
    expect(r.violations.some((v) => v.id === "set3-number-bounds:walkSpeed")).toBe(true);
    expect(r.summary["SET-5:DEDICATED-UI-GROUNDING"].pass).toBe(false);
    expect(r.violations.some((v) => v.id === "set5-missing-file:quality")).toBe(true);
  });
});

test("weather panel shares its controls with the settings graph and rejects missing cloud controls", () => {
  const panel = verifySettingsGraph({ skipConsumerScan: true }).nodes.filter((n) => n.surface.endsWith("/ Weather Panel"));
  expect(panel.map((n) => n.key).sort()).toEqual(Object.values(WEATHER_CONTROLS).flat().sort());
  const broken = verifySettingsGraph({ schema: SCHEMA.filter((d) => d.key !== "cloudForm"), skipConsumerScan: true });
  expect(broken.violations.some((v) => v.id === "set5-weather:cloudForm")).toBe(true);
});
