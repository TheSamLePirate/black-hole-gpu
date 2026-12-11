// PLAN-DRONE-SIM-AAA DS6, DSIM-6 « a setting changed in flight is taken at the next step, the rates shown are those flown »: the
// game's settings (the player's, Labo's, TARS's set_settings — one store) into the flown drone, each part when Betaflight takes it
// (drone/tuning.ts): the rates and the gains in flight at the next frame — armed, its integrators and filters kept —; the airframe,
// loop and filters at the next relaunch or take, said once; the camera at once. The real controller (tests/helpers/flight.ts).
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { droneApi } from "../src/drone/api";
import { maxRate } from "../src/drone/fc/rates";
import { airframeOf, fcConfigOf, TUNING_DEFAULTS, tuningFrom } from "../src/drone/tuning";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

/** the drone taken at Edwards, armed past its boot grace, hovering ~2 m up on its throttle */
function flying() {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  d.fly();
  run.fly(5.5);
  run.c.pilot.throttle = 0;
  run.c.droneArm(true);
  run.fly(0.2);
  const R = run.c.droneRun!;
  expect(R.flight.fc.arming.armed).toBe(true);
  const said: string[] = [];
  run.c.onPilotMessage = (m: string) => said.push(m);
  let i = 0;
  const hold = (s: number, to = 2) => {
    for (let k = 0; k < Math.round(s * 30); k++) {
      const F = run.c.droneRun!.flight;
      const e = to - (F.heightOverGround() ?? 0) - 0.8 * F.state.v[2]!;
      i = Math.max(-0.3, Math.min(0.3, i + e * 0.002));
      run.c.pilot.throttle = Math.max(0, Math.min(1, 0.2 + i + 0.15 * e));
      run.fly(1 / 30);
    }
  };
  hold(2);
  return { run, d, R, said, hold };
}

describe("DSIM-6: the rates and gains in flight, at the next frame", () => {
  test("a rate set in flight: flown one frame later — its controller's rates the settings' own, its curve's ends said — armed still", () => {
    const { run, d, R } = flying();
    const before = R.flight.fc.config.rates;
    run.c.s.droneRollRate = 100;
    run.c.s.droneRatesType = "actual";
    run.fly(1 / 30);
    const F = R.flight;
    expect(F.fc.config.rates).toEqual(fcConfigOf(tuningFrom(run.c.s)).rates);
    expect(F.fc.config.rates).not.toEqual(before);
    // (Actual: its max 100 ×10 → clamped to 200 ×10 °/s by its kind, as Betaflight's validation)
    expect(d.state()!.tuning.maxRateDps[0]).toBeCloseTo(maxRate(F.fc.config.rates, 0), 6);
    expect(d.state()!.tuning.maxRateDps[0]).toBeCloseTo(1000, 0);
    expect(F.fc.arming.armed).toBe(true);
    expect(d.state()!.tuningPending).toBe(false);
  });
  test("a gain set in flight: its controller's PIDs the settings', its integrators kept (not zeroed), the same flight", () => {
    const { run, R } = flying();
    const F = R.flight;
    const I0 = F.fc.pid.data.map((a) => a.I);
    expect(I0.some((v) => v !== 0)).toBe(true);
    run.c.s.dronePitchP = 70;
    run.c.s.droneYawI = 120;
    run.fly(1 / 30);
    expect(R.flight).toBe(F);
    expect(F.fc.config.pid.pid[1]![0]).toBe(70);
    expect(F.fc.config.pid.pid[2]![1]).toBe(120);
    // (one frame on: still the integrators' values of a moment ago, not a fresh controller's zeros)
    const I1 = F.fc.pid.data.map((a) => a.I);
    expect(I1.some((v) => v !== 0)).toBe(true);
    expect(F.fc.arming.armed).toBe(true);
  });
  test("the witness: nothing set — the controller's configuration untouched, the same objects", () => {
    const { run, R } = flying();
    const r0 = R.flight.fc.config.rates;
    const p0 = R.flight.fc.config.pid;
    run.fly(0.5);
    expect(R.flight.fc.config.rates).toBe(r0);
    expect(R.flight.fc.config.pid).toBe(p0);
  });
});

