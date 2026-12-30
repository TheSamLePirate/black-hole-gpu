// PLAN-DRONE-SIM-AAA DS7: the photo drone in the game — chosen by the dronePreset setting (taken at the relaunch), flown through
// the game's own entries (the pad's centred throttle stick, its right stick, its triggers for the gimbal; F its modes; ⌫), its
// gimbal's camera held level, its OSD's words, __bh.drone and TARS the same actions. The real controller (tests/helpers/flight.ts).
// Also the FPV's camera view: tilted by its setting (DS6 had said « taken at once » while the view kept the 5″'s fixed 30°).
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { gameTools } from "../src/ai/game-tools";
import { droneLensPose } from "../src/controller/droneflight";
import { droneApi } from "../src/drone/api";
import { PHOTO_LOOPTIME_US } from "../src/drone/photo";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { osdModel } from "../src/ui/drone-osd";
import { unitsFor } from "../src/ui/unitsys";
import { flight, resetFlights } from "./helpers/flight";

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

const pad = (o: Partial<{ roll: number; pitch: number; yaw: number; climb: number; gimbal: number }> = {}) => ({
  roll: 0,
  pitch: 0,
  yaw: 0,
  throttle: 0,
  climb: 0,
  gimbal: 0,
  pressed: [] as never[],
  ...o,
});

/** the photo drone (720 g) chosen and taken at Edwards, booted, armed on the ground */
function photoDrone(preset: "photo-720" | "photo-250" = "photo-720") {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.s.wind = 0;
  run.c.s.dronePreset = preset;
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  d.fly();
  run.fly(5.5);
  run.c.dronePadOut = pad();
  run.c.droneArm(true);
  run.fly(0.3);
  const said: string[] = [];
  run.c.onPilotMessage = (m: string) => said.push(m);
  return { run, d, R: run.c.droneRun!, said };
}

