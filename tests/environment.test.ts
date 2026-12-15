import { describe, expect, test } from "bun:test";
import { azAltAt } from "../src/eclipse/earth-moon";
import { ENV_DWELL_MS, type EnvId, type EnvSignals, EnvTracker, classifyEnv, sunDegAt } from "../src/quality/environment";

// PLAN-REGLAGES-MACHINES D1 (= RM1): the environment classifier on the plan's reference views (§4), its bands and its dwell.

const base: EnvSignals = {
  ours: true,
  near: "earth",
  altKm: 0.6,
  onFoot: false,
  rain: 0,
  sunDeg: 40,
  sea: false,
  buildings: 0,
  gearDown: false,
};
const at = (o: Partial<EnvSignals>): EnvSignals => ({ ...base, ...o });

// (each reference view of §4 as its signals: the scene, what the game reads there)
const VIEWS: [string, EnvSignals, EnvId][] = [
  ["Gargantua, the disk's close pass", at({ ours: false, near: null, altKm: 1e9, sunDeg: null }), "E-ESP"],
  ["between the planets", at({ near: null, altKm: 1e9, sunDeg: null }), "E-ESP"],
  ["the Amazon from orbit, 400 km", at({ altKm: 400, sunDeg: 30 }), "E-ORB"],
  ["high flight, 11 km", at({ altKm: 11 }), "E-HAUT"],
  ["the Cévennes at 600 m", at({ altKm: 0.6 }), "E-RELIEF"],
  // (the far layer's resident buildings as D's big e2e read them on the M1 Max, 15 Dec 2026)
  ["Toulon-Hyères (J0), low over the city", at({ altKm: 0.5, buildings: 170_000, sea: true }), "E-VILLE"],
  ["the Alps at 4 km, the valleys' towns resident", at({ altKm: 4.2, buildings: 83_000 }), "E-RELIEF"],
  ["the sea at Tarifa at 1.3 km, the town resident", at({ altKm: 1.3, buildings: 60_000, sea: true }), "E-MER"],
  ["Tarifa's coast", at({ altKm: 0.3, sea: true }), "E-MER"],
  ["LFTH, gear down on the approach", at({ altKm: 0.4, gearDown: true, buildings: 30_000, sea: true }), "E-PISTE"],
  ["J0's storm", at({ altKm: 1.2, rain: 0.6, buildings: 60_000 }), "E-METEO"],
  ["J8's night over Paris", at({ altKm: 0.65, sunDeg: -49, buildings: 1_300_000 }), "E-NUIT"],
  ["Chamonix on foot", at({ altKm: 1.1, onFoot: true }), "E-SOL"],
  ["the Moon's ground", at({ near: "moon", altKm: 5, sunDeg: null }), "E-ASTRE"],
  ["Jupiter near", at({ near: "jupiter", altKm: 1500, sunDeg: null }), "E-ASTRE"],
];

describe("D1 — the environment classifier", () => {
  for (const [name, s, want] of VIEWS) test(`${name} → ${want}`, () => expect(classifyEnv(s)).toBe(want));

  test("the bands: a height crossed back by a little keeps the environment; past the band it changes", () => {
    expect(classifyEnv(at({ altKm: 95 }), "E-ORB")).toBe("E-ORB");
    expect(classifyEnv(at({ altKm: 95 }), null)).toBe("E-HAUT");
    expect(classifyEnv(at({ altKm: 85 }), "E-ORB")).toBe("E-HAUT");
    expect(classifyEnv(at({ altKm: 4.8 }), "E-HAUT")).toBe("E-HAUT");
    expect(classifyEnv(at({ altKm: 4.8 }), "E-RELIEF")).toBe("E-RELIEF");
    expect(classifyEnv(at({ rain: 0.1 }), "E-METEO")).toBe("E-METEO");
    expect(classifyEnv(at({ rain: 0.1 }), "E-RELIEF")).toBe("E-RELIEF");
    expect(classifyEnv(at({ sunDeg: -5, buildings: 170_000 }), "E-NUIT")).toBe("E-NUIT");
    expect(classifyEnv(at({ sunDeg: -5, buildings: 170_000 }), "E-VILLE")).toBe("E-VILLE");
  });

  test("the night alone is no environment: over the countryside it stays the relief (§4: « nuit urbaine »)", () => {
    expect(classifyEnv(at({ sunDeg: -30 }))).toBe("E-RELIEF");
  });

  test("the dwell: a new environment taken once it held 1.5 s, a flicker never", () => {
    const t = new EnvTracker();
    expect(t.update(0, at({ altKm: 0.6 }))).toBe("E-RELIEF");
    // (a gust of rain, 1 s: not taken)
    for (let ms = 100; ms <= 1000; ms += 100) expect(t.update(ms, at({ rain: 0.5 }))).toBe("E-RELIEF");
    expect(t.update(1100, at({}))).toBe("E-RELIEF");
    // (the storm, held: taken at its 1.5 s)
    let got: EnvId = "E-RELIEF";
    let when = -1;
    for (let ms = 2000; ms <= 4000; ms += 100) {
      got = t.update(ms, at({ rain: 0.5 }));
      if (got === "E-METEO" && when < 0) when = ms;
    }
    expect(got).toBe("E-METEO");
    expect(when - 2000).toBe(ENV_DWELL_MS);
    expect(t.state.changes).toBe(1);
  });

  test("a descent from orbit to a city: orbit, high flight, the city — each once", () => {
    const t = new EnvTracker();
    const seen: EnvId[] = [];
    // (400 km to 300 m in 200 s, 100 ms a frame, then 10 s there; the city's buildings resident under 3 km)
    for (let ms = 0; ms <= 210_000; ms += 100) {
      const altKm = Math.max(0.3, 400 * (1 - ms / 200_000));
      const id = t.update(ms, at({ altKm, buildings: altKm < 3 ? 170_000 : 0, sea: true }));
      if (seen.at(-1) !== id) seen.push(id);
    }
    expect(seen).toEqual(["E-ORB", "E-HAUT", "E-VILLE"]);
  });
});

describe("D1 — the Sun's height for the night (sunDegAt, degrees)", () => {
  test("the sea at Tarifa at 10:00 UTC in July is in full day; Paris at 21:00 UTC in December is in the night", () => {
    expect(sunDegAt(36.1, -5.55, Date.parse("2026-07-10T10:00:00Z"))).toBeGreaterThan(45);
    expect(sunDegAt(48.8584, 2.2945, Date.parse("2026-12-10T21:00:00Z"))).toBeLessThan(-20);
  });
  test("negative witness: the degrees handed to the ephemeris as radians (the D1 defect) give another Sun", () => {
    const t = Date.parse("2026-07-10T10:00:00Z");
    const wrong = azAltAt("sun", 36.1, -5.55, 0, t).alt;
    expect(Math.abs(wrong - sunDegAt(36.1, -5.55, t))).toBeGreaterThan(10);
  });
});
