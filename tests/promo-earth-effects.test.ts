import { expect, test } from "bun:test";
import { BIARRITZ, earthEffectAirReady, earthEffectShots, effectSun, sunsetMoment } from "./e2e/lib/promo-earth-effects";

test("air readiness: published tables and matching eye pass; unfinished, disabled or stale tables do not", () => {
  const air = { refrOn: true, refr: "10133|15.0|0.50", tlutOn: true, tlut: true, mirage: "" };
  expect(earthEffectAirReady(air, "off", 400)).toBe(true);
  expect(earthEffectAirReady({ ...air, refr: "" }, "off", 400)).toBe(false);
  expect(earthEffectAirReady({ ...air, refrOn: false }, "off", 400)).toBe(false);
  expect(earthEffectAirReady({ ...air, tlut: false }, "off", 400)).toBe(false);
  expect(earthEffectAirReady({ ...air, tlutOn: false }, "off", 400)).toBe(false);
  expect(earthEffectAirReady({ ...air, mirage: "warmSea@30.0" }, "warmSea", 30)).toBe(true);
  expect(earthEffectAirReady({ ...air, mirage: "inversion@30.0" }, "inversion", 30)).toBe(true);
  expect(earthEffectAirReady({ ...air, mirage: "warmSea@30.0" }, "off", 30)).toBe(false);
  expect(earthEffectAirReady({ ...air, mirage: "warmSea@30.0" }, "inversion", 30)).toBe(false);
  expect(earthEffectAirReady({ ...air, mirage: "warmSea@400.0" }, "warmSea", 30)).toBe(false);
});

test("the sunset solver finds a descending, sub-horizon Sun and rejects a bracket that never crosses it", () => {
  const ms = sunsetMoment(BIARRITZ, -0.45, "2026-06-21T18:30:00Z", "2026-06-21T21:00:00Z");
  expect(effectSun(BIARRITZ, ms - 30000).alt).toBeGreaterThan(-0.45);
  expect(effectSun(BIARRITZ, ms + 30000).alt).toBeLessThan(-0.45);
  expect(effectSun(BIARRITZ, ms).alt).toBeCloseTo(-0.45, 3);
  expect(() => sunsetMoment(BIARRITZ, -0.45, "2026-06-21T10:00:00Z", "2026-06-21T11:00:00Z")).toThrow("does not cross");
  expect(() => sunsetMoment(BIARRITZ, -0.45, "bad", "2026-06-21T11:00:00Z")).toThrow("Invalid sunset bracket");
});

test("rainbow views face the antisolar side under a high broken shower deck, without a live weather grid", () => {
  const shots = earthEffectShots().filter((p) => p.weather.rain > 0);
  expect(shots).toHaveLength(2);
  for (const p of shots) {
    const k = p.keys[0]!;
    const sun = effectSun(k.at, p.from);
    const anti = (sun.az + 180) % 360;
    const turn = Math.abs(((((k.heading! - anti) % 360) + 540) % 360) - 180);
    expect(turn).toBeLessThan(40);
    expect(sun.alt).toBeGreaterThan(0);
    expect(sun.alt).toBeLessThan(20);
    expect(p.weather.source).toBe("preset");
    expect(p.weather.layers[0]!.base).toBeGreaterThan(1500);
    expect(p.weather.layers[0]!.cover).toBeGreaterThan(0.3); // wxRainShafts' minimum cover
    expect(p.weather.layers[0]!.cover).toBeLessThan(0.8);
  }
});

test("solar close-ups preserve the thin mirage band and the known warm-sea fold at a constant 30 m MSL", () => {
  const shots = earthEffectShots().filter((p) => p.discEV !== undefined);
  expect(shots.map((p) => p.mirage)).toEqual(["off", "warmSea", "inversion"]);
  const warm = shots.find((p) => p.mirage === "warmSea")!;
  expect(effectSun(BIARRITZ, warm.from).alt).toBeCloseTo(-0.39, 3);
  expect(effectSun(BIARRITZ, warm.to).alt).toBeCloseTo(-0.56, 3);
  for (const p of shots) {
    expect(p.to).toBeGreaterThan(p.from);
    expect(p.weather.layers).toEqual([]);
    expect(p.weather.rain).toBe(0);
    for (const k of p.keys) {
      expect(k.at).toEqual(BIARRITZ);
      expect(k.fov).toBe(2);
    }
  }
});

test("the authored sequence includes both rain and cloud light, ordinary refraction and both illustrative mirages", () => {
  const shots = earthEffectShots();
  expect(shots).toHaveLength(6);
  expect(new Set(shots.map((p) => p.id)).size).toBe(shots.length);
  expect(shots.reduce((s, p) => s + p.seconds, 0)).toBe(76);
  const shafts = shots.find((p) => p.id === "sunset-shafts")!;
  expect(effectSun(shafts.keys[0]!.at, shafts.from).alt).toBeCloseTo(4, 3);
  expect(effectSun(shafts.keys.at(-1)!.at, shafts.to).alt).toBeCloseTo(1.5, 2);
  expect(shafts.weather.kind).toBe("cloudy");
  expect(shafts.weather.rain).toBe(0);
});