describe("the photo drone flown in the game (DS7)", () => {
  test("chosen: its airframe, its pilot, its controller (4 kHz); armed, the pad's throttle stick up climbs at 6 m/s, let go it holds", () => {
    const { run, d, R } = photoDrone();
    expect(R.flight.af.id).toBe("photo-720");
    expect(R.flight.nav).not.toBe(null);
    expect(R.flight.fc.config.looptimeUs).toBe(PHOTO_LOOPTIME_US);
    expect(R.flight.fc.arming.armed).toBe(true);
    const st = d.state()!;
    expect(st.photo!.mode).toBe("normal");
    expect(st.airframe.family).toBe("photo");
    // (on the ground, nothing asked up: it stays down, motors at idle)
    expect(st.onGround).toBe(true);
    run.c.dronePadOut = pad({ climb: 1 });
    run.fly(5);
    expect(d.state()!.climbMs).toBeGreaterThan(5.4);
    expect(d.state()!.climbMs).toBeLessThan(6.6);
    run.c.dronePadOut = pad();
    run.fly(3);
    const h0 = d.state()!.agl!;
    run.fly(4);
    expect(Math.abs(d.state()!.agl! - h0)).toBeLessThan(0.5);
    expect(d.state()!.photo!.holdingHeight).toBe(true);
    expect(d.state()!.photo!.holdingPlace).toBe(true);
  });
  test("the right stick forward: 15 m/s; let go: it stops and holds where it stopped (J17, J20)", () => {
    const { run, d } = photoDrone();
    run.c.dronePadOut = pad({ climb: 1 });
    run.fly(3);
    run.c.dronePadOut = pad({ pitch: 1 });
    run.fly(10);
    expect(d.state()!.groundMs).toBeGreaterThan(14.2);
    expect(d.state()!.groundMs).toBeLessThan(15.6);
    run.c.dronePadOut = pad();
    run.fly(4);
    expect(d.state()!.groundMs).toBeLessThan(0.5);
    const far = d.state()!.photo!.homeM;
    expect(far).toBeGreaterThan(100);
    run.fly(5);
    expect(Math.abs(d.state()!.photo!.homeM - far)).toBeLessThan(1.5);
  });
  test("F: slow → sport → ATTI → slow… in turn; __bh's and TARS's mode the same; no turtle; an FPV's mode refused", async () => {
    const { run, d, R } = photoDrone();
    expect(run.c.droneSystem("mode")).toMatch(/Sport/);
    expect(R.flight.nav!.mode).toBe("sport");
    expect(run.c.droneSystem("mode")).toMatch(/ATTI/);
    expect(run.c.droneSystem("mode")).toMatch(/Slow/);
    expect(d.mode("normal")).toMatch(/Normal/);
    expect(R.flight.nav!.mode).toBe("normal");
    const tool = gameTools({ drone: d, log: () => [] } as never).find((x) => x.name === "drone")!;
    await tool.run({ action: "mode", mode: "atti" }, new AbortController().signal);
    expect(R.flight.nav!.mode).toBe("atti");
    await tool.run({ action: "gimbal", deg: -20 }, new AbortController().signal);
    expect(R.gimbalDeg).toBe(-20);
    expect(run.c.droneSystem("turtle")).toMatch(/no turtle/);
    expect(R.radio.switches.crashflip).toBe(false);
    expect(d.mode("acro")).toMatch(/slow, normal, sport, ATTI/);
    // (its controller still in Angle under its pilot)
    run.fly(0.2);
    expect(R.flight.fc.arming.angleMode).toBe(true);
  });
  test("its gimbal: the triggers tilt it at 100 °/s within −90…+60°; __bh sets it; its camera view level whatever the drone's tilt", () => {
    const { run, d, R } = photoDrone();
    run.c.dronePadOut = pad({ gimbal: -1 });
    run.fly(0.3);
    expect(R.gimbalDeg!).toBeLessThan(-25);
    expect(R.gimbalDeg!).toBeGreaterThan(-35);
    run.fly(2);
    expect(R.gimbalDeg).toBe(-90);
    expect(d.gimbal(80)).toMatch(/60/);
    expect(R.gimbalDeg).toBe(60);
    d.gimbal(-30);
    // (in the camera view: the lens is the gimbal's — its field the airframe's, its tilt the pilot's, stabilised)
    run.c.s.ship = true;
    run.c.s.shipMount = "cockpit";
    const L = run.c.droneLens(16 / 9)!;
    expect(L.stabilised).toBe(true);
    expect(L.tiltDeg).toBe(-30);
    // (flying fast, the drone pitched forward 20–30°: the view's up is still the world's — its horizon level — and it looks 30° down)
    run.c.dronePadOut = pad({ climb: 1 });
    run.fly(2);
    run.c.dronePadOut = pad({ pitch: 1 });
    run.fly(2);
    expect(Math.abs(d.state()!.pitchDeg)).toBeGreaterThan(10);
    const P = droneLensPose(R, L.tiltDeg);
    const [f, l, u] = R.view.axes;
    const toWorld = (v: number[]) => [0, 1, 2].map((k) => v[0]! * l[k]! + v[1]! * u[k]! + v[2]! * f[k]!);
    const up = toWorld(P.up as number[]);
    expect(up[2]!).toBeCloseTo(1, 6);
    const dir = toWorld([P.aim[0] - P.eye[0], P.aim[1] - P.eye[1], P.aim[2] - P.eye[2]]);
    const n = Math.hypot(...dir);
    expect(Math.asin(dir[2]! / n) * (180 / Math.PI)).toBeCloseTo(-30, 4);
  });
  test("⌫: its place and height held let go (said), its mode kept — and it holds again where it is", () => {
    const { run, R } = photoDrone();
    run.c.dronePadOut = pad({ climb: 1 });
    run.fly(2);
    run.c.dronePadOut = pad();
    run.fly(3);
    R.flight.nav!.mode = "sport";
    expect(run.c.releaseFlight()).toContain("position hold");
    expect(R.flight.nav!.hold).toBe(null);
    expect(R.flight.nav!.mode).toBe("sport");
    run.fly(0.5);
    expect(R.flight.nav!.hold).not.toBe(null);
  });
  test("its OSD: C/N/S/ATTI, the pack in %, its distance from its take-off, its climb and its gimbal; an FPV's unchanged", () => {
    const { run, d } = photoDrone();
    d.gimbal(-45);
    const m = osdModel(run.c.droneOsdState()!, unitsFor(run.c.s));
    expect(m.mode).toBe("N");
    expect(m.battery).toMatch(/^\d+%$/);
    expect(m.mah).toMatch(/^D 0m$/i);
    expect(m.throttle).toMatch(/GIMBAL -45°$/);
    expect(m.throttle).toMatch(/^VS [+-]\d+\.\d/);
  });
  test("relaunched as an FPV (the setting back): its own controller, no pilot, its rates flown again", () => {
    const { run, d, R } = photoDrone();
    run.c.s.dronePreset = "fpv5-freestyle";
    run.fly(1 / 30);
    expect(d.state()!.tuningPending).toBe(true);
    expect(d.relaunch()).toMatch(/new settings/);
    expect(R.flight.nav).toBe(null);
    expect(R.flight.af.id).toBe("fpv5-freestyle");
    expect(d.state()!.photo).toBe(null);
  });
  test("the keyboard's throttle keys climb it (the FPV's held throttle untouched); a radio's throttle stick about its middle", () => {
    const { run, d } = photoDrone();
    run.c.dronePadOut = null;
    run.c.codes.add("ShiftLeft");
    run.fly(3);
    run.c.codes.delete("ShiftLeft");
    expect(d.state()!.climbMs).toBeGreaterThan(4);
    expect(run.c.pilot.throttle).toBe(0);
    run.fly(3);
    // (a radio: its throttle stick at its middle holds, at its top climbs)
    run.c.radioRead = () => ({ roll: 0, pitch: 0, yaw: 0, throttle: 0.5, switches: {} });
    run.fly(2);
    expect(Math.abs(d.state()!.climbMs)).toBeLessThan(0.4);
    run.c.radioRead = () => ({ roll: 0, pitch: 0, yaw: 0, throttle: 1, switches: {} });
    run.fly(3);
    expect(d.state()!.climbMs).toBeGreaterThan(5);
    expect(run.c.pilot.throttle).toBe(0);
    run.c.radioRead = undefined;
  });
  test("T is its next mode, as F (it holds its height itself); made anew as another, its gimbal level again", () => {
    const { run, R } = photoDrone();
    const before = R.flight.nav!.mode;
    const said = run.c.droneSystem("althold");
    expect(said).not.toMatch(/barometer|ALT HOLD/);
    expect(R.flight.nav!.mode).not.toBe(before);
    expect(R.radio.switches.altHold).toBeFalsy();
    // (its gimbal down 40°, the 250 g chosen, relaunched)
    R.gimbalDeg = -40;
    run.fly(0.1);
    expect(R.gimbalDeg).toBeCloseTo(-40, 6);
    run.c.s.dronePreset = "photo-250";
    run.c.droneRelaunch();
    expect(R.gimbalDeg).toBe(0);
  });
  test("the refusals: no gimbal on an FPV nor a tilt not a number; no mode for a drone not flown; set down elsewhere, no hold kept", () => {
    const { run, d, R } = photoDrone();
    run.c.dronePadOut = pad({ climb: 1 });
    run.fly(2);
    run.c.dronePadOut = pad();
    run.fly(3);
    d.gimbal(-20);
    expect(d.gimbal(Number.NaN)).toMatch(/−90/);
    expect(R.gimbalDeg).toBe(-20);
    expect(R.flight.nav!.hold).not.toBe(null);
    R.flight.place(R.home);
    expect([R.flight.nav!.hold, R.flight.nav!.holdH]).toEqual([null, null]);
    // (parked — another craft flown —: its mode not set)
    run.c.s.vessel = "f35";
    run.fly(0.3);
    expect(d.mode("sport")).toBe("No drone flown");
    expect(run.c.dronePhotoMode("sport")).toBe("No drone flown");
    expect(R.flight.nav!.mode).toBe("normal");
  });
  test("an FPV: no gimbal (its tilt a setting), no photo mode; its radio's throttle its own held throttle", () => {
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    run.fly(0.2);
    const d = droneApi(run.c);
    d.fly();
    run.fly(0.5);
    expect(d.gimbal(10)).toMatch(/Not on an FPV/);
    expect(run.c.droneRun!.gimbalDeg ?? 0).toBe(0);
    expect(run.c.dronePhotoMode("sport")).toMatch(/Not on an FPV/);
    run.c.radioRead = () => ({ roll: 0, pitch: 0, yaw: 0, throttle: 0.6, switches: {} });
    run.fly(0.1);
    expect(run.c.pilot.throttle).toBeCloseTo(0.6, 9);
    run.c.radioRead = undefined;
    // (its throttle keys held: its held throttle raised at DRONE_THROTTLE_RATE — 0.8 a second —, kept when let go)
    run.c.dronePadOut = null;
    run.c.pilot.throttle = 0;
    run.c.codes.add("ShiftLeft");
    run.fly(0.5);
    run.c.codes.delete("ShiftLeft");
    expect(run.c.pilot.throttle).toBeGreaterThan(0.2);
    expect(run.c.pilot.throttle).toBeLessThan(0.5);
  });
  test("the 250 g: its own airframe and laws — 5 m/s up", () => {
    const { run, d, R } = photoDrone("photo-250");
    expect(R.flight.af.id).toBe("photo-250");
    run.c.dronePadOut = pad({ climb: 1 });
    run.fly(4);
    expect(Math.abs(d.state()!.climbMs - 5)).toBeLessThan(0.6);
  });
});

describe("the FPV's camera view follows its tilt setting (DS6's « at once », made true)", () => {
  test("its view looks up by the setting's tilt, on its frame; set again, the next view is tilted so", () => {
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    run.fly(0.2);
    droneApi(run.c).fly();
    run.fly(0.5);
    const R = run.c.droneRun!;
    const look = (tilt: number) => {
      const P = droneLensPose(R, tilt);
      return (Math.atan2(P.aim[1] - P.eye[1], P.aim[2] - P.eye[2]) * 180) / Math.PI;
    };
    expect(look(30)).toBeCloseTo(30, 9);
    expect(look(45)).toBeCloseTo(45, 9);
    // (no up of its own: the frame's — an FPV view rolls with its drone)
    expect(droneLensPose(R, 30).up).toBeUndefined();
    // (the game's mount for its cockpit view: the lens's, at the setting's tilt)
    run.c.s.ship = true;
    run.c.s.shipMount = "cockpit";
    run.c.s.droneCamTilt = 45;
    expect(run.c.droneLens(16 / 9)!.tiltDeg).toBe(45);
  });
});