describe("DSIM-6: the airframe, loop and filters at the next relaunch", () => {
  test("its mass set in flight: not taken while it flies — said once, pending —; the relaunch makes it anew with it", () => {
    const { run, d, R, said } = flying();
    const F0 = R.flight;
    run.c.s.droneDryMassG = 600;
    run.c.s.droneLoopKhz = "4";
    run.fly(0.3);
    expect(R.flight).toBe(F0);
    expect(F0.af.mass).toBeCloseTo(0.65, 9);
    expect(F0.fc.config.looptimeUs).toBe(125);
    expect(d.state()!.tuningPending).toBe(true);
    expect(said.filter((m) => /next relaunch/.test(m))).toHaveLength(1);
    // (a gain set meanwhile: taken now, the pending craft's filters not with it)
    run.c.s.droneGyroLpfHz = 400;
    run.c.s.droneRollP = 60;
    run.fly(1 / 30);
    expect(F0.fc.config.pid.pid[0]![0]).toBe(60);
    expect(F0.fc.config.gyro.lpf1DynMinHz).toBe(TUNING_DEFAULTS.droneGyroLpfHz);
    expect(said.filter((m) => /next relaunch/.test(m))).toHaveLength(2);
    // (relaunched: made anew with them — its mass, its loop, its filters —, disarmed, nothing pending)
    expect(d.relaunch()).toMatch(/new settings/);
    const F1 = R.flight;
    expect(F1).not.toBe(F0);
    expect(F1.af.mass).toBeCloseTo(0.6 + 0.209, 9);
    expect(F1.af).toEqual(airframeOf(tuningFrom(run.c.s)));
    expect(F1.fc.config).toEqual(fcConfigOf(tuningFrom(run.c.s)));
    expect(F1.dt).toBeCloseTo(1 / 4000, 12);
    expect(F1.fc.arming.armed).toBe(false);
    expect(d.state()!.tuningPending).toBe(false);
    expect(d.state()!.tuning.massG).toBe(809);
    expect(d.state()!.tuning.loopKhz).toBe(4);
    // (its take-off place kept: set down where it was set down)
    expect(R.home).toEqual(F1.home);
  });
  test("the witness: a plain relaunch, nothing set — the same flight, said as before", () => {
    const { d, R } = flying();
    const F0 = R.flight;
    expect(d.relaunch()).toBe("Drone set down again: disarmed, a fresh pack");
    expect(R.flight).toBe(F0);
  });
  test("parked (another craft flown), its pack set: taken again where it was left, made anew there with it", () => {
    const { run, d, R } = flying();
    run.c.pilot.throttle = 0;
    run.fly(3);
    const at = R.flight.position();
    // (another craft, then the drone again)
    run.c.s.vessel = "f35";
    run.fly(0.3);
    run.c.s.droneCells = 4;
    run.c.s.vessel = "drone";
    run.fly(0.3);
    const F = run.c.droneRun!.flight;
    expect(F.af.battery.cells).toBe(4);
    expect(Math.hypot(...[0, 1, 2].map((k) => F.position()[k]! - at[k]!))).toBeLessThan(2);
    expect(d.state()!.tuningPending).toBe(false);
  });
});

describe("the camera at once", () => {
  test("its field and tilt set: the FPV lens takes them the next frame (16:9: a 120° horizontal field)", () => {
    const { run } = flying();
    run.c.s.shipMount = "cockpit";
    run.c.s.droneFov = 120;
    run.c.s.droneCamTilt = 40;
    const L = run.c.droneLens(16 / 9)!;
    expect(L.tiltDeg).toBe(40);
    const h = (2 * Math.atan(Math.tan((L.fovDeg * Math.PI) / 360) * (16 / 9)) * 180) / Math.PI;
    expect(h).toBeCloseTo(120, 6);
  });
});
