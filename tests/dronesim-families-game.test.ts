// PLAN-DRONE-SIM-AAA DS8: the tiny whoop, the cinewhoop and the long range 7″ flown in the game — chosen by the dronePreset setting
// (taken at the relaunch, as every airframe), flown by the pilot's own Betaflight settings (rates, gains, loop), their camera the
// pilot's; the 7″'s GPS gives its OSD and __bh.drone the way home, the whoops have none. The real controller (helpers/flight.ts).
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { chaseScale, droneMountPose } from "../src/controller/droneflight";
import { droneApi } from "../src/drone/api";
import { CINEWHOOP_3, FPV5_FREESTYLE, LONGRANGE_7, PHOTO_720, WHOOP_65 } from "../src/drone/presets";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { osdModel } from "../src/ui/drone-osd";
import { unitsFor } from "../src/ui/unitsys";
import { flight, resetFlights } from "./helpers/flight";

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

const pad = (o: Partial<{ roll: number; pitch: number; yaw: number; throttle: number }> = {}) => ({
  roll: 0,
  pitch: 0,
  yaw: 0,
  throttle: 0,
  climb: 0,
  gimbal: 0,
  pressed: [] as never[],
  ...o,
});

/** the 5″ taken at Edwards, then the preset chosen and taken at its relaunch */
function chosen(preset: "whoop-65" | "cinewhoop-3" | "longrange-7") {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  d.fly();
  run.fly(0.5);
  expect(d.state()!.airframe.id).toBe("fpv5-freestyle");
  run.c.s.dronePreset = preset;
  run.fly(1 / 30);
  expect(d.state()!.tuningPending).toBe(true);
  d.relaunch();
  run.fly(5.5);
  run.c.dronePadOut = pad();
  return { run, d, R: run.c.droneRun! };
}

const M = unitsFor({ units: "metric" } as never);

describe("the whoops and the long range in the game (DS8)", () => {
  for (const [id, family, massG, cells] of [
    ["whoop-65", "whoop", 25, 1],
    ["cinewhoop-3", "whoop", 286, 4],
    ["longrange-7", "longrange", 895, 6],
  ] as const) {
    test(`${id}: chosen, taken at the relaunch, armed and flown up in Angle on the pilot's Betaflight`, () => {
      const { run, d, R } = chosen(id);
      const st = d.state()!;
      expect([st.airframe.id, st.airframe.family, st.airframe.cells]).toEqual([id, family, cells]);
      expect(st.tuning.massG).toBe(massG);
      expect(st.tuningPending).toBe(false);
      // (an FPV controller: the pilot's rates, Betaflight's modes; no photo pilot)
      expect(st.photo).toBe(null);
      expect(R.flight.nav).toBe(null);
      expect(st.tuning.maxRateDps[0]).toBeCloseTo(670, 0);
      // (its own model, made from its airframe)
      expect(R.flight.af.id).toBe(id);
      d.mode("angle");
      run.c.pilot.throttle = 0;
      expect(d.arm(true)).toMatch(/armed/i);
      run.fly(0.3);
      expect(d.state()!.armed).toBe(true);
      run.c.pilot.throttle = 0.75;
      run.fly(1.2);
      const up = d.state()!;
      expect(up.onGround).toBe(false);
      expect(up.heightOverHomeM).toBeGreaterThan(1);
      // (level in Angle, nothing asked)
      expect(Math.abs(up.rollDeg)).toBeLessThan(5);
      expect(Math.abs(up.pitchDeg)).toBeLessThan(5);
      // (the way home: on the 7″'s GPS only)
      expect(up.home === null).toBe(family !== "longrange");
    });
  }

  test("the 7″'s OSD points home: flown away north, turned, the arrow and the distance follow", () => {
    const { run, d, R } = chosen("longrange-7");
    d.mode("angle");
    run.c.pilot.throttle = 0;
    d.arm(true);
    run.fly(0.3);
    run.c.pilot.throttle = 0.6;
    run.fly(1);
    // (moved 300 m north of its take-off, nose east: home behind its right shoulder, south)
    R.flight.state.p[1] = R.flight.state.p[1]! + 300;
    R.flight.state.q.set([1, 0, 0, 0]);
    const h = d.state()!.home!;
    expect(Math.abs(h.distM - 300)).toBeLessThan(5);
    expect(Math.abs(h.relDeg - 90)).toBeLessThan(5);
    const m = osdModel(run.c.droneOsdState()!, M);
    expect(m.homeDist).toMatch(/^\d+M$/);
    expect(m.homeTurn).not.toBe(null);
  });

  test("the chase at each drone's size: the 5″'s distances scaled by its radius (a whoop from a third of them, a 7″ 1.34×)", () => {
    expect(chaseScale(FPV5_FREESTYLE)).toBeCloseTo(1, 12);
    expect(chaseScale(WHOOP_65)).toBeCloseTo(1 / 3, 12);
    expect(chaseScale(CINEWHOOP_3)).toBeCloseTo(CINEWHOOP_3.radius / FPV5_FREESTYLE.radius, 12);
    expect(chaseScale(LONGRANGE_7)).toBeCloseTo(1.341, 2);
    expect(chaseScale({ radius: 10 })).toBe(3);
    expect(chaseScale(PHOTO_720)).toBeGreaterThan(1);
    // (flown: the whoop's chase eye three times nearer than the 5″'s would be)
    const { R } = chosen("whoop-65");
    const o = { yaw: 0, pitch: 0, dist: 1.2 };
    const p = droneMountPose(R, "chase", o, 1.2);
    const far = Math.hypot(...p.eye);
    expect(Math.abs(far - Math.hypot(1.3, 0.45) / 3)).toBeLessThan(0.01);
  });

  test("a whoop's OSD: no way home; back to the 5″ at the next relaunch", () => {
    const { run, d } = chosen("whoop-65");
    expect(run.c.droneOsdState()!.home).toBeUndefined();
    expect(osdModel(run.c.droneOsdState()!, M).homeDist).toBe("");
    run.c.s.dronePreset = "fpv5-freestyle";
    run.fly(1 / 30);
    d.relaunch();
    run.fly(0.2);
    expect(d.state()!.airframe.id).toBe("fpv5-freestyle");
  });
});

