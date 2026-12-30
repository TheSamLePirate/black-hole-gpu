// The piloted drone in the game (PLAN-DRONE-SIM-AAA DS2b): chosen as a craft, set down on the Earth's ground before the
// camera, flown by the controller's own frame (flyShip → droneStep), the camera on it — the craft's pose. The real
// CameraController, as tests/helpers/flight.ts flies it; a flat ground put for the Earth's relief.
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { DRONE_AHEAD_M, placementAhead, radioFromInput } from "../src/controller/droneflight";
import { idleRadio } from "../src/drone/fc/controller";
import { fleet } from "../src/fleet";
import { advanceFrameClock } from "../src/frameclock";
import { ourGroundPose } from "../src/game/place";
import { dot } from "../src/math/vec3";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { setGroundRelief, toBodyFixed } from "../src/system/our-surface";
import { M_METRES } from "../src/units";
import { flight, overPlace, resetFlights, type Run, TRANQUILITY } from "./helpers/flight";

const EDWARDS = { lat: 34.905, lon: -117.884 };
const GROUND_M = 702;

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

describe("the sticks → Betaflight's radio", () => {
  test("roll right, pitch forward (nose down), yaw right positive; the throttle [0, 1] onto [−1, 1]", () => {
    const r = radioFromInput({ pitch: 1, yaw: 0.5, roll: -0.25, tx: 0, ty: 0, tz: 0, throttle: 0 }, 0.75, idleRadio());
    // (pilotInput's pitch +1: the nose up — the stick pulled back: Betaflight's pitch channel low)
    expect(r.pitch).toBe(-1);
    expect(r.yaw).toBe(0.5);
    expect(r.roll).toBe(-0.25);
    expect(r.throttle).toBeCloseTo(0.5, 12);
    expect(radioFromInput({ pitch: 0, yaw: 0, roll: 0, tx: 0, ty: 0, tz: 0, throttle: 0 }, -3, idleRadio()).throttle).toBe(-1);
  });
});

describe("set down before the camera", () => {
  test("3 m along the look's horizontal part, its nose that way (north-east: heading 45°)", () => {
    const lat = (48.85 * Math.PI) / 180,
      lon = (2.35 * Math.PI) / 180;
    const p = geodeticToCart(WGS84_A, WGS84_F, lat, lon, 35);
    const sl = Math.sin(lat),
      cl = Math.cos(lat),
      so = Math.sin(lon),
      co = Math.cos(lon);
    const E = [-so, co, 0];
    const N = [-sl * co, -sl * so, cl];
    const U = [cl * co, cl * so, sl];
    // (looking north-east and 30° down: only the horizontal part counts)
    const dir = [0, 1, 2].map((i) => (E[i]! + N[i]!) * Math.SQRT1_2 * Math.cos(0.52) - U[i]! * Math.sin(0.52)) as [number, number, number];
    const pl = placementAhead(p, dir);
    expect((pl.heading * 180) / Math.PI).toBeCloseTo(45, 6);
    const a = geodeticToCart(WGS84_A, WGS84_F, lat, lon, 0);
    const b = geodeticToCart(WGS84_A, WGS84_F, pl.lat, pl.lon, 0);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeCloseTo(DRONE_AHEAD_M, 2);
  });
});

/** An F-35 standing at Edwards, a flat ground at 702 m over the ellipsoid: the drone then chosen. */
function droneAtEdwards(): Run {
  setGroundRelief("earth", () => GROUND_M);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.2);
  run.c.s.vessel = "drone";
  run.fly(0.2);
  return run;
}

/** Frames flown with a pad whose throttle stick is « centre » at `ly` (its raw Y: down +), read as lens.ts does. */
function fly3d(run: Run, seconds: number, ly = 0) {
  const c = run.c;
  c.s.droneThrottle = "centre";
  const pad = {
    move: [0, 0, 0, 0],
    look: [0, 0],
    zoom: 0,
    fast: false,
    actions: [],
    active: true,
    id: "Test pad (standard)",
    held: [],
    axes: [0, ly, 0, 0],
    values: [] as number[],
  };
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    advanceFrameClock(1000 / 30);
    c.dronePadOut = c.dronePad.step(pad.axes, pad.values, 2, "centre");
    c.flyShip(1 / 30, pad as never);
    if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
  }
}

