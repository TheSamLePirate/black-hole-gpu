import { expect, test } from "bun:test";
import { DRONE_COURSES } from "../src/drone/courses";
import { DRONE_LESSONS } from "../src/drone/lessons";
import { DRONE_PRESET_IDS } from "../src/drone/tuning";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { MODES, type TitleGame } from "../src/ui/title/activities";
import { MODE_ART } from "../src/ui/title/art";
import { DRONE_PLACES, DRONES, droneItems, droneSheetLines, EIFFEL, launchDrone, towerNear } from "../src/ui/title/drone";

// By drone on the title (PLAN-DRONE-SIM-AAA DS14 — Sam, 11 Dec 2026: « le mode Drone, avec une image du drone à Paris (tour
// Eiffel), accès facile comme l'avion »): the mode beside By plane, its six drones' sheets read from their airframes, its places
// (Paris first, facing the tower), its races and lessons (an FPV drone's: locked, with why, for a photo drone), and each launch
// reaching the game by the one call it says — the drone chosen, its place, its race or lesson.

const fake = () => {
  const calls: { k: string; a: unknown[] }[] = [];
  const g = new Proxy({} as TitleGame, {
    get:
      (_, k) =>
      (...a: unknown[]) => {
        calls.push({ k: String(k), a });
        return "";
      },
  });
  return { g, calls };
};

test("By drone stands beside By plane, with its picture and its four direct entries", () => {
  const ids = MODES.map((m) => m.id);
  expect(ids.indexOf("drone")).toBe(ids.indexOf("plane") + 1);
  expect(MODE_ART.drone.card && MODE_ART.drone.wide).toBeTruthy();
  const m = MODES.find((x) => x.id === "drone")!;
  const { g, calls } = fake();
  for (const a of m.activities) a.run(g, { vessel: "ranger" });
  expect(calls.map((c) => c.k)).toEqual(["drone", "drone", "drone", "drone"]);
  const [paris, photo, race, lesson] = calls.map((c) => c.a[0] as Record<string, unknown>);
  expect(paris).toMatchObject({ preset: "fpv5-freestyle", ...DRONE_PLACES[0]!.at });
  expect(photo).toMatchObject({ preset: "photo-250", ...DRONE_PLACES[0]!.at });
  expect(race).toMatchObject({
    preset: "fpv5-freestyle",
    race: "champ-de-mars",
    ...DRONE_COURSES.find((c) => c.id === "champ-de-mars")!.start,
  });
  expect(lesson).toMatchObject({ preset: "fpv5-freestyle", lesson: "hover" });
});

test("the six drones: in the settings' order, their sheets from their airframes", () => {
  expect(DRONES.map((d) => d.id)).toEqual([...DRONE_PRESET_IDS]);
  const by = Object.fromEntries(DRONES.map((d) => [d.id, d]));
  expect(by["whoop-65"]!.massG).toBeLessThan(50);
  expect(by["whoop-65"]!.altHold).toBe(false);
  expect(by["fpv5-freestyle"]!.altHold).toBe(true);
  expect(by["photo-250"]!.photo).toBe(true);
  expect(by["photo-250"]!.massG).toBeLessThanOrEqual(250);
  expect(by["longrange-7"]!.propIn).toBe(7);
  expect(by["longrange-7"]!.massG).toBeGreaterThan(by["fpv5-freestyle"]!.massG);
  for (const d of DRONES) for (const t of [d.name, d.short, d.role]) expect(t.fr && t.en).toBeTruthy();
  const lines = droneSheetLines(by["fpv5-freestyle"]!, "en");
  expect(lines.map(([k]) => k)).toEqual(["Mass", "Pack", "Props", "Flown", "ALT HOLD"]);
  expect(lines[1]![1]).toMatch(/^\dS · [\d,]+ mAh$/);
  expect(droneSheetLines(by["whoop-65"]!, "fr")[4]).toEqual(["ALT HOLD", "non"]);
});