describe("the OSD's height zeroed where the drone stands until armed (DS14 — Betaflight's altitude from its arming point)", () => {
  // (the e2e title-drone, kerr-mini, 11 Dec 2026: set down at Paris before the fine relief came, the ground revised 8 m lower under
  // it — DS12 carries it down —, its OSD said « −8.3 m » on the ground before its take-off)
  test("its ground revised under it: the OSD's height back to 0 while it stands; armed and up: its zero kept", () => {
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.s.wind = 0;
    run.c.onJetStart = () => {};
    run.fly(0.2);
    const d = droneApi(run.c);
    expect(d.fly()).toBe(null);
    run.fly(0.5);
    const R = run.c.droneRun!;
    // (its home's height left where it was set down, the ground then revised 8 m lower)
    setGroundRelief("earth", () => 694);
    run.fly(2);
    const st = d.state()!;
    expect(st.onGround).toBe(true);
    expect(Math.abs(st.heightOverHomeM)).toBeLessThan(0.3);
    // (the negative witness: a stale zero — as before DS14 — would read the 8 m)
    R.homeH += 8;
    expect(d.state()!.heightOverHomeM).toBeLessThan(-7);
    run.fly(0.1);
    expect(Math.abs(d.state()!.heightOverHomeM)).toBeLessThan(0.3);
    // (armed — its 5 s boot grace past — and lifted: the zero is the arming point's, kept)
    run.fly(5);
    run.c.dronePadOut = pad();
    d.mode("angle");
    run.c.pilot.throttle = 0;
    expect(d.arm(true)).toMatch(/armed/i);
    run.fly(0.3);
    expect(d.state()!.armed).toBe(true);
    const zero = R.homeH;
    run.c.pilot.throttle = 0.75;
    run.fly(1.2);
    expect(d.state()!.onGround).toBe(false);
    expect(R.homeH).toBe(zero);
    expect(d.state()!.heightOverHomeM).toBeGreaterThan(1);
  });
});
