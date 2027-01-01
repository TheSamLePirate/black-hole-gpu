import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { freeOnShip } from "../src/controller/arm";
import { autoPlans } from "../src/controller/shuttleauto";
import { fleet, fleetStart } from "../src/fleet";
import { ourGroundPose } from "../src/game/place";
import { ALOFT } from "../src/shuttle/payload";
import { armViolations } from "../src/verify/arm-invariants";
import { gameTimeOf } from "../src/system/iss";
import { heightOverGround, toBodyFixed } from "../src/system/our-surface";
import type { Vec3 } from "../src/math/vec3";
import { M_METRES, M_SECONDS } from "../src/units";
import { flight, resetFlights } from "./helpers/flight";
import { shuttleByHubble } from "./helpers/hubble";

// The Shuttle flown whole by itself from one choice (docs/PLAN-NAVETTE-HELICOPTERES.md N35, controller/shuttleauto.ts): Hubble taken, let go, left
// behind before the way home; what it refuses, what lets it go. (From the pad to the station and home: tests/shuttle-mission.test.ts.)
setDefaultTimeout(1_080_000);
afterEach(() => {
  resetFlights();
  fleetStart(0, "ranger");
});

test("Hubble into the bay, then let go and left behind, then home: each in one choice, nothing else touched", () => {
  const f = shuttleByHubble();
  const { c } = f;
  f.step(1 / 30);
  const stages: string[] = [];
  const watch = (done: () => boolean, most: number) =>
    f.until(() => {
      const s = c.shuttleAutoNow()?.stage;
      if (s && s !== stages.at(-1)) stages.push(s);
      return done();
    }, most);
  expect(autoPlans(c)).toEqual(["iss", "hubble", "home"]);
  expect(c.shuttleAutoSet("hubble")).toBe("By itself: Hubble into the bay");
  watch(() => !c.shuttleAuto, 900);
  if (process.env.TRACE) console.log(stages, f.msgs.slice(-12));
  expect(stages).toEqual(["approach", "grapple", "berth"]);
  expect([c.arm.state.load, c.arm.state.latch]).toEqual(["arm", 1]);
  expect(f.msgs.at(-1)).toBe("By itself: done — Hubble into the bay");
  expect(c.shuttleAutoSet("hubble")).toMatch(/done already/);
  // ---- home: Hubble first, then the arm
  stages.length = 0;
  expect(autoPlans(c)).toEqual(["iss", "letgo", "home"]);
  expect(c.shuttleAutoSet("home")).toBe("By itself: Home, on a runway");
  let near = 1e9;
  watch(() => {
    const p = freeOnShip(c);
    if (stages.at(-1) === "entry" && p) near = Math.min(near, p.at[1] - ALOFT.at[1]);
    return c.pilot.auto === "entry";
  }, 1500);
  f.step(1 / 30);
  if (process.env.TRACE) console.log(stages, f.msgs.slice(-14), freeOnShip(c));
  expect(stages.filter((x, k) => x !== stages[k - 1])).toEqual(["raise", "release", "leave", "stow", "entry"]);
  expect(near).toBeGreaterThan(35);
  expect(c.shuttleAutoNow()!.stage).toBe("entry");
  expect(armViolations(c)).toEqual([]);
  // (⌫: all of it)
  expect(c.releaseFlight()).toContain("the whole flight by itself");
  expect([c.shuttleAuto, c.pilot.auto]).toEqual([null, "none"]);
});

test("the crew's own order on the arm takes the flight back; the plan's own do not", () => {
  const f = shuttleByHubble();
  f.step(1 / 30);
  f.c.shuttleAutoSet("hubble");
  f.until(() => false, 2);
  expect(f.c.shuttleAutoNow()?.stage).toBe("approach");
  f.c.armOrder("stow");
  expect(f.c.shuttleAuto).toBeNull();
});

