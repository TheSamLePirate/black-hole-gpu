import { afterEach, expect, test } from "bun:test";
import { onGround } from "../src/controller/netcraft";
import { droneApi } from "../src/drone/api";
import { ourGroundPose } from "../src/game/place";
import { heliApi } from "../src/heli/api";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, type Run, resetFlights } from "./helpers/flight";

// What the room is told: on the ground, or in the air. Under three metres every craft was « on the ground »: a drone racing at 1.5 m, a
// helicopter hovering low — a card « Craft landed » over them for who followed, their place told twice a second when still (28 Dec 2026).

afterEach(() => {
  setGroundRelief("earth", null);
  resetFlights();
});
const AT = { lat: 34.905, lon: -117.884 };
const parked = (): Run => {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", AT.lat, AT.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.2);
  return run;
};
const told = (run: Run) => onGround(run.c, run.c.netOwn()!.h);

test("a drone set down: on the ground; a metre and a half up, falling back: in the air, then down again", () => {
  const run = parked();
  expect(droneApi(run.c).fly()).toBeNull();
  run.fly(0.5);
  expect(told(run)).toBe(true);
  const F = run.c.droneRun!.flight;
  F.state.p[2] = F.state.p[2]! + 1.5;
  run.fly(1 / 30);
  expect(run.c.netOwn()!.h).toBeLessThan(3);
  expect(told(run)).toBe(false);
  run.fly(3);
  expect(told(run)).toBe(true);
});

test("a helicopter hovering two metres up: in the air", () => {
  const run = parked();
  const api = heliApi(run.c);
  expect(api.fly("h145")).toBeNull();
  run.fly(0.2);
  const g = api.state()!;
  api.air({ ...AT, h: g.h - g.agl + 2, hdg: 0, speed: 0 });
  run.fly(0.3);
  expect(api.state()!.agl).toBeLessThan(3);
  expect(told(run)).toBe(false);
});

test("a jet: on its wheels, or within three metres of the ground", () => {
  const run = parked();
  expect(told(run)).toBe(true);
  run.c.landed = false;
  run.c.gearLast = null;
  expect([onGround(run.c, 2), onGround(run.c, 20)]).toEqual([true, false]);
});
