import { afterAll, describe, expect, test } from "bun:test";
import type { HeliRun } from "../src/controller/heliflight";
import { fleet } from "../src/fleet";
import { ourGroundPose, type Pose } from "../src/game/place";
import { levelPitch } from "../src/heli/afcs";
import { heliApi } from "../src/heli/api";
import { H145 } from "../src/heli/h145";
import { t } from "../src/i18n";
import { add, scale } from "../src/math/vec3";
import { groundVelocity, setGroundRelief, toBodyFixed } from "../src/system/our-surface";
import { C_MPS, M_METRES } from "../src/units";
import { flight, overPlace, resetFlights } from "./helpers/flight";

// The H145 in the game (src/controller/heliflight.ts): taken from another craft, placed by the game's tools, left, taken back — what the
// explorer's flat Edwards does not show: no ground yet, the Moon, a place far away, the state the craft before left.
const EDWARDS = { lat: 34.905, lon: -117.884 };
const GROUND = 702;
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
});
function parked() {
  resetFlights();
  setGroundRelief("earth", () => GROUND);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.1);
  return { run, api: heliApi(run.c), g };
}
/** the camera's craft where the helicopter is: its origin, 1 m under its centre of gravity [m] */
const viewOff = (run: ReturnType<typeof parked>["run"]) => {
  const q = toBodyFixed("earth", run.c.activePoseNow()!.X, run.c.nowTime());
  const p = run.c.heliRun!.flight.position();
  return Math.hypot(...p.map((x, k) => x - q[k]! * M_METRES));
};

describe("taken", () => {
  test("nothing of the craft before stays: its throttle, its turn, its ground, its failure", () => {
    const { run, api } = parked();
    run.c.pilot.throttle = 0.8;
    run.c.pilot.omega = [0.3, 0.2, 0.1];
    run.c.landed = true;
    run.c.airFlight.failure = "broken";
    expect(run.c.ourLanded).not.toBeNull();
    expect(api.fly()).toBeNull();
    expect([run.c.pilot.throttle, [...run.c.pilot.omega], run.c.ourLanded, run.c.landed, run.c.airFlight.failure]).toEqual([
      0,
      [0, 0, 0],
      null,
      false,
      null,
    ]);
    expect(fleet.fuel.h145).toBe(run.c.heliRun!.flight.state.fuel);
    expect(viewOff(run)).toBeLessThan(1.2);
    expect(api.fly()).toBeNull();
  });
  test("refused, said why: on the Moon, before the ground is in, on foot", () => {
    resetFlights();
    const m = overPlace("moon", 0.674, 23.473, 2);
    m.fly(0.1);
    expect(heliApi(m.c).fly()).toBe(t("The helicopter flies on the Earth only"));
    expect(m.c.heliStart()).toBe(t("The helicopter flies on the Earth only"));
    const { run, api } = parked();
    setGroundRelief("earth", null);
    expect(run.c.heliStart()).toBe(t("The helicopter waits for the ground to load"));
    expect([api.fly(), run.c.heliRun ?? null]).toEqual([t("The helicopter waits for the ground to load"), null]);
    setGroundRelief("earth", () => GROUND);
    run.c.setPilot(false);
    expect(api.fly()).toBe(t("A craft must be flown first"));
  });
  test("left near, it is found there; lost, or left far away, set down anew", () => {
    const { run, api } = parked();
    api.fly();
    run.c.heliLeave();
    const F = run.c.heliRun!.flight;
    const p = [...F.position()];
    F.touch = 0.25;
    expect(run.c.heliStart()).toBeNull();
    expect([...F.position()]).toEqual(p);
    F.lost = "tail";
    run.c.heliStart();
    expect(run.c.heliRun!.flight.lost).toBeNull();
    F.place({ lat: 0.7, lon: -2, heading: 0 });
    run.c.heliStart();
    expect(viewOff(run)).toBeLessThan(1.2);
    expect(Math.hypot(...F.position().map((x, k) => x - p[k]!))).toBeLessThan(100);
  });
  test("from one helicopter to the other: in its place, in the air as it was, or on the ground; lost, the other set down anew", () => {
    const { run, api } = parked();
    api.fly("h145");
    // (its ground in: nothing said of waiting for it)
    expect(run.msgs).not.toContain(t("The helicopter waits for the ground to load"));
    const home = api.state()!;
    api.air({ lat: EDWARDS.lat + 0.004, lon: EDWARDS.lon, h: 1500, hdg: 90, speed: 45 });
    run.fly(0.5);
    const a = api.state()!;
    expect(api.fly("ec130")).toBeNull();
    const b = api.state()!;
    expect([b.machine, b.onGround]).toEqual(["ec130", false]);
    expect(Math.abs(b.h - a.h)).toBeLessThan(2);
    expect(Math.abs(b.ahead - a.ahead)).toBeLessThan(1);
    expect(Math.abs(b.heading - a.heading)).toBeLessThan(1);
    expect(Math.hypot(b.lat - a.lat, b.lon - a.lon) * 111_000).toBeLessThan(5);
    expect(viewOff(run)).toBeLessThan(1.6);
    // (set down again where the first one took off, not under where they changed; on the ground: on the ground)
    api.relaunch();
    const g = api.state()!;
    expect(g.onGround).toBe(true);
    expect(Math.hypot(g.lat - home.lat, g.lon - home.lon) * 111_000).toBeLessThan(2);
    expect(api.fly("h145")).toBeNull();
    const h = api.state()!;
    expect([h.machine, h.onGround]).toEqual(["h145", true]);
    expect(Math.hypot(h.lat - g.lat, h.lon - g.lon) * 111_000).toBeLessThan(1);
    // (lost in the air: the other does not take its place there)
    api.air({ lat: EDWARDS.lat, lon: EDWARDS.lon, h: 1500, hdg: 90, speed: 45 });
    run.c.heliRun!.flight.lost = "rotor";
    expect(api.fly("ec130")).toBeNull();
    expect([api.state()!.onGround, api.state()!.lost]).toEqual([true, null]);
  });
  test("left with none flown yet, nothing happens", () => {
    const { run } = parked();
    expect(() => run.c.heliLeave()).not.toThrow();
  });
});

