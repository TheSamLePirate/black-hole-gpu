import { expect, test } from "bun:test";
import { ENV_PLACES } from "../src/quality/env-places";
import { MISSIONS } from "../src/game/missions";
import {
  defaultSettings,
  GAME_WORLD,
  gameWorldSettings,
  isCraftScene,
  isGameWorld,
  presets,
  SCENES,
  sceneOf,
  settingsOf,
} from "../src/settings";
import { modeOf } from "../src/game/modes";
import { PRESET_INFO } from "../src/ui/schema";
import { FREE_TABS, freeScenes } from "../src/ui/title/free";
import { shipItems } from "../src/ui/title/ship";
import { M_SECONDS } from "../src/units";

// A scene that shows something opens in the free camera, no craft (Sam, 31 Dec 2026): what each one is for is declared, the rest follows.

const names = Object.keys(SCENES);
/** the mode a scene opens in, coming from a flight: the craft is « carried », a scene that says nothing keeps it */
const opens = (p: (typeof presets)[string]) => {
  const s = { ...defaultSettings(), ship: true, vessel: "f35", ...settingsOf(p) };
  const at = { spectating: false, onFoot: false, photo: false, photoOver: null, landedStill: false, groundBelow: null, rendering: false };
  return modeOf({ ...at, ship: s.ship, piloting: s.ship });
};

test("a scene to look at: the free camera, even coming from a flight; a craft's scene: that craft, flown", () => {
  for (const n of names) {
    const { kind } = SCENES[n]!;
    expect(`${n}: ${opens(presets[n]!)}`).toBe(`${n}: ${kind === "craft" ? "ship" : "free"}`);
    if (kind === "craft") expect(presets[n]!.vessel, n).toBeDefined();
  }
  // (the witness: a scene that leaves the craft out unsaid keeps the F-35 flown before — some thirty did until then)
  expect(opens({ spin: 0.94, distance: 36 })).toBe("ship");
});

test("a scene's kind holds with its words: a craft's names one, a view's asks for no key of a flight", () => {
  // (seen from the outside, nothing flown: the ring ship before Gargantua, the Lander's wreck, the outpost)
  const SEEN = new Set(["Interstellar: the Endurance before Gargantua", "Edmunds: Wolf's landing site"]);
  const CRAFT = /\b(Ranger|Lander|Endurance|Shuttle|shuttle|orbiter|fly it|Take off|take off)\b/;
  for (const n of names) {
    const i = PRESET_INFO[n]!,
      words = `${n} ${i.title ?? ""} ${i.description}`;
    if (SCENES[n]!.kind === "craft") expect(`${n}: ${CRAFT.test(words)}`).toBe(`${n}: true`);
    else if (!SEEN.has(n)) expect(`${n}: ${CRAFT.exec(words)?.[0] ?? "none"}`).toBe(`${n}: none`);
  }
});

test("a view is held: on the ground and over the place it looks at, fixed there; round a world otherwise, not turning", () => {
  const hold = (n: string) => [presets[n]!.rotation, presets[n]!.lookAt];
  expect(hold("Earth: the Himalaya from orbit")).toEqual(["tripod", false]);
  expect(hold("Mars: the blue sunset")).toEqual(["tripod", false]);
  expect(hold("Miller: Gargantua over the sea")).toEqual(["tripod", false]);
  expect(hold("Saturn: backlit")).toEqual(["free", false]);
  expect(hold("Earth: sunset from orbit")).toEqual(["free", false]);
  // (what the scene says wins: Apollo 11's, in free fall)
  expect(hold("Moon: Apollo 11's Earthrise, 20 July 1969")).toEqual(["free", false]);
  // (a black hole's: the placement the player had)
  expect(hold("Kerr a=0.94, near edge-on")).toEqual([undefined, undefined]);
  expect(sceneOf({ kind: "look", pose: { body: "io", altKm: 100, phase: 20, look: "io" }, rotation: "tripod" }).rotation).toBe("tripod");
});

test("the missions fly a craft; the title's free camera has the views only, By ship every craft's scene", () => {
  for (const m of MISSIONS) expect(`${m.scene}: ${isCraftScene(m.scene)}`).toBe(`${m.scene}: true`);
  const free = FREE_TABS.flatMap((t) => freeScenes(t.id)).map((x) => x.name);
  expect(free.sort()).toEqual(names.filter((n) => !isCraftScene(n)).sort());
  const byShip = (["ranger", "lander", "endurance", "shuttle"] as const).flatMap((v) => shipItems(v).missions).map((x) => x.scene);
  expect([...new Set(byShip)].sort()).toEqual(names.filter(isCraftScene).sort());
});

test("the game's world a craft is placed in: not a scene, the Ranger in it, whatever was looked at before", () => {
  expect(names).not.toContain(GAME_WORLD);
  expect(Object.keys(presets)).toEqual(names);
  expect(presets[GAME_WORLD]).toMatchObject({ ship: true, vessel: "ranger", target: "earth" });
  // (as the Blue Marble had it: the same place and date; the view's lens its own since)
  const { ship: _s, vessel: _v, shipMount: _m, fov, ...world } = presets[GAME_WORLD]!;
  const { ship: _s2, rotation: _r, lookAt: _l, fov: _f, ...marble } = presets["Earth: the Blue Marble"]!;
  expect(fov).toBe(55);
  expect(world).toEqual(marble);
  const s = gameWorldSettings({ ...defaultSettings(), wormhole: false });
  expect(isGameWorld(s) && s.ship).toBe(true);
});

test("what Kerr Bench measures is as it was before the views lost their craft: the Ranger, the hour, the exposure", () => {
  const scene = (id: string) => presets[ENV_PLACES.find((p) => p.id === id)!.scene!]!;
  for (const id of ["orbit", "moon", "jupiter"]) expect(scene(id)).toMatchObject({ ship: true, vessel: "ranger", shipMount: "dorsal" });
  // (4 h 38 before the game's start, the Sun 11° up on the Himalaya)
  expect((109.6 - scene("orbit").time!) * M_SECONDS).toBeCloseTo(0.1931 * 86400, 3);
  expect(scene("moon").exposure).toBe(2.3);
});
