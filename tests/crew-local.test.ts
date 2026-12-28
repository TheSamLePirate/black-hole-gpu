// A drone, and a pilot on foot, at the crew (docs/PLAN-CREW-TOUS-APPAREILS.md L4): the orders carried out by the real executor on the real
// controllers — each « ✓ » only when it is so —, and what the console then reads and draws.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { PARTS } from "../src/crew/craft";
import { setLang } from "../src/crew/lang";
import { panelOf } from "../src/crew/panel";
import { profileOf } from "../src/crew/profile";
import { tileValue } from "../src/crew/tile-value";
import { unitsOf } from "../src/crew/units";
import { droneApi } from "../src/drone/api";
import { DRONE_COURSES } from "../src/drone/courses";
import { DRONE_LESSONS } from "../src/drone/lessons";
import { ourGroundPose } from "../src/game/place";
import { ACTS } from "../src/net/crewcmd";
import { LOCAL_ACTS } from "../src/net/crewcmd-local";
import { readDrx, readFoot } from "../src/net/instruments-drone";
import { setGroundRelief } from "../src/system/our-surface";
import { RUN } from "../src/ui/crew-exec";
import { crewDrone, LOCAL_RUN } from "../src/ui/crew-exec-local";
import { console_, sent, wordsOf } from "./helpers/crew-console";
import { flight, resetFlights } from "./helpers/flight";
import { setSceneTime } from "../src/wormhole";

setDefaultTimeout(120_000);
afterEach(() => {
  setGroundRelief("earth", null);
  setSceneTime(0);
  resetFlights();
  setLang("en");
});
const EDW = { lat: 34.905, lon: -117.884 };

/** the 5″ taken at Edwards (or a photo drone), its boot grace waited out */
function taken(preset?: "photo-250") {
  setGroundRelief("earth", () => 702);
  const run = flight(ourGroundPose("earth", EDW.lat, EDW.lon, 0), false, "f35");
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  if (preset) run.c.s.dronePreset = preset;
  run.fly(0.2);
  const drone = droneApi(run.c);
  expect(drone.fly()).toBeNull();
  run.fly(5.5);
  return { run, c: run.c, drone, ...console_(run.c, { drone }) };
}

test("the catalogue: a drone's orders and a walker's, their words both ways; none of a stick nor of a step", () => {
  for (const k of Object.keys(LOCAL_ACTS)) {
    expect(RUN[k as keyof typeof RUN]).toBe(LOCAL_RUN[k as keyof typeof LOCAL_RUN]);
    expect(ACTS[k as keyof typeof ACTS].fam).toBe(k.startsWith("dr.") ? "drone" : "game");
    expect(k).not.toMatch(/throttle|stick|move|walk/i);
  }
});

test("an FPV drone: armed, its modes, its height hold, its turtle; its race and its lessons; set down again", async () => {
  const { run, c, yes, no, order } = taken();
  let s = sent(c);
  expect(profileOf(s)).toBe("drone");
  expect(panelOf("drone", "osd", s)).toBe("craft");
  expect(s.drx).toMatchObject({ asked: "angle", photo: null, turtle: false, baro: true, ground: true });
  await yes("dr.mode", { mode: "acro" });
  run.fly(0.2);
  expect(sent(c).drx?.asked).toBe("acro");
  // (a photo drone's mode, a camera's tilt: not this one's)
  await no("dr.mode", { mode: "sport" });
  await no("dr.gimbal", { deg: -30 });
  await yes("dr.mode", { mode: "angle" });
  await yes("dr.arm", { on: true });
  run.fly(0.3);
  s = sent(c);
  expect(s.drone?.armed).toBe(true);
  const part = (await PARTS.drone()).part;
  expect(wordsOf(s, "fr", part, "osd")).toContain("ANGL");
  await yes("dr.hold", { on: true });
  expect(sent(c).drx?.holdOn).toBe(true);
  await yes("dr.hold", { on: false });
  await yes("dr.arm", { on: false });
  run.fly(0.2);
  expect(sent(c).drone?.armed).toBe(false);
  await yes("dr.turtle", { on: true });
  await yes("dr.turtle", { on: false });
  // its race: at the line; left
  const told = crewDrone(c);
  expect(told.races.map((r) => r.id)).toEqual(DRONE_COURSES.map((r) => r.id));
  expect(told.lessons.map((l) => l.id)).toEqual(DRONE_LESSONS.map((l) => l.id));
  expect(JSON.stringify(told).length).toBeLessThan(15_000);
  await no("dr.race", { id: "monaco" });
  await yes("dr.race", { id: "bourget" });
  run.fly(0.2);
  s = sent(c);
  expect(s.drx?.race?.id).toBe("bourget");
  expect(s.drx!.race!.title.fr.length).toBeGreaterThan(3);
  for (const [w, h] of [
    [1100, 700],
    [360, 420],
  ] as const)
    for (const v of ["osd", "schematic"] as const) expect(wordsOf(s, "fr", part, v, w, h).length).toBeGreaterThan(6);
  expect(wordsOf(s, "fr", part, "osd")).toContain("À LA LIGNE");
  await yes("dr.raceStop");
  // its lesson, its words in the console's language
  const L = DRONE_LESSONS[0]!;
  expect((await order("dr.lesson", { id: L.id }, "fr")).msg).toContain(L.title.fr);
  run.fly(0.2);
  s = sent(c);
  expect(s.drx?.lesson).toMatchObject({ id: L.id, step: 1 });
  expect(wordsOf(s, "en", part, "schematic").join(" ")).toContain(L.title.en);
  await yes("dr.lessonStop");
  await yes("dr.relaunch");
  expect(sent(c).drx?.drawn).toBe(0);
});