test("the places: Paris first, the Eiffel Tower ahead within a kilometre; every place on the Earth", () => {
  const D = Math.PI / 180;
  const paris = DRONE_PLACES[0]!.at;
  // (the bearing from the place to the tower's centre, 48.8584° N 2.2945° E, on the WGS84 ellipsoid: within 15° of its heading)
  const p = geodeticToCart(WGS84_A, WGS84_F, paris.lat * D, paris.lon * D, 0);
  const t = geodeticToCart(WGS84_A, WGS84_F, 48.8584 * D, 2.2945 * D, 0);
  const d = [t[0] - p[0], t[1] - p[1], t[2] - p[2]];
  const sl = Math.sin(paris.lat * D),
    cl = Math.cos(paris.lat * D),
    so = Math.sin(paris.lon * D),
    co = Math.cos(paris.lon * D);
  const e = -so * d[0]! + co * d[1]!;
  const n = -sl * co * d[0]! - sl * so * d[1]! + cl * d[2]!;
  const bearing = (((Math.atan2(e, n) / D) % 360) + 360) % 360;
  expect(Math.abs(bearing - paris.hdg)).toBeLessThan(15);
  expect(Math.hypot(e, n)).toBeLessThan(1000);
  for (const x of DRONE_PLACES) {
    expect(Math.abs(x.at.lat)).toBeLessThan(90);
    expect(x.at.hdg).toBeGreaterThanOrEqual(0);
    expect(x.at.hdg).toBeLessThan(360);
    expect(x.title.fr && x.title.en && x.text.fr && x.text.en).toBeTruthy();
    expect(cartToGeodetic(WGS84_A, WGS84_F, geodeticToCart(WGS84_A, WGS84_F, x.at.lat * D, x.at.lon * D, 0)).lat / D).toBeCloseTo(
      x.at.lat,
      9,
    );
  }
});

test("races and lessons: every course and lesson offered; an FPV drone flies them, a photo drone is shown why not", () => {
  const fpv = droneItems("fpv5-freestyle");
  expect(fpv.races.map((r) => r.race)).toEqual(DRONE_COURSES.map((c) => c.id));
  expect(fpv.lessons.map((l) => l.lesson)).toEqual(DRONE_LESSONS.map((l) => l.id));
  expect([...fpv.races, ...fpv.lessons].every((x) => !x.locked && x.mark?.fr && x.mark.en)).toBe(true);
  const photo = droneItems("photo-720");
  expect([...photo.races, ...photo.lessons].every((x) => x.locked?.fr && x.locked.en)).toBe(true);
  expect(photo.places.every((x) => !x.locked)).toBe(true);
  const ids = [...fpv.places, ...fpv.races, ...fpv.lessons].map((x) => x.id);
  expect(new Set(ids).size).toBe(ids.length);
  // (a launch: the drone chosen, its place, its race — one call; a locked one: refused, the game not called)
  const { g, calls } = fake();
  launchDrone(g, fpv.races[1]!, "cinewhoop-3");
  expect(calls).toEqual([{ k: "drone", a: [{ preset: "cinewhoop-3", ...fpv.races[1]!.at, race: fpv.races[1]!.race, lesson: undefined }] }]);
  expect(() => launchDrone(g, photo.races[0]!, "photo-720")).toThrow();
  expect(calls).toHaveLength(1);
});

test("Paris turns the GIS's Eiffel Tower on (Sam, 11 Dec 2026): the Champ-de-Mars's place and race within 3 km, Le Bourget and the Lac Blanc not", () => {
  const fpv = droneItems("fpv5-freestyle");
  const near = (id: string) => towerNear([...fpv.places, ...fpv.races, ...fpv.lessons].find((x) => x.id === id)!.at);
  expect(near("drone:paris")).toBe(true);
  expect(near("race:champ-de-mars")).toBe(true);
  expect(near("drone:bourget")).toBe(false);
  expect(near("drone:montblanc")).toBe(false);
  expect(near("race:bourget")).toBe(false);
  expect(near("lesson:hover")).toBe(false);
  // (its edge: 3 km — 2.9 km north of the tower in, 3.1 km out)
  expect(towerNear({ lat: EIFFEL.lat + 2.9 / 111.2, lon: EIFFEL.lon })).toBe(true);
  expect(towerNear({ lat: EIFFEL.lat + 3.1 / 111.2, lon: EIFFEL.lon })).toBe(false);
});
