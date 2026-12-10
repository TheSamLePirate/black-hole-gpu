import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { ARMING_NAMES, type DroneOsdState, horizonLine, LOW_CELL_V, osdModel } from "../src/ui/drone-osd";
import { unitsOf } from "../src/ui/unitsys";
import { flight, resetFlights } from "./helpers/flight";

// PLAN-DRONE-SIM-AAA DS2e: the flown drone's OSD — Betaflight's words in their places (the pack, the mode, the throttle, why it
// will not arm, the time armed, its height over its take-off and its speed, in the units shown), its artificial horizon at the
// FPV lens's scale; the state it reads from the real controller; the FPV lens's field, in its view only.

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

const base: DroneOsdState = {
  armed: true,
  angle: false,
  horizon: false,
  airmode: true,
  crashFlip: false,
  reasons: [],
  voltage: 23.4,
  cells: 6,
  usedMah: 312.4,
  throttle: 0.456,
  heightM: 12.34,
  groundMs: 14.6,
  armedS: 83.9,
  rollDeg: 0,
  pitchDeg: 0,
};
const M = unitsOf("metric");

describe("the OSD's words", () => {
  test("the pack, the throttle, the time armed, the height and the speed (metric, imperial)", () => {
    const m = osdModel(base, M);
    expect([m.battery, m.cell, m.mah, m.throttle, m.time, m.height, m.speed]).toEqual([
      "23.4V",
      "3.90V",
      "312MAH",
      "THR 46",
      "01:23",
      "12.3M",
      "15M/S",
    ]);
    const i = osdModel(base, unitsOf("imperial"));
    expect([i.height, i.speed]).toEqual(["40.5FT", "28KT"]);
    expect(m.warning).toBe(null);
  });

  test("the mode: AIR in acro with airmode, ACRO without, ANGL, HOR, TURTLE over them", () => {
    expect(osdModel(base, M).mode).toBe("AIR");
    expect(osdModel({ ...base, airmode: false }, M).mode).toBe("ACRO");
    expect(osdModel({ ...base, angle: true }, M).mode).toBe("ANGL");
    expect(osdModel({ ...base, horizon: true }, M).mode).toBe("HOR");
    expect(osdModel({ ...base, angle: true, crashFlip: true }, M).mode).toBe("TURTLE");
  });

  test("disarmed: DISARMED, or why it will not arm (Betaflight's name of the lowest flag), blinking; armed: the low pack", () => {
    const d = osdModel({ ...base, armed: false }, M);
    expect([d.warning, d.alarm]).toEqual(["DISARMED", false]);
    const r = osdModel({ ...base, armed: false, reasons: ["THROTTLE", "ARM_SWITCH"] }, M);
    expect([r.warning, r.alarm]).toEqual(["ARM DISABLED THROTTLE", true]);
    expect(osdModel({ ...base, armed: false, reasons: ["BOOT_GRACE_TIME"] }, M).warning).toBe("ARM DISABLED BOOTGRACE");
    for (const k of ["RX_FAILSAFE", "NOT_DISARMED", "THROTTLE", "ANGLE", "BOOT_GRACE_TIME", "CRASHFLIP", "ARM_SWITCH"])
      expect(ARMING_NAMES[k]).toBeTruthy();
    const low = osdModel({ ...base, voltage: (LOW_CELL_V - 0.01) * 6 }, M);
    expect([low.warning, low.alarm]).toEqual(["LOW BATTERY", true]);
    expect(osdModel({ ...base, voltage: (LOW_CELL_V + 0.01) * 6 }, M).warning).toBe(null);
  });
});

describe("the artificial horizon", () => {
  test("level through a level lens: at the middle; tilted up 30°: below it by tan 30° / tan of the half field; rolled: turned back", () => {
    expect(horizonLine(0, 0, 80, 0)).toEqual({ turn: -0, drop: 0 });
    const t = horizonLine(0, 0, 80, 30);
    expect(t.drop).toBeCloseTo(Math.tan(Math.PI / 6) / Math.tan((40 * Math.PI) / 180), 12);
    // (nose down by the tilt: the horizon back in the middle)
    expect(horizonLine(0, -30, 80, 30).drop).toBeCloseTo(0, 12);
    expect(horizonLine(20, 0, 80, 0).turn).toBe(-20);
  });
});

