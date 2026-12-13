import { expect, test } from "bun:test";
import { defaultSettings, pickSettings, SETTING_KIND, settingKeys } from "../src/settings";
import { checkSave, migrateSave, parseSave, SAVE_VERSION, saveFromHash, saveToHash, type GameSave } from "../src/game/save";
import { storageKey, store } from "../src/util/storage";

// Saved games: a flight round-trips through JSON, a link and the browser's storage; a corrupted one is
// refused (never half-loaded), a setting of the wrong kind repaired.

const save = (): GameSave => ({
  v: 2,
  name: "test",
  savedAt: 1,
  summary: "Earth · IN ORBIT 400 km",
  scene: "game:artemis",
  settings: pickSettings(defaultSettings(), "carried", "scene"),
  time: 109.7,
  ship: {
    piloting: true,
    sas: true,
    hold: "prograde",
    auto: "none",
    throttle: 0.5,
    precision: false,
    speedMode: "orbit",
    landed: null,
    spent: 12,
    properTime: 3,
  },
  plan: null,
});

test("a save round-trips through JSON and a #save= link unchanged", () => {
  const g = save();
  expect(parseSave(JSON.stringify(g))).toEqual(g);
  const back = saveFromHash(saveToHash(g))!;
  expect(back.time).toBe(g.time);
  expect(back.ship).toEqual(g.ship);
  expect(back.settings).toEqual(g.settings);
});

test("a corrupted save is refused with its fault", () => {
  expect(() => parseSave("{}")).toThrow(/version/);
  expect(() => checkSave({ ...save(), time: "soon" })).toThrow(/time/);
  expect(() => checkSave({ ...save(), ship: { ...save().ship, throttle: 2 } })).toThrow(/throttle/);
  expect(() => checkSave({ ...save(), ship: { ...save().ship, landed: { body: "earth", q: [1, 2] } } })).toThrow(/ground/);
  // (the camera's pose on the craft: optional, a pose when given)
  expect(() => checkSave({ ...save(), ship: { ...save().ship, view: { eye: [0, 1, 2], aim: [0, 0] } } })).toThrow(/view/);
  expect(
    checkSave({ ...save(), ship: { ...save().ship, view: { eye: [0, 9, -42], aim: [0, 1.5, 0], up: [0, 1, 0] } } }).ship.view,
  ).toBeTruthy();
  expect(() => checkSave({ ...save(), plan: { nodes: "x" } })).toThrow(/plan/);
  expect(() => parseSave("not json")).toThrow();
});

test("a saved tunnel retains its entry universe and a flight plan retains its frame", () => {
  const g = save();
  g.ship.tunnelEntry = "gargantua";
  g.plan = { nodes: [], note: "", mission: null, universe: "ours" };
  expect(parseSave(JSON.stringify(g))).toEqual(g);
  expect(saveFromHash(saveToHash(g))!.ship.tunnelEntry).toBe("gargantua");
  expect(() => checkSave({ ...g, ship: { ...g.ship, tunnelEntry: "unknown" } })).toThrow();
  expect(() => checkSave({ ...g, plan: { ...g.plan, universe: "unknown" } })).toThrow();
  // Older v2 saves have no frame metadata and remain valid.
  expect(checkSave(save()).ship.tunnelEntry).toBeUndefined();
});

test("a setting saved as null (a NaN) is repaired to its default, the flight still loads", () => {
  const g = save() as unknown as { settings: Record<string, unknown> };
  g.settings.fov = null;
  const back = checkSave(g);
  expect(back.settings.fov).toBe(defaultSettings().fov);
});

test("storage without a browser: reads fall back, writes say they did not take", () => {
  expect(store.get("kerr.nothing")).toBeNull();
  expect(store.getJSON("kerr.nothing", { a: 1 })).toEqual({ a: 1 });
  expect(typeof store.set("kerr.x", "1")).toBe("boolean");
});

test("storage keys: the site's unchanged at the root; a preview's (the CI's test/) apart", () => {
  expect(storageKey("kerr.autosave")).toBe("kerr.autosave");
  expect(storageKey("kerr.autosave", "")).toBe("kerr.autosave");
  expect(storageKey("kerr.tier", "test")).toBe("test/kerr.tier");
});

test("a version 1 save (every setting) loads: migrated, the player's own left out", () => {
  const v1 = { ...save(), v: 1, settings: { ...defaultSettings(), pixelRatio: 0.5, soundVolume: 0.1, hudBank: false, spin: 0.6 } };
  const g = checkSave(v1);
  expect(g.v).toBe(SAVE_VERSION);
  expect(g.settings.spin).toBe(0.6);
  for (const k of ["pixelRatio", "soundVolume", "hudBank", "quality"]) expect(k in g.settings).toBe(false);
  expect(migrateSave({ v: 2, x: 1 })).toEqual({ v: 2, x: 1 });
});

