import { afterEach, expect, test } from "bun:test";
import { cameraFrame, homePosition, setHomePose } from "../src/camera";
import { CameraController } from "../src/controls";
import { fleet } from "../src/fleet";
import type { GameSave } from "../src/game/save";
import { GameTools } from "../src/game/tools";
import { craftHere, modeOf } from "../src/game/modes";
import { defaultSettings, GAME_WORLD, isGameWorld, pickSettings, presets, SCENES, type Settings } from "../src/settings";
import { type BodyView, bodyView } from "../src/system/our-side";
import { altitudeOver } from "../src/system/our-surface";
import { setSceneTime } from "../src/wormhole";
import { resetFlights } from "./helpers/flight";

// A game saved in one of these scenes when it had the Ranger (before 31 Dec 2026) reopens as it was: the save has its settings, its craft and its
// place — the scene's own word, a view without a craft since, is not read again (game/tools.ts load, the real one, the real camera).

afterEach(() => resetFlights());

const HIMALAYA = "Earth: the Himalaya from orbit";

/** As that scene was: the Ranger there, on its dorsal view, piloted. */
function before(name: string): GameSave {
  const p = presets[name]!;
  const s = { ...defaultSettings(), ...p, ship: true, vessel: "ranger", shipMount: "dorsal", rotation: "orbit" } as ReturnType<
    typeof defaultSettings
  >;
  const v = bodyView(p.time!, p.pose as BodyView);
  setHomePose(s, v.X, v.fwd, v.up, v.vel);
  s.motion = "geodesic";
  return {
    v: 2,
    name: "avant",
    savedAt: 1,
    summary: "Earth · IN ORBIT 400 km",
    scene: name,
    settings: pickSettings(s, "carried", "scene"),
    time: p.time!,
    ship: {
      piloting: true,
      sas: true,
      hold: "none",
      auto: "none",
      throttle: 0,
      precision: false,
      speedMode: "orbit",
      landed: null,
      spent: 0,
      properTime: 0,
    },
    plan: null,
  };
}

/** The game, a scene without a craft open in it: its tools. */
function game() {
  const s = { ...defaultSettings(), ...presets["Moon: an afternoon on the plains"], ship: false } as ReturnType<typeof defaultSettings>;
  const c = new CameraController({ clientWidth: 1280, clientHeight: 720 } as HTMLCanvasElement, s, () => {}, true);
  let time = 0,
    scene: string | null = null;
  const none = () => {};
  const tools = new GameTools({
    settings: s,
    camera: c,
    renderer: undefined,
    time: () => time,
    setTime: (t: number) => (setSceneTime(t), (time = c.time = t)),
    preset: none,
    changed: none,
    refresh: none,
    toast: none,
    fps: () => 60,
    renderScale: () => 1,
    scene: { get: () => scene, set: (n: string | null) => (scene = n) },
  } as unknown as ConstructorParameters<typeof GameTools>[0]);
  return { s, c, tools, scene: () => scene, time: () => time };
}

test("saved with the Ranger in a scene that has none now: the Ranger, flown, where it was, its view", () => {
  const g = game();
  g.tools.load(before(HIMALAYA), { quiet: true });
  expect([g.s.ship, g.s.vessel, g.s.shipMount, g.c.piloting, fleet.active, g.scene()]).toEqual([
    true,
    "ranger",
    "dorsal",
    true,
    "ranger",
    HIMALAYA,
  ]);
  expect(altitudeOver("earth", homePosition(g.s)!, g.time()) / 1e3).toBeCloseTo(400, 0);
  expect(cameraFrame(g.s).fwd.every(Number.isFinite)).toBe(true);
  // (its next save, the same)
  const again = g.tools.snapshot("après");
  expect([again.settings.ship, again.settings.vessel, again.ship.piloting]).toEqual([true, "ranger", true]);
});

test("saved in the view as it is now: no craft", () => {
  const g = game();
  const b = before(HIMALAYA);
  g.tools.load(
    { ...b, settings: { ...b.settings, ship: false, rotation: "tripod" }, ship: { ...b.ship, piloting: false } },
    { quiet: true },
  );
  expect([g.s.ship, g.c.piloting, g.s.rotation]).toEqual([false, false, "tripod"]);
  const none = { spectating: false, onFoot: false, photo: false, photoOver: null, landedStill: false, groundBelow: null, rendering: false };
  expect(modeOf({ ...none, ship: g.s.ship, piloting: g.c.piloting })).toBe("free");
});

test("a craft placed from a view without one — the title, the Atlas, TARS: one way, game/tools.ts —: there, flown, on every world", () => {
  // (each view whose world is the game's: placed as it is; the others get the game's world first — main.ts atlasReady, gameWorldSettings)
  const views = Object.keys(SCENES).filter((n) => SCENES[n]!.kind === "look");
  const away = views.filter((n) => !isGameWorld({ ...defaultSettings(), ...presets[n] } as Settings));
  expect(away.length).toBeGreaterThan(5);
  expect(views.length - away.length).toBeGreaterThan(30);
  const g = game();
  for (const n of views) {
    const s0 = { ...defaultSettings(), ...presets[n], ship: false } as Settings;
    Object.assign(g.s, isGameWorld(s0) ? s0 : { ...defaultSettings(), ...presets[GAME_WORLD] });
    g.c.setPilot(false);
    g.tools.orbitOver("mars", 10, 20, { altKm: 300 });
    expect(`${n}: ${g.s.ship} ${g.c.piloting} ${Math.round(altitudeOver("mars", homePosition(g.s)!, g.time()) / 1e4)}`).toBe(
      `${n}: true true 30`,
    );
  }
});

test("the craft taken on the spot: the last one flown where it can fly, the Ranger elsewhere", () => {
  expect(craftHere("f35", 3000)).toBe("f35");
  expect(craftHere("h145", 200)).toBe("h145");
  for (const v of ["f35", "a320", "h145", "ec130", "drone"] as const) {
    expect(craftHere(v, 400e3)).toBe("ranger");
    expect(craftHere(v, null)).toBe("ranger");
  }
  for (const v of ["ranger", "lander", "endurance", "shuttle"] as const) expect(craftHere(v, null)).toBe(v);
});