describe("read from the drone flown", () => {
  function droneAtEdwards() {
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    run.fly(0.2);
    run.c.s.vessel = "drone";
    run.fly(0.2);
    return run;
  }

  test("set down: disarmed, its boot grace said, a full 6S pack, nothing drawn; armed and climbed: its time and its height", () => {
    const run = droneAtEdwards();
    const c = run.c;
    const s0 = c.droneOsdState()!;
    expect(s0.armed).toBe(false);
    expect(s0.reasons).toContain("BOOT_GRACE_TIME");
    expect(s0.cells).toBe(6);
    expect(s0.voltage / 6).toBeGreaterThan(4.1);
    expect(s0.usedMah).toBeLessThan(1);
    expect(Math.abs(s0.heightM)).toBeLessThan(0.05);
    expect(s0.angle).toBe(true);
    c.pilot.throttle = 0;
    run.fly(5.2);
    c.droneArm(true);
    run.fly(0.5);
    c.pilot.throttle = 0.7;
    run.fly(1.5);
    const s1 = c.droneOsdState()!;
    expect(s1.armed).toBe(true);
    expect(s1.reasons).toEqual([]);
    expect(s1.armedS).toBeGreaterThan(1.8);
    expect(s1.armedS).toBeLessThan(2.1);
    expect(s1.heightM).toBeGreaterThan(3);
    expect(s1.usedMah).toBeGreaterThan(0.5);
    expect(osdModel(s1, M).warning).toBe(null);
  });

  test("the FPV lens: in the FPV view, the airframe's 110° across → its vertical field; elsewhere none (the player's field)", () => {
    const run = droneAtEdwards();
    const c = run.c;
    c.s.shipMount = "cockpit";
    const L = c.droneLens(16 / 10)!;
    expect(L.fovDeg).toBeCloseTo((2 * Math.atan(Math.tan((55 * Math.PI) / 180) / 1.6) * 180) / Math.PI, 9);
    expect(L.tiltDeg).toBe(30);
    c.s.shipMount = "chase";
    expect(c.droneLens(16 / 10)).toBe(null);
  });
});

describe("the drone's keys (F · U · ⇧X): its mode, its arm switch, its relaunch", () => {
  function droneAtEdwards() {
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    run.fly(0.2);
    run.c.s.vessel = "drone";
    run.fly(0.2);
    return run;
  }

  test("the mode: Angle → Horizon → Acro → Angle, Betaflight's boxes set as the OSD reads them", () => {
    const run = droneAtEdwards();
    const c = run.c;
    const sw = c.droneRun!.radio.switches;
    expect([sw.angle, sw.horizon]).toEqual([true, false]);
    expect(c.droneSystem("mode")).toContain("Horizon");
    run.fly(0.1);
    expect(c.droneOsdState()!.horizon).toBe(true);
    expect(c.droneSystem("mode")).toContain("Acro");
    run.fly(0.1);
    const s = c.droneOsdState()!;
    expect([s.angle, s.horizon]).toEqual([false, false]);
    expect(osdModel(s, M).mode).toBe("AIR");
    expect(c.droneSystem("mode")).toContain("Angle");
  });

  test("the arm switch: refused in the boot grace (said why), armed after it, disarmed again; nothing without the drone", () => {
    const run = droneAtEdwards();
    const c = run.c;
    c.pilot.throttle = 0;
    expect(c.droneSystem("arm")).toContain("BOOTGRACE");
    run.fly(0.2);
    expect(c.droneOsdState()!.armed).toBe(false);
    expect(c.droneSystem("arm")).toBe("Drone disarmed");
    run.fly(5.2);
    expect(c.droneSystem("arm")).toBe("Drone armed");
    run.fly(0.2);
    expect(c.droneOsdState()!.armed).toBe(true);
    expect(c.droneSystem("arm")).toBe("Drone disarmed");
    run.fly(0.2);
    expect(c.droneOsdState()!.armed).toBe(false);
  });

  test("relaunch: flown off and drained, it is set down again where it was — disarmed, on the ground, a fresh pack, its timer at 0", () => {
    const run = droneAtEdwards();
    const c = run.c;
    const home = c.droneRun!.flight.geodetic();
    c.pilot.throttle = 0;
    run.fly(5.2);
    c.droneArm(true);
    run.fly(0.3);
    c.pilot.throttle = 0.7;
    run.fly(2);
    const R = c.droneRun!;
    expect(R.flight.heightOverGround()!).toBeGreaterThan(3);
    expect(R.flight.state.battery.usedMah).toBeGreaterThan(1);
    expect(c.droneSystem("relaunch")).toContain("set down again");
    expect(R.radio.switches.arm).toBe(false);
    // (disarmed at once: no frame armed on the new place — the e2e saw one, 0.06 mAh drawn there, before 10 Dec)
    expect(R.flight.fc.arming.armed).toBe(false);
    run.fly(1 / 30);
    expect(R.armedS).toBe(0);
    expect(R.flight.state.battery.usedMah).toBeLessThan(0.01);
    expect(R.armedS).toBe(0);
    expect(R.flight.state.battery.usedMah).toBe(0);
    expect(R.flight.onGround).toBe(true);
    const g = R.flight.geodetic();
    expect(Math.abs(g.lat - home.lat) * 6.4e6).toBeLessThan(0.01);
    expect(Math.abs(g.h - home.h)).toBeLessThan(0.01);
    run.fly(0.5);
    expect(R.flight.fc.arming.armed).toBe(false);
    expect(R.flight.heightOverGround()!).toBeLessThan(0.04);
    // (the flight info: on the ground)
    expect(c.flightInfo().landed).toBe(true);
  });
});