test("a save from a later version is refused; settings the game does not know are left out", () => {
  expect(() => checkSave({ ...save(), v: 3 })).toThrow(/version 3/);
  const g = checkSave({ ...save(), settings: { ...save().settings, warpDrive: true } });
  expect("warpDrive" in g.settings).toBe(false);
});

test("every setting has a kind; the player's own are the budget, the display, the sound, the aids", () => {
  expect(Object.keys(SETTING_KIND).sort()).toEqual(Object.keys(defaultSettings()).sort());
  const pref = settingKeys("pref");
  for (const k of ["pixelRatio", "quality", "realtimeBudget", "soundVolume", "hudHorizon", "hudDock", "autosave"] as const)
    expect(pref).toContain(k);
  // (where the ship is, when, what it flies: the scene's)
  for (const k of ["distance", "spin", "vessel", "timeSpeed", "target"] as const) expect(SETTING_KIND[k]).toBe("scene");
});

test("the fleet and the entry's site travel with a save; a foreign fleet is left out, the flight still loads", () => {
  // (without them, a Lander saved over Kennedy reloaded in its 500 km orbit — the craft "switched to" where
  // the fleet had it —, a docking to the ISS reloaded by the wormhole, a deorbit to Le Bourget aimed at Baikonur)
  const g: GameSave = {
    ...save(),
    ship: { ...save().ship, entrySite: "Paris - Le Bourget" },
    fleet: {
      active: "lander",
      free: {
        endurance: {
          X: [1, 2, 3],
          V: [0, 1e-5, 0],
          ax: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
          t: 109.7,
          ref: "earth",
          w: [0, 0, 1e-3],
        },
      },
      links: [
        {
          a: "endurance",
          b: "ranger",
          pa: 0,
          pb: 0,
          c: [0, 0, 20],
          ax: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
        },
      ],
    },
  };
  expect(parseSave(JSON.stringify(g))).toEqual(g);
  const bad = checkSave(JSON.parse(JSON.stringify({ ...g, fleet: { active: "zeppelin", free: {}, links: [] } })));
  expect(bad.fleet).toBeUndefined();
  expect(bad.ship.entrySite).toBe("Paris - Le Bourget");
  // (an older save: no fleet, no site — loaded as before)
  expect(checkSave(JSON.parse(JSON.stringify(save()))).fleet).toBeUndefined();
});

test("a walker saved on foot travels with a save; a malformed one is left out, the flight still loads", () => {
  const character = { body: "moon", ours: true, q: [1, 2, 3], forward: [0, 0, 1], yaw: 0.1, pitch: 0.2, distance: 4.5, vertical: 0 };
  const g = { ...save(), character } as GameSave;
  expect(parseSave(JSON.stringify(g)).character).toEqual(character as GameSave["character"]);
  const bad = parseSave(JSON.stringify({ ...g, character: { ...character, q: [1, 2] } }));
  expect(bad.character).toBeUndefined();
  expect(bad.ship).toEqual(g.ship);
});

test("the craft's own state and the activity under way travel with a save; a block that is not one is left out", () => {
  const craft = {
    v: 1 as const,
    fuel: { f35: 2500 },
    payload: {},
    gear: { down: true, ext: 1 },
    flaps: 0.5,
    brake: 0,
    airBrake: 0.6,
    engine: 0.4,
    jet: { alt: 3000, hdg: null, spd: 160, ab: false },
  };
  const g = { ...save(), craft, activity: { kind: "mission" as const, title: "Renegade" } };
  const back = parseSave(JSON.stringify(g));
  expect(back.craft).toEqual(craft);
  expect(back.activity).toEqual({ kind: "mission", title: "Renegade" });
  // (a later version's block, a foreign one: left out — the flight loads with its tanks full, as before)
  const later = checkSave(JSON.parse(JSON.stringify({ ...g, craft: { ...craft, v: 2 } })));
  expect(later.craft).toBeUndefined();
  expect(later.ship).toEqual(g.ship);
  expect(checkSave(JSON.parse(JSON.stringify({ ...g, activity: 7 }))).activity).toBeUndefined();
});

test("A shared flight restores manual weather while shaft strength stays on the local device", () => {
  const flight = save();
  const custom = { weather: "custom", wx1Base: 850, wx2Cover: 0, wx3Density: 145, wxSpeed: 12.5, wxFrom: 210, wxRain: 35 } as const;
  flight.settings = pickSettings({ ...defaultSettings(), ...custom, sunShafts: 130 }, "carried", "scene");
  const restored = saveFromHash(saveToHash(flight))!;
  expect(restored.settings).toMatchObject(custom);
  expect(restored.settings.sunShafts).toBeUndefined();
});