/** The camera's craft (the flown one's pose) as a geodetic place [m over the ellipsoid]. */
function craftGeo(run: Run) {
  const P = run.c.activePoseNow()!;
  const q = toBodyFixed("earth", P.X, run.c.nowTime());
  return cartToGeodetic(WGS84_A, WGS84_F, [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES]);
}

describe("the drone flown by the game's frame", () => {
  test("chosen: flown, set on the ground (its centre a frame's height over it), the camera's craft where the flight is", () => {
    const run = droneAtEdwards();
    expect(fleet.active).toBe("drone");
    const R = run.c.droneRun!;
    expect(R).toBeTruthy();
    expect(R.flight.ground.known).toBe(true);
    // (standing: its centre over the ground by its frame's depth under it and the contact's sag)
    expect(R.flight.heightOverGround()!).toBeGreaterThan(0.02);
    expect(R.flight.heightOverGround()!).toBeLessThan(0.04);
    // (the camera's craft — its pose, which the views are set from — is the flight's centre, to a centimetre)
    const geo = craftGeo(run);
    const f = R.flight.geodetic();
    expect(Math.abs(geo.h - f.h)).toBeLessThan(0.01);
    expect(Math.abs(geo.lat - f.lat) * WGS84_A).toBeLessThan(0.01);
    expect(geo.h).toBeGreaterThan(GROUND_M);
    expect(geo.h).toBeLessThan(GROUND_M + 0.1);
  });

  test("the craft's top is the drone's up, its nose its forward (the camera's mounts set from them)", () => {
    const run = droneAtEdwards();
    const P = run.c.activePoseNow()!;
    const [fwdE, , upE] = run.c.droneRun!.flight.axes();
    // (both in the Earth's own axes: the home ones brought back)
    const t = run.c.nowTime();
    const O = toBodyFixed("earth", [0, 0, 0], t);
    const back = (v: number[]) => {
      const w = toBodyFixed("earth", v as [number, number, number], t);
      return [w[0] - O[0], w[1] - O[1], w[2] - O[2]];
    };
    const up = back(P.ax[1]);
    const fwd = back(P.ax[2]);
    expect(dot(up as [number, number, number], upE)).toBeGreaterThan(0.9999);
    expect(dot(fwd as [number, number, number], fwdE)).toBeGreaterThan(0.9999);
  });

  test("disarmed, the throttle up does nothing; armed (switch, throttle low, after the boot grace) it climbs", () => {
    const run = droneAtEdwards();
    const c = run.c;
    // (the game told it stands on the ground — its frame's contact —, though the controller's `landed` is the jet's business: set
    // down from a landed craft, it had read as a lift-off, Houston and TARS clearing it — e2e drone-model, 10 Dec)
    expect(c.flightInfo().landed).toBe(true);
    c.pilot.throttle = 0.7;
    run.fly(1);
    expect(craftGeo(run).h).toBeLessThan(GROUND_M + 0.1);
    expect(c.flightInfo().landed).toBe(true);
    // (Betaflight's boot grace: 5 s from its start)
    c.pilot.throttle = 0;
    run.fly(5);
    c.droneArm(true);
    run.fly(0.5);
    expect(c.droneRun!.flight.fc.arming.armed).toBe(true);
    c.pilot.throttle = 0.7;
    run.fly(1.5);
    expect(craftGeo(run).h).toBeGreaterThan(GROUND_M + 3);
    // (off the ground: in flight)
    expect(c.flightInfo().landed).toBe(false);
    expect(c.flightInfo().landedOn).toBe(null);
  });

  test("another craft taken in flight: the drone parked — disarmed, set down under it, its pack kept; chosen again, taken there", () => {
    const run = droneAtEdwards();
    const c = run.c;
    run.fly(5);
    c.droneArm(true);
    run.fly(0.5);
    c.pilot.throttle = 0.7;
    run.fly(1.5);
    const F = c.droneRun!.flight;
    expect(F.onGround).toBe(false);
    const used = F.state.battery.usedMah;
    expect(used).toBeGreaterThan(0);
    c.s.vessel = "f35";
    run.fly(0.2);
    expect(fleet.active).toBe("f35");
    // (parked: the same run, disarmed at once, on the ground under where it flew)
    expect(c.droneRun!.flight).toBe(F);
    expect(F.fc.arming.armed).toBe(false);
    expect(F.onGround).toBe(true);
    const at = F.position();
    // (the craft flown answers for itself: the drone parked gives neither its ground contact nor its lens nor its OSD)
    expect(c.flightInfo().landed).toBe(c.landed);
    expect(c.droneOsdState()).toBe(null);
    c.s.shipMount = "cockpit";
    expect(c.droneLens(16 / 10)).toBe(null);
    expect(c.droneSystem("arm")).toBe("No drone flown");
    c.s.vessel = "drone";
    run.fly(0.2);
    expect(fleet.active).toBe("drone");
    const p = F.position();
    expect(c.droneRun!.flight).toBe(F);
    expect(Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2])).toBeLessThan(0.05);
    expect(F.state.battery.usedMah).toBeCloseTo(used, 6);
    expect(F.fc.arming.armed).toBe(false);
  });

  test("a drone left farther than 20 km: chosen again, set down anew before the camera (the witness of the one kept)", () => {
    const run = droneAtEdwards();
    const c = run.c;
    const F = c.droneRun!.flight;
    c.s.vessel = "f35";
    run.fly(0.2);
    // (the parked drone carried 0.3° north — 33 km — while the jet is flown)
    const g = F.geodetic();
    F.place({ lat: g.lat + (0.3 * Math.PI) / 180, lon: g.lon, heading: 0 });
    const far = F.position();
    const first = c.droneRun!.home;
    // (the jet rolled on along the runway meanwhile, and the ground there made finer: the new take-off place, its own height)
    c.pilot.throttle = 0.7;
    run.fly(8);
    c.pilot.throttle = 0;
    run.fly(1);
    setGroundRelief("earth", () => GROUND_M + 5);
    c.s.vessel = "drone";
    run.fly(0.2);
    expect(fleet.active).toBe("drone");
    const p = F.position();
    expect(Math.hypot(p[0] - far[0], p[1] - far[1], p[2] - far[2])).toBeGreaterThan(20_000);
    expect(F.ground.known).toBe(true);
    // (its take-off place the new one: its height over it 0, relaunched there — not at the far one, nor the first)
    expect(c.droneRun!.home).not.toEqual(first);
    expect(Math.abs(c.droneOsdState()!.heightM)).toBeLessThan(0.01);
    c.droneRelaunch();
    const q = F.position();
    expect(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])).toBeLessThan(0.05);
  });

  test("relaunched after the ground was refined under it: its height over its take-off 0 again; its views' heading its nose's", () => {
    const run = droneAtEdwards();
    const c = run.c;
    const R = c.droneRun!;
    // (the relief made finer under the runway — a tile loaded — : 8 m higher there)
    setGroundRelief("earth", () => GROUND_M + 8);
    // (the chase's heading turned round — as after flying back the way it came)
    R.view.h = [-R.view.h[0], -R.view.h[1]];
    c.droneRelaunch();
    expect(Math.abs(c.droneOsdState()!.heightM)).toBeLessThan(0.01);
    const [f] = R.flight.localAxes();
    const n = Math.hypot(f[0], f[1]);
    expect((R.view.h[0] * f[0] + R.view.h[1] * f[1]) / n).toBeGreaterThan(0.999);
  });

  test("set down elsewhere: its trace on the map begun again, its place read again until it is armed", () => {
    const run = droneAtEdwards();
    const c = run.c;
    run.fly(5);
    c.droneArm(true);
    run.fly(0.5);
    c.pilot.throttle = 0.7;
    run.fly(1.5);
    const R = c.droneRun!;
    expect(R.trail!.length).toBeGreaterThan(3);
    // (armed: its place no longer read again)
    expect(R.asked).toBe(null);
    const D = Math.PI / 180;
    c.droneSetDown({ lat: EDWARDS.lat * D + 1e-5, lon: EDWARDS.lon * D, heading: 0 });
    expect(R.trail).toEqual([]);
    expect(R.asked!.at).toBe(R.home);
    expect(R.home.lat).toBeCloseTo(EDWARDS.lat * D + 1e-5, 9);
  });

  test("its first frame: the throttle the craft before left up is let go", () => {
    setGroundRelief("earth", () => GROUND_M);
    const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
    const run = flight({ ...g, landed: g.landed }, false, "drone");
    run.c.onJetStart = () => {};
    run.c.pilot.throttle = 0.8;
    run.fly(1 / 30);
    expect(run.c.droneRun).toBeDefined();
    expect(run.c.pilot.throttle).toBe(0);
  });

  test("the view's tilt is the model's own until the player sets one: at its first set-down, and made anew as another", () => {
    setGroundRelief("earth", () => GROUND_M);
    const taken = (tilt?: number) => {
      const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
      const run = flight({ ...g, landed: g.landed }, false, "f35");
      run.c.onJetStart = () => {};
      run.c.s.dronePreset = "whoop-65";
      if (tilt !== undefined) run.c.s.droneCamTilt = tilt;
      run.fly(0.2);
      run.c.s.vessel = "drone";
      run.fly(0.2);
      return run;
    };
    // (the setting's default is the 5-inch's 30°: the whoop has 15°)
    const run = taken();
    expect(run.c.s.droneCamTilt).toBe(15);
    expect(run.c.droneRun!.flight.af.camera.tiltDeg).toBe(15);
    // (made anew at the relaunch as the 7-inch: 25°)
    run.c.s.dronePreset = "longrange-7";
    run.c.droneRelaunch();
    expect(run.c.s.droneCamTilt).toBe(25);
    expect(run.c.droneRun!.flight.af.camera.tiltDeg).toBe(25);
    // (the witness: the player's own 42° kept, both times)
    const own = taken(42);
    expect(own.c.s.droneCamTilt).toBe(42);
    own.c.s.dronePreset = "longrange-7";
    own.c.droneRelaunch();
    expect(own.c.s.droneCamTilt).toBe(42);
  });

  test("in 3D: the arm switch on with the stick away from its middle says why; armed, the keys push the throttle about the stick", () => {
    const run = droneAtEdwards();
    const c = run.c;
    fly3d(run, 5.5);
    expect(c.droneRun!.flight.fc.feature3d).toBe(true);
    expect(c.pilot.throttle).toBe(0.5);
    fly3d(run, 0.1, -0.8);
    expect(c.droneSystem("arm")).toBe("Arm switch on — not armed: let the throttle stick go to its middle (3D)");
    c.droneSystem("arm");
    fly3d(run, 0.2);
    expect(c.droneSystem("arm")).toBe("Drone armed");
    fly3d(run, 0.2);
    expect(c.droneRun!.flight.fc.arming.armed).toBe(true);
    // (the stick half up, then the throttle key held with the stick let go: half its travel)
    fly3d(run, 1 / 30, -0.6);
    expect(c.pilot.throttle).toBeGreaterThan(0.7);
    // (⇧ is the throttle after 0.1 s held: a shortcut's modifier before)
    c.codes.add("ShiftLeft");
    fly3d(run, 0.2);
    expect(c.pilot.throttle).toBeCloseTo(1, 6);
    c.codes.delete("ShiftLeft");
    fly3d(run, 1 / 30);
    expect(c.pilot.throttle).toBeCloseTo(0.5, 6);
  });

  test("the Earth's ground not read yet: refused, said, the craft kept", () => {
    setGroundRelief("earth", null);
    const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    run.c.s.vessel = "drone";
    run.fly(0.2);
    expect(fleet.active).toBe("f35");
    expect(run.msgs.some((m) => /ground to load/.test(m))).toBe(true);
  });

  test("on the Moon: refused, said, the craft kept", () => {
    const run = overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 2, true, "ranger");
    run.c.s.vessel = "drone";
    run.fly(0.2);
    expect(fleet.active).toBe("ranger");
    expect(run.c.droneRun ?? null).toBe(null);
    expect(run.msgs.some((m) => /Earth only/.test(m))).toBe(true);
  });

  test("flown as the drone from the start on the Moon: refused there, said, nothing set down", () => {
    const run = overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 2, false, "drone");
    run.fly(0.2);
    expect(run.c.droneRun ?? null).toBe(null);
    expect(run.msgs.some((m) => /Earth only/.test(m))).toBe(true);
  });

  test("flown as the drone from the start, its ground not in yet — then another craft taken: nothing to park, no throw", () => {
    setGroundRelief("earth", null);
    const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
    const run = flight({ ...g, landed: g.landed }, false, "drone");
    run.c.onJetStart = () => {};
    run.fly(0.2);
    expect(run.c.droneRun ?? null).toBe(null);
    expect(run.msgs.some((m) => /ground to load/.test(m))).toBe(true);
    run.c.s.vessel = "f35";
    run.fly(0.2);
    expect(fleet.active).toBe("f35");
  });
});