describe("placed by the game's tools", () => {
  /** over Edwards: `up` m over where a craft stands there (6 m), going `v` m/s along its nose */
  const pose = (_: Pose, up: number, v: number, t0: number) => {
    // (the Earth goes 30 km a second: the place now, not at the start)
    const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, t0);
    const X = add(g.X, scale(g.up, up / M_METRES));
    return { X, fwd: g.fwd, up: g.up, vel: add(groundVelocity("earth", X, t0), scale(g.fwd, v / C_MPS)) };
  };
  test("on the ground: on its skids; over it: flying, at that speed, its nose there; too high: said, set down", () => {
    const { run, api, g } = parked();
    api.fly();
    const c = run.c;
    const msgs = run.msgs;
    const now = c.nowTime();
    c.ourLanded = { ...(g.landed as object) } as never;
    c.rolling = {} as never;
    c.landed = true;
    c.heliTake({ ...pose(g, 300, 50, now) });
    expect([!!c.ourLanded, !!c.rolling, c.landed]).toEqual([false, false, false]);
    let s = api.state()!;
    expect(s.agl).toBeWithin(296, 308);
    expect(s.ahead).toBeWithin(49, 51);
    expect(viewOff(run)).toBeLessThan(1.2);
    c.heliTake({ ...pose(g, -4, 0, now) });
    s = api.state()!;
    expect([s.onGround, Math.abs(s.agl) < 0.1]).toEqual([true, true]);
    // (the view with it at once, the time held or not)
    expect(viewOff(run)).toBeLessThan(1.2);
    c.heliTake({ ...pose(g, 300, 50, now), landed: {} });
    expect(api.state()!.onGround).toBe(true);
    c.heliTake({ ...pose(g, 300, 50, now) });
    const said = msgs.length;
    c.heliTake({ ...pose(g, 15_000, 0, now) });
    expect(msgs.slice(said)).toEqual([t("The helicopter cannot fly so: too high, or too fast")]);
    expect(api.state()!.onGround).toBe(true);
    // (two metres over the ground but going: it flies)
    c.heliTake({ ...pose(g, -4, 20, now) });
    expect(api.state()!.onGround).toBe(false);
  });
  test("put in the air before it was ever flown; its lever, its view and what was said of its loss anew", () => {
    const { run, api } = parked();
    run.c.heliRun = null;
    fleet.active = "h145";
    expect(run.c.heliAir({ ...EDWARDS, h: 1200, hdg: 90, speed: 40 })).toBeNull();
    const R = (run.c as { heliRun?: HeliRun | null }).heliRun!;
    expect(run.c.pilot.throttle).toBe(R.flight.blades.collective);
    expect(run.c.pilot.throttle).toBeGreaterThan(0.2);
    // (its view's heading: east)
    expect(R.view.h[0]).toBeCloseTo(1, 1);
    R.said = "rotor";
    run.c.airFlight.failure = "x";
    api.air({ ...EDWARDS, h: 1200, hdg: 270, speed: 40 });
    expect([R.said, run.c.airFlight.failure]).toEqual([null, null] as never);
    expect(R.view.h[0]).toBeCloseTo(-1, 1);
  });
});

describe("its switches", () => {
  test("another way of flying takes over without a jump: its lever, its attitude, the speed it has", () => {
    const { run, api } = parked();
    api.fly();
    api.air({ ...EDWARDS, h: 1200, speed: 45 });
    run.fly(3);
    const F = run.c.heliRun!.flight;
    const was = F.blades.collective;
    const S = F.sensed();
    api.mode("att");
    expect(run.c.pilot.throttle).toBe(was);
    expect([F.afcs.trimPitch, F.afcs.iPitch, F.afcs.iBank]).toEqual([S.pitch, S.pitch - levelPitch(S.air), S.bank]);
    run.fly(2);
    api.mode("gtc");
    expect(F.afcs.ahead).toBe(F.sensed().ahead);
    // (the same asked again: nothing touched)
    F.afcs.height = 12;
    api.mode("gtc");
    expect(F.afcs.height).toBe(12);
  });
  test("the doors slide open and shut in a second and a half; set down again, full and shut, where it took off", () => {
    const { run, api } = parked();
    api.fly();
    api.doors();
    run.fly(0.8);
    expect(api.state()!.doors[2]!).toBeWithin(0.3, 0.7);
    run.fly(1.2);
    expect([api.state()!.doors[2], api.state()!.doors[3], api.state()!.doors[0]]).toEqual([1, 1, 0]);
    api.doors();
    run.fly(2);
    expect(api.state()!.doors[2]).toBe(0);
    const home = [...run.c.heliRun!.flight.position()];
    api.air({ lat: 35.2, lon: -117.5, h: 1500, speed: 40 });
    api.state();
    run.c.heliRun!.flight.state.fuel = 0;
    run.fly(1);
    api.relaunch();
    const F = run.c.heliRun!.flight;
    expect(Math.hypot(...F.position().map((x, k) => x - home[k]!))).toBeLessThan(0.2);
    expect(F.state.fuel).toBeGreaterThan(300);
    expect(F.geodetic().h - GROUND + H145.skids[0]![2]).toBeWithin(-0.1, 0.1);
  });
});