test("Hubble let go by the crew's hand, the arm still at its pin: backed away before the ship moves; grappled again straight on", () => {
  const f = shuttleByHubble();
  const { c } = f;
  f.step(1 / 30);
  c.shuttleAutoSet("hubble");
  f.until(() => c.arm.state.load === "arm" && !c.arm.state.task, 600);
  c.shuttleAutoSet(null);
  f.until(() => !c.arm.state.task, 5);
  c.armOrder("snare");
  // (on its way open: laid nowhere)
  expect(c.armOrder("berth")).toMatch(/its snare is opening/);
  f.until(() => c.arm.state.load === "free", 60);
  const pin = () => c.armInfo()!.pin!;
  expect(Math.hypot(pin().along, pin().across)).toBeLessThan(0.3);
  expect(c.armOrder("approach")).toMatch(/still at Hubble's pin/);
  expect(c.armOrder("leave")).toMatch(/still at Hubble's pin/);
  // (taken again from there, no way round)
  c.armOrder("grapple");
  f.until(() => !c.arm.state.task, 60);
  expect([c.arm.state.load, c.arm.state.stop]).toEqual(["arm", null]);
  c.armOrder("snare");
  f.until(() => c.arm.state.load === "free", 60);
  const stages: string[] = [];
  let least = 1e9;
  c.shuttleAutoSet("hubble");
  f.until(() => {
    const s = c.shuttleAutoNow()?.stage;
    if (s && s !== stages.at(-1)) stages.push(s);
    least = Math.min(least, ...armViolations(c).map(() => -1));
    return !c.shuttleAuto;
  }, 900);
  expect(stages).toEqual(["release", "approach", "grapple", "berth"]);
  expect(least).toBe(1e9);
  expect(c.arm.state.latch).toBe(1);
});

test("two choices: from a runway to the station's latches, then home to a stop", async () => {
  const w = flight(ourGroundPose("earth", 34.9, -117.86, 0), false, "shuttle");
  const { c, s, msgs } = w;
  s.autoWarp = true;
  const t0 = gameTimeOf(Date.UTC(2026, 9, 2, 12));
  c.time = c.shipTime = t0;
  fleetStart(t0, "shuttle");
  fleet.active = "shuttle";
  fleet.activePose = () => c.activePoseNow();
  const stages: string[] = [];
  const until = async (done: () => boolean, most: number) => {
    let k = 0;
    for (; k < most * 30 && !done(); k++) {
      const was = c.nowTime();
      w.fly(1 / 30);
      const dt = (c.nowTime() - was) * M_SECONDS;
      c.ascentLoose(dt);
      c.padStep(dt);
      const x = c.shuttleAutoNow()?.stage;
      if (x && x !== stages.at(-1)) stages.push(x);
      // (its deorbit planned aside)
      await Promise.resolve();
    }
    return k / 30;
  };
  await until(() => false, 1);
  expect(autoPlans(c)).toEqual(["orbit", "iss"]);
  expect(c.shuttleAutoSet("home")).toMatch(/on the ground already/);
  expect(c.shuttleAutoSet("hubble")).toMatch(/in orbit only/);
  expect(c.shuttleAutoSet("iss")).toBe("By itself: To the ISS, docked");
  // (its count taken up at T−2 min 35 on the window: no nine minutes to sit through)
  let counted = 0;
  const up = await until(() => {
    if (c.pads.count?.running) counted += 1 / 30;
    return !c.shuttleAuto;
  }, 4000);
  expect(counted).toBeWithin(140, 170);
  if (process.env.TRACE) console.log(up, stages, msgs.slice(-12));
  expect(c.docked).toBe(true);
  expect(stages).toEqual(["count", "climb", "round", "meet"]);
  stages.length = 0;
  // (the view about it locked on the station, as the player left it: held in space; not in the air nor on the runway, the station under it)
  Object.assign(s, { shipMount: "around", lookAt: true, target: "iss" });
  c.aimShipViews(1 / 30);
  expect(c.shipAim).not.toBeNull();
  expect(c.shuttleAutoSet("home")).toBe("By itself: Home, on a runway");
  // (out of its port along its axis: its ring, 10 m over its middle, clear of the station's)
  let aside = 0;
  const back = await until(() => {
    const g = c.shuttleAuto?.stage === "undock" ? c.dockGeometry() : null;
    if (g && g.range < 8) aside = Math.max(aside, g.lateral);
    return !c.shuttleAuto;
  }, 3000);
  expect(aside).toBeLessThan(0.15);
  if (process.env.TRACE) console.log(back, stages, msgs.slice(-12));
  expect(stages).toEqual(["undock", "entry"]);
  expect([c.airFlight.failure, !!c.ourLanded]).toEqual([null, true]);
  // (the view brought back behind it for the way down; locked on the station again: not from down here)
  expect([s.lookAt, c.outside.yaw, c.outside.pitch]).toEqual([false, 0, 12]);
  s.lookAt = true;
  c.aimShipViews(1 / 30);
  expect(c.shipAim).toBeNull();
  // (the view about it as the climb left it, 140 m off under its belly: over the runway)
  Object.assign(c.outside, { yaw: 40, pitch: -50, dist: 140 });
  const P = c.activePoseNow()!,
    { eye, aim } = c.mountTarget();
  const X = [0, 1, 2].map((k) => P.X[k]! + (P.ax[0][k]! * eye[0] + P.ax[1][k]! * eye[1] + P.ax[2][k]! * eye[2]) / M_METRES) as Vec3;
  expect(heightOverGround("earth", toBodyFixed("earth", X, P.t))).toBeWithin(2.4, 2.7);
  expect(Math.hypot(...eye.map((x, k) => x - aim[k]!))).toBeCloseTo(140, 3);
  // (over it already: as asked)
  Object.assign(c.outside, { yaw: 0, pitch: 30 });
  expect(c.mountTarget().eye[1]! - c.mountTarget().aim[1]!).toBeCloseTo(70, 6);
  expect(msgs.at(-1)).toMatch(/^By itself: done — Home/);
});
