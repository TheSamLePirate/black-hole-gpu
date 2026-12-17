import { describe, expect, test } from "bun:test";
import { ENVIRONMENTS } from "../src/quality/environment";
import { ENV_PLACES, envPlace, J0_FLIGHT, J0_START, probesOf } from "../src/quality/env-places";
import { KNOBS } from "../src/quality/knobs";
import { presets as PRESETS } from "../src/settings";
import { ENVS } from "./e2e/lib/environments";
import { J0_SCENE } from "./e2e/lib/j0-scene";

// The environments' reference places (src/quality/env-places.ts): one definition read by the e2e's matrix, cost and floor benches and
// by the Kerr Bench in a player's browser. What it learns: passing, every reader measures the same views; failing, which one drifted.

describe("the environments' reference places", () => {
  test("ids unique, each environment a known one, each place a scene of the game or a flight", () => {
    const ids = ENV_PLACES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of ENV_PLACES) {
      expect(ENVIRONMENTS[p.env]).toBeDefined();
      expect(!!p.scene !== !!p.flight).toBe(true);
      if (p.scene) expect(p.scene in PRESETS).toBe(true);
      expect(p.label.fr.length).toBeGreaterThan(3);
      expect(p.label.en.length).toBeGreaterThan(3);
    }
    expect(() => envPlace("nowhere")).toThrow(/no environment "nowhere"/);
  });

  test("J0's start is the contract's (tests/e2e/lib/j0-scene.ts)", () => {
    expect([J0_START.lat, J0_START.lon, J0_START.aglM, J0_START.headingDeg, J0_START.speed]).toEqual(J0_SCENE.start);
    expect(J0_START.date).toBe(J0_SCENE.date);
    if (J0_SCENE.weather === "fair") expect(J0_START.earthClouds).toBe(J0_SCENE.earthClouds);
    expect(J0_FLIGHT).toEqual({ turnAtS: J0_SCENE.turnAtS, turnTo: J0_SCENE.turnTo, flightS: J0_SCENE.flightS });
  });

  test("the e2e's matrix is built from them: same ids, same places", () => {
    expect(ENVS.map((e) => e.id)).toEqual(ENV_PLACES.map((p) => p.id));
    for (const e of ENVS) {
      const p = envPlace(e.id);
      expect(e.earth ?? false).toBe(!!p.flight);
      if (p.flight) {
        expect(e.at).toEqual([p.flight.lat, p.flight.lon]);
        expect(e.setup).toContain(`flyAt(${p.flight.lat}, ${p.flight.lon}, ${p.flight.aglM}, ${p.flight.headingDeg}, ${p.flight.speed})`);
        expect(e.setup).toContain(`weather: "${p.flight.weather}"`);
      } else expect(e.setup).toContain(JSON.stringify(p.scene));
    }
  });

  test("the knobs probed are precision knobs only (Sam's D6), their lighter value first", () => {
    for (const p of ENV_PLACES)
      for (const [key, light, heavy] of probesOf(p)) {
        expect(KNOBS[key as keyof typeof KNOBS]?.cls).toBe("precision");
        if (key !== "realtimeSubsampling") expect(light).not.toEqual(heavy);
      }
  });
});