test("a camera drone: its own modes, its camera tilted; no turtle, no height hold of Betaflight's", async () => {
  const { run, c, yes, no } = taken("photo-250");
  expect(sent(c).drx?.photo).not.toBeNull();
  await yes("dr.mode", { mode: "sport" });
  await no("dr.mode", { mode: "acro" });
  await yes("dr.gimbal", { deg: -60 });
  run.fly(0.2);
  const s = sent(c);
  expect(s.drx).toMatchObject({ asked: "sport", photo: { tilt: -60 } });
  await no("dr.hold", { on: true });
  const part = (await PARTS.drone()).part;
  expect(wordsOf(s, "fr", part, "schematic").join(" ")).toMatch(/caméra -60°/);
});

test("a drone's orders to another craft: refused, nothing armed", async () => {
  setGroundRelief("earth", () => 702);
  const { c } = flight(ourGroundPose("earth", EDW.lat, EDW.lon, 0), false, "f35");
  const { no } = console_(c, { drone: droneApi(c) });
  await no("dr.arm", { on: true });
  await no("foot.board");
  expect(sent(c).drx).toBeUndefined();
});

test("a pilot on foot: his own place, his craft's way from there; back aboard at its door only", async () => {
  setGroundRelief("earth", () => 702);
  const { c, ...run } = flight(ourGroundPose("earth", EDW.lat, EDW.lon, 0), false, "ranger");
  run.fly(0.5);
  // (the scene's clock with the ship's, as the page's loop sets it: the Earth goes 30 km a second)
  setSceneTime(c.nowTime());
  const { yes, no } = console_(c);
  expect(profileOf(sent(c))).toBe("space");
  await yes("foot.out");
  expect(c.character.active).toBe(true);
  for (let i = 0; i < 60; i++) c.character.step(1 / 60, 0, null);
  let s = sent(c);
  expect(profileOf(s)).toBe("foot");
  expect(s.craft?.id).toBe("walker");
  // (his place by his craft's, over the sea)
  expect(s.geo!.lat).toBeWithin(EDW.lat - 0.001, EDW.lat + 0.001);
  expect(s.geo!.lon).toBeWithin(EDW.lon - 0.001, EDW.lon + 0.001);
  expect(s.metrics.alt!).toBeWithin(700, 760);
  expect(s.metrics.speed!).toBeLessThan(3);
  expect(s.sts).toBeUndefined();
  expect(s.caps?.fam).toEqual(["game"]);
  // (no order of the craft's while he is out of it)
  expect(panelOf("foot", "walk", s)).toBe("craft");
  expect(panelOf("foot", "globe", s)).toBeNull();
  const part = (await PARTS.foot()).part;
  // (far from its door: called back in vain, said why)
  c.character.move(1, 0, 10, true);
  for (let i = 0; i < 1200; i++) c.character.step(1 / 120, 0, null);
  s = sent(c);
  expect(s.foot!.dist!).toBeGreaterThan(5);
  expect(s.foot!.no.fr).toMatch(/3 m/);
  expect(wordsOf(s, "fr", part, "walk").join(" ")).toMatch(/3 m/);
  // (his craft behind him: he walked the way he looks, away from its door)
  const w = c.netOwnWalker()!;
  const far = c.character.accessDistance();
  c.character.move(1, 0, 2, true);
  for (let i = 0; i < 240; i++) c.character.step(1 / 120, 0, null);
  expect(c.character.accessDistance() > far ? Math.abs(s.foot!.rel!) > 90 : Math.abs(s.foot!.rel!) < 90).toBe(true);
  expect(Math.hypot(...w.fwd)).toBeCloseTo(1, 6);
  await no("foot.board");
  expect(c.character.active).toBe(true);
  const tile = tileValue("door", { snapshot: s, metrics: s.metrics, age: 0 } as never, unitsOf("metric"), "");
  expect(tile.text).toMatch(/\d/);
  // (out and in again at its door)
  c.character.stop();
  await yes("foot.out");
  await yes("foot.board");
  expect(c.character.active).toBe(false);
  expect(profileOf(sent(c))).toBe("space");
});

test("the blocks of an untrusted room: bounded, cut, or none", () => {
  expect(readDrx({})).toBeNull();
  expect(readFoot("walker")).toBeNull();
  const d = readDrx({ roll: 1e9, pitch: Number.NaN, rpm: [1, 2, 3, 4, 5, 6] });
  expect(d).toBeNull();
  const e = readDrx({ roll: 1e9, pitch: -200, asked: "warp", rpm: [1, 2, 3, 4, 5, 6], lesson: { say: { fr: "x".repeat(999) } } })!;
  expect(e).toMatchObject({ roll: 180, pitch: -90, asked: "angle" });
  expect(e.rpm).toHaveLength(4);
  expect(e.lesson!.say.fr).toHaveLength(160);
  expect(readFoot({ up: 2, dist: -5, craft: 12 })).toMatchObject({ up: 2, dist: 0, craft: "" });
});
