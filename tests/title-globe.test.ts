import { expect, test } from "bun:test";
import { tipParts } from "../src/ui/entry";
import { TIPS } from "../src/ui/pausemenu";
import { dirOf, pick, project, sunOver } from "../src/ui/title/globe";

// On foot's globe (src/ui/title/globe.ts): where a place falls, which place is under the pointer, where the Sun is overhead; and the
// loading screen's tips, their keys drawn as keys.

test("a place looked at is in the middle; the north is up, the east to the right; the far side is not shown", () => {
  const view = { lat: 45, lon: 7 };
  expect(project(view, view)!.x).toBeCloseTo(0, 9);
  expect(project(view, view)!.y).toBeCloseTo(0, 9);
  expect(project({ lat: 50, lon: 7 }, view)!.y).toBeGreaterThan(0);
  expect(project({ lat: 45, lon: 12 }, view)!.x).toBeGreaterThan(0);
  expect(project({ lat: -45, lon: -173 }, view)).toBeNull();
});

test("a point clicked is the place drawn there — over the date line too; beside the globe, none", () => {
  for (const view of [
    { lat: 0, lon: 0 },
    { lat: -33, lon: 179 },
    { lat: 60, lon: -120 },
  ])
    for (const [dLat, dLon] of [
      [0, 0],
      [20, -30],
      [-15, 40],
    ] as const) {
      const p = { lat: view.lat + dLat, lon: view.lon + dLon };
      const s = project(p, view)!;
      const q = pick(s.x, s.y, view)!;
      const [a, b] = [dirOf(p), dirOf(q)];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(1e-6);
    }
  expect(pick(1.05, 0, { lat: 0, lon: 0 })).toBeNull();
});

test("the Sun: at noon over the place's meridian, at 18 h a quarter turn to its west; now, over the Earth's own", () => {
  expect(sunOver("moon", 23, 12).lon).toBe(23);
  expect(sunOver("mars", 137, 18).lon).toBe(47);
  // (12:00 UTC: over Greenwich, but for the equation of time; June's solstice: the tropic)
  const june = sunOver("earth", 0, null, Date.UTC(2026, 5, 21, 12));
  expect(june.lon).toBeCloseTo(0, 6);
  expect(june.lat).toBeCloseTo(23.4, 0);
  expect(sunOver("earth", 0, null, Date.UTC(2026, 11, 21, 12)).lat).toBeCloseTo(-23.4, 0);
});

test("a tip's keys are told from its words, and nothing of it is lost", () => {
  const keys = (s: string) =>
    tipParts(s)
      .filter((p) => p.key)
      .map((p) => p.s);
  expect(keys("⇧B : le mode STOVL — la soufflante")).toEqual(["⇧B"]);
  expect(keys("U arme le drone, F change son mode (Angle → Horizon → Acro)")).toEqual(["U", "F"]);
  expect(keys(", et . ralentissent et accélèrent le temps")).toEqual([",", "."]);
  expect(keys("⇧ pour courir, Espace pour sauter")).toEqual(["⇧", "Espace"]);
  expect(keys("T : ALT HOLD — le manche des gaz centré tient la hauteur")).toEqual(["T"]);
  expect(keys("La vue se raffine tant que rien ne bouge")).toEqual([]);
  for (const set of Object.values(TIPS))
    for (const tip of set)
      for (const s of [tip.fr, tip.en])
        expect(
          tipParts(s)
            .map((p) => p.s)
            .join(""),
        ).toBe(s);
});
